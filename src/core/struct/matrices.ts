// Matriz B (compatibilidade) da camada estrutural (Fase R, passo R2; plano §10.7).
//
// Cada linha é um vínculo linearizado (mola, tirante, RC, CC, placa, RC na base), cada trio de colunas uma esfera
// livre (as GC ficam paradas). É a mesma conta que o mecanismo usa para os graus de liberdade, agora com nome em
// cada linha, para a estaticidade (3.0) e a estática (3.1):
//
//   mecanismos     = colunas − posto        (movimentos que nada segura)
//   autotensões    = linhas − posto         (vínculos a mais: a estrutura é hiperestática)
//
// As placas entram como corpo rígido com linhas de sobra por construção (distâncias + planicidade); essa sobra é
// da forma de escrever, não da estrutura, e fica fora da contagem de autotensões.
import type { Catalog } from "../catalog";
import { buildMech, nullSpace, rigidPairs, rigidityRows, type Mech } from "../mechanism";
import type { Model } from "../model";
import { withTies } from "../stability";

export type RowKind = "mola" | "tirante" | "rc" | "cc" | "placa" | "base" | "forma" | "plano";

export interface BMatrix {
  /** esfera de cada trio de colunas (só as livres) */
  cols: string[];
  rows: number[][];
  /** de onde vem cada linha: tipo e id da peça (mola, ligação, placa) */
  refs: { kind: RowKind; ref: string }[];
}

/** Monta B nas posições `x` (3 por esfera do mecanismo). Com `ties`, os tirantes esticados entram como molas. */
export function compatibility(mech0: Mech, x: Float64Array, opts: { ties?: boolean } = {}): BMatrix {
  const mech = opts.ties ? withTies(mech0) : mech0;
  const colOf = new Array(mech.ids.length).fill(-1);
  const cols: string[] = [];
  mech.ids.forEach((id, i) => {
    if (mech.fixed[i]) return;
    colOf[i] = 3 * cols.length;
    cols.push(id);
  });
  const rows = rigidityRows(mech, x, (i) => colOf[i], 3 * cols.length);
  // nomes, na mesma ordem de rigidityRows: distâncias, alinhamentos (3 linhas), corpos rígidos, planos
  const conn = new Set(mech.conns.map((c) => c.id));
  const tieIds = new Set(mech.ties.map((t) => t.member));
  const kindOfConn = (ref: string): RowKind => (mech.lerps.some((l) => l.ref === ref) ? "cc" : "rc");
  const refs: BMatrix["refs"] = [];
  for (const d of mech.dists) {
    const ref = d.ref ?? "";
    refs.push({ kind: !d.ref ? "forma" : tieIds.has(ref) ? "tirante" : conn.has(ref) ? kindOfConn(ref) : "mola", ref });
  }
  for (const l of mech.lerps) for (let k = 0; k < 3; k++) refs.push({ kind: "cc", ref: l.ref ?? "" });
  for (const g of mech.rigids) {
    const n = rigidPairs(g.idx.length).length + (g.planar && g.idx.length >= 4 ? g.idx.length - 3 : 0);
    for (let k = 0; k < n; k++) refs.push({ kind: g.ref ? "placa" : "forma", ref: g.ref ?? "" });
  }
  for (const p of mech.planes ?? []) refs.push({ kind: p.flat ? "plano" : "base", ref: p.ref ?? "" });
  return { cols, rows, refs };
}

/** Posto de B (vínculos independentes). */
export function rankOf(B: BMatrix): number {
  return B.rows.length ? nullSpace(B.rows, 3 * B.cols.length).rank : 0;
}

export interface StaticCount {
  /** coordenadas livres (3 por esfera solta) */
  free: number;
  /** vínculos (linhas de B, sem a sobra interna das placas) */
  links: number;
  rank: number;
  /** movimentos que nada segura (inclui o corpo solto inteiro: 6 por parte sem apoio) */
  mechanisms: number;
  /** vínculos a mais (estados de autotensão): 0 = isostática, > 0 = hiperestática */
  selfStress: number;
}

/** Contagem de estaticidade de um conjunto (mecanismo `mech` nas posições `x`), com a base dos movimentos livres. */
export function staticCountOf(mech: Mech, x: Float64Array, opts: { ties?: boolean } = {}): StaticCount & { B: BMatrix; kernel: number[][] } {
  const B = compatibility(mech, x, { ties: opts.ties ?? true });
  const C = 3 * B.cols.length;
  const ns = B.rows.length ? nullSpace(B.rows, C) : { rank: 0, basis: Array.from({ length: C }, (_, i) => Array.from({ length: C }, (_, j) => (i === j ? 1 : 0))) };
  // sobra das placas: linhas do corpo rígido − posto delas sozinhas
  let spare = 0;
  for (const g of mech.rigids) {
    const solo = { ...mech, dists: [], lerps: [], planes: [], rigids: [g] };
    const r = rigidityRows(solo, x, (i) => 3 * i, x.length);
    spare += r.length - nullSpace(r, x.length).rank;
  }
  // sobra das CC (3.2.0): alinhar as duas molas são 2 vínculos; a posição ao longo do eixo elas mesmas já seguram, pelo
  // comprimento. Sem isto, um balanço com uma CC no meio saía hiperestático.
  for (const l of mech.lerps) {
    const near = mech.dists.filter((d) => (d.a === l.n && (d.b === l.a || d.b === l.b)) || (d.b === l.n && (d.a === l.a || d.a === l.b)));
    if (near.length < 2) continue;
    const solo = { ...mech, dists: near, lerps: [l], planes: [], rigids: [] };
    const r = rigidityRows(solo, x, (i) => 3 * i, x.length);
    spare += r.length - nullSpace(r, x.length).rank;
  }
  const links = B.rows.length - spare;
  // modo 2D (T5): conta no plano, com duas coordenadas por esfera. As linhas do próprio plano, e as que só seguram para
  // fora dele (o que ele já segura), não são vínculos da estrutura.
  const held = mech.planes?.filter((p) => p.flat).length ?? 0;
  if (held) {
    const out = B.rows.filter((r, i) => B.refs[i].kind !== "plano" && r.every((v, c) => c % 3 === 2 || Math.abs(v) < 1e-12)).length;
    const inPlane = links - held - out;
    const rank = ns.rank - held;
    return { free: C - held, links: inPlane, rank, mechanisms: C - ns.rank, selfStress: inPlane - rank, B, kernel: ns.basis };
  }
  return { free: C, links, rank: ns.rank, mechanisms: C - ns.rank, selfStress: links - ns.rank, B, kernel: ns.basis };
}

/** Contagem de estaticidade da estrutura inteira, nas posições atuais. `ties` (padrão): tirantes esticados contam. */
export function staticCount(cat: Catalog, model: Model, opts: { ties?: boolean } = {}): StaticCount {
  const mech = buildMech(cat, model, new Set(Object.keys(model.nodes)));
  const x = new Float64Array(3 * mech.ids.length);
  mech.ids.forEach((id, i) => model.nodes[id].pos.forEach((v, k) => (x[3 * i + k] = v)));
  const { free, links, rank, mechanisms, selfStress } = staticCountOf(mech, x, opts);
  return { free, links, rank, mechanisms, selfStress };
}
