// Peças da 2.x na store: chave Ajustável, ligações super leves (N6), cor e conta-gotas das peças criadas (S5),
// catálogo e lixeira (A13). (Saiu de store.ts na 2.0.0-beta.24, R6.)
import { pushRecentColor } from "./prefs";
import { catalog } from "../core/catalog";
import { isFlat, toFlat, toSpace } from "../core/flat";
import { isKitXTool } from "../core/adjustable";
import { push } from "../core/history";
import { LIGHT_BALL, lightBallBlock, toggleBall } from "../core/lightBalls";
import { removeUserPiece } from "../core/userPieces";
import type { State } from "./storeTypes";
import { readPref, writePref, writeSavedCatalog } from "./storeSaved";

import type { StoreApi } from "zustand";

type Set = StoreApi<State>["setState"];
type Get = StoreApi<State>["getState"];

/** Peça da 2.x: ligação super leve, ferramenta do Kit X ou peça criada. Só se coloca com a chave Ajustável ligada. */
export const is2x = (code: string) => code === LIGHT_BALL || isKitXTool(code) || catalog.pieces[code]?.origin === "user";

/** Por que a estrutura não passa para o 2D (T1); nada muda nela. */
const FLAT_NO = {
  fora: "Esta estrutura tem profundidade e não cabe num plano. Para usar o 2D, comece uma estrutura nova.",
  lado: "A estrutura é plana, mas está de lado: selecione uma GC, gire 90° (R) e ligue o 2D de novo.",
  chapa: "A chapa está girada: volte o giro dela para 0° e ligue o 2D de novo.",
} as const;

export const piecesSlice = (set: Set, get: Get): Pick<State, "adjustable" | "setAdjustable" | "setFlat" | "toggleBall" | "applyModel" | "colorRev" | "dropper" | "setDropper" | "pickColorFrom" | "setPieceColor" | "pieceDots" | "addToCatalog" | "deletePiece" | "toggleSelectedBalls"> => ({
  adjustable: readPref("simolador:ajustavel", false),
  setAdjustable: (adjustable) => (
    writePref("simolador:ajustavel", adjustable),
    set((s) => ({
      adjustable,
      // desligar solta da mão a peça da 2.x (mover uma peça que já está montada continua)
      ...(!adjustable && s.tool.kind === "place" && !s.tool.moving && is2x(s.tool.code) ? { tool: { kind: "select" as const }, ghost: null } : {}),
      hint: adjustable
        ? "Ajustável ligada: as ligações super leves (LC) aparecem na paleta e no Estoque."
        : "Ajustável desligada: o que já está na montagem continua; só some das opções.",
    }))
  ),
  setFlat: (on) => {
    const s = get();
    const m = s.history.present;
    if (isFlat(m) === on) return;
    // o comando em andamento, a seleção e a chapa escolhida não passam de um modo para o outro
    const clean = { tool: { kind: "select" as const }, ghost: null, selection: null, multi: [], selectedBoard: null, boardExtra: [], pendingDrag: null, simShow: null };
    if (!on) return set({ ...clean, history: push(s.history, toSpace(m)), hint: "Modo 3D: a estrutura continua onde estava." });
    const r = toFlat(catalog, m);
    if (!r.model) return set({ hint: FLAT_NO[r.reason!] });
    set({ ...clean, history: push(s.history, r.model), hint: "Modo 2D: tudo fica no plano da frente. A chave volta ao 3D." });
  },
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
});
