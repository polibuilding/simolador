// Mexer em peças na store: girar (E3), mover só o nó e o corpo (E2a–E2f), etapas do Espaço, copiar, colar e mover
// a seleção (E13, E14). (Saiu de store.ts na 2.0.0-beta.24, R6.)
import { markTutorial } from "./prefs";
import { catalog } from "../core/catalog";
import { rotateSelection, selAfter } from "../core/edit";
import { globalMoveOptions, type MoveRef } from "../core/globalMove";
import { push } from "../core/history";
import { samePos } from "../core/model";
import { cutSelection, makeClip } from "../core/clipboard";
import type { State } from "./storeTypes";
import { enterScope, globalOf, inclineOn, scopesOf, startRingMove } from "./store";
import type { StoreApi } from "zustand";

type Set = StoreApi<State>["setState"];
type Get = StoreApi<State>["getState"];

export const moveSlice = (set: Set, get: Get): Pick<State, "rotate" | "startMoveNode" | "startMoveBody" | "cycleDofMode" | "cycleScope" | "startMoveStructure" | "clip" | "copySelection" | "startPaste" | "startMoveSelection" | "pasteAdjust"> => ({
  rotate: () => {
    const s = get();
    if (s.tool.kind === "place") return set({ rotIndex: s.rotIndex + 1 });
    if (s.tool.kind === "moveGroup") return set({ tool: { ...s.tool, turns: s.tool.turns + 1 } });
    if (s.tool.kind === "paste") return set({ tool: { ...s.tool, turns: s.tool.turns + 1 } });
    if (!s.selection) return set({ hint: "Selecione uma peça para girar, ou gire enquanto posiciona (R)." });
    const r = rotateSelection(catalog, s.inventory, s.history.present, s.selection, { inclined: inclineOn(s) });
    if (!r.model) return set({ hint: r.error ?? null });
    // R seguidos na mesma peça: a peça continua selecionada e os giros viram um passo só no Desfazer
    const chain = s.rotChain === s.history.present;
    const history = chain ? { ...s.history, present: r.model } : push(s.history, r.model);
    const selection = selAfter(s.history.present, r.model, s.selection);
    set({ history, selection, rotChain: r.model, hint: "Girada. R de novo continua girando; Esc termina. Ctrl+Z volta à posição inicial." });
  },

  startMoveNode: (viaDrag) => {
    const sel = get().selection;
    if (sel?.kind !== "node") return set({ hint: "Selecione uma esfera ou ligação de base para mover só o nó." });
    set({ tool: { kind: "moveNode", nodeId: sel.id, viaDrag }, ghost: null, hint: "Leve a esfera pelo caminho: azul pode, vermelho não. Tab percorre as referências; Espaço amplia o que mexe junto; Esc cancela." });
  },
  startMoveBody: () => {
    markTutorial("rigidez");
    const s = get();
    const sel = s.selection;
    if (!sel || sel.kind === "connector") return s.startMove(false);
    const m = s.history.present;
    // anel de cabo: anda no ar, com os cabos acompanhando (recontados)
    if (sel.kind === "node" && m.nodes[sel.id]?.kind === "ring") return startRingMove(set, get, sel.id, false);
    // ponto de cabo (K9): anda sozinho na linha do pendural
    if (sel.kind === "node" && m.nodes[sel.id]?.kind === "clip") {
      return set({ tool: { kind: "moveNode", nodeId: sel.id, viaDrag: false }, ghost: null, hint: "O ponto anda na linha do pendural, bolinha a bolinha: o cabo principal acompanha, esticado. Esc cancela." });
    }
    const ref: MoveRef = { kind: sel.kind, id: sel.id };
    const scopes = scopesOf(m, ref);
    if (!scopes.length) {
      const g = globalMoveOptions(catalog, m, ref);
      return set({ hint: g.mode === "locked" ? g.reason : "Essa peça não mexe com a estrutura no lugar." });
    }
    enterScope(set, get, ref, 0);
  },
  cycleDofMode: () => {
    const s = get();
    const t = s.tool;
    if (t.kind !== "moveBody") return set({ hint: "G troca o modo só no arraste livre (duplo clique numa peça com 2 ou mais graus de liberdade)." });
    const g0 = globalOf(s.history.present, t.ref, t.level, 0);
    if (g0.mode !== "free" || g0.modes < 2) return set({ hint: "Aqui não há modos para escolher: a peça já anda num caminho só (ou está travada)." });
    const next = ((t.dofMode ?? 0) + 1) % (g0.modes + 1);
    const g = globalOf(s.history.present, t.ref, t.level, next);
    if (g.mode === "free") g.reset();
    set({
      tool: { ...t, dofMode: next },
      ghost: null,
      hint: next
        ? `Modo ${next} de ${g0.modes}: a peça segue só essa liberdade (caminho azul/vermelho). G: próximo modo.`
        : `Livre de novo (${g0.hand} graus de liberdade): arraste para qualquer lado. G: seguir um modo só.`,
    });
  },
  cycleScope: (dir) => {
    const s = get();
    const t = s.tool;
    if (t.kind !== "moveBody" && t.kind !== "moveNode") return;
    const ref: MoveRef = t.kind === "moveBody" ? t.ref : { kind: "node", id: t.nodeId };
    const level = t.kind === "moveBody" ? t.level : 0;
    // edição por etapas: o que já mexeu nesta etapa fica (um passo no Desfazer) e a forma dela trava na próxima
    const g = s.ghost;
    const p0 = s.history.present;
    const keep = g?.kind === "group" && g.check.ok && [...g.ids].some((k) => p0.nodes[k] && g.model.nodes[k] && !samePos(g.model.nodes[k].pos, p0.nodes[k].pos, 1e-6));
    const model = keep ? g.model : s.history.present;
    const scopes = scopesOf(model, ref);
    if (scopes.length < 2) {
      if (keep) set({ history: push(s.history, model), ghost: null });
      return set({ hint: scopes.length ? `Só há uma etapa aqui: ${scopes[0].label}.${keep ? " A posição ficou." : ""}` : "Nada mais pode mexer junto com essa peça." });
    }
    if (keep) set({ history: push(s.history, model), ghost: null });
    const to = level + dir;
    const edge = to < 0 ? "Já está na primeira etapa. " : to >= scopes.length ? "Já está na última etapa. " : "";
    enterScope(set, get, ref, Math.max(0, Math.min(scopes.length - 1, to)), t.viaDrag, `${edge}${keep ? "A posição da etapa anterior ficou (Ctrl+Z volta). " : ""}`);
  },
  startMoveStructure: (viaDrag) => {
    const s = get();
    const sel = s.selection;
    const m = s.history.present;
    if (!sel) return;
    if (sel.kind === "node" && m.nodes[sel.id]?.kind === "ring") return startRingMove(set, get, sel.id, viaDrag);
    // a peça pega pela mão: esfera = ela mesma; barra, placa ou ligação = uma esfera dela
    const anchor =
      sel.kind === "node" ? sel.id
      : sel.kind === "member" ? m.members[sel.id]?.a
      : sel.kind === "plate" ? m.plates[sel.id]?.corners[0]
      : m.connectors[sel.id]?.node;
    if (!anchor || !m.nodes[anchor]) return;
    set({ tool: { kind: "moveGroup", nodeId: anchor, turns: 0, viaDrag }, ghost: null, hint: "Leve a estrutura até o novo lugar. R gira 90°." });
  },

  clip: null,
  copySelection: () => {
    const s = get();
    const sels = s.multi.length ? s.multi : s.selection ? [s.selection] : [];
    const clip = makeClip(s.history.present, sels);
    if (!clip) return set({ hint: "Selecione peças para copiar." });
    const n = clip.members.length + clip.plates.length + clip.connectors.length + clip.nodes.length;
    set({ clip, hint: `${n} peças copiadas. Ctrl+V cola (R gira, X/Z espelha, ↑/↓ muda a altura).` });
  },
  startPaste: () => {
    const { clip } = get();
    if (!clip) return set({ hint: "Nada copiado ainda: selecione peças e Ctrl+C." });
    set({ tool: { kind: "paste", clip, turns: 0, mirrorX: false, mirrorZ: false, dy: 0, viaDrag: false }, selection: null, multi: [], ghost: null });
  },
  startMoveSelection: () => {
    const s = get();
    const sels = s.multi.length ? s.multi : s.selection ? [s.selection] : [];
    const clip = makeClip(s.history.present, sels);
    if (!clip) return;
    const base = cutSelection(s.history.present, sels);
    set({
      tool: { kind: "paste", clip, turns: 0, mirrorX: false, mirrorZ: false, dy: 0, viaDrag: false, moving: { base } },
      selection: null, multi: [], ghost: null,
      hint: "Leve as peças até o novo lugar. R gira, X/Z espelha, ↑/↓ muda a altura. Esc cancela.",
    });
  },
  pasteAdjust: ({ dy, flip }) => {
    const t = get().tool;
    if (t.kind !== "paste") return;
    set({
      tool: {
        ...t,
        dy: t.dy + (dy ?? 0),
        mirrorX: flip === "x" ? !t.mirrorX : t.mirrorX,
        mirrorZ: flip === "z" ? !t.mirrorZ : t.mirrorZ,
      },
    });
  },
});
