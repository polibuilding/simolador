// Cargas, solução estática, esforços e conferências de rompimento (3.1, plano §10.8; regras M10–M12).
import { buckling } from "./buckling";
import type { Vec3 } from "../model";
import { G, dirVector, gfToN, type Load, type SimSetup } from "../sim/setup";
import { windForces } from "../sim/forces";
import { fixedFixedDeflection, mat12Tvec, mat12vec, pointLoadLocal, uniformLoadLocal, type MemberLoad } from "./beam";
import { cross, dot, nodeDisp, type Fem } from "./build";
import type { Skyline } from "./skyline";

/* ---------- cargas ---------- */

export interface Loads {
  /** vetor de forças nos graus de liberdade */
  F: Float64Array;
  /** forças aplicadas direto em cada nó (N, mundo; não as de dentro das barras): entram nas reações das GC */
  node: Float64Array;
  /** cargas dentro de cada barra (locais, no trecho flexível) e as nodais equivalentes delas (graus "do nó") */
  bar: { loads: MemberLoad[]; feq: Float64Array }[];
}

export interface LoadCase {
  selfWeight: boolean;
  loads: Load[];
  /** vento (só no ensaio do vento) */
  wind?: { azimuth: number; speed: number } | null;
  /** fator nas cargas do usuário (o peso próprio fica): para "até romper" */
  factor?: number;
  /** fator só numa carga (id): "até romper" de uma carga */
  only?: { id: string; g: number };
}

export function caseOf(setup: SimSetup, withWind: boolean): LoadCase {
  return { selfWeight: setup.selfWeight, loads: setup.loads, wind: withWind ? setup.wind : null };
}

/** Monta o vetor de cargas de um caso. */
export function assembleLoads(fem: Fem, lc: LoadCase): Loads {
  const F = new Float64Array(fem.n);
  const node = new Float64Array(fem.pos.length);
  const bar = fem.bars.map(() => ({ loads: [] as MemberLoad[], feq: new Float64Array(12) }));
  const atNode = (i: number, f: Vec3) => {
    for (let k = 0; k < 3; k++) {
      node[3 * i + k] += f[k];
      const d = fem.nd[3 * i + k];
      if (d >= 0) F[d] += f[k];
    }
  };
  // força numa barra: dentro do trecho flexível (cargas consistentes) ou num braço rígido (força e momento no nó)
  const onBar = (bi: number, f: Vec3, s: number | null) => {
    const b = fem.bars[bi];
    const R = b.R;
    const loc: Vec3 = [dot([R[0], R[1], R[2]], f), dot([R[3], R[4], R[5]], f), dot([R[6], R[7], R[8]], f)];
    let fl: Float64Array;
    if (s === null) {
      const q: Vec3 = [loc[0] / b.Lf, loc[1] / b.Lf, loc[2] / b.Lf];
      bar[bi].loads.push({ kind: "udl", q });
      fl = uniformLoadLocal(q, b.Lf);
    } else if (s <= b.oa || s >= b.L - b.ob) {
      // no braço rígido: vai para o nó e para a rotação da ponta
      const end = s <= b.oa ? 0 : 1;
      const i = end ? b.b : b.a;
      const r: Vec3 = end ? [-b.d[0] * (b.L - s), -b.d[1] * (b.L - s), -b.d[2] * (b.L - s)] : [b.d[0] * s, b.d[1] * s, b.d[2] * s];
      atNode(i, f);
      const m = cross(r, f);
      for (let k = 0; k < 3; k++) {
        const d = b.dofs[end ? 9 + k : 3 + k];
        if (d >= 0) F[d] += m[k];
      }
      return;
    } else {
      bar[bi].loads.push({ kind: "point", x: s - b.oa, p: loc });
      fl = pointLoadLocal(loc, s - b.oa, b.Lf);
    }
    const fn = mat12Tvec(b.A, fl);
    for (let k = 0; k < 12; k++) {
      bar[bi].feq[k] += fn[k];
      const d = b.dofs[k];
      if (d >= 0) F[d] += fn[k];
    }
  };
  const plateAt = (pi: number, f: Vec3) => {
    const p = fem.plates[pi];
    for (let k = 0; k < 3; k++) if (p.dofs[k] >= 0) F[p.dofs[k]] += f[k];
  };
  // peso próprio: g → kg × 9,81 m/s² = N, em cada nó
  if (lc.selfWeight) for (let i = 0; i < fem.nodes.length; i++) atNode(i, [0, -(fem.massG[i] / 1000) * G, 0]);
  const fac = lc.factor ?? 1;
  for (const l of lc.loads) {
    const g = (lc.only && lc.only.id === l.id ? lc.only.g : l.g) * (lc.only ? 1 : fac);
    if (!(g > 0)) continue;
    const Fv = gfToN(g);
    if (l.kind === "no") {
      const i = fem.index.get(l.node);
      if (i === undefined) continue;
      const v = dirVector(l.dir);
      atNode(i, [v[0] * Fv, v[1] * Fv, v[2] * Fv]);
    } else if (l.kind === "barra") {
      const bi = fem.barOf.get(l.member);
      if (bi === undefined) continue;
      const v = dirVector(l.dir);
      onBar(bi, [v[0] * Fv, v[1] * Fv, v[2] * Fv], fem.bars[bi].L * l.t);
    } else {
      const pi = fem.plates.findIndex((p) => p.id === l.plate);
      if (pi >= 0) plateAt(pi, [0, -Fv, 0]);
    }
  }
  if (lc.wind && lc.wind.speed > 0) {
    const w = windForces(fem.cat, fem.model, lc.wind.azimuth, lc.wind.speed);
    for (const s of w.parts.spheres) {
      const i = fem.index.get(s.node);
      if (i !== undefined) atNode(i, s.f);
    }
    for (const b of w.parts.bars) {
      const bi = fem.barOf.get(b.member);
      if (bi !== undefined) onBar(bi, b.f, null);
      else {
        // tirante: meio a meio nas pontas
        const m = fem.model.members[b.member];
        const ia = fem.index.get(m.a);
        const ib = fem.index.get(m.b);
        const h: Vec3 = [b.f[0] / 2, b.f[1] / 2, b.f[2] / 2];
        if (ia !== undefined) atNode(ia, h);
        if (ib !== undefined) atNode(ib, h);
      }
    }
    for (const p of w.parts.plates) {
      const pi = fem.plates.findIndex((x) => x.id === p.plate);
      if (pi >= 0) plateAt(pi, p.f);
    }
  }
  return { F, node, bar };
}

/* ---------- tirantes ---------- */

/** Alongamento de cada tirante (mm) na solução u. */
export function tieStretch(fem: Fem, u: Float64Array, out = new Float64Array(fem.ties.length)): Float64Array {
  fem.ties.forEach((t, i) => {
    let s = 0;
    for (let k = 0; k < 3; k++) {
      const da = t.dofs[k];
      const db = t.dofs[3 + k];
      s += t.d[k] * ((db >= 0 ? u[db] : 0) - (da >= 0 ? u[da] : 0));
    }
    out[i] = s;
  });
  return out;
}

/** Soma k·dᵀd de cada tirante ligado em K (cópia). */
export function withTies(fem: Fem, on: (i: number) => number, base: Skyline = fem.K): Skyline {
  const K = base.clone();
  fem.ties.forEach((t, i) => {
    const k = on(i);
    if (!k) return;
    for (let p = 0; p < 6; p++) {
      const dp = t.dofs[p];
      if (dp < 0) continue;
      const sp = p < 3 ? -1 : 1;
      for (let q = p; q < 6; q++) {
        const dq = t.dofs[q];
        if (dq < 0) continue;
        const sq = q < 3 ? -1 : 1;
        const v = k * sp * sq * t.d[p % 3] * t.d[q % 3];
        K.add(dp, dq, dp === dq && p !== q ? 2 * v : v);
      }
    }
  });
  return K;
}

/** Soma em F a força de um tirante (N ao longo dele, positiva = tração). */
export function addTieForce(fem: Fem, i: number, N: number, F: Float64Array, sign = 1) {
  const t = fem.ties[i];
  for (let k = 0; k < 3; k++) {
    if (t.dofs[k] >= 0) F[t.dofs[k]] += sign * N * t.d[k];
    if (t.dofs[3 + k] >= 0) F[t.dofs[3 + k]] -= sign * N * t.d[k];
  }
}

/* ---------- estática ---------- */

export interface StaticSolution {
  u: Float64Array;
  /** tirantes esticados */
  taut: Uint8Array;
  /** a matriz não fatorou (mecanismo) */
  singular: boolean;
}

/**
 * Solução estática linear com os tirantes só à tração: começa com todos ligados, resolve, desliga os que ficaram
 * frouxos (alongamento ≤ folga) e liga os que esticaram, até parar de mudar (no máximo 25 voltas).
 * Tirante esticado: N = k·(δ − folga) → entra k em K e k·folga em F.
 */
export function solveStatic(fem: Fem, F: Float64Array): StaticSolution {
  const nt = fem.ties.length;
  let taut = new Uint8Array(nt).fill(1);
  let u = new Float64Array(fem.n);
  for (let it = 0; it < 25; it++) {
    const K = withTies(fem, (i) => (taut[i] ? fem.ties[i].k : 0));
    const rhs = Float64Array.from(F);
    // folga: o tirante só puxa depois de esticar `gap`
    for (let i = 0; i < nt; i++) if (taut[i]) addTieForce(fem, i, fem.ties[i].k * fem.ties[i].gap, rhs, -1);
    if (!K.factor()) return { u, taut, singular: true };
    u = K.solve(rhs);
    const s = tieStretch(fem, u);
    const next = Uint8Array.from(s, (x, i) => (x > fem.ties[i].gap + 1e-9 ? 1 : 0));
    if (next.every((v, i) => v === taut[i])) break;
    taut = next;
  }
  return { u, taut, singular: false };
}

/* ---------- esforços e conferências ---------- */

export type FailKind = "ima" | "gc" | "flambagem" | "rc" | "cc" | "placa" | "mecanismo";

export interface Check {
  kind: FailKind;
  where: { kind: "node" | "member" | "plate" | "connector"; id: string };
  /** razão de uso: ≥ 1 rompe */
  ratio: number;
  /** nó onde acontece (ligações: o nó delas) */
  node?: string;
  text: string;
}

export interface Report {
  /** maior razão de uso em cada barra/tirante (pela ordem de fem.bars e depois fem.ties) */
  memberUtil: Float32Array;
  /** maior razão em cada nó (GC e ligações) */
  nodeUtil: Float32Array;
  plateUtil: Float32Array;
  /** razão de uso de cada ligação rígida (pela ordem de fem.conns) */
  connUtil: Float32Array;
  /** força normal (N; + tração) em cada barra e tirante */
  axial: Float32Array;
  /** a conferência mais carregada e as que rompem (razão ≥ 1), da maior para a menor */
  worst: Check | null;
  failures: Check[];
  /** maior deslocamento (mm) e o nó */
  maxDisp: number;
  maxNode: string | null;
  /** reações nas GC (N, mundo): soma */
  reaction: Vec3;
  /** flambagem do conjunto: quantas vezes as cargas de agora a estrutura aguenta (null = não conferida ou nada comprime) */
  lambda: number | null;
}

/** número com d casas; o que arredonda a zero sai "0,00" (e não "-0,00") */
const f1 = (x: number, d = 2) => (Math.abs(x) < 0.5 * 10 ** -d ? 0 : x).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
const nameOf = (fem: Fem, code: string) => {
  const t = fem.cat.pieces[code]?.type;
  return t === "bar" ? `mola ${code}` : t === "rope" ? "cabo" : code.startsWith("T") ? `tirante ${code}` : `diagonal ${code}`;
};

/**
 * Esforços e conferências na solução u (com as cargas que a geraram):
 * - ímã da ponta da mola: tração/cap + cortante/cap_lateral ≥ 1 solta; comprimida, a cortante vence cap_lateral + μ·N;
 * - mola comprimida: N ≥ Pcr flamba (Euler, comprimento do trecho flexível e das pontas);
 * - tirante: tração ≥ ímã da ponta;
 * - RC e CC: momento na ligação ≥ momento que solta;
 * - GC: levanta (tração ≥ `gc_chapa_arrancar_N`, junto com a força de lado) ou escorrega (lado ≥ `gc_chapa_escorregar_N`
 *   + μ·compressão);
 * - canto de placa: o ímã solta (tração e cortante, como na mola);
 * - deslocamento maior que um quarto da estrutura: mecanismo (a conta linear perdeu o sentido: a estrutura não segura).
 */
export function report(fem: Fem, u: Float64Array, loads: Loads, taut?: Uint8Array, opts?: { buckling?: boolean }): Report {
  const P = fem.P;
  const nb = fem.bars.length;
  const memberUtil = new Float32Array(nb + fem.ties.length);
  const axial = new Float32Array(nb + fem.ties.length);
  const nodeUtil = new Float32Array(fem.nodes.length);
  const plateUtil = new Float32Array(fem.plates.length);
  // o texto só é montado para o que aparece (a pior e as que rompem): a conferência roda a cada passo da dinâmica
  type Draft = Omit<Check, "text"> & { text: () => string };
  const checks: Draft[] = [];
  const push = (c: Draft) => checks.push(c);
  // força que cada peça faz em cada nó (para as reações das GC)
  const onNode = new Float64Array(fem.pos.length);
  const ue = new Float64Array(12);
  fem.bars.forEach((b, bi) => {
    for (let k = 0; k < 12; k++) ue[k] = b.dofs[k] >= 0 ? u[b.dofs[k]] : 0;
    const f = mat12vec(b.K, ue);
    const feq = loads.bar[bi].feq;
    for (let k = 0; k < 12; k++) f[k] -= feq[k];
    // f[0..2]: força do nó a na barra; f[6..8]: do nó b
    const fa: Vec3 = [f[0], f[1], f[2]];
    const fb: Vec3 = [f[6], f[7], f[8]];
    for (let k = 0; k < 3; k++) (onNode[3 * b.a + k] += fa[k]), (onNode[3 * b.b + k] += fb[k]);
    const Ta = -dot(fa, b.d);
    const Tb = dot(fb, b.d);
    const Va = Math.hypot(...cross(fa, b.d));
    const Vb = Math.hypot(...cross(fb, b.d));
    const end = (T: number, V: number) => (T >= 0 ? T / P.capBar + V / P.capBarShear : V / (P.capBarShear + P.mu * -T));
    const ra = end(Ta, Va);
    const rb = end(Tb, Vb);
    const N = (Ta + Tb) / 2;
    axial[bi] = N;
    const rbk = N < 0 ? -N / b.Pcr : 0;
    memberUtil[bi] = Math.max(ra, rb, rbk);
    const nm = nameOf(fem, b.code);
    const worstEnd = ra >= rb ? { T: Ta, V: Va, r: ra, node: fem.nodes[b.a] } : { T: Tb, V: Vb, r: rb, node: fem.nodes[b.b] };
    push({
      kind: "ima", where: { kind: "member", id: b.member }, ratio: worstEnd.r,
      // tração pesando mais que a cortante: o ímã descola; senão, a ponta escorrega de lado
      text: () => worstEnd.T >= 0 && worstEnd.T / P.capBar >= worstEnd.V / P.capBarShear
        ? `o ímã da ${nm} solta da esfera (tração ${f1(worstEnd.T)} N, cortante ${f1(worstEnd.V)} N; solta com ${f1(P.capBar)} N / ${f1(P.capBarShear)} N de lado)`
        : worstEnd.T >= 0
          ? `a ponta da ${nm} escorrega na esfera (cortante ${f1(worstEnd.V)} N, tração ${f1(worstEnd.T)} N; escorrega com ${f1(P.capBarShear)} N de lado)`
          : `a ponta da ${nm} escorrega na esfera (cortante ${f1(worstEnd.V)} N; segura ${f1(P.capBarShear + P.mu * -worstEnd.T)} N)`,
    });
    if (rbk > 0) push({ kind: "flambagem", where: { kind: "member", id: b.member }, ratio: rbk, text: () => `a ${nm} flamba (compressão ${f1(-N)} N; flamba com ${f1(b.Pcr)} N ≈ ${f1((b.Pcr / G) * 1000, 0)} g)` });
  });
  const s = tieStretch(fem, u);
  fem.ties.forEach((t, i) => {
    const on = taut ? taut[i] : s[i] > t.gap ? 1 : 0;
    const N = on ? t.k * Math.max(0, s[i] - t.gap) : 0;
    axial[nb + i] = N;
    for (let k = 0; k < 3; k++) (onNode[3 * t.a + k] -= N * t.d[k]), (onNode[3 * t.b + k] += N * t.d[k]);
    const r = N / t.cap;
    memberUtil[nb + i] = r;
    push({ kind: "ima", where: { kind: "member", id: t.member }, ratio: r, text: () => `a ${nameOf(fem, t.code)} solta da esfera (tração ${f1(N)} N; solta com ${f1(t.cap)} N)` });
  });
  // ligações
  const M = new Map<string, { m: number; cap: number; code: string; node: number }>();
  for (const sp of fem.springs) {
    if (!sp.cap) continue;
    let m2 = 0;
    for (const a of sp.axes) {
      let dth = 0;
      for (let k = 0; k < 3; k++) dth += a[k] * ((sp.da[k] >= 0 ? u[sp.da[k]] : 0) - (sp.db && sp.db[k] >= 0 ? u[sp.db[k]] : 0));
      m2 += (sp.k * dth) ** 2;
    }
    const key = `${sp.conn}:${sp.da[0]}:${sp.db?.[0] ?? -1}`;
    const cur = M.get(key);
    const m = Math.sqrt(m2);
    if (!cur || m > cur.m) M.set(key, { m, cap: sp.cap, code: sp.code, node: sp.node });
  }
  const connAt = new Map(fem.conns.map((c, i) => [c.id, i]));
  const connUtil = new Float32Array(fem.conns.length);
  for (const [key, v] of M) {
    const r = v.m / v.cap;
    const conn = key.split(":")[0];
    const ci = connAt.get(conn);
    if (ci !== undefined) connUtil[ci] = Math.max(connUtil[ci], r);
    nodeUtil[v.node] = Math.max(nodeUtil[v.node], r);
    const isCc = v.code === "CC" || v.code === "CC90";
    push({ kind: isCc ? "cc" : "rc", where: { kind: "connector", id: conn }, node: fem.nodes[v.node], ratio: r, text: () => `a ${v.code} escorrega (momento ${f1(v.m, 1)} N·mm; solta com ${f1(v.cap, 0)} N·mm)` });
  }
  // placas
  for (const l of fem.legs) {
    const e: Vec3 = [0, 0, 0];
    const th: Vec3 = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      e[k] = (l.nd[k] >= 0 ? u[l.nd[k]] : 0) - (l.md[k] >= 0 ? u[l.md[k]] : 0);
      th[k] = l.md[3 + k] >= 0 ? u[l.md[3 + k]] : 0;
    }
    const rt = cross(l.r, th);
    const ee: Vec3 = [e[0] + rt[0], e[1] + rt[1], e[2] + rt[2]];
    const en = dot(ee, l.inward);
    const f: Vec3 = [0, 1, 2].map((k) => -(l.ks * ee[k] + (l.kn - l.ks) * en * l.inward[k])) as Vec3;
    for (let k = 0; k < 3; k++) onNode[3 * l.node + k] -= f[k];
    const T = dot(f, l.inward);
    const S = Math.hypot(...cross(f, l.inward));
    const capS = P.capPlate * (P.capBarShear / P.capBar);
    const r = T >= 0 ? T / P.capPlate + S / capS : S / (capS + P.mu * -T);
    plateUtil[l.plate] = Math.max(plateUtil[l.plate], r);
    push({ kind: "placa", where: { kind: "plate", id: fem.plates[l.plate].id }, ratio: r, text: () => T > 0 && T / P.capPlate >= S / capS ? `o ímã de um canto da placa solta (puxa ${f1(T)} N; segura ${f1(P.capPlate)} N)` : `um canto da placa escorrega na esfera (de lado ${f1(S)} N; segura ${f1(capS + P.mu * Math.max(0, -T))} N)` });
  }
  // GC: a chapa segura o que as peças fazem nela, menos o que está aplicado direto na GC (o peso dela)
  const reaction: Vec3 = [0, 0, 0];
  fem.nodes.forEach((id, i) => {
    if (!fem.support[i]) return;
    const R: Vec3 = [onNode[3 * i] - loads.node[3 * i], onNode[3 * i + 1] - loads.node[3 * i + 1], onNode[3 * i + 2] - loads.node[3 * i + 2]];
    for (let k = 0; k < 3; k++) reaction[k] += R[k];
    // R = força da chapa na GC; puxar para baixo (R_y < 0) = a estrutura quer arrancar a GC
    const H = Math.hypot(R[0], R[2]);
    const up = -R[1];
    const r = up > 0 ? up / P.capGcUp + H / P.capGcSlide : H / (P.capGcSlide + P.mu * R[1]);
    nodeUtil[i] = Math.max(nodeUtil[i], r);
    push({
      kind: "gc", where: { kind: "node", id }, ratio: r,
      text: () => up > 0 && up / P.capGcUp >= H / P.capGcSlide ? `a GC levanta da chapa (puxa ${f1(up)} N; segura ${f1(P.capGcUp)} N)` : `a GC escorrega na chapa (força de lado ${f1(H)} N)`,
    });
  });
  // deslocamentos
  let maxDisp = 0;
  let maxNode: string | null = null;
  fem.nodes.forEach((id, i) => {
    if (fem.support[i]) return;
    const d = nodeDisp(fem, u, i);
    const v = Math.hypot(d[0], d[1], d[2]);
    if (v > maxDisp) (maxDisp = v), (maxNode = id);
  });
  if (maxDisp > Math.max(40, 0.25 * fem.size) && maxNode)
    push({ kind: "mecanismo", where: { kind: "node", id: maxNode }, ratio: maxDisp / (0.25 * fem.size), text: () => "a estrutura não segura esta carga: vira mecanismo (falta travar; veja a Estaticidade)" });
  // flambagem do conjunto (só na estática: na dinâmica seria caro a cada passo)
  let lambda: number | null = null;
  if (opts?.buckling) {
    const bk = buckling(fem, axial, taut, u);
    if (bk && Number.isFinite(bk.lambda)) {
      lambda = bk.lambda;
      const id = bk.node >= 0 ? fem.nodes[bk.node] : (maxNode ?? fem.nodes[0]);
      const lam = bk.lambda;
      push({
        kind: "flambagem", where: { kind: "node", id }, ratio: lam > 1e-3 ? 1 / lam : 1000,
        text: () => (lam < 0.05 ? "a estrutura não fica de pé: tomba de lado com estas cargas (falta travar; veja a Estaticidade)" : `o conjunto flamba com ${f1(lam)}× as cargas de agora (carga crítica da estrutura)`),
      });
    }
  }
  checks.sort((a, b) => b.ratio - a.ratio);
  const done = (c: Draft): Check => ({ kind: c.kind, where: c.where, node: c.node, ratio: c.ratio, text: c.text() });
  return {
    memberUtil, nodeUtil, plateUtil, connUtil, axial,
    worst: checks[0] ? done(checks[0]) : null,
    failures: checks.filter((c) => c.ratio >= 1).map(done),
    maxDisp, maxNode, reaction, lambda,
  };
}

/* ---------- forma deformada ---------- */

/** Pontos ao longo de cada barra (mm, mundo) para desenhar: S+1 por barra, nas pontas e no meio. */
export const SAMPLES = 8;

/** Posição sem deformação dos pontos de cada barra (S+1 por barra) e de cada tirante (2). */
export function restPoints(fem: Fem): Float32Array {
  const out = new Float32Array((fem.bars.length * (SAMPLES + 1) + fem.ties.length * 2) * 3);
  let o = 0;
  for (const b of fem.bars)
    for (let s = 0; s <= SAMPLES; s++) {
      const x = (s / SAMPLES) * b.L;
      for (let k = 0; k < 3; k++) out[o++] = fem.pos[3 * b.a + k] + b.d[k] * x;
    }
  for (const t of fem.ties) for (const i of [t.a, t.b]) for (let k = 0; k < 3; k++) out[o++] = fem.pos[3 * i + k];
  return out;
}

/**
 * Deslocamento (mm) dos mesmos pontos: braços rígidos giram com a ponta; o trecho flexível pela forma de Hermite das
 * pontas mais a flecha de engastamento das cargas dentro da barra (sem ela, a flecha de uma força no meio sairia 3/4
 * da certa). `base` é descontado (deslocamento da mesa).
 */
export function dispPoints(fem: Fem, u: Float64Array, loads: Loads, base: Vec3 = [0, 0, 0], out?: Float32Array): Float32Array {
  const res = out ?? new Float32Array((fem.bars.length * (SAMPLES + 1) + fem.ties.length * 2) * 3);
  let o = 0;
  const ue = new Float64Array(12);
  const ul = new Float64Array(12);
  fem.bars.forEach((b, bi) => {
    for (let k = 0; k < 12; k++) ue[k] = b.dofs[k] >= 0 ? u[b.dofs[k]] : 0;
    mat12vec(b.A, ue, ul);
    const R = b.R;
    const toGlobal = (lx: number, ly: number, lz: number): Vec3 => [
      R[0] * lx + R[3] * ly + R[6] * lz,
      R[1] * lx + R[4] * ly + R[7] * lz,
      R[2] * lx + R[5] * ly + R[8] * lz,
    ];
    for (let s = 0; s <= SAMPLES; s++) {
      const x = (s / SAMPLES) * b.L;
      let d: Vec3;
      if (x <= b.oa) {
        const th: Vec3 = [ue[3], ue[4], ue[5]];
        const r = cross(th, [b.d[0] * x, b.d[1] * x, b.d[2] * x]);
        d = [ue[0] + r[0], ue[1] + r[1], ue[2] + r[2]];
      } else if (x >= b.L - b.ob) {
        const th: Vec3 = [ue[9], ue[10], ue[11]];
        const back = b.L - x;
        const r = cross(th, [-b.d[0] * back, -b.d[1] * back, -b.d[2] * back]);
        d = [ue[6] + r[0], ue[7] + r[1], ue[8] + r[2]];
      } else {
        const L = b.Lf;
        const xi = x - b.oa;
        const e = xi / L;
        const N1 = 1 - 3 * e * e + 2 * e ** 3;
        const N2 = L * (e - 2 * e * e + e ** 3);
        const N3 = 3 * e * e - 2 * e ** 3;
        const N4 = L * (-e * e + e ** 3);
        const ux = ul[0] * (1 - e) + ul[6] * e;
        let v = ul[1] * N1 + ul[5] * N2 + ul[7] * N3 + ul[11] * N4;
        let w = ul[2] * N1 - ul[4] * N2 + ul[8] * N3 - ul[10] * N4;
        if (loads.bar[bi].loads.length) {
          const [pv, pw] = fixedFixedDeflection(b.EI, L, loads.bar[bi].loads, xi);
          v += pv;
          w += pw;
        }
        d = toGlobal(ux, v, w);
      }
      for (let k = 0; k < 3; k++) res[o++] = d[k] - base[k];
    }
  });
  for (const t of fem.ties)
    for (const i of [t.a, t.b]) {
      const d = nodeDisp(fem, u, i);
      for (let k = 0; k < 3; k++) res[o++] = d[k] - base[k];
    }
  return res;
}
