// Massas e forças nos nós (2.0.0-beta.27, plano §10.8). É o que o cálculo da 3.1 (estática) e da 3.4 (dinâmica) vai
// receber: massa concentrada em cada nó (matriz de massa concentrada) e o vetor de forças de cada caso de carga.
// Mesmas convenções de `setup.ts`: mm no mundo da cena, newtons, y para cima.
import type { Catalog } from "../catalog";
import { structureMass } from "../inventory";
import { isRopeCode } from "../rope";
import { nodeCode, type Model, type Vec3 } from "../model";
import { dirVector, gfToN, isDist, worldOf, type AxisDir, type Load, type SimSetup } from "./setup";

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export interface Masses {
  /** massa concentrada em cada nó (g); nas GC fica a parte que vai direto para a chapa */
  node: Record<string, number>;
  /** total (g): o mesmo de `structureMass` (resumo e capa) */
  total: number;
  /** o que pesa sobre a estrutura (g): o total menos o que fica nas GC */
  carried: number;
}

/**
 * Massa concentrada nos nós: esfera e ligação no próprio nó; mola, diagonal e cabo meio a meio nas pontas; placa
 * dividida pelos cantos. As peças pequenas do Kit 3 (CABLE C, clips, anéis, enrijecedores) entram pela diferença
 * para `structureMass`, divididas pelos nós de cabo e das molas enrijecidas: o total bate sempre com o do resumo.
 */
export function lumpedMasses(cat: Catalog, model: Model): Masses {
  const node: Record<string, number> = {};
  const add = (id: string, g: number) => (node[id] = (node[id] ?? 0) + g);
  const w = (code: string) => cat.pieces[code]?.weightG ?? 0;
  for (const n of Object.values(model.nodes)) {
    node[n.id] = 0;
    if (n.kind !== "clip" && n.kind !== "ring") add(n.id, w(nodeCode(n)));
  }
  const kit3 = new Set<string>();
  const gPerM = w("CABLE");
  for (const m of Object.values(model.members)) {
    const a = model.nodes[m.a];
    const b = model.nodes[m.b];
    if (!a || !b) continue;
    let g = w(m.code);
    if (isRopeCode(cat, m.code)) {
      g = (len(sub(worldOf(cat, a.pos), worldOf(cat, b.pos))) / 1000) * gPerM;
      kit3.add(m.a).add(m.b);
    }
    if (m.stiff) kit3.add(m.a).add(m.b);
    add(m.a, g / 2);
    add(m.b, g / 2);
  }
  for (const p of Object.values(model.plates)) for (const c of p.corners) add(c, w(p.code) / p.corners.length);
  for (const c of Object.values(model.connectors)) add(c.node, w(c.code));
  for (const n of Object.values(model.nodes)) if (n.kind === "clip" || n.kind === "ring") kit3.add(n.id);

  const total = structureMass(model, cat).g;
  const sum = Object.values(node).reduce((s, x) => s + x, 0);
  const rest = total - sum;
  const spread = [...kit3].filter((id) => model.nodes[id]);
  const targets = spread.length ? spread : Object.keys(node).filter((id) => model.nodes[id].kind !== "support");
  if (Math.abs(rest) > 1e-9 && targets.length) for (const id of targets) add(id, rest / targets.length);
  let ground = 0;
  for (const n of Object.values(model.nodes)) if (n.kind === "support") ground += node[n.id] ?? 0;
  return { node, total, carried: total - ground };
}

export interface NodalForces {
  /** força em cada nó (N, mundo) */
  f: Record<string, Vec3>;
  /** soma de todas (N) */
  total: Vec3;
}

function addF(out: NodalForces, id: string, v: Vec3) {
  const f = out.f[id] ?? (out.f[id] = [0, 0, 0]);
  f[0] += v[0];
  f[1] += v[1];
  f[2] += v[2];
  out.total[0] += v[0];
  out.total[1] += v[1];
  out.total[2] += v[2];
}

/** Peso próprio: cada nó puxado para baixo pela massa dele (as GC também: é a parte que vai direto para a chapa). */
export function selfWeightForces(cat: Catalog, model: Model, masses = lumpedMasses(cat, model)): NodalForces {
  const out: NodalForces = { f: {}, total: [0, 0, 0] };
  for (const [id, g] of Object.entries(masses.node)) if (g > 0) addF(out, id, [0, -gfToN(g), 0]);
  return out;
}

/**
 * Cargas do usuário, passadas para os nós. A força num ponto da barra vai para as pontas pela regra da alavanca
 * (estaticamente equivalente: é a reação de uma barra biapoiada). O cálculo da 3.1 usa a força no próprio ponto
 * (forças de engastamento perfeito da viga); a soma e o momento em relação a qualquer ponto não mudam.
 * A carga distribuída também: na barra, a parte de cada ponta; na placa (corpo rígido preso pelos ímãs dos cantos),
 * a parte de cada canto que dá a mesma resultante, no mesmo ponto.
 */
export function loadForces(cat: Catalog, model: Model, loads: Load[]): NodalForces {
  const out: NodalForces = { f: {}, total: [0, 0, 0] };
  for (const l of loads) {
    if (l.kind === "linha") {
      const m = model.members[l.member];
      const L = memberCm(cat, model, l.member);
      if (!m || !(L > 0)) continue;
      const v = dirVector(l.dir);
      addF(out, m.a, scale(v, gfToN((L * (2 * l.q0 + l.q1)) / 6)));
      addF(out, m.b, scale(v, gfToN((L * (l.q0 + 2 * l.q1)) / 6)));
      continue;
    }
    if (l.kind === "placa") {
      const p = plateLoad(cat, model, l.plate, l.q0, l.q1, l.from);
      if (!p || !(p.g > 0)) continue;
      const v = dirVector(l.dir);
      cornerShares(model.plates[l.plate].corners.map((c) => worldOf(cat, model.nodes[c].pos)), p.at).forEach((w, i) => addF(out, model.plates[l.plate].corners[i], scale(v, gfToN(p.g) * w)));
      continue;
    }
    if (!(l.g > 0)) continue;
    const F = gfToN(l.g);
    if (l.kind === "no") {
      if (model.nodes[l.node]) addF(out, l.node, scale(dirVector(l.dir), F));
    } else {
      const m = model.members[l.member];
      if (!m) continue;
      const t = Math.min(1, Math.max(0, l.t));
      const v = dirVector(l.dir);
      addF(out, m.a, scale(v, F * (1 - t)));
      addF(out, m.b, scale(v, F * t));
    }
  }
  return out;
}

/** Comprimento de uma barra (cm), de centro a centro das esferas: é o vão da carga distribuída. */
export function memberCm(cat: Catalog, model: Model, member: string): number {
  const m = model.members[member];
  const a = m && model.nodes[m.a];
  const b = m && model.nodes[m.b];
  return a && b ? len(sub(worldOf(cat, b.pos), worldOf(cat, a.pos))) / 10 : 0;
}

/** Total de uma carga (gramas-força): o valor dela ou, na distribuída, a soma ao longo da peça. */
export function loadTotal(cat: Catalog, model: Model, l: Load): number {
  if (!isDist(l)) return l.g;
  if (l.kind === "linha") return (memberCm(cat, model, l.member) * (l.q0 + l.q1)) / 2;
  return plateLoad(cat, model, l.plate, l.q0, l.q1, l.from)?.g ?? 0;
}

/**
 * Carga distribuída numa placa (g/cm²): `q0` ao longo do lado `from`, `q1` no canto (ou lado) mais longe, em linha reta.
 * Devolve o total (g), o ponto da resultante (mm, mundo) e o valor em cada canto da peça. A placa encosta nas esferas
 * pela borda: os cantos são os da peça (o contorno dos centros encolhido até dar a área dela, a de `plateArea`).
 */
export function plateLoad(cat: Catalog, model: Model, plate: string, q0: number, q1: number, from = 0): { g: number; at: Vec3; pts: { p: Vec3; q: number }[]; normal: Vec3 } | null {
  const pl = model.plates[plate];
  const A = plateArea(cat, model, plate);
  if (!pl || !A || !(A.area > 0)) return null;
  const c = pl.corners.map((id) => worldOf(cat, model.nodes[id].pos));
  const n = c.length;
  const tri = (a: Vec3, b: Vec3, d: Vec3) => len(cross(sub(b, a), sub(d, a))) / 2;
  let full = 0;
  for (let i = 1; i + 1 < n; i++) full += tri(c[0], c[i], c[i + 1]);
  const k = Math.sqrt(A.area / full);
  const P = c.map((x): Vec3 => [0, 1, 2].map((j) => A.center[j] + (x[j] - A.center[j]) * k) as Vec3);
  // distância de cada canto ao lado onde a carga começa, no plano da placa
  const i0 = ((from % n) + n) % n;
  const edge = sub(P[(i0 + 1) % n], P[i0]);
  const inward = cross(A.normal, edge);
  const s = P.map((p) => Math.abs(sub(p, P[i0]).reduce((t, v, j) => t + v * inward[j], 0)));
  const far = Math.max(...s);
  const q = s.map((v) => q0 + ((q1 - q0) * v) / far);
  // soma e momento exatos de um campo linear em cada triângulo
  let g = 0;
  const m: Vec3 = [0, 0, 0];
  for (let i = 1; i + 1 < n; i++) {
    const T = [0, i, i + 1];
    const a = tri(P[0], P[i], P[i + 1]) / 100; // cm²
    const sq = q[0] + q[i] + q[i + 1];
    g += (a * sq) / 3;
    for (let j = 0; j < 3; j++) m[j] += (a / 12) * (sq * (P[0][j] + P[i][j] + P[i + 1][j]) + T.reduce((t, e) => t + q[e] * P[e][j], 0));
  }
  return { g, at: g > 0 ? scale(m, 1 / g) : A.center, pts: P.map((p, i) => ({ p, q: q[i] })), normal: A.normal };
}

/** Quanto de uma força no ponto `at` vai para cada canto (soma 1 e mesma resultante; no centro, partes iguais). */
function cornerShares(P: Vec3[], at: Vec3): number[] {
  const n = P.length;
  const c = [0, 1, 2].map((j) => P.reduce((t, p) => t + p[j], 0) / n) as Vec3;
  const e1 = scale(sub(P[1], P[0]), 1 / len(sub(P[1], P[0])));
  let nn = cross(e1, sub(P[2], P[0]));
  nn = scale(nn, 1 / len(nn));
  const e2 = cross(nn, e1);
  const d = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const xy = P.map((p) => [d(sub(p, c), e1), d(sub(p, c), e2)]);
  const [x, y] = [d(sub(at, c), e1), d(sub(at, c), e2)];
  let [xx, yy, xz] = [0, 0, 0];
  for (const [u, v] of xy) (xx += u * u), (yy += v * v), (xz += u * v);
  const det = xx * yy - xz * xz;
  const [ka, kb] = [(yy * x - xz * y) / det, (xx * y - xz * x) / det];
  return xy.map(([u, v]) => 1 / n + ka * u + kb * v);
}

/**
 * Direção de saída de uma carga distribuída nova: para baixo; numa barra em pé, para o lado (+X); numa parede, contra a
 * face dela (como a pressão da água ou da terra).
 */
export function defaultDistDir(cat: Catalog, model: Model, kind: "linha" | "placa", id: string): AxisDir {
  if (kind === "linha") {
    const m = model.members[id];
    const v = sub(model.nodes[m.b].pos, model.nodes[m.a].pos);
    return Math.abs(v[1]) > 0.9 * len(v) ? "+X" : "-Z";
  }
  const n = plateArea(cat, model, id)?.normal ?? [0, 1, 0];
  if (Math.abs(n[1]) > 0.5 || model.flat !== undefined) return "-Z";
  return Math.abs(n[0]) >= Math.abs(n[2]) ? "+X" : "+Y";
}

/** Ponto de uma barra (mm, mundo) na posição `t`. */
export function memberPoint(cat: Catalog, model: Model, member: string, t: number): Vec3 | null {
  const m = model.members[member];
  const a = m && model.nodes[m.a];
  const b = m && model.nodes[m.b];
  if (!a || !b) return null;
  const pa = worldOf(cat, a.pos);
  const pb = worldOf(cat, b.pos);
  return [pa[0] + (pb[0] - pa[0]) * t, pa[1] + (pb[1] - pa[1]) * t, pa[2] + (pb[2] - pa[2]) * t];
}

/** Área de uma placa (mm²) e normal unitária (Newell: vale para qualquer número de cantos). */
export function plateArea(cat: Catalog, model: Model, plate: string): { area: number; normal: Vec3; center: Vec3 } | null {
  const p = model.plates[plate];
  if (!p) return null;
  const pts = p.corners.map((c) => model.nodes[c]).filter(Boolean).map((n) => worldOf(cat, n.pos));
  if (pts.length < 3) return null;
  let n: Vec3 = [0, 0, 0];
  const c: Vec3 = [0, 0, 0];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const x = cross(a, b);
    n = [n[0] + x[0], n[1] + x[1], n[2] + x[2]];
    c[0] += a[0] / pts.length;
    c[1] += a[1] / pts.length;
    c[2] += a[2] / pts.length;
  }
  const L = len(n);
  // a placa encosta nas esferas pela borda: a área útil é a da peça (cada lado menos o desconto), não a dos centros
  const d = (cat.settings.placa_desconto_mm as number) ?? 0;
  const per = pts.reduce((s, a, i) => s + len(sub(pts[(i + 1) % pts.length], a)), 0);
  const area = Math.max(0, L / 2 - (per * d) / 2);
  return { area, normal: L > 0 ? scale(n, 1 / L) : [0, 1, 0], center: c };
}

export interface WindResult extends NodalForces {
  /**
   * O vento em cada peça, na direção dele (equipe 21/12: o vento vai nas molas e nas placas, não só nos nós): na mola,
   * a força total, espalhada por igual ao longo dela (o cálculo a usa como carga distribuída, que curva a mola); na
   * placa, a resultante da pressão, no centro dela; na esfera, no centro.
   */
  parts: { spheres: { node: string; f: Vec3 }[]; bars: { member: string; f: Vec3 }[]; plates: { plate: string; f: Vec3; at: Vec3 }[] };
  /** pressão dinâmica q = ½·ρ·v² (Pa) */
  q: number;
  /** área exposta, projetada na direção do vento (mm²), sem descontar o que fica atrás (a favor da segurança) */
  area: number;
  /** direção do vento (unitária, horizontal, mundo) */
  dir: Vec3;
}

/** Direção do vento no mundo: 0° = +X da tela, 90° = +Y da tela (z do mundo). */
export function windDir(azimuthDeg: number): Vec3 {
  const a = (azimuthDeg * Math.PI) / 180;
  return [Math.cos(a), 0, Math.sin(a)];
}

/**
 * Vento uniforme (o ventilador do ensaio: sem perfil de altura). Arrasto em cada peça, na direção do vento:
 * F = Cd·q·A, com A a área projetada perpendicular ao vento. Mola e cabo: cilindro (A = d·L·sen φ, φ entre a barra e
 * o vento; só a componente perpendicular sopra). Esfera: π·r². Placa: área·|cos| entre a normal e o vento (o
 * arrasto da placa inclinada fica na direção do vento; a sustentação é desprezada). As peças de trás não ficam na
 * sombra das da frente: conta a favor da segurança. Mola e esfera vão para os nós como no peso próprio.
 */
export function windForces(cat: Catalog, model: Model, azimuthDeg: number, speed: number): WindResult {
  const s = cat.settings;
  const rho = (s.vento_densidade_ar_kg_m3 as number) ?? 1.1;
  const cdBar = (s.vento_cd_barra as number) ?? 1.2;
  const cdBall = (s.vento_cd_esfera as number) ?? 0.5;
  const cdPlate = (s.vento_cd_placa as number) ?? 1.2;
  const q = 0.5 * rho * speed * speed;
  const dir = windDir(azimuthDeg);
  const out: WindResult = { f: {}, total: [0, 0, 0], q, area: 0, dir, parts: { spheres: [], bars: [], plates: [] } };
  const push = (id: string, cd: number, areaMm2: number) => {
    if (!(areaMm2 > 0)) return;
    out.area += areaMm2;
    addF(out, id, scale(dir, cd * q * areaMm2 * 1e-6));
  };
  const force = (cd: number, areaMm2: number) => scale(dir, cd * q * areaMm2 * 1e-6);
  const ball = (s.esfera_diametro_mm as number) ?? 15;
  for (const n of Object.values(model.nodes))
    if (n.kind === "sphere") {
      const A = (Math.PI * ball * ball) / 4;
      push(n.id, cdBall, A);
      out.parts.spheres.push({ node: n.id, f: force(cdBall, A) });
    }
  for (const m of Object.values(model.members)) {
    const a = model.nodes[m.a];
    const b = model.nodes[m.b];
    if (!a || !b) continue;
    const v = sub(worldOf(cat, b.pos), worldOf(cat, a.pos));
    const L = len(v);
    if (L < 1e-9) continue;
    const type = cat.pieces[m.code]?.type;
    const d = m.stiff ? ((s.enrijecedor_diametro_mm as number) ?? 9)
      : type === "cable" ? ((s.cabo_diametro_mm as number) ?? 1)
        : type === "rope" ? ((s.cabo_bolinha_mm as number) ?? 2.4)
          : ((s.barra_diametro_mm as number) ?? 6);
    // só o trecho entre as esferas (as esferas já contam sozinhas)
    const free = Math.max(0, L - (a.kind === "sphere" ? ball / 2 : 0) - (b.kind === "sphere" ? ball / 2 : 0));
    const sinPhi = len(cross(scale(v, 1 / L), dir));
    const A = d * free * sinPhi;
    push(m.a, cdBar, A / 2);
    push(m.b, cdBar, A / 2);
    if (A > 0) out.parts.bars.push({ member: m.id, f: force(cdBar, A) });
  }
  for (const p of Object.values(model.plates)) {
    const g = plateArea(cat, model, p.id);
    if (!g) continue;
    const cos = Math.abs(g.normal[0] * dir[0] + g.normal[1] * dir[1] + g.normal[2] * dir[2]);
    for (const c of p.corners) push(c, cdPlate, (g.area * cos) / p.corners.length);
    if (g.area * cos > 0) out.parts.plates.push({ plate: p.id, f: force(cdPlate, g.area * cos), at: g.center });
  }
  return out;
}

/** Todas as forças estáticas ligadas (peso próprio, cargas do usuário e, se pedido, vento). */
export function staticForces(cat: Catalog, model: Model, setup: SimSetup, withWind: boolean): NodalForces {
  const out: NodalForces = { f: {}, total: [0, 0, 0] };
  const parts: NodalForces[] = [loadForces(cat, model, setup.loads)];
  if (setup.selfWeight) parts.push(selfWeightForces(cat, model));
  if (withWind && setup.wind.speed > 0) parts.push(windForces(cat, model, setup.wind.azimuth, setup.wind.speed));
  for (const p of parts) for (const [id, v] of Object.entries(p.f)) addF(out, id, v);
  return out;
}
