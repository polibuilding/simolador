// Camada estrutural (Fase R, passo R2; plano §10.7), parte 1: a TOPOLOGIA da montagem.
//
// Quem se liga a quem, por tipo de peça, e uma grade espacial das esferas. É montada uma vez por modelo (em cache
// pela identidade dele, como os outros caches) e é o que as consultas leem: o modelo cinemático (`mechComponent`),
// os vãos das placas (`plateFaces`), a busca por formato das placas criadas (`congruentPlacements`) e, depois, a
// física (3.x). Só lógica: sem React nem Three.
import type { Catalog } from "../catalog";
import type { Member, Model, MolaNode as Node, Vec3 } from "../model";

export type MemberKind = "bar" | "tie" | "other";

/** Tipo estrutural de uma peça linear: mola (barra), tirante (diagonal, tirante criado, cabo do Kit 3) ou outra. */
export function memberKind(cat: Catalog, code: string): MemberKind {
  const t = cat.pieces[code]?.type;
  return t === "bar" ? "bar" : t === "cable" || t === "rope" ? "tie" : "other";
}

/** Grade espacial das esferas (e GCs, anéis, pontos de cabo): acha as que estão perto de um ponto sem olhar todas. */
export interface SpatialGrid {
  cell: number;
  /** nós a até `r` (módulos) de `p` */
  near(p: Vec3, r: number): Node[];
  /** o nó mais perto de `p`, a até `tol` */
  at(p: Vec3, tol: number): Node | undefined;
}

export function spatialGrid(nodes: Node[], cell = 6): SpatialGrid {
  const key = (i: number, j: number, k: number) => `${i},${j},${k}`;
  const ix = (v: number) => Math.floor(v / cell);
  const cells = new Map<string, Node[]>();
  for (const n of nodes) {
    const k = key(ix(n.pos[0]), ix(n.pos[1]), ix(n.pos[2]));
    (cells.get(k) ?? cells.set(k, []).get(k)!).push(n);
  }
  const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const near = (p: Vec3, r: number) => {
    const out: Node[] = [];
    const [i0, j0, k0] = [ix(p[0] - r), ix(p[1] - r), ix(p[2] - r)];
    const [i1, j1, k1] = [ix(p[0] + r), ix(p[1] + r), ix(p[2] + r)];
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++)
        for (let k = k0; k <= k1; k++) for (const n of cells.get(key(i, j, k)) ?? []) if (dist(n.pos, p) <= r) out.push(n);
    return out;
  };
  return {
    cell,
    near,
    at: (p, tol) => {
      let best: Node | undefined;
      let bd = Infinity;
      for (const n of near(p, tol)) {
        const d = dist(n.pos, p);
        if (d < bd) (bd = d), (best = n);
      }
      return best;
    },
  };
}

export interface Topology {
  model: Model;
  /** molas em cada nó */
  barsAt: Map<string, Member[]>;
  /** tirantes (diagonais, tirantes criados, cabos) em cada nó */
  tiesAt: Map<string, Member[]>;
  /** vizinhos que seguram a forma: molas, outras peças lineares que não são tirante, e lados de placa */
  shapeAdj: Map<string, Set<string>>;
  /** vizinhos só por molas (os vãos das placas são feitos delas) */
  barAdj: Map<string, string[]>;
  grid: SpatialGrid;
}

const cache = new WeakMap<Model, { cat: Catalog; topo: Topology }>();

/** Topologia do modelo (em cache pela identidade do modelo e do catálogo). */
export function topologyOf(cat: Catalog, model: Model): Topology {
  const c = cache.get(model);
  if (c && c.cat === cat) return c.topo;
  const barsAt = new Map<string, Member[]>();
  const tiesAt = new Map<string, Member[]>();
  const shapeAdj = new Map<string, Set<string>>();
  const barAdj = new Map<string, string[]>();
  const push = <T,>(m: Map<string, T[]>, k: string, v: T) => (m.get(k) ?? m.set(k, []).get(k)!).push(v);
  const link = (a: string, b: string) => {
    (shapeAdj.get(a) ?? shapeAdj.set(a, new Set()).get(a)!).add(b);
    (shapeAdj.get(b) ?? shapeAdj.set(b, new Set()).get(b)!).add(a);
  };
  for (const m of Object.values(model.members)) {
    const k = memberKind(cat, m.code);
    if (k === "tie") {
      push(tiesAt, m.a, m);
      push(tiesAt, m.b, m);
      continue;
    }
    link(m.a, m.b);
    if (k === "bar") {
      push(barsAt, m.a, m);
      push(barsAt, m.b, m);
      push(barAdj, m.a, m.b);
      push(barAdj, m.b, m.a);
    }
  }
  for (const p of Object.values(model.plates)) for (let i = 0; i < p.corners.length; i++) link(p.corners[i], p.corners[(i + 1) % p.corners.length]);
  const topo: Topology = { model, barsAt, tiesAt, shapeAdj, barAdj, grid: spatialGrid(Object.values(model.nodes)) };
  cache.set(model, { cat, topo });
  return topo;
}
