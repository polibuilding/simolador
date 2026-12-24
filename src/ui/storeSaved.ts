// O que o estado guarda e recupera do navegador: a cópia automática da estrutura e as preferências (chaves).
import { forgetBalls, restoreBalls } from "./betaCopy";
import { catalog } from "../core/catalog";
import { toSpace } from "../core/flat";
import { createHistory } from "../core/history";
import { membersAt, type Model } from "../core/model";
import { overlappingNodes } from "../core/rules";
import { ccCrossings } from "../core/rulesGeom";
import { withExtraKits } from "../core/inventory";
import { dropUnknownPieces, fromFile } from "../core/serialization";
import { fromKitFile, registerUserPieces, toKitFile, userPiecesUsed } from "../core/userPieces";
import { mergeUserPieces } from "../core/userCatalog";
import type { State } from "./storeTypes";

export const STORAGE_KEY = "simolador:autosave";

/** CC que uma mola inclinada atravessa (modelos de antes da 3.1.3, L6): ficam selecionadas, com o que fazer. */
function ccReport(model: Model): Partial<Pick<State, "multi" | "hint">> {
  const ids = [...new Set(ccCrossings(catalog, model).map((x) => x.cc))];
  if (!ids.length) return {};
  return {
    multi: ids.map((id) => ({ kind: "connector" as const, id })),
    hint: `${ids.length} CC ${ids.length === 1 ? "cruza uma mola: já selecionada. Clique nela" : "cruzam molas: já selecionadas. Clique numa"} e use R para mudar o lado, ou Delete.`,
  };
}

/** Esferas sobrepostas (modelos de antes da regra C4): seleciona a de cada par que está sobrando, para apagar com Delete. */
export function overlapReport(model: Model): Partial<Pick<State, "multi" | "hint">> {
  const pairs = overlappingNodes(catalog, model);
  if (!pairs.length) return ccReport(model);
  // fica a GC, depois a esfera na grade, depois a mais ligada, depois a mais antiga; sai a outra
  const keep = (id: string) => {
    const n = model.nodes[id];
    return [n.kind === "support" ? 1 : 0, n.pos.every((v) => Number.isInteger(v)) ? 1 : 0, membersAt(model, id).length, -Number(id.replace(/\D/g, "") || 0)];
  };
  const before = (a: number[], b: number[]) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i]; return false; };
  const extra = [...new Set(pairs.map(([a, b]) => (before(keep(a), keep(b)) ? b : a)))];
  return {
    multi: extra.map((id) => ({ kind: "node" as const, id })),
    hint: `${extra.length} ${extra.length === 1 ? "esfera sobreposta" : "esferas sobrepostas"} a outra: já selecionada, Delete apaga com a barra.`,
  };
}

/** O modelo usa peças da 2.x (ligações super leves ou peças criadas)? */
export function uses2x(model: Model): boolean {
  return Object.values(model.nodes).some((n) => !!n.ball) || userPiecesUsed(catalog, model).length > 0;
}

export function restore(): Partial<Pick<State, "history" | "inventory" | "name" | "sheet" | "multi" | "hint" | "adjustable">> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const f0 = fromFile(JSON.parse(raw));
    registerUserPieces(catalog, f0.pieces); // peças criadas (2.x) que vieram no arquivo
    let f = { ...f0, model: dropUnknownPieces(catalog, f0.model).model };
    // passagem da BETA para a versão principal (2.0.0): se a estrutura foi editada na 1.10.9 e perdeu as ligações
    // super leves ou as RC criadas, elas voltam uma última vez; depois a cópia à parte é apagada (não há mais duas versões)
    const back = restoreBalls(raw, f.model);
    forgetBalls();
    if (back.restored) f = { ...f, model: back.model };
    const backHint = back.restored ? { hint: `${back.restored} ${back.restored === 1 ? "peça da 2.x voltou" : "peças da 2.x voltaram"} (perdidas na versão 1.10.9).` } : {};
    const on2x = uses2x(f.model) && !readPref("simolador:ajustavel", false) ? (writePref("simolador:ajustavel", true), { adjustable: true }) : {};
    // o programa abre sempre em 3D (T1): a cópia automática de uma estrutura 2D volta sem a marca do plano
    return { history: createHistory(toSpace(f.model)), inventory: withExtraKits(catalog, f.inventory, f.model), name: f.name, ...(f.sheet ? { sheet: f.sheet } : {}), ...overlapReport(f.model), ...on2x, ...backHint };
  } catch {
    return {};
  }
}

/** Preferência do usuário guardada no navegador (pode faltar: janela anônima, bloqueio). */
export function readPref(key: string, fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v === "1";
  } catch {
    return fallback;
  }
}
export function writePref(key: string, v: boolean) {
  try {
    localStorage.setItem(key, v ? "1" : "0");
  } catch {
    /* sem armazenamento: vale só nesta aba */
  }
}

// ---------- catálogo de peças criadas (2.x, plano §11.2; 2.0.0-beta.17) ----------
// Fica neste navegador (não no .mola, que já leva as peças que usa), e sai num .kit para levar a outro computador.
export const CATALOG_KEY = "simolador:catalogo";

/** Põe no catálogo da sessão as peças guardadas e devolve os códigos delas (rodar depois do `restore`). */
export function loadSavedCatalog(): string[] {
  try {
    const raw = localStorage.getItem(CATALOG_KEY);
    if (!raw) return [];
    const { pieces } = fromKitFile(JSON.parse(raw));
    const r = mergeUserPieces(catalog, pieces);
    const codes = [...new Set(r.codes)];
    if (r.renamed.length) writeSavedCatalog(codes); // uma placa mudou de código para não trocar a do arquivo aberto
    return codes;
  } catch {
    return [];
  }
}

/** Grava as peças `codes` (as definições de agora, com a cor) como o catálogo deste navegador. */
export function writeSavedCatalog(codes: string[]): void {
  try {
    localStorage.setItem(CATALOG_KEY, JSON.stringify(toKitFile(catalog, "Catálogo", codes.filter((c) => catalog.pieces[c]?.origin === "user"))));
  } catch {
    /* sem armazenamento: vale só nesta aba */
  }
}
