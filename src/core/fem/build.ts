// Modelo de cálculo da montagem (3.1/3.4, plano §10.8 e §10.2; regras M10–M12). Lê a camada estrutural (`structureOf`:
// as mesmas barras, tirantes e condições da estaticidade) e monta a rigidez de um pórtico espacial:
//
// - mola (barra): viga com trechos rígidos nas pontas (raio da esfera + terminal; com RC, o trecho que ela cobre),
//   EI medido (`mola_EI_Nmm2`, TFG), quase inextensível (espiras encostadas, `mola_EA_efetiva_N`); enrijecida: EI × fator;
// - esfera: rótula — cada ponta de barra tem a sua rotação;
// - RC entre duas molas: mola de rotação entre as pontas, no eixo normal ao plano delas (`rc90_rigidez_Nmm_rad`), e uma
//   mais fraca fora do plano (`rc90_rigidez_fora_Nmm_rad`); RC na base: o mesmo, da ponta do pilar para a chapa;
// - CC/CC90: continuidade da flexão nos dois planos entre as molas alinhadas (`cc_rigidez_Nmm_rad`); CC90 em cruz: também
//   o ângulo com o par da CC;
// - diagonal, tirante criado e cabo: só tração, com folga (`diagonal_folga_mm`) — entram à parte (`ties`), porque
//   ligam e desligam;
// - placa: corpo rígido (um nó mestre no centro, com 6 graus) preso aos cantos pelos ímãs: cada canto é um contato com
//   rigidez na direção do ímã e de lado (`placa_contato_*`), que dá a força em cada canto;
// - GC: apoio (as três translações presas; rótula para as molas). No ensaio da mesa, as GC andam com o tampo, que é
//   mais um grau, com massa, mola e amortecedor.
// Unidades: N, mm, s; massa em toneladas (t·mm/s² = N). Pequenas molas de regularização (muito menores que qualquer
// rigidez real) tiram os giros sem rigidez (torção de uma barra solta entre duas rótulas); uma estrutura que é mecanismo
// aparece com deslocamentos enormes e é marcada como tal.
import type { Catalog } from "../catalog";
import type { Model, Vec3 } from "../model";
import { structureOf } from "../struct/elements";
import { lumpedMasses } from "../sim/forces";
import { worldOf } from "../sim/setup";
import { congruent, frameOf, localStiffness, offsetMap } from "./beam";
import { criticalOf } from "./member";
import { rcm, Skyline } from "./skyline";

export interface FemParams {
  EI: number;
  EA: number;
  stiffFactor: number;
  ballR: number;
  terminal: number;
  rcRigid: number;
  kRc: number;
  kRcOut: number;
  mRc: number;
  kCc: number;
  mCc: number;
  kDiag: number;
  gapDiag: number;
  EArope: number;
  capBar: number;
  capBarShear: number;
  capDiag: number;
  capRope: number;
  capPlate: number;
  kPlateN: number;
  kPlateS: number;
  contactMs: number;
  capGcUp: number;
  capGcSlide: number;
  mu: number;
  /** giro da ponta da mola na esfera: fator × (ímã + compressão) × raio (0 = rótula perfeita) */
  /** rigidez desse giro sem carga (N·mm/rad) = fator × ímã × raio */
  kFric: number;
  /** quanto a rigidez do giro cresce por newton de compressão (mm/rad): 2·fator·r (ver FemFric) */
  rollC: number;
  zeta: number;
  tableMass: number;
  tableK: number;
  tableZeta: number;
}

/** Os números da aba Física (Configurações › Física), com os padrões da planilha se faltar algum. */
export function femParams(cat: Catalog): FemParams {
  const s = cat.settings as Record<string, number>;
  const g = (k: string, d: number) => (Number.isFinite(s[k]) ? s[k] : d);
  return {
    EI: g("mola_EI_Nmm2", 2966),
    EA: g("mola_EA_efetiva_N", 20000),
    stiffFactor: g("enrijecedor_fator_EI", 165),
    ballR: g("esfera_diametro_mm", 15) / 2,
    terminal: g("mola_terminal_mm", 3.8),
    rcRigid: g("rc90_trecho_rigido_mm", 18.3),
    kRc: g("rc90_rigidez_Nmm_rad", 90),
    kRcOut: g("rc90_rigidez_fora_Nmm_rad", 9),
    mRc: g("rc90_momento_solta_Nmm", 20),
    kCc: g("cc_rigidez_Nmm_rad", 90),
    mCc: g("cc_momento_solta_Nmm", 20),
    kDiag: g("diagonal_rigidez_N_mm", 2),
    gapDiag: g("diagonal_folga_mm", 0.5),
    EArope: g("cabo_EA_N", 500),
    capBar: g("ima_mola_esfera_N", 1.5),
    capBarShear: g("ima_mola_esfera_lateral_N", 0.3),
    capDiag: g("ima_diagonal_esfera_N", 1.5),
    capRope: g("ima_cable_c_N", 1.5),
    capPlate: g("ima_placa_canto_N", 0.8),
    kPlateN: g("placa_contato_normal_N_mm", 200),
    kPlateS: g("placa_contato_lado_N_mm", 40),
    contactMs: g("bola_contato_ms", 3),
    capGcUp: g("gc_chapa_arrancar_N", 5),
    capGcSlide: g("gc_chapa_escorregar_N", 1),
    mu: g("atrito_contato", 0.3),
    rollC: 2 * g("esfera_giro_fator", 1) * (g("esfera_diametro_mm", 15) / 2),
    kFric: g("esfera_giro_fator", 1) * g("ima_mola_esfera_N", 1.5) * (g("esfera_diametro_mm", 15) / 2),
    zeta: g("amortecimento_fracao", 0.03),
    tableMass: g("mesa_massa_g", 2100),
    tableK: g("mesa_rigidez_N_m", 1209),
    tableZeta: g("mesa_amortecimento_fracao", 0.1),
  };
}

export interface FemBar {
  member: string;
  code: string;
  a: number;
  b: number;
  /** graus: [u_a, θ_a, u_b, θ_b]; −1 = preso */
  dofs: Int32Array;
  K: Float64Array;
  A: Float64Array;
  k: Float64Array;
  R: Float64Array;
  d: Vec3;
  L: number;
  Lf: number;
  oa: number;
  ob: number;
  EI: number;
  /** carga de flambagem (N) com as esferas das pontas paradas e o que segura o giro delas (`member.ts`) */
  Pcr: number;
  /** só a parte axial de K (para a mola flambada, que perde a rigidez no eixo) */
  Kax: Float64Array;
}
export interface FemTie {
  member: string;
  code: string;
  a: number;
  b: number;
  dofs: Int32Array;
  d: Vec3;
  k: number;
  gap: number;
  cap: number;
  rope: boolean;
}
export interface FemSpring {
  conn: string;
  code: string;
  node: number;
  /** rotações das duas pontas (−1 = chapa) */
  da: Int32Array;
  db: Int32Array | null;
  axes: Vec3[];
  k: number;
  /** momento que solta (0 = não confere: a rigidez fora do plano) */
  cap: number;
}
/**
 * Giro da ponta da mola na esfera (3.1.0, regra M14). A face plana do ímã encosta na esfera; ao girar, ela rola na
 * esfera e a força que aperta as duas (ímã + compressão) a traz de volta para o centro: uma mola de rotação de
 * fator·(ímã + 2·compressão)·r entre a ponta e a esfera (que ganha 3 rotações). A parte do ímã está em K (`kFric`); a da
 * compressão cresce com a carga e entra na segunda ordem (`rollC`).
 *
 * O 2 (3.2.4): rolando θ, o contato sai r·θ do eixo da mola (momento C·r·θ) e a própria mola fica r·θ para o lado em
 * que ela encostou, o que alivia outro tanto. É a conta do bloco sobre um cilindro, que fica em pé enquanto a metade
 * da espessura é menor que o raio: com o giro em volta do centro da esfera, isso pede C·2r. Passando de μ·(ímã + compressão)·r, a ponta
 * escorrega: vira rótula, com o momento do atrito constante (na estática).
 */
export interface FemFric {
  node: number;
  bar: number;
  /** rotações da ponta da barra e da esfera (null = GC: a chapa não gira) */
  da: Int32Array;
  db: Int32Array | null;
  /** eixos de flexão (perpendiculares à mola) que nenhuma ligação trava; o giro em torno da própria mola fica livre */
  axes: Vec3[];
  k: number;
}
/** Ligação rígida para o desenho (2.0.0): onde está e em que pontas de mola ela pega. */
export interface FemConn {
  id: string;
  code: string;
  kind: "rc" | "base" | "cc";
  node: number;
  /** molas que ela prende (pela ponta neste nó) */
  members: string[];
  /** RC na base: o lado (na chapa); CC/CC90: o lado da esfera em que fica */
  side?: Vec3;
}
export interface FemLeg {
  plate: number;
  node: number;
  nd: Int32Array;
  md: Int32Array;
  r: Vec3;
  inward: Vec3;
  /** rigidez do contato: na direção do ímã (para dentro da placa) e de lado */
  kn: number;
  ks: number;
}
export interface FemPlate {
  id: string;
  dofs: Int32Array;
  center: Vec3;
  corners: number[];
}

export interface Fem {
  cat: Catalog;
  model: Model;
  P: FemParams;
  n: number;
  nodes: string[];
  index: Map<string, number>;
  /** posição (mm, mundo) de cada nó */
  pos: Float64Array;
  /** 3 graus de translação de cada nó (−1 = preso) */
  nd: Int32Array;
  support: Uint8Array;
  /** massa concentrada em cada nó (g) */
  massG: Float64Array;
  bars: FemBar[];
  barOf: Map<string, number>;
  ties: FemTie[];
  springs: FemSpring[];
  /** atrito das pontas das molas nas esferas e nas GC (M14) */
  fric: FemFric[];
  /** ligações rígidas (RC, RC na base, CC, CC90), para o desenho */
  conns: FemConn[];
  legs: FemLeg[];
  plates: FemPlate[];
  /** grau da mesa (ensaio da mesa) e o eixo dela */
  tableDof: number;
  tableAxis: Vec3 | null;
  /** rigidez sem os tirantes (eles entram conforme estão esticados) */
  K: Skyline;
  /** massa diagonal (t) de cada grau */
  M: Float64Array;
  /** tamanho da estrutura (mm): para dizer o que é deslocamento demais */
  size: number;
}

// regularização: muito abaixo de qualquer rigidez real (o balanço mais mole do kit tem ~10⁻² N/mm e ~10² N·mm/rad)
export const REG_T = 1e-7;
const REG_R = 1e-5;

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: Vec3): Vec3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Dois eixos unitários perpendiculares a d. */
function perp2(d: Vec3): [Vec3, Vec3] {
  const R = frameOf(norm(d));
  return [[R[3], R[4], R[5]], [R[6], R[7], R[8]]];
}

/** Rigidez que segura os graus para fora do plano no modo 2D (N/mm e N·mm/rad). */
const FLAT_T = 1e6;
const FLAT_R = 1e8;

export interface BuildOptions {
  /** ensaio da mesa: as GC andam neste eixo (mundo) junto com o tampo */
  tableAxis?: Vec3 | null;
}

/** Monta o modelo de cálculo. */
export function buildFem(cat: Catalog, model: Model, opts: BuildOptions = {}): Fem {
  const P = femParams(cat);
  const st = structureOf(cat, model);
  const nodes = Object.keys(model.nodes);
  const index = new Map(nodes.map((id, i) => [id, i]));
  const nn = nodes.length;
  const pos = new Float64Array(3 * nn);
  const support = new Uint8Array(nn);
  let lo: Vec3 = [Infinity, Infinity, Infinity];
  let hi: Vec3 = [-Infinity, -Infinity, -Infinity];
  nodes.forEach((id, i) => {
    const w = worldOf(cat, model.nodes[id].pos);
    pos.set(w, 3 * i);
    support[i] = model.nodes[id].kind === "support" ? 1 : 0;
    lo = [Math.min(lo[0], w[0]), Math.min(lo[1], w[1]), Math.min(lo[2], w[2])];
    hi = [Math.max(hi[0], w[0]), Math.max(hi[1], w[1]), Math.max(hi[2], w[2])];
  });
  const size = nn ? Math.max(60, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2])) : 100;
  const X = (i: number): Vec3 => [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]];

  // ---- grupos de graus de liberdade (para numerar com Cuthill–McKee) ----
  type Group = { size: number; first: number };
  const groups: Group[] = [];
  const edges: Set<number>[] = [];
  const newGroup = (size: number) => (groups.push({ size, first: -1 }), edges.push(new Set()), groups.length - 1);
  const link = (gs: number[]) => {
    const u = gs.filter((g) => g >= 0);
    for (const a of u) for (const b of u) if (a !== b) edges[a].add(b);
  };
  const tableAxis = opts.tableAxis ? norm(opts.tableAxis) : null;
  const axisComp = tableAxis ? tableAxis.map((v) => Math.abs(v)).indexOf(Math.max(...tableAxis.map(Math.abs))) : -1;
  const tableGroup = tableAxis ? newGroup(1) : -1;
  const nodeGroup = new Int32Array(nn).fill(-1);
  for (let i = 0; i < nn; i++) nodeGroup[i] = support[i] ? tableGroup : newGroup(3);

  // barras e tirantes
  const rigidAt = new Map<string, Set<string>>(); // nó → barras com ligação rígida naquele nó
  const mark = (node: string, member: string) => (rigidAt.get(node) ?? rigidAt.set(node, new Set()).get(node)!).add(member);
  for (const c of st.conditions) {
    if (c.kind === "rc" || c.kind === "cc") for (const m of c.members) mark(c.node, m);
    if (c.kind === "rcBase") mark(c.node, c.member);
    if (c.kind === "cc" && c.cross) for (const m of c.cross.members) mark(c.node, m);
  }
  type BarDraft = { member: string; code: string; a: number; b: number; ga: number; gb: number; stiff: boolean };
  const barDrafts: BarDraft[] = [];
  type TieDraft = { member: string; code: string; a: number; b: number; slack: number; rope: boolean };
  const tieDrafts: TieDraft[] = [];
  for (const e of st.elements) {
    const m = model.members[e.member];
    const a = index.get(e.a)!;
    const b = index.get(e.b)!;
    if (e.kind === "bar") {
      const ga = newGroup(3);
      const gb = newGroup(3);
      barDrafts.push({ member: e.member, code: m.code, a, b, ga, gb, stiff: !!m.stiff });
      link([nodeGroup[a], ga, nodeGroup[b], gb]);
    } else {
      const rope = cat.pieces[m.code]?.type === "rope";
      const span = cat.pieces[m.code]?.spanM;
      const M = cat.settings.modulo_mm as number;
      const nominal = !rope && span?.length ? Math.hypot(span[0], span[1] ?? 0) * M : e.L * M;
      tieDrafts.push({ member: e.member, code: m.code, a, b, slack: Math.max(0, nominal - e.L * M), rope });
      link([nodeGroup[a], nodeGroup[b]]);
    }
  }
  const barIndex = new Map(barDrafts.map((b, i) => [b.member, i]));
  const endGroup = (member: string, node: string) => {
    const i = barIndex.get(member);
    if (i === undefined) return -1;
    const d = barDrafts[i];
    return nodes[d.a] === node ? d.ga : nodes[d.b] === node ? d.gb : -1;
  };

  // ligações (molas de rotação)
  type SpringDraft = { conn: string; code: string; node: number; ga: number; gb: number; axes: Vec3[]; k: number; cap: number };
  const springDrafts: SpringDraft[] = [];
  const conns: FemConn[] = [];
  const outDir = (member: string, node: string): Vec3 => {
    const m = model.members[member];
    const o = m.a === node ? m.b : m.a;
    return norm(sub(X(index.get(o)!), X(index.get(node)!)));
  };
  for (const c of st.conditions) {
    if (c.kind === "rc") {
      const [m1, m2] = c.members;
      const g1 = endGroup(m1, c.node);
      const g2 = endGroup(m2, c.node);
      if (g1 < 0 || g2 < 0) continue;
      const d1 = outDir(m1, c.node);
      const d2 = outDir(m2, c.node);
      const n = norm(cross(d1, d2));
      const code = model.connectors[c.conn]?.code ?? "RC90";
      springDrafts.push({ conn: c.conn, code, node: index.get(c.node)!, ga: g1, gb: g2, axes: [n], k: P.kRc, cap: P.mRc });
      springDrafts.push({ conn: c.conn, code, node: index.get(c.node)!, ga: g1, gb: g2, axes: [d1, d2], k: P.kRcOut, cap: 0 });
      link([g1, g2]);
      conns.push({ id: c.conn, code, kind: "rc", node: index.get(c.node)!, members: [m1, m2] });
    } else if (c.kind === "rcBase") {
      const g = endGroup(c.member, c.node);
      if (g < 0) continue;
      const d = outDir(c.member, c.node);
      const cn = model.connectors[c.conn];
      const side = cn?.dirs[1];
      const code = cn?.code ?? "RC90";
      if (side) {
        const sN = norm(side);
        springDrafts.push({ conn: c.conn, code, node: index.get(c.node)!, ga: g, gb: -1, axes: [norm(cross(d, sN))], k: P.kRc, cap: P.mRc });
        springDrafts.push({ conn: c.conn, code, node: index.get(c.node)!, ga: g, gb: -1, axes: [sN], k: P.kRcOut, cap: 0 });
      } else springDrafts.push({ conn: c.conn, code, node: index.get(c.node)!, ga: g, gb: -1, axes: perp2(d), k: P.kRc, cap: P.mRc });
      conns.push({ id: c.conn, code, kind: "base", node: index.get(c.node)!, members: [c.member], side: side ? norm(side) : undefined });
    } else if (c.kind === "cc") {
      const [m1, m2] = c.members;
      const g1 = endGroup(m1, c.node);
      const g2 = endGroup(m2, c.node);
      if (g1 < 0 || g2 < 0) continue;
      const d = outDir(m1, c.node);
      const code = model.connectors[c.conn]?.code ?? "CC";
      springDrafts.push({ conn: c.conn, code, node: index.get(c.node)!, ga: g1, gb: g2, axes: perp2(d), k: P.kCc, cap: P.mCc });
      link([g1, g2]);
      const sd = model.connectors[c.conn]?.side;
      conns.push({ id: c.conn, code, kind: "cc", node: index.get(c.node)!, members: [m1, m2], side: sd ? norm(sd) : undefined });
      if (c.cross) {
        const [x1, x2] = c.cross.members;
        const h1 = endGroup(x1, c.node);
        const h2 = endGroup(x2, c.node);
        if (h1 >= 0 && h2 >= 0) {
          const n = norm(cross(outDir(x1, c.node), outDir(x2, c.node)));
          springDrafts.push({ conn: c.conn, code, node: index.get(c.node)!, ga: h1, gb: h2, axes: [n], k: P.kCc, cap: P.mCc });
          link([h1, h2]);
        }
      }
    }
  }

  // giro na esfera (M14): o ímã da ponta continua encostado na esfera (ou na GC) com ou sem ligação. No eixo que uma
  // RC ou CC trava, a rigidez dela (medida com o ímã junto) já conta tudo; nos outros, a ponta rola na esfera como a
  // de uma mola sem ligação (3.2.4: antes, uma RC deixava a ponta mais solta fora do plano dela do que sem RC).
  type FricDraft = { node: number; bar: number; ga: number; gn: number; axes: Vec3[] };
  const fricDrafts: FricDraft[] = [];
  if (P.kFric > 0) {
    const free = new Map<number, { bar: number; g: number; axes: Vec3[] }[]>();
    const held = new Map<number, Vec3[]>();
    for (const s of springDrafts) if (s.cap) for (const g of [s.ga, s.gb]) if (g >= 0) held.set(g, [...(held.get(g) ?? []), ...s.axes]);
    barDrafts.forEach((d, bi) => {
      for (const [node, g] of [[d.a, d.ga], [d.b, d.gb]] as const) {
        const dir = norm(sub(X(d.b), X(d.a)));
        const hs = held.get(g) ?? [];
        let axes: Vec3[] = perp2(dir);
        if (hs.length) {
          // sobra o eixo perpendicular à mola e ao que está travado; dois eixos travados diferentes = nenhum
          const h = hs[0];
          axes = hs.some((x) => Math.hypot(...cross(h, x)) > 0.05) ? [] : [norm(cross(dir, h))];
        }
        if (!axes.length) continue;
        (free.get(node) ?? free.set(node, []).get(node)!).push({ bar: bi, g, axes });
      }
    });
    for (const [node, ends] of free) {
      if (support[node]) {
        for (const e of ends) fricDrafts.push({ node, bar: e.bar, ga: e.g, gn: -1, axes: e.axes });
      } else if (ends.length >= 2 && model.nodes[nodes[node]].kind === "sphere") {
        const gn = newGroup(3);
        for (const e of ends) fricDrafts.push({ node, bar: e.bar, ga: e.g, gn, axes: e.axes });
        link([gn, ...ends.map((e) => e.g)]);
      }
    }
  }

  // placas
  type PlateDraft = { id: string; g: number; corners: number[]; center: Vec3 };
  const plateDrafts: PlateDraft[] = [];
  for (const c of st.conditions) {
    if (c.kind !== "plate") continue;
    const corners = c.corners.map((id) => index.get(id)!);
    const center: Vec3 = [0, 0, 0];
    for (const i of corners) for (let k = 0; k < 3; k++) center[k] += pos[3 * i + k] / corners.length;
    const g = newGroup(6);
    plateDrafts.push({ id: c.plate, g, corners, center });
    link([g, ...corners.map((i) => nodeGroup[i])]);
  }

  // ---- numeração ----
  const order = rcm(edges.map((s) => [...s]));
  let n = 0;
  for (const g of order) {
    groups[g].first = n;
    n += groups[g].size;
  }
  const gd = (g: number, k: number) => (g < 0 ? -1 : groups[g].first + k);
  const nd = new Int32Array(3 * nn).fill(-1);
  const tableDof = tableGroup >= 0 ? groups[tableGroup].first : -1;
  for (let i = 0; i < nn; i++)
    for (let k = 0; k < 3; k++) nd[3 * i + k] = support[i] ? (k === axisComp ? tableDof : -1) : gd(nodeGroup[i], k);
  const tri = (g: number) => Int32Array.from([gd(g, 0), gd(g, 1), gd(g, 2)]);

  // ---- elementos ----
  const bars: FemBar[] = barDrafts.map((d) => {
    const pa = X(d.a);
    const pb = X(d.b);
    const v = sub(pb, pa);
    const L = Math.hypot(v[0], v[1], v[2]);
    const dir = norm(v);
    const rigidA = rigidAt.get(nodes[d.a])?.has(d.member) ?? false;
    const rigidB = rigidAt.get(nodes[d.b])?.has(d.member) ?? false;
    let oa = P.ballR + (rigidA ? Math.max(P.terminal, P.rcRigid) : P.terminal);
    let ob = P.ballR + (rigidB ? Math.max(P.terminal, P.rcRigid) : P.terminal);
    // barra curta: o trecho flexível fica com pelo menos um quarto do comprimento
    if (L - oa - ob < 0.25 * L) {
      const s = (0.75 * L) / (oa + ob);
      oa *= s;
      ob *= s;
    }
    const Lf = L - oa - ob;
    const EI = P.EI * (d.stiff ? P.stiffFactor : 1);
    const k = localStiffness(P.EA, EI, EI, Lf);
    const R = frameOf(dir);
    const A = offsetMap(R, [dir[0] * oa, dir[1] * oa, dir[2] * oa], [-dir[0] * ob, -dir[1] * ob, -dir[2] * ob]);
    const K = congruent(k, A);
    const dofs = new Int32Array(12);
    for (let j = 0; j < 3; j++) {
      dofs[j] = nd[3 * d.a + j];
      dofs[3 + j] = gd(d.ga, j);
      dofs[6 + j] = nd[3 * d.b + j];
      dofs[9 + j] = gd(d.gb, j);
    }
    const Kax = congruent(localStiffness(P.EA, 0, 0, Lf), A);
    return { member: d.member, code: d.code, a: d.a, b: d.b, dofs, K, A, k, R, d: dir, L, Lf, oa, ob, EI, Pcr: 0, Kax };
  });
  const ties: FemTie[] = tieDrafts.map((t) => {
    const pa = X(t.a);
    const pb = X(t.b);
    const v = sub(pb, pa);
    const L = Math.hypot(v[0], v[1], v[2]);
    const dofs = new Int32Array(6);
    for (let j = 0; j < 3; j++) (dofs[j] = nd[3 * t.a + j]), (dofs[3 + j] = nd[3 * t.b + j]);
    const k = t.rope ? P.EArope / Math.max(L, 1) : P.kDiag;
    const gap = (t.rope ? 0 : P.gapDiag) + t.slack;
    const cap = t.rope ? P.capRope : P.capDiag;
    return { member: t.member, code: t.code, a: t.a, b: t.b, dofs, d: norm(v), k, gap, cap, rope: t.rope };
  });
  const springs: FemSpring[] = springDrafts.map((s) => ({ conn: s.conn, code: s.code, node: s.node, da: tri(s.ga), db: s.gb >= 0 ? tri(s.gb) : null, axes: s.axes, k: s.k, cap: s.cap }));
  const fric: FemFric[] = fricDrafts.map((f) => ({ node: f.node, bar: f.bar, da: tri(f.ga), db: f.gn >= 0 ? tri(f.gn) : null, axes: f.axes, k: P.kFric }));
  const plates: FemPlate[] = plateDrafts.map((p) => ({ id: p.id, dofs: Int32Array.from([0, 1, 2, 3, 4, 5].map((k) => gd(p.g, k))), center: p.center, corners: p.corners }));
  const legs: FemLeg[] = [];
  plates.forEach((p, pi) => {
    for (const c of p.corners) {
      const r = sub(X(c), p.center);
      legs.push({ plate: pi, node: c, nd: Int32Array.from([nd[3 * c], nd[3 * c + 1], nd[3 * c + 2]]), md: p.dofs, r, inward: norm([-r[0], -r[1], -r[2]]), kn: P.kPlateN, ks: P.kPlateS });
    }
  });

  // ---- perfil e rigidez ----
  const first = Int32Array.from({ length: n }, (_, j) => j);
  const touch = (ds: ArrayLike<number>) => {
    let m = Infinity;
    for (let i = 0; i < ds.length; i++) if (ds[i] >= 0) m = Math.min(m, ds[i]);
    for (let i = 0; i < ds.length; i++) if (ds[i] >= 0 && m < first[ds[i]]) first[ds[i]] = m;
  };
  for (const b of bars) touch(b.dofs);
  for (const t of ties) touch(t.dofs);
  for (const s of springs) touch(s.db ? [...s.da, ...s.db] : s.da);
  for (const f of fric) touch(f.db ? [...f.da, ...f.db] : f.da);
  for (const l of legs) touch([...l.nd, ...l.md]);
  const K = new Skyline(first);
  const addBlock = (ds: ArrayLike<number>, M: ArrayLike<number>, m: number) => {
    for (let i = 0; i < m; i++) {
      const di = ds[i];
      if (di < 0) continue;
      for (let j = i; j < m; j++) {
        const dj = ds[j];
        if (dj < 0) continue;
        const v = M[i * m + j];
        if (v === 0) continue;
        if (di === dj) K.add(di, dj, i === j ? v : 2 * v);
        else K.add(di, dj, v);
      }
    }
  };
  for (const b of bars) addBlock(b.dofs, b.K, 12);
  for (const f of fric) addBlock([...f.da, ...(f.db ?? [-1, -1, -1])], rotSpring(f.k, f.axes), 6);
  for (const s of springs) {
    for (const a of s.axes) {
      const ka = new Float64Array(36);
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 3; j++) {
          const v = s.k * a[i] * a[j];
          ka[i * 6 + j] = v;
          ka[(i + 3) * 6 + j + 3] = v;
          ka[i * 6 + j + 3] = -v;
          ka[(i + 3) * 6 + j] = -v;
        }
      addBlock([...s.da, ...(s.db ?? [-1, -1, -1])], ka, 6);
    }
  }
  for (const l of legs) {
    // e = u_nó − u_c + r × θ_c  →  G = [I, −I, [r]×]
    const r = l.r;
    const G = [
      [1, 0, 0, -1, 0, 0, 0, -r[2], r[1]],
      [0, 1, 0, 0, -1, 0, r[2], 0, -r[0]],
      [0, 0, 1, 0, 0, -1, -r[1], r[0], 0],
    ];
    // contato: k_lado·I + (k_normal − k_lado)·n·nᵀ, n = direção do ímã
    const n = l.inward;
    const C = [0, 1, 2].map((a) => [0, 1, 2].map((b) => (a === b ? l.ks : 0) + (l.kn - l.ks) * n[a] * n[b]));
    const kl = new Float64Array(81);
    for (let i = 0; i < 9; i++)
      for (let j = 0; j < 9; j++) {
        let v = 0;
        for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) v += G[a][i] * C[a][b] * G[b][j];
        kl[i * 9 + j] = v;
      }
    addBlock([...l.nd, ...l.md], kl, 9);
  }
  // regularização: translações e rotações
  for (let i = 0; i < nn; i++) for (let k = 0; k < 3; k++) if (nd[3 * i + k] >= 0 && nd[3 * i + k] !== tableDof) K.add(nd[3 * i + k], nd[3 * i + k], REG_T);
  for (const b of bars) for (const k of [3, 4, 5, 9, 10, 11]) K.add(b.dofs[k], b.dofs[k], REG_R);
  for (const f of fric) if (f.db) for (const d of f.db) K.add(d, d, REG_R / 3);
  for (const p of plates) for (let k = 0; k < 6; k++) K.add(p.dofs[k], p.dofs[k], k < 3 ? REG_T : REG_R);
  // modo 2D (T6): o cálculo é do pórtico plano. Os graus para fora do plano (z, e os giros em x e y) ficam presos por
  // uma rigidez enorme; numa estrutura toda no plano eles não se misturam com os outros, então nada muda no plano.
  if (model.flat !== undefined) {
    const hold = (d: number, k: number) => d >= 0 && d !== tableDof && K.add(d, d, k);
    for (let i = 0; i < nn; i++) hold(nd[3 * i + 2], FLAT_T);
    for (const b of bars) for (const k of [3, 4, 9, 10]) hold(b.dofs[k], FLAT_R);
    for (const f of new Set(fric.flatMap((f) => (f.db ? [f.db[0], f.db[1]] : [])))) hold(f, FLAT_R);
    for (const p of plates) (hold(p.dofs[2], FLAT_T), hold(p.dofs[3], FLAT_R), hold(p.dofs[4], FLAT_R));
  }
  // mesa: a mola do tampo
  if (tableDof >= 0) K.add(tableDof, tableDof, P.tableK / 1000);

  // ---- massa ----
  const lm = lumpedMasses(cat, model);
  const massG = Float64Array.from(nodes, (id) => lm.node[id] ?? 0);
  const M = new Float64Array(n);
  for (let i = 0; i < nn; i++)
    for (let k = 0; k < 3; k++) {
      const d = nd[3 * i + k];
      if (d >= 0 && d !== tableDof) M[d] += massG[i] * 1e-6;
    }
  if (tableDof >= 0) {
    let m = P.tableMass;
    for (let i = 0; i < nn; i++) if (support[i]) m += massG[i];
    M[tableDof] = m * 1e-6;
  }

  const fem: Fem = {
    cat, model, P, n, nodes, index, pos, nd, support, massG,
    bars, barOf: new Map(bars.map((b, i) => [b.member, i])), ties, springs, fric, conns, legs, plates,
    tableDof, tableAxis, K, M, size,
  };
  bars.forEach((b, i) => (b.Pcr = criticalOf(fem, i)));
  return fem;
}

/** Mola de rotação k nos eixos dados, entre as rotações a (3) e b (3): bloco 6×6. */
export function rotSpring(k: number, axes: Vec3[]): Float64Array {
  const ka = new Float64Array(36);
  for (const a of axes)
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++) {
        const v = k * a[i] * a[j];
        ka[i * 6 + j] += v;
        ka[(i + 3) * 6 + j + 3] += v;
        ka[i * 6 + j + 3] -= v;
        ka[(i + 3) * 6 + j] -= v;
      }
  return ka;
}

/** Deslocamento (mm) de um nó na solução u. */
export function nodeDisp(fem: Fem, u: Float64Array, i: number): Vec3 {
  const o: Vec3 = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    const d = fem.nd[3 * i + k];
    o[k] = d >= 0 ? u[d] : 0;
  }
  return o;
}
export { cross, dot, norm, sub };
