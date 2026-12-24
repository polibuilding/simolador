// Chapas na store (G11): selecionar, acrescentar, mover, girar, renomear, exportar e importar por chapa.
// (Saiu de store.ts na 2.0.0-beta.24, R6.)
import { catalog } from "../core/catalog";
import { type Sel } from "../core/edit";
import { isFlat, planarZ } from "../core/flat";
import { push } from "../core/history";
import { boardsOf, rotateNodes, type Model } from "../core/model";
import { fromFile, toFile } from "../core/serialization";
import { makeClip, pasteClip } from "../core/clipboard";
import { registerUserPieces, userPiecesUsed } from "../core/userPieces";
import { addBoard, boardAsModel, boardCenter, boardName, boardRad, boardSelection, moveBoards, removeBoard, renameBoard, rotateBoard, sideWorld, setBoardCenter, setBoardsGap } from "../core/boards";
import type { State } from "./storeTypes";
import { boardSel } from "./store";
import type { StoreApi } from "zustand";

type Set = StoreApi<State>["setState"];
type Get = StoreApi<State>["getState"];

const FLAT_BOARD = "No modo 2D só há chapas ao lado (← / →), sem giro.";

export const boardsSlice = (set: Set, get: Get): Pick<State, "selectedBoard" | "boardExtra" | "lastNudge" | "lastNudgeAt" | "pinBoard" | "toggleBoard" | "removeSelectedBoard" | "hoverBoard" | "setHoverBoard" | "addBoardAt" | "removeBoardId" | "nudgeBoards" | "setBoardCenterOf" | "turnSelectedBoard" | "rotateBoardOf" | "setBoardsGapOf" | "renameBoardOf" | "selectBoard" | "exportBoard" | "importToBoard" | "sheetBoards" | "setSheetBoards"> => ({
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
    if (isFlat(s.history.present) && Math.abs(sideWorld(s.history.present, fromId, side)[1]) > 1e-6) return set({ hint: FLAT_BOARD });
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
    if (isFlat(s.history.present) && delta[1]) return set({ hint: FLAT_BOARD });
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
    if (isFlat(s.history.present) && Math.abs(cz - boardCenter(catalog, boardsOf(s.history.present).find((b) => b.id === id)!)[1]) > 1e-6) return FLAT_BOARD;
    const r = setBoardCenter(catalog, s.history.present, id, cx, cz);
    if (!r.model) return r.error ?? null;
    set({ history: push(s.history, r.model), hint: null });
    return null;
  },
  turnSelectedBoard: (deg) => {
    const s = get();
    if (isFlat(s.history.present)) return set({ hint: FLAT_BOARD });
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
    if (isFlat(s.history.present)) return FLAT_BOARD;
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
    // modo 2D: só entra estrutura plana, e ela vai para o plano da montagem
    const flat = s.history.present.flat;
    if (flat !== undefined && planarZ(src) === null) return "O arquivo tem profundidade: no modo 2D só entram estruturas planas.";
    // chapa de destino girada: a estrutura gira junto (em torno do canto da chapa de origem)
    const turn = boardRad(target) - boardRad(from);
    if (turn) src = rotateNodes(src, new Set(Object.keys(src.nodes)), [from.x, 0, from.z], turn);
    const clip = makeClip(src, sels);
    if (!clip) return "O arquivo não tem peças.";
    const r = pasteClip(catalog, s.inventory, s.history.present, clip, [clip.anchor[0] + target.x - from.x, clip.anchor[1], flat === undefined ? clip.anchor[2] + target.z - from.z : flat - clip.nodes[0].rel[2]]);
    if (!r.check.ok) return r.check.errors[0];
    set({ history: push(s.history, r.model), hint: `${r.added} peças importadas na chapa.` });
    return null;
  },
  sheetBoards: null,
  setSheetBoards: (sheetBoards) => set({ sheetBoards }),

});
