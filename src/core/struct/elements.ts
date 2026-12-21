// Camada estrutural (Fase R, passo R2; plano §10.7), parte 2: ELEMENTOS e CONDIÇÕES.
//
// A montagem lida como um sistema de barras com condições aplicadas a elas:
//   - elementos: mola (barra, comprimento fixo) e tirante (diagonal, tirante criado, cabo: só tração);
//   - condições: o que cada ligação faz com as molas que ela segura —
//       RC entre duas molas: trava o ângulo no plano dela (distância entre as pontas, L10);
//       RC na base: trava o tombamento do pilar no plano dela (L10) ou engasta (RC90_BASE_ENGASTA);
//       CC / CC90: deixa o par alinhado (a esfera do meio fica na reta); CC90 em cruz sobre uma CC: também o ângulo
//         com o par da CC;
//       placa: corpo rígido nos cantos;
//       GC: apoio fixo (rótula para as molas).
// É a mesma leitura que o `buildMech` fazia, num lugar só, para o modelo cinemático (`mechanism.ts`) e, depois, a
// física (3.x: as mesmas condições viram molas de rotação, apoios unilaterais etc.). Em cache por modelo.
import type { Catalog } from "../catalog";
import {
  RC90_BASE_ENGASTA, isRigidConn, len, memberAlong, norm, scale, sub, UP,
  type Connector, type Model, type Vec3,
} from "../model";
import { memberKind, topologyOf, type Topology } from "./topology";

export interface BarElement { kind: "bar"; member: string; a: string; b: string; L: number }
export interface TieElement {
  kind: "tie";
  member: string;
  a: string;
  b: string;
  /** comprimento atual (entre centros) */
  L: number;
  /** esticado agora: frouxo não segura nada (E2i) */
  taut: boolean;
}
export type Element = BarElement | TieElement;

export type Condition =
  /** RC entre duas molas: a distância entre as pontas (`ends`) não muda */
  | { kind: "rc"; conn: string; node: string; ends: [string, string]; L: number; members: [string, string] }
  /** RC na base: o topo do pilar fica no plano perpendicular ao lado dela (ou preso, se engasta) */
  | { kind: "rcBase"; conn: string; node: string; top: string; member: string; plane?: { p: Vec3; n: Vec3 } }
  /** CC/CC90: a esfera do meio fica na reta entre as pontas, na mesma proporção */
  | { kind: "cc"; conn: string; node: string; ends: [string, string]; wa: number; wb: number; members: [string, string]; cross?: { ends: [string, string]; L: number; members: [string, string] } }
  /** placa: corpo rígido nos cantos */
  | { kind: "plate"; plate: string; corners: string[] };

export interface Structure {
  model: Model;
  topo: Topology;
  /** GCs: fixas na chapa */
  supports: Set<string>;
  elements: Element[];
  conditions: Condition[];
}

const other = (m: { a: string; b: string }, n: string) => (m.a === n ? m.b : m.a);
const cache = new WeakMap<Model, { cat: Catalog; s: Structure }>();

/** Elementos e condições do modelo (em cache pela identidade do modelo e do catálogo). */
export function structureOf(cat: Catalog, model: Model): Structure {
  const c = cache.get(model);
  if (c && c.cat === cat) return c.s;
  const topo = topologyOf(cat, model);
  const P = (id: string) => model.nodes[id].pos;
  const tol = cat.settings.tolerancia_encaixe_mm / cat.settings.modulo_mm;
  const elements: Element[] = [];
  for (const m of Object.values(model.members)) {
    if (!model.nodes[m.a] || !model.nodes[m.b]) continue;
    const L = len(sub(P(m.b), P(m.a)));
    const k = memberKind(cat, m.code);
    if (k === "tie") {
      // frouxa: as esferas mais perto que o comprimento da peça (o cabo do Kit 3 é contado na medida: esticado)
      const span = cat.pieces[m.code]?.spanM;
      const nominal = cat.pieces[m.code]?.type === "cable" && span?.length ? Math.hypot(span[0], span[1] ?? 0) : L;
      elements.push({ kind: "tie", member: m.id, a: m.a, b: m.b, L, taut: L >= nominal - tol });
    } else elements.push({ kind: "bar", member: m.id, a: m.a, b: m.b, L });
  }
  const conditions: Condition[] = [];
  for (const cn of Object.values(model.connectors) as Connector[]) {
    const c = connCondition(cat, model, cn);
    if (c) conditions.push(c);
  }
  for (const p of Object.values(model.plates)) if (p.corners.every((id) => model.nodes[id])) conditions.push({ kind: "plate", plate: p.id, corners: [...p.corners] });
  const supports = new Set(Object.values(model.nodes).filter((n) => n.kind === "support").map((n) => n.id));
  const s: Structure = { model, topo, supports, elements, conditions };
  cache.set(model, { cat, s });
  return s;
}

/**
 * O que uma ligação faz com as molas que ela segura (RC, RC na base, CC/CC90), no modelo `model`. Serve também para
 * uma ligação que ainda não está nele (as sugestões do Simolar, M3): basta ter `id`, `code`, `node`, `dirs`…
 */
export function connCondition(cat: Catalog, model: Model, cn: Connector): Condition | null {
  const P = (id: string) => model.nodes[id].pos;
  const isBar = (m: { code: string }) => memberKind(cat, m.code) === "bar";
  if (!model.nodes[cn.node]) return null;
  if (isRigidConn(cn.code) && cn.base) {
    const col = memberAlong(model, cn.node, cn.dirs[0] ?? UP, isBar);
    if (!col) return null;
    const top = other(col, cn.node);
    const side = cn.dirs[1];
    return { kind: "rcBase", conn: cn.id, node: cn.node, top, member: col.id, plane: RC90_BASE_ENGASTA || !side ? undefined : { p: P(top), n: norm(side) } };
  }
  if (isRigidConn(cn.code) && cn.dirs.length === 2) {
    const m1 = memberAlong(model, cn.node, cn.dirs[0], isBar);
    const m2 = memberAlong(model, cn.node, cn.dirs[1], isBar);
    if (!m1 || !m2) return null;
    const e1 = other(m1, cn.node);
    const e2 = other(m2, cn.node);
    return { kind: "rc", conn: cn.id, node: cn.node, ends: [e1, e2], L: len(sub(P(e1), P(e2))), members: [m1.id, m2.id] };
  }
  if (cn.code === "CC" || cn.code === "CC90") {
    const ax = cn.dirs[0];
    if (!ax) return null;
    const m1 = memberAlong(model, cn.node, ax, isBar);
    const m2 = memberAlong(model, cn.node, scale(ax, -1), isBar);
    if (!m1 || !m2) return null;
    const a = other(m1, cn.node);
    const b = other(m2, cn.node);
    const La = len(sub(P(a), P(cn.node)));
    const Lb = len(sub(P(b), P(cn.node)));
    let cross: { ends: [string, string]; L: number; members: [string, string] } | undefined;
    if (cn.code === "CC90") {
      // trava também o ângulo com o par da CC de baixo (mesmo lado)
      const base = Object.values(model.connectors).find((x) => x.node === cn.node && x.code === "CC" && x.side && cn.side && len(sub(x.side, cn.side)) < 1e-3);
      const bm = base ? memberAlong(model, cn.node, base.dirs[0], isBar) : undefined;
      if (bm) cross = { ends: [a, other(bm, cn.node)], L: len(sub(P(a), P(other(bm, cn.node)))), members: [m1.id, bm.id] };
    }
    return { kind: "cc", conn: cn.id, node: cn.node, ends: [a, b], wa: Lb / (La + Lb), wb: La / (La + Lb), members: [m1.id, m2.id], cross };
  }
  return null;
}
