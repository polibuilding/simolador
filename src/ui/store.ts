// Estado da aplicação (zustand). O modelo vive dentro de um histórico para desfazer/refazer.
import { create } from "zustand";
import { IS_BETA } from "../channel";
import { rememberBalls } from "./betaCopy";
import { markTutorial, pushRecentColor } from "./prefs";
import { catalog } from "../core/catalog";
import { codeOf, moveGroup, nodeMoveNearest, nodeMoveOptions, removeMany, removeSelection, rotateSelection, selAfter, type Sel } from "../core/edit";
import { globalMoveAt, globalMoveOptions, moveScopes, type GlobalMove, type MoveRef, type MoveScope } from "../core/globalMove";
import { createHistory, push, redo, undo } from "../core/history";
import { defaultInventory, withExtraKits } from "../core/inventory";
import { boardsOf, emptyModel, rotateNodes, samePos, toDisp, type Model, type Vec3 } from "../core/model";
import { dropUnknownPieces, fromFile, toFile, type SheetMeta } from "../core/serialization";
import { LIGHT_BALL, lightBallBlock, toggleBall } from "../core/lightBalls";
import { applyCandidate } from "../core/snapping";
import { cutSelection, makeClip, pasteClip, repeatClip } from "../core/clipboard";
import { VERSION as APP_VERSION } from "../version";
import { registerUserPieces, removeUserPiece, userPiecesUsed } from "../core/userPieces";
import { addBoard, boardAsModel, boardCenter, boardName, boardRad, boardSelection, filterByBoards, moveBoards, removeBoard, renameBoard, rotateBoard, setBoardCenter, setBoardsGap } from "../core/boards";
import type { State, Tool } from "./storeTypes";
import { loadSavedCatalog, overlapReport, readPref, restore, STORAGE_KEY, uses2x, writePref, writeSavedCatalog } from "./storeSaved";
export type { BarMode, CameraView, Ghost, Tool } from "./storeTypes";


/** passos guardados no desfazer das pranchas */
const SHEET_UNDO = 100;

/** Do carimbo, só o que é preferência da equipe (título, folha, escala, o que mostrar); arranjo, cortes e posições são do projeto. */
const sheetPrefs = ({ line1, line2, paper, custom, scale, show }: SheetMeta): SheetMeta => ({ line1, line2, paper, custom, scale, show });

/** Modelo sobre o qual se trabalha agora (sem a peça que está sendo movida). */
export function workingModel(s: Pick<State, "history" | "tool">): Model {
  return (s.tool.kind === "place" || s.tool.kind === "paste") && s.tool.moving ? s.tool.moving.base : s.history.present;
}


/** o resumo está aberto (pela seta ou pelo duplo clique, até o Esc) */
export const panelOpen = (s: { propsOpen: boolean; propsPeek: boolean }) => s.propsOpen || s.propsPeek;

export const useApp = create<State>((set, get) => ({
  history: createHistory(emptyModel()),
  inventory: defaultInventory(catalog),
  name: "Estrutura 01",
  fileName: null,
  dirty: false,
  updateReady: false,
  canInstall: false,
  sheet: { line1: "MOLA STRUCTURAL MODEL", line2: String(catalog.settings.prancha_projeto ?? "") },
  tool: { kind: "select" },
  snap: catalog.settings.gc_encaixe_padrao !== "livre",
  guides: { blue: true, yellow: true },
  triAnchor: null,
  linkFrom: null,
  plateFrom: [],
  rcFrom: null,
  rcGc: null,
  linkMode: "second",
  ropeBall: null,
  ballHover: null,
  adjustable: readPref("simolador:ajustavel", false),
  setAdjustable: (adjustable) => (
    writePref("simolador:ajustavel", adjustable),
    set((s) => ({
      adjustable,
      ...(!adjustable && s.tool.kind === "place" && s.tool.code === LIGHT_BALL ? { tool: { kind: "select" as const }, ghost: null } : {}),
      hint: adjustable
        ? "Ajustável ligada: as ligações super leves (LC) aparecem na paleta e no Estoque."
        : "Ajustável desligada: o que já está na montagem continua; só some das opções.",
    }))
  ),
  toggleBall: (nodeId) => {
    const s = get();
    const r = toggleBall(catalog, s.history.present, nodeId, s.inventory);
    if (!r.model) return set({ hint: r.error ?? null });
    set({ history: push(s.history, r.model), ghost: null, hint: r.to === LIGHT_BALL ? "Esfera trocada por ligação super leve (LC)." : "Ligação super leve trocada de volta pela esfera C." });
  },
  applyModel: (model, hint) => set((s) => ({ history: push(s.history, model), hint })),
  colorRev: 0,
  dropper: null,
  setDropper: (codes) =>
    set({ dropper: codes?.length ? codes : null, ghost: null, hint: codes?.length ? "Conta-gotas: clique numa peça da cena para copiar a cor dela (Esc cancela)." : "" }),
  pickColorFrom: (hex, from) => {
    const codes = get().dropper ?? [];
    for (const c of codes) get().setPieceColor(c, hex);
    pushRecentColor(hex);
    set({ dropper: null, hint: `${codes.join(", ")}: cor de ${from} (${hex.toUpperCase()}).` });
  },
  setPieceColor: (code, hex) => {
    const p = catalog.pieces[code];
    if (p?.origin !== "user" || !/^#[0-9a-fA-F]{6}$/.test(hex) || p.color?.toLowerCase() === hex.toLowerCase()) return;
    catalog.pieces[code] = { ...p, color: hex.toLowerCase() };
    if (get().savedPieces.includes(code)) writeSavedCatalog(get().savedPieces); // a cor vai junto no catálogo
    set((s) => ({ colorRev: s.colorRev + 1 }));
  },
  pieceDots: null,
  addToCatalog: (codes) => {
    const savedPieces = [...new Set([...get().savedPieces, ...codes])];
    writeSavedCatalog(savedPieces);
    set({ savedPieces });
  },
  deletePiece: (code) => {
    const s = get();
    const r = removeUserPiece(catalog, code, s.history.present);
    if (!r.ok) {
      return set({ pieceDots: r.where.length ? r.where : null, hint: r.where.length ? `${code} não sai: ainda está na montagem (bolinhas pretas). Tire essas peças antes (X5).` : r.reason });
    }
    const savedPieces = s.savedPieces.filter((c) => c !== code);
    writeSavedCatalog(savedPieces);
    const armed = s.tool.kind === "place" && s.tool.code === code;
    set({ savedPieces, pieceDots: null, ...(armed ? { tool: { kind: "select" as const }, ghost: null } : {}), ...(s.lastCode === code ? { lastCode: null } : {}), colorRev: s.colorRev + 1, hint: `${code} apagada da paleta e do .kit.` });
  },
  toggleSelectedBalls: () => {
    const s = get();
    const model = s.history.present;
    const ids = [...new Set([...s.multi, ...(s.selection ? [s.selection] : [])].filter((x) => x.kind === "node").map((x) => x.id))].filter((k) => model.nodes[k]?.kind === "sphere");
    if (!ids.length) return false;
    const allLight = ids.every((k) => model.nodes[k].ball === LIGHT_BALL);
    // S6: as Super leves do Estoque limitam quantas viram LC
    const block = allLight ? null : lightBallBlock(catalog, s.inventory, model, ids.filter((k) => model.nodes[k].ball !== LIGHT_BALL).length);
    if (block) return set({ hint: block }), true;
    const nodes = { ...model.nodes };
    for (const k of ids) {
      const n = { ...nodes[k] };
      if (allLight) delete n.ball;
      else n.ball = LIGHT_BALL;
      nodes[k] = n;
    }
    set({ history: push(s.history, { ...model, nodes }), hint: allLight ? `${ids.length} ${ids.length === 1 ? "ligação super leve voltou" : "ligações super leves voltaram"} para C.` : `${ids.length} ${ids.length === 1 ? "esfera trocada" : "esferas trocadas"} por ligação super leve (LC).` });
    return true;
  },
  inertia: readPref("simolador:inercia", true),
  setInertia: (inertia) => (writePref("simolador:inercia", inertia), set({ inertia, hint: inertia ? "Inércia ligada: a vista desliza um pouco depois de soltar o mouse (B)." : "Vista firme: para assim que você solta o mouse (B)." })),
  render: readPref("simolador:render", false),
  setRender: (render) => (writePref("simolador:render", render), set({ render })),
  shadows: readPref("simolador:sombras", true),
  ortho: readPref("simolador:paralela", false),
  setOrtho: (ortho) => (writePref("simolador:paralela", ortho), set({ ortho, hint: ortho ? "Vista paralela: sem perspectiva, as medidas não encolhem com a distância (P)." : "Vista em perspectiva (P)." })),
  setShadows: (shadows) => (writePref("simolador:sombras", shadows), set({ shadows })),
  paletteMini: readPref("simolador:paleta-mini", false),
  setPaletteMini: (paletteMini) => (writePref("simolador:paleta-mini", paletteMini), set({ paletteMini })),
  propsOpen: readPref("simolador:resumo", false),
  propsPeek: false,
  toolHover: null,
  setPropsOpen: (propsOpen) => (writePref("simolador:resumo", propsOpen), set({ propsOpen })),
  helpOpen: false,
  settingsOpen: false,
  setHelpOpen: (helpOpen) => set({ helpOpen }),
  cyclePiece: (dir, groups) => {
    const s = get();
    const code = s.tool.kind === "place" && !s.tool.moving ? s.tool.code : null;
    if (!code) {
      if (s.lastCode) s.arm(s.lastCode);
      else set({ hint: "Q/E trocam a peça na mão pela vizinha do mesmo grupo: escolha uma peça na paleta primeiro." });
      return;
    }
    const g = groups.find((x) => x.includes(code));
    if (!g || g.length < 2) return set({ hint: `${code} não tem outra peça no mesmo grupo.` });
    const next = g[(g.indexOf(code) + dir + g.length) % g.length];
    s.arm(next);
    set({ hint: `${catalog.pieces[next]?.name ?? next} (Q/E trocam).` });
  },
  snapCycle: 0,
  ropeAir: null,
  ringY: 6,
  nodeLimits: null,
  incline: false,
  barMode: "eixos",
  shiftHeld: false,
  lastCode: null,
  rotChain: null,
  ghost: null,
  simShow: null,
  hint: null,
  rotIndex: 0,
  selection: null,
  multi: [],
  box: null,
  boxEndedAt: 0,
  hoverId: null,
  pendingDrag: null,
  camera: { view: "iso", n: 0 },
  sheetsOpen: false,
  ...restore(),
  // catálogo de peças criadas deste navegador (depois do restore: a peça do arquivo aberto vale)
  savedPieces: loadSavedCatalog(),

  arm: (code, viaDrag = false) =>
    set({ tool: { kind: "place", code, viaDrag }, lastCode: code, selection: null, multi: [], ghost: null, rotIndex: 0, hint: null, toolHover: null, ballHover: null, pieceDots: null }),
  repeatLast: () => {
    const s = get();
    if (s.tool.kind !== "select") return;
    if (!s.lastCode) return set({ hint: "Espaço repete a última peça colocada: escolha uma na paleta primeiro." });
    s.arm(s.lastCode);
    set({ hint: `${catalog.pieces[s.lastCode]?.name ?? s.lastCode} de novo. Esc para parar.` });
  },
  flipPlates: () => {
    const s = get();
    const ids = [...(s.selection?.kind === "plate" ? [s.selection.id] : []), ...s.multi.filter((x) => x.kind === "plate").map((x) => x.id)];
    const m = s.history.present;
    const mine = [...new Set(ids)].filter((id) => m.plates[id]);
    if (!mine.length) return false;
    const plates = { ...m.plates };
    for (const id of mine) {
      const { flip, ...rest } = plates[id];
      plates[id] = flip ? rest : { ...rest, flip: true };
    }
    set({ history: push(s.history, { ...m, plates }), hint: `${mine.length === 1 ? "Placa virada" : `${mine.length} placas viradas`}: o lado liso passou para o outro lado (Espaço de novo volta).` });
    return true;
  },
  disarm: () => set({ tool: { kind: "select" }, ghost: null, hint: null, pendingDrag: null, toolHover: null, ballHover: null, ropeBall: null }),
  setGhost: (ghost, hint = null) => set({ ghost, hint }),

  applyLock: (cand) => {
    const s = get();
    if (!cand.check.ok) return set({ hint: cand.check.errors[0] }), false;
    const next = applyCandidate(workingModel(s), cand);
    set({ history: push(s.history, next), ghost: null, simShow: null, hint: cand.check.warnings[0] ?? null });
    return true;
  },

  commitGhost: () => {
    const { ghost, history, tool } = get();
    if (!ghost) return false;
    if (ghost.kind === "group") {
      if (!ghost.check.ok) return set({ hint: ghost.check.errors[0] }), false;
      // colar uma cópia: continua colando até Esc; mover: termina
      // `keep` (triângulo de barras): a peça continua armada
      const keep = (tool.kind === "paste" && !tool.moving) || !!ghost.keep;
      const pasting = tool.kind === "paste" && !tool.moving;
      set({ history: push(history, ghost.model), ghost: null, ...(keep ? {} : { tool: { kind: "select" } as Tool }), hint: pasting ? "Colado. Clique de novo para outra cópia; Esc termina." : null });
      return true;
    }
    if (!ghost.cand.check.ok) return set({ hint: ghost.cand.check.errors[0] }), false;
    const next = applyCandidate(workingModel(get()), ghost.cand);
    const moving = tool.kind === "place" && !!tool.moving;
    set({
      history: push(history, next),
      ghost: null,
      hint: ghost.cand.check.warnings[0] ?? null,
      ...(moving ? { tool: { kind: "select" } as Tool } : {}),
    });
    return true;
  },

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
  selectedBoard: null,
  boardExtra: [],
  lastNudge: "",
  lastNudgeAt: 0,
  pinBoard: (selectedBoard) => set({ selectedBoard, boardExtra: [], selection: null, multi: [], hint: selectedBoard ? `${boardName(boardsOf(get().history.present).find((b) => b.id === selectedBoard) ?? { id: selectedBoard, x: 0, z: 0 })} selecionada.` : null }),
  toggleBoard: (id) => {
    const s = get();
    const cur = boardSel(s);
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    set({ selectedBoard: next[0] ?? null, boardExtra: next.slice(1), selection: null, multi: [], hint: next.length > 1 ? `${next.length} chapas selecionadas.` : null });
  },
  removeSelectedBoard: () => {
    const s = get();
    const ids = boardSel(s);
    if (!ids.length) return;
    const pieces = ids.reduce((n, id) => n + boardSelection(catalog, s.history.present, id).length, 0);
    const names = ids.map((id) => boardName(boardsOf(s.history.present).find((b) => b.id === id)!)).join(", ");
    if (pieces && !window.confirm(`Apagar ${names} e as ${pieces} peças que estão só ${ids.length > 1 ? "nelas" : "nela"}?`)) return;
    for (const id of ids) {
      const err = get().removeBoardId(id);
      if (err) return set({ hint: err });
    }
  },
  hoverBoard: null,
  setHoverBoard: (hoverBoard) => (get().hoverBoard === hoverBoard ? undefined : set({ hoverBoard })),
  addBoardAt: (fromId, side) => {
    const s = get();
    const r = addBoard(catalog, s.history.present, fromId, side);
    if (!r.model) return set({ hint: r.error ?? null });
    set({ history: push(s.history, r.model), hoverBoard: null, selectedBoard: r.id ?? null, boardExtra: [], selection: null, multi: [], hint: "Chapa nova." });
  },
  removeBoardId: (id) => {
    const s = get();
    const r = removeBoard(catalog, s.history.present, id);
    if (!r.model) return r.error ?? null;
    set({ history: push(s.history, r.model), hoverBoard: null, selectedBoard: null, boardExtra: [], selection: null, multi: [], hint: "Chapa apagada. Ctrl+Z desfaz." });
    return null;
  },
  nudgeBoards: (delta) => {
    const s = get();
    const ids = boardSel(s);
    if (!ids.length) return;
    const r = moveBoards(catalog, s.history.present, ids, delta);
    if (!r.model) return set({ hint: r.error ?? null });
    const b = boardsOf(r.model).find((x) => x.id === ids[0])!;
    const [cx, cz] = boardCenter(catalog, b);
    const f = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
    // setas seguidas na mesma chapa viram um passo só no desfazer
    const merge = s.lastNudge === ids.join(",") && performance.now() - s.lastNudgeAt < 1500;
    set({
      history: merge ? { ...s.history, present: r.model } : push(s.history, r.model),
      lastNudge: ids.join(","), lastNudgeAt: performance.now(),
      hint: `${ids.length > 1 ? `${ids.length} chapas` : boardName(b)}: centro em (${f(cx)}; ${f(cz)}).`,
    });
  },
  setBoardCenterOf: (id, cx, cz) => {
    const s = get();
    const r = setBoardCenter(catalog, s.history.present, id, cx, cz);
    if (!r.model) return r.error ?? null;
    set({ history: push(s.history, r.model), hint: null });
    return null;
  },
  turnSelectedBoard: (deg) => {
    const s = get();
    const ids = boardSel(s);
    if (ids.length !== 1) return set({ hint: ids.length ? "Para girar, selecione uma chapa só." : null });
    const b = boardsOf(s.history.present).find((x) => x.id === ids[0]);
    if (!b) return;
    // até o próximo múltiplo de 15° (um giro livre, como 7°, vai para 15° ou 0°)
    const rot = b.rot ?? 0;
    const to = deg > 0 ? Math.floor(rot / 15 + 1e-6) * 15 + 15 : Math.ceil(rot / 15 - 1e-6) * 15 - 15;
    const r = rotateBoard(catalog, s.history.present, b.id, to);
    if (!r.model) return set({ hint: r.error ?? null });
    const nb = boardsOf(r.model).find((x) => x.id === b.id)!;
    const shown = String(nb.rot ?? 0).replace(".", ",");
    set({ history: push(s.history, r.model), hint: r.note ?? `${boardName(nb)}: giro ${shown}° (Shift + ← / →).` });
  },
  rotateBoardOf: (id, deg) => {
    const s = get();
    const r = rotateBoard(catalog, s.history.present, id, deg);
    if (!r.model) return r.error ?? null;
    set({ history: push(s.history, r.model), hint: r.note ?? null });
    return null;
  },
  setBoardsGapOf: (gap) => {
    const s = get();
    const r = setBoardsGap(catalog, s.history.present, boardSel(s), gap);
    if (!r.model) return r.error ?? null;
    set({ history: push(s.history, r.model), hint: null });
    return null;
  },
  renameBoardOf: (id, name) => {
    const s = get();
    const next = renameBoard(s.history.present, id, name);
    const was = boardsOf(s.history.present).find((b) => b.id === id)?.name ?? "";
    const now = boardsOf(next).find((b) => b.id === id)?.name ?? "";
    if (was !== now) set({ history: push(s.history, next) });
  },
  selectBoard: (id) => {
    const sels = boardSelection(catalog, get().history.present, id);
    get().setMulti(sels, false);
    set({ hint: sels.length ? `${sels.length} peças da chapa selecionadas: Ctrl+C copia, M move, Delete apaga.` : "Essa chapa ainda está vazia." });
  },
  exportBoard: (id) => {
    const s = get();
    const m = boardAsModel(catalog, s.history.present, id);
    const b = boardsOf(s.history.present).find((x) => x.id === id);
    return JSON.stringify(toFile(m, s.inventory, `${s.name} - ${b ? boardName(b) : `chapa ${id.slice(1)}`}`, catalog.settings.modulo_mm, s.sheet, undefined, userPiecesUsed(catalog, m)), null, 2);
  },
  importToBoard: (id, raw) => {
    const s = get();
    let src: Model;
    try {
      const f = fromFile(raw);
      registerUserPieces(catalog, f.pieces);
      src = f.model;
    } catch (e) {
      return e instanceof Error ? e.message : "Arquivo inválido.";
    }
    const target = boardsOf(s.history.present).find((b) => b.id === id);
    if (!target) return "Chapa não encontrada.";
    const sels: Sel[] = [
      ...Object.keys(src.nodes).map((k) => ({ kind: "node" as const, id: k })),
      ...Object.keys(src.members).map((k) => ({ kind: "member" as const, id: k })),
      ...Object.keys(src.plates).map((k) => ({ kind: "plate" as const, id: k })),
      ...Object.keys(src.connectors).map((k) => ({ kind: "connector" as const, id: k })),
    ];
    const from = boardsOf(src)[0];
    // chapa de destino girada: a estrutura gira junto (em torno do canto da chapa de origem)
    const turn = boardRad(target) - boardRad(from);
    if (turn) src = rotateNodes(src, new Set(Object.keys(src.nodes)), [from.x, 0, from.z], turn);
    const clip = makeClip(src, sels);
    if (!clip) return "O arquivo não tem peças.";
    const r = pasteClip(catalog, s.inventory, s.history.present, clip, [clip.anchor[0] + target.x - from.x, clip.anchor[1], clip.anchor[2] + target.z - from.z]);
    if (!r.check.ok) return r.check.errors[0];
    set({ history: push(s.history, r.model), hint: `${r.added} peças importadas na chapa.` });
    return null;
  },
  sheetBoards: null,
  setSheetBoards: (sheetBoards) => set({ sheetBoards }),

  repeatSelection: (step, times) => {
    const s = get();
    const sels = s.multi.length ? s.multi : s.selection ? [s.selection] : [];
    const clip = makeClip(s.history.present, sels);
    if (!clip) return "Selecione peças para repetir.";
    const r = repeatClip(catalog, s.inventory, s.history.present, clip, step, Math.max(1, Math.min(50, Math.round(times))));
    if (r.done) set({ history: push(s.history, r.model), hint: `${r.done} ${r.done === 1 ? "cópia criada" : "cópias criadas"}.${r.error ? ` Parou: ${r.error}` : ""}` });
    return r.done ? (r.error ? `Parou na cópia ${r.done + 1}: ${r.error}` : null) : r.error;
  },

  startMove: (viaDrag) => {
    const s = get();
    const sel = s.selection;
    if (!sel) return;
    const model = s.history.present;
    if (sel.kind === "node" && model.nodes[sel.id]?.kind === "ring") return startRingMove(set, get, sel.id, viaDrag);
    if (sel.kind === "node") {
      set({ tool: { kind: "moveGroup", nodeId: sel.id, turns: 0, viaDrag }, ghost: null, hint: "Leve a estrutura até o novo lugar. R gira 90°." });
      return;
    }
    const code = codeOf(model, sel);
    if (!code) return;
    set({
      tool: { kind: "place", code, viaDrag, moving: { base: removeSelection(model, sel) } },
      selection: null,
      ghost: null,
      rotIndex: 0,
      hint: "Escolha o novo lugar da peça. Esc cancela.",
    });
  },

  select: (selection) => set({ selection, multi: [], hint: null, selectedBoard: null, boardExtra: [] }),
  toggleMulti: (s) =>
    set((st) => {
      const list = st.multi.length ? st.multi : st.selection ? [st.selection] : [];
      const has = list.some((x) => x.id === s.id);
      const multi = has ? list.filter((x) => x.id !== s.id) : [...list, s];
      return multi.length === 1 ? { selection: multi[0], multi: [], selectedBoard: null, boardExtra: [] } : { selection: null, multi, selectedBoard: null, boardExtra: [] };
    }),
  setMulti: (list, addTo = false) =>
    set((st) => {
      const base = addTo ? (st.multi.length ? st.multi : st.selection ? [st.selection] : []) : [];
      const seen = new Set(base.map((x) => x.id));
      const multi = [...base, ...list.filter((x) => !seen.has(x.id))];
      return multi.length === 1 ? { selection: multi[0], multi: [], selectedBoard: null, boardExtra: [] } : { selection: null, multi, selectedBoard: null, boardExtra: [] };
    }),
  selectAll: () =>
    set((st) => {
      const m = st.history.present;
      const multi: Sel[] = [
        ...Object.keys(m.nodes).map((id) => ({ kind: "node" as const, id })),
        ...Object.keys(m.members).map((id) => ({ kind: "member" as const, id })),
        ...Object.keys(m.plates).map((id) => ({ kind: "plate" as const, id })),
        ...Object.keys(m.connectors).map((id) => ({ kind: "connector" as const, id })),
      ];
      return { selection: null, multi };
    }),
  setBox: (box) => set(box ? { box } : { box: null, boxEndedAt: performance.now() }),
  setHover: (hoverId) => set({ hoverId }),
  setPendingDrag: (pendingDrag) => set({ pendingDrag }),

  removeSelected: () => {
    const { selection, multi, history } = get();
    if (multi.length) return set({ history: push(history, removeMany(history.present, multi)), multi: [], selection: null });
    if (!selection) return;
    // mola com enrijecedor: o primeiro Delete tira o enrijecedor; o segundo apaga a mola
    const mb = selection.kind === "member" ? history.present.members[selection.id] : undefined;
    if (mb?.stiff) {
      const rest = { ...mb };
      delete rest.stiff;
      const m = history.present;
      return set({ history: push(history, { ...m, members: { ...m.members, [mb.id]: rest } }), hint: "Enrijecedor tirado. Delete de novo apaga a mola." });
    }
    set({ history: push(history, removeSelection(history.present, selection)), selection: null });
  },

  undo: () => set((s) => ({ history: undo(s.history), selection: null, multi: [], ...keepBoards(s, undo(s.history).present), ghost: null, tool: { kind: "select" } })),
  redo: () => set((s) => ({ history: redo(s.history), selection: null, multi: [], ...keepBoards(s, redo(s.history).present), ghost: null, tool: { kind: "select" } })),
  setSnap: (snap) => set({ snap }),
  setGuides: (guides) => set({ guides }),
  moveNodeExact: (nodeId, target) => {
    const { history } = get();
    const r = nodeMoveNearest(catalog, history.present, nodeId, target);
    if (!r.move) return { error: r.error };
    set({ history: push(history, r.move.model), hint: null });
    const p = toDisp(r.move.pos).map((v) => +v.toFixed(2)).join("; ");
    return r.off && r.off > 0.01 ? { note: `As barras não chegam exatamente lá: foi para o ponto possível mais perto, (${p}).` } : {};
  },
  moveNodeTo: (nodeId, target) => {
    const { history } = get();
    const n = history.present.nodes[nodeId];
    if (!n) return "Peça não encontrada.";
    const delta: Vec3 = [target[0] - n.pos[0], 0, target[2] - n.pos[2]];
    if (Math.hypot(delta[0], delta[2]) < 1e-6) return null;
    const r = moveGroup(catalog, history.present, nodeId, delta, 0);
    if (!r.check.ok) return r.check.errors[0];
    set({ history: push(history, r.model), hint: null });
    return null;
  },
  setIncline: (incline) => set({ incline, barMode: incline ? "passo" : "eixos", rotIndex: 0 }),
  setBarMode: (barMode) => set({ barMode, incline: barMode === "passo", rotIndex: 0, hint: barMode === "livre" ? "Barras livres: a ponta segue o cursor em qualquer direção; encaixa em esferas, em triângulos com esferas vizinhas e nas alturas que já existem." : null }),
  setShiftHeld: (shiftHeld) => (get().shiftHeld === shiftHeld ? undefined : set({ shiftHeld, rotIndex: 0 })),
  setInventory: (inventory) => set({ inventory }),
  setName: (name) => set({ name }),
  setUncut: (memberId, v) => {
    const { history } = get();
    const m0 = history.present;
    const mb = m0.members[memberId];
    if (!mb) return;
    const chain = mb.chain ?? mb.id;
    const members = Object.fromEntries(
      Object.entries(m0.members).map(([k, x]) => {
        if ((x.chain ?? x.id) !== chain) return [k, x];
        const y = { ...x };
        if (v) y.uncut = true;
        else delete y.uncut;
        return [k, y];
      }),
    );
    set({ history: push(history, { ...m0, members }), hint: v ? "Sem cortar: o pedaço ocupa um rolo só para ele e a sobra fica presa." : "O cabo volta a ser cortado na medida." });
  },
  setSheet: (sheet) =>
    set((s) => (sheet === s.sheet ? {} : { sheet, sheetPast: [...s.sheetPast, s.sheet].slice(-SHEET_UNDO), sheetFuture: [] })),
  sheetPast: [],
  sheetFuture: [],
  undoSheet: () => {
    const s = get();
    const prev = s.sheetPast[s.sheetPast.length - 1];
    if (!prev) return false;
    set({ sheet: prev, sheetPast: s.sheetPast.slice(0, -1), sheetFuture: [s.sheet, ...s.sheetFuture] });
    return true;
  },
  redoSheet: () => {
    const s = get();
    const next = s.sheetFuture[0];
    if (!next) return false;
    set({ sheet: next, sheetPast: [...s.sheetPast, s.sheet], sheetFuture: s.sheetFuture.slice(1) });
    return true;
  },
  setCamera: (view) => set((s) => ({ camera: { view, n: s.camera.n + 1 } })),
  // abrir as pranchas limpa seleção e destaque (a foto da capa sai sem cores de seleção)
  setSheetsOpen: (sheetsOpen) =>
    (sheetsOpen && markTutorial("pranchas"),
    set(sheetsOpen ? { sheetsOpen, tool: { kind: "select" }, ghost: null, selection: null, multi: [], hoverId: null, hoverBoard: null } : { sheetsOpen, sheetBoards: null })),
  newProject: () =>
    set((s) => ({ history: push(s.history, emptyModel()), selection: null, ghost: null, name: "Estrutura 01", tool: { kind: "select" }, sheet: sheetPrefs(s.sheet), sheetPast: [], sheetFuture: [] })),

  load: (raw, opts) => {
    const f0 = fromFile(raw, opts);
    // peças criadas pelo usuário (Kit X, 2.x) que vieram no arquivo entram no catálogo antes de conferir as peças
    const own = registerUserPieces(catalog, f0.pieces);
    // peças que o catálogo não conhece saem (com aviso), em vez de quebrar a cena
    const clean = dropUnknownPieces(catalog, f0.model);
    const f = { ...f0, model: clean.model };
    const unknownNote = clean.dropped.length
      ? `Peças desconhecidas deixadas de fora: ${clean.dropped.join(", ")}.${own.refused.length ? ` (${own.refused.join("; ")})` : ""}`
      : null;
    // arquivo feito com outro módulo (configurações): as posições valem em módulos, as medidas em mm mudam
    const fileM = Number((raw as { moduleMm?: unknown })?.moduleMm);
    const mNote =
      Number.isFinite(fileM) && Math.abs(fileM - catalog.settings.modulo_mm) > 1e-6
        ? `Arquivo feito com módulo de ${fileM.toLocaleString("pt-BR")} mm; o programa está com ${catalog.settings.modulo_mm.toLocaleString("pt-BR")} mm (posições em módulos iguais, medidas em mm diferentes).`
        : null;
    set((s) => ({
      history: createHistory(f.model),
      inventory: withExtraKits(catalog, f.inventory, f.model),
      name: f.name,
      sheet: f.sheet ?? sheetPrefs(s.sheet),
      sheetPast: [],
      sheetFuture: [],
      selection: null,
      multi: [],
      hint: null,
      ghost: null,
      tool: { kind: "select" },
      camera: { view: "fit", n: s.camera.n + 1 },
      ...overlapReport(f.model),
      ...(mNote || unknownNote ? { hint: [unknownNote, mNote].filter(Boolean).join(" ") } : {}),
      // arquivo com peças da 2.x (ligações super leves, peças criadas): a chave Ajustável liga sozinha (X11)
      ...(!s.adjustable && uses2x(f.model) ? (writePref("simolador:ajustavel", true), { adjustable: true, hint: [unknownNote, mNote, "Este arquivo usa peças da 2.x: a chave Ajustável foi ligada."].filter(Boolean).join(" ") }) : {}),
    }));
  },

  serialize: (pretty = true) => {
    const { history, inventory, name, sheet } = get();
    return JSON.stringify(toFile(history.present, inventory, name, catalog.settings.modulo_mm, sheet, APP_VERSION, userPiecesUsed(catalog, history.present)), null, pretty ? 2 : undefined);
  },
}));

// Salvamento automático no navegador (conveniência; o arquivo .mola é o que vale).
useApp.subscribe((s, prev) => {
  if (s.history === prev.history && s.inventory === prev.inventory && s.name === prev.name && s.sheet === prev.sheet && s.colorRev === prev.colorRev) return;
  try {
    const text = s.serialize(false);
    localStorage.setItem(STORAGE_KEY, text);
    if (IS_BETA) rememberBalls(text, s.history.present);
  } catch {
    /* armazenamento indisponível: ignora */
  }
});

/** Desfazer/refazer: a seleção de chapas continua, se as chapas ainda existem (para seguir mexendo com as setas). */
function keepBoards(s: Pick<State, "selectedBoard" | "boardExtra">, m: Model) {
  const ids = new Set(boardsOf(m).map((b) => b.id));
  const keep = boardSel(s).filter((id) => ids.has(id));
  return { selectedBoard: keep[0] ?? null, boardExtra: keep.slice(1) };
}

/** Chapas selecionadas, na ordem (a primeira é a de referência). */
export const boardSel = (s: Pick<State, "selectedBoard" | "boardExtra">) => (s.selectedBoard ? [s.selectedBoard, ...s.boardExtra] : []);

export const inclineOn = (s: Pick<State, "incline" | "shiftHeld">) => s.incline !== s.shiftHeld;
/** barras livres (qualquer direção 3D) */
export const freeOn = (s: Pick<State, "barMode">) => s.barMode === "livre";

/** Modelo para exibir: durante um movimento, o modelo sem a peça retirada. */
export const useModel = () => useApp((s) => workingModel(s));

/** O que a cena mostra: nas pranchas de algumas chapas, só elas e o que está nelas (para a foto da capa). */
let displayCache: { m: Model; ids: string[] | null; out: Model } | null = null;
export const useDisplayModel = () =>
  useApp((s) => {
    const m = workingModel(s);
    const ids = s.sheetsOpen ? s.sheetBoards : null;
    if (!ids) return m;
    if (displayCache && displayCache.m === m && displayCache.ids === ids) return displayCache.out;
    displayCache = { m, ids, out: filterByBoards(catalog, m, ids) };
    return displayCache.out;
  });

/* ---------- conjuntos que mexem (duplo clique + Tab) ---------- */

/** Conjuntos da peça: na esfera, o primeiro é o "mover só o nó" (quando ela consegue andar sozinha). */
export function scopesOf(model: Model, ref: MoveRef): MoveScope[] {
  const local = ref.kind === "node" && !!model.nodes[ref.id] && !nodeMoveOptions(catalog, model, ref.id).locked;
  return moveScopes(catalog, model, ref, local);
}

/** Movimento da peça no conjunto `level` (o caminho ou o arraste livre daquele conjunto). */
export function globalOf(model: Model, ref: MoveRef, level: number, dofMode = 0): GlobalMove {
  const sc = scopesOf(model, ref)[level];
  return globalMoveAt(catalog, model, ref, sc && sc.kind !== "local" ? sc : null, dofMode);
}

/** "Etapa 2 de 3: pavimento Z ≥ 6 M (Espaço amplia)": o rodapé diz o que está mexendo. */
/** " Modo 2 de 3 (G troca)." no arraste livre que segue um modo; " G: seguir um modo só." quando há modos para escolher. */
function modeTag(model: Model, tool: Tool): string {
  if (tool.kind !== "moveBody") return "";
  const g0 = globalOf(model, tool.ref, tool.level, 0);
  if (g0.mode !== "free" || g0.modes < 2) return "";
  return tool.dofMode ? ` Modo ${tool.dofMode} de ${g0.modes} (G troca).` : " G: seguir um modo só.";
}

export function scopeTag(model: Model, tool: Tool): string {
  if (tool.kind !== "moveBody" && tool.kind !== "moveNode") return "";
  const ref: MoveRef = tool.kind === "moveBody" ? tool.ref : { kind: "node", id: tool.nodeId };
  const scopes = scopesOf(model, ref);
  if (scopes.length < 2) return modeTag(model, tool);
  const i = tool.kind === "moveBody" ? tool.level : 0;
  return ` Etapa ${i + 1} de ${scopes.length}: ${scopes[i]?.short ?? "?"} (Espaço amplia, Shift+Espaço volta).${modeTag(model, tool)}`;
}

type SetFn = (p: Partial<State>) => void;
function enterScope(set: SetFn, get: () => State, ref: MoveRef, level: number, viaDrag = false, lead = "") {
  const m = get().history.present;
  const scopes = scopesOf(m, ref);
  const sc = scopes[level];
  if (!sc) return;
  const n = scopes.length;
  const head = `${lead}${n > 1 ? `Etapa ${level + 1} de ${n}: ${sc.label}${sc.frozen ? " (a forma das etapas anteriores fica travada)" : ""}. ` : ""}`;
  const tail = n > 1 ? " Espaço amplia, Shift+Espaço volta; Esc cancela." : " Esc cancela.";
  if (sc.kind === "local") {
    // sem lugar para ir (barras e diagonais presas em volta, E2b): o rodapé diz que está presa, em vez do caminho
    const no = nodeMoveOptions(catalog, m, ref.id);
    const here = m.nodes[ref.id]?.pos;
    const stuck = no.locked ?? (here && !no.options.some((o) => o.check.ok && Math.hypot(o.pos[0] - here[0], o.pos[1] - here[1], o.pos[2] - here[2]) > 1e-6) ? "As peças presas a essa esfera não deixam ela sair do lugar: barras e diagonais mantêm o comprimento (E2b)." : null);
    set({ tool: { kind: "moveNode", nodeId: ref.id, viaDrag }, ghost: null, hint: stuck ? `${head}${stuck}${tail}` : `${head}Leve a esfera pelo caminho: azul pode, vermelho não. Tab percorre as referências.${tail}` });
    return;
  }
  const g = globalMoveAt(catalog, m, ref, sc);
  if (g.mode === "free") g.reset();
  set({
    tool: { kind: "moveBody", ref, viaDrag, level },
    ghost: null,
    hint:
      g.mode === "locked"
        ? `${head}${g.reason}`
        : g.mode === "path"
          ? `${head}Anda num caminho (1 grau de liberdade): azul pode, vermelho não. Tab: limites e posições na horizontal/vertical.${tail}`
          : `${head}Livre (${g.hand} graus de liberdade): arraste; o resto do conjunto mexe só o que precisar.${tail}`,
  });
}

/** Mover um anel de cabo: segue o cursor na altura dele (↑/↓ mudam), e os cabos presos nele são recontados. */
function startRingMove(set: SetFn, get: () => State, id: string, viaDrag: boolean) {
  const m = get().history.present;
  const n = m.nodes[id];
  if (!n) return;
  set({
    tool: { kind: "place", code: n.ring ?? "RING-P", viaDrag, moving: { base: m, ringId: id } },
    ringY: n.pos[1],
    ghost: null,
    hint: "Leve o anel até o novo lugar (↑/↓ mudam a altura); os cabos acompanham. Esc cancela.",
  });
}

// A13 (2.0.0-beta.18): toda peça criada que entra na montagem fica no catálogo (paleta e .kit), mesmo que depois
// saia da montagem; só a lixeira dela a tira. Vale também para as do arquivo aberto.
function keepCreated(s: State) {
  const add = userPiecesUsed(catalog, s.history.present).map((p) => p.code).filter((c) => !s.savedPieces.includes(c));
  if (add.length) s.addToCatalog(add);
}
useApp.subscribe((s, prev) => (s.history.present !== prev.history.present ? keepCreated(s) : undefined));
keepCreated(useApp.getState());
