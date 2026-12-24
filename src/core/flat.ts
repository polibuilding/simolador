// Modo 2D (3.2.0, regras T1–T8): a estrutura vive num plano de frente (z = `model.flat`, em módulos), visto pela
// vista A. O modelo é o mesmo do 3D: só ganha a marca `flat`. Sem ela, nada aqui muda o que o programa faz.
import type { Catalog } from "./catalog";
import { boardAt, boardCenter } from "./boards";
import { boardsOf, type Model, type Vec3 } from "./model";

/** Quanto uma esfera pode sair do plano (módulos): só arredondamento. */
export const FLAT_TOL = 2e-3;

export const isFlat = (m: Pick<Model, "flat">): m is Pick<Model, "flat"> & { flat: number } => m.flat !== undefined;

/** O ponto está no plano do 2D? No 3D, todos estão. */
export const onFlat = (m: Pick<Model, "flat">, p: Vec3) => m.flat === undefined || Math.abs(p[2] - m.flat) <= FLAT_TOL;

/** A direção corre no plano do 2D? No 3D, todas valem. */
export const alongFlat = (m: Pick<Model, "flat">, d: Vec3) => m.flat === undefined || Math.abs(d[2]) <= FLAT_TOL;

/** Motivo (rodapé) quando um ponto sairia do plano; null se está bem ou no 3D. */
export const flatError = (m: Pick<Model, "flat">, ...ps: Vec3[]) =>
  ps.every((p) => onFlat(m, p)) ? null : "No modo 2D, tudo fica no plano da frente.";

/** Plano de frente em que a estrutura inteira cabe (z), ou null se ela não é plana. */
export function planarZ(m: Model): number | null {
  const ns = Object.values(m.nodes);
  if (!ns.length) return null;
  const z = ns[0].pos[2];
  return ns.every((n) => Math.abs(n.pos[2] - z) <= FLAT_TOL) ? z : null;
}

/**
 * Passa o modelo para 2D: vazio, o plano é o meio da chapa; com peças, o plano em que elas já estão. A estrutura que
 * não cabe num plano de frente fica como está (`reason`).
 */
export function toFlat(cat: Catalog, m: Model): { model?: Model; reason?: "fora" | "lado" | "chapa" } {
  if (isFlat(m)) return { model: m };
  const ns = Object.values(m.nodes);
  const z = ns.length ? planarZ(m) : boardCenter(cat, boardsOf(m)[0])[1];
  // plana, mas de lado (a profundidade em x): basta girar 90°
  if (z === null) return { reason: ns.every((n) => Math.abs(n.pos[0] - ns[0].pos[0]) <= FLAT_TOL) ? "lado" : "fora" };
  // os eixos da estrutura seguem os da chapa: girada fora de 90°, as barras sairiam do plano
  const under = ns.length ? ns.map((n) => boardAt(cat, boardsOf(m), n.pos[0], n.pos[2])) : [boardsOf(m)[0]];
  if (under.some((b) => b && Math.abs((((b.rot ?? 0) % 90) + 90) % 90) > 1e-6)) return { reason: "chapa" };
  return { model: { ...m, flat: Math.round(z * 1e4) / 1e4 } };
}

/** Volta o modelo para 3D (as peças ficam onde estão). */
export function toSpace(m: Model): Model {
  if (!isFlat(m)) return m;
  const rest: Model = { ...m };
  delete rest.flat;
  return rest;
}

/** 2D: a CC que ficaria atrás da estrutura (depois de girar 180°) passa para a frente (T3). */
export const frontSide = (side: Vec3 | undefined): Vec3 | undefined => (side && side[2] < -1e-3 ? [side[0], side[1], -side[2]] : side);

/** 2D: depois de girar as esferas `ids`, as CC delas ficam do lado da frente. */
export function frontSides(m: Model, ids: Set<string>): Model {
  if (!isFlat(m)) return m;
  const connectors = Object.fromEntries(Object.entries(m.connectors).map(([k, c]) => [k, ids.has(c.node) && c.side ? { ...c, side: frontSide(c.side) } : c]));
  return { ...m, connectors };
}

/** Quartos de volta que R dá: no 2D a estrutura só gira 180° (o outro lado do plano). */
export const flatTurns = (m: Pick<Model, "flat">, turns: number) => (isFlat(m) ? turns * 2 : turns);
