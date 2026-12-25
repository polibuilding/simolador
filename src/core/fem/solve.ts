// Cargas, solução estática, esforços e conferências de rompimento (3.1, plano §10.8; regras M10–M12).
import { buckling, secondOrder, type Buckling } from "./buckling";
import type { Vec3 } from "../model";
import { G, dirVector, gfToN, loadPeak, withPeak, type Load, type SimSetup } from "../sim/setup";
import { plateLoad, windForces } from "../sim/forces";
import { fixedFixedDeflection, linearLoadLocal, mat12Tvec, mat12vec, pointLoadLocal, uniformLoadLocal, type MemberLoad } from "./beam";
import { cross, dot, nodeDisp, REG_T, rotSpring, type Fem, type FemFric, type FemLeg } from "./build";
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
  // carga distribuída na barra toda, de qa (centro da esfera a) a qb (N/mm), na direção v: no trecho flexível, cargas
  // consistentes; nos braços rígidos, a força e o momento de cada pedaço. Tudo entra como carga da barra: a força do ímã
  // da ponta sai com ela inteira.
  const alongBar = (bi: number, v: Vec3, qa: number, qb: number) => {
    const b = fem.bars[bi];
    const R = b.R;
    const loc: Vec3 = [dot([R[0], R[1], R[2]], v), dot([R[3], R[4], R[5]], v), dot([R[6], R[7], R[8]], v)];
    const at = (s: number) => qa + ((qb - qa) * s) / b.L;
    const [q1, q2] = [at(b.oa), at(b.L - b.ob)];
    const la: Vec3 = [loc[0] * q1, loc[1] * q1, loc[2] * q1];
    const lb: Vec3 = [loc[0] * q2, loc[1] * q2, loc[2] * q2];
    bar[bi].loads.push({ kind: "lin", qa: la, qb: lb });
    const fn = mat12Tvec(b.A, linearLoadLocal(la, lb, b.Lf));
    const turn = cross(b.d, v);
    for (const [o, len, near, end, sg] of [[0, b.oa, qa, q1, 1], [6, b.ob, qb, q2, -1]] as const) {
      const f = (len * (near + end)) / 2;
      const m = (sg * len * len * (near + 2 * end)) / 6;
      for (let k = 0; k < 3; k++) (fn[o + k] += v[k] * f), (fn[o + 3 + k] += turn[k] * m);
    }
    for (let k = 0; k < 12; k++) {
      bar[bi].feq[k] += fn[k];
      const d = b.dofs[k];
      if (d >= 0) F[d] += fn[k];
    }
  };
  // força na placa, no ponto `at` (sem ele, no centro): fora do centro, o corpo rígido recebe também o momento
  const plateAt = (pi: number, f: Vec3, at?: Vec3) => {
    const p = fem.plates[pi];
    for (let k = 0; k < 3; k++) if (p.dofs[k] >= 0) F[p.dofs[k]] += f[k];
    if (!at) return;
    const m = cross([at[0] - p.center[0], at[1] - p.center[1], at[2] - p.center[2]], f);
    for (let k = 0; k < 3; k++) if (p.dofs[3 + k] >= 0) F[p.dofs[3 + k]] += m[k];
  };
  // peso próprio: g → kg × 9,81 m/s² = N, em cada nó
  if (lc.selfWeight) for (let i = 0; i < fem.nodes.length; i++) atNode(i, [0, -(fem.massG[i] / 1000) * G, 0]);
  const fac = lc.factor ?? 1;
  for (const l0 of lc.loads) {
    const size = lc.only ? (lc.only.id === l0.id ? lc.only.g : loadPeak(l0)) : loadPeak(l0) * fac;
    if (!(size > 0)) continue;
    const l = withPeak(l0, size);
    if (l.kind === "linha") {
      const bi = fem.barOf.get(l.member);
      // g/cm → N/mm
      if (bi !== undefined) alongBar(bi, dirVector(l.dir), gfToN(l.q0) / 10, gfToN(l.q1) / 10);
      continue;
    }
    if (l.kind === "placa") {
      const pi = fem.plates.findIndex((p) => p.id === l.plate);
      const w = pi >= 0 ? plateLoad(fem.cat, fem.model, l.plate, l.q0, l.q1, l.from) : null;
      const v = dirVector(l.dir);
      if (w) plateAt(pi, [v[0] * gfToN(w.g), v[1] * gfToN(w.g), v[2] * gfToN(w.g)], w.at);
      continue;
    }
    const Fv = gfToN(l.g);
    if (l.kind === "no") {
      const i = fem.index.get(l.node);
      if (i === undefined) continue;
      const v = dirVector(l.dir);
      atNode(i, [v[0] * Fv, v[1] * Fv, v[2] * Fv]);
    } else {
      const bi = fem.barOf.get(l.member);
      if (bi === undefined) continue;
      const v = dirVector(l.dir);
      onBar(bi, [v[0] * Fv, v[1] * Fv, v[2] * Fv], fem.bars[bi].L * l.t);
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

/* ---------- estado não linear (3.1.0: regras M14 e M15) ---------- */

/**
 * O que não é linear no kit, como um estado que a estática acha por voltas e a dinâmica carrega:
 * - tirantes esticados (só tração, com folga);
 * - atrito da ponta da mola na esfera vencido (M14): vira rótula, com o momento do atrito constante;
 * - mola flambada (M15): fica curva e segura só a carga de flambagem; o resto passa para as outras peças.
 */
export interface FemState {
  taut: Uint8Array;
  slip: Uint8Array;
  /** momento constante de cada atrito que escorregou (N·mm, mundo; 3 por atrito) */
  slipM: Float64Array;
  buckled: Uint8Array;
  /** canto de placa que escorregou de lado na esfera (segura de lado só o atrito, constante; 3 por canto) */
  legSlip: Uint8Array;
  legF: Float64Array;
}

/**
 * Rigidez axial que sobra na mola flambada, como fração da reta: pela elástica, a carga quase não sobe enquanto ela
 * encurta (ΔN ≈ Pcr·Δ/(2·L)); a fração é Pcr/(2·EA). Sem outro caminho para a carga, a estrutura desce muito
 * (o "mecanismo" da conferência).
 */
export const postOf = (fem: Fem, bi: number) => Math.min(0.5, fem.bars[bi].Pcr / (2 * fem.P.EA));

export function freshState(fem: Fem): FemState {
  return {
    taut: new Uint8Array(fem.ties.length).fill(1),
    slip: new Uint8Array(fem.fric.length),
    slipM: new Float64Array(3 * fem.fric.length),
    buckled: new Uint8Array(fem.bars.length),
    legSlip: new Uint8Array(fem.legs.length),
    legF: new Float64Array(3 * fem.legs.length),
  };
}

export function cloneState(st: FemState): FemState {
  return { taut: st.taut.slice(), slip: st.slip.slice(), slipM: st.slipM.slice(), buckled: st.buckled.slice(), legSlip: st.legSlip.slice(), legF: st.legF.slice() };
}

/** Força normal de cada barra (N; + tração) pelo alongamento, com o estado (flambada: Pcr e o pouco que sobra). */
export function barAxial(fem: Fem, st: FemState | null, u: Float64Array, bi: number): number {
  const b = fem.bars[bi];
  const e = barStretch(fem, u, bi);
  const kax = fem.P.EA / b.Lf;
  const post = postOf(fem, bi);
  return st?.buckled[bi] ? post * kax * e - (1 - post) * b.Pcr : kax * e;
}

/** Momento que o atrito segura numa ponta (N·mm): atrito × (ímã + compressão da mola) × raio da esfera. */
export function fricCap(fem: Fem, N: number): number {
  const P = fem.P;
  return P.mu * (P.capBar + Math.max(0, -N)) * P.ballR;
}

/** Momento (mundo, N·mm) que a mola de atrito faz, na solução u. */
export function fricMoment(f: FemFric, u: Float64Array): Vec3 {
  const m: Vec3 = [0, 0, 0];
  for (const a of f.axes) {
    let dth = 0;
    for (let k = 0; k < 3; k++) dth += a[k] * ((f.da[k] >= 0 ? u[f.da[k]] : 0) - (f.db && f.db[k] >= 0 ? u[f.db[k]] : 0));
    for (let k = 0; k < 3; k++) m[k] += f.k * dth * a[k];
  }
  return m;
}

/** Canto de placa: e = u_nó − u_c + r × θ_c → G = [I, −I, [r]×] (3×9). */
function legG(l: FemLeg): number[][] {
  const r = l.r;
  return [
    [1, 0, 0, -1, 0, 0, 0, -r[2], r[1]],
    [0, 1, 0, 0, -1, 0, r[2], 0, -r[0]],
    [0, 0, 1, 0, 0, -1, -r[1], r[0], 0],
  ];
}

/** Gᵀ·C·G (9×9) de um canto, com C 3×3. */
function legBlock(l: FemLeg, C: number[][]): Float64Array {
  const G = legG(l);
  const kl = new Float64Array(81);
  for (let i = 0; i < 9; i++)
    for (let j = 0; j < 9; j++) {
      let v = 0;
      for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) v += G[a][i] * C[a][b] * G[b][j];
      kl[i * 9 + j] = v;
    }
  return kl;
}

/** Afastamento do canto (mm, mundo) na solução u: nó menos o ponto da placa. */
export function legGap(l: FemLeg, u: Float64Array): Vec3 {
  const e: Vec3 = [0, 0, 0];
  const th: Vec3 = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    e[k] = (l.nd[k] >= 0 ? u[l.nd[k]] : 0) - (l.md[k] >= 0 ? u[l.md[k]] : 0);
    th[k] = l.md[3 + k] >= 0 ? u[l.md[3 + k]] : 0;
  }
  const rt = cross(l.r, th);
  return [e[0] + rt[0], e[1] + rt[1], e[2] + rt[2]];
}

/** Força do contato no canto (N, mundo; a que a placa faz no nó, para dentro = puxa), com o estado. */
export function legForce(fem: Fem, st: FemState | null, i: number, u: Float64Array): Vec3 {
  const l = fem.legs[i];
  const ee = legGap(l, u);
  const en = dot(ee, l.inward);
  if (st?.legSlip[i]) return [0, 1, 2].map((k) => -(l.kn * en * l.inward[k]) - st.legF[3 * i + k]) as Vec3;
  return [0, 1, 2].map((k) => -(l.ks * ee[k] + (l.kn - l.ks) * en * l.inward[k])) as Vec3;
}

/** Quanto o canto segura de lado (N): o ímã e o atrito com a compressão. */
export function legShearCap(fem: Fem, T: number): number {
  const P = fem.P;
  return P.capPlate * (P.capBarShear / P.capBar) + P.mu * Math.max(0, -T);
}

function addBlockTo(K: Skyline, ds: ArrayLike<number>, M: ArrayLike<number>, m: number, scale: number) {
  for (let i = 0; i < m; i++) {
    const di = ds[i];
    if (di < 0) continue;
    for (let j = i; j < m; j++) {
      const dj = ds[j];
      if (dj < 0) continue;
      const v = scale * M[i * m + j];
      if (v === 0) continue;
      if (di === dj) K.add(di, dj, i === j ? v : 2 * v);
      else K.add(di, dj, v);
    }
  }
}

/** K do estado: tirantes (pela função, ou os esticados), sem os atritos que escorregaram, mola flambada sem o eixo. */
export function withState(fem: Fem, st: FemState, tieK?: (i: number) => number): Skyline {
  const K = withTies(fem, tieK ?? ((i) => (st.taut[i] ? fem.ties[i].k : 0)));
  fem.fric.forEach((f, i) => {
    if (st.slip[i]) addBlockTo(K, [...f.da, ...(f.db ?? [-1, -1, -1])], rotSpring(f.k, f.axes), 6, -1);
  });
  fem.bars.forEach((b, i) => {
    if (st.buckled[i]) addBlockTo(K, b.dofs, b.Kax, 12, -(1 - postOf(fem, i)));
  });
  fem.legs.forEach((l, i) => {
    if (!st.legSlip[i]) return;
    const n = l.inward;
    const C = [0, 1, 2].map((a) => [0, 1, 2].map((b) => l.ks * ((a === b ? 1 : 0) - n[a] * n[b])));
    addBlockTo(K, [...l.nd, ...l.md], legBlock(l, C), 9, -1);
  });
  return K;
}

/** Forças constantes do estado (vão para o lado direito): momento do atrito que escorrega e a carga da mola flambada. */
export function stateForces(fem: Fem, st: FemState, out: Float64Array, ties = true) {
  if (ties) for (let i = 0; i < fem.ties.length; i++) if (st.taut[i]) addTieForce(fem, i, fem.ties[i].k * fem.ties[i].gap, out, -1);
  fem.fric.forEach((f, i) => {
    if (!st.slip[i]) return;
    for (let k = 0; k < 3; k++) {
      const m = st.slipM[3 * i + k];
      if (f.da[k] >= 0) out[f.da[k]] -= m;
      if (f.db && f.db[k] >= 0) out[f.db[k]] += m;
    }
  });
  fem.legs.forEach((l, i) => {
    if (!st.legSlip[i]) return;
    // força de lado constante q no contato: sai do lado direito como −Gᵀ·q
    const G = legG(l);
    const ds = [...l.nd, ...l.md];
    for (let j = 0; j < 9; j++) {
      if (ds[j] < 0) continue;
      let v = 0;
      for (let a = 0; a < 3; a++) v += G[a][j] * st.legF[3 * i + a];
      out[ds[j]] -= v;
    }
  });
  fem.bars.forEach((b, i) => {
    if (!st.buckled[i]) return;
    const N0 = -(1 - postOf(fem, i)) * b.Pcr;
    for (let k = 0; k < 3; k++) {
      if (b.dofs[k] >= 0) out[b.dofs[k]] += N0 * b.d[k];
      if (b.dofs[6 + k] >= 0) out[b.dofs[6 + k]] -= N0 * b.d[k];
    }
  });
}

/** Alongamento do trecho de cada barra (mm) na solução u. */
function barStretch(fem: Fem, u: Float64Array, bi: number): number {
  const b = fem.bars[bi];
  let e = 0;
  for (let k = 0; k < 3; k++) e += b.d[k] * ((b.dofs[6 + k] >= 0 ? u[b.dofs[6 + k]] : 0) - (b.dofs[k] >= 0 ? u[b.dofs[k]] : 0));
  return e;
}

/**
 * Atualiza a flambagem e o atrito pela solução u. Devolve o que mudou: `stiff` (muda K: flambou, voltou reta ou o
 * atrito escorregou) e `forces` (só o momento do atrito que já escorregava acompanhou a compressão; `track`).
 * A mola flambada volta a ficar reta quando estica de novo além do encurtamento da flambagem. O atrito que escorregou
 * não volta a segurar (perde energia; do lado seguro).
 */
export function updateState(fem: Fem, st: FemState, u: Float64Array, track = true): { stiff: boolean; forces: boolean } {
  let stiff = false;
  let forces = false;
  const N = Float64Array.from(fem.bars, (_, i) => barAxial(fem, st, u, i));
  fem.bars.forEach((b, i) => {
    if (!st.buckled[i] && -N[i] > b.Pcr * (1 + 1e-6)) (st.buckled[i] = 1), (stiff = true);
    else if (st.buckled[i] && barStretch(fem, u, i) > (-b.Pcr / (fem.P.EA / b.Lf)) * (1 - 1e-6)) (st.buckled[i] = 0), (stiff = true);
  });
  fem.fric.forEach((f, i) => {
    const cap = fricCap(fem, N[f.bar]);
    if (st.slip[i]) {
      if (!track) return;
      const m = Math.hypot(st.slipM[3 * i], st.slipM[3 * i + 1], st.slipM[3 * i + 2]);
      if (m > 0 && Math.abs(m - cap) > 1e-3 * cap) {
        for (let k = 0; k < 3; k++) st.slipM[3 * i + k] *= cap / m;
        forces = true;
      }
      return;
    }
    const m = fricMoment(f, u);
    const mm = Math.hypot(m[0], m[1], m[2]);
    if (mm > cap * (1 + 1e-6)) {
      st.slip[i] = 1;
      // na estática, o atrito continua segurando o que pode (constante); na dinâmica, solta (track = false)
      for (let k = 0; k < 3; k++) st.slipM[3 * i + k] = track ? (m[k] / mm) * cap : 0;
      stiff = true;
    }
  });
  fem.legs.forEach((l, i) => {
    const f = legForce(fem, st, i, u);
    const T = dot(f, l.inward);
    const cap = legShearCap(fem, T);
    // q = força de lado que o contato faz (sinal de C·e): −(f − (f·n)n)
    const q: Vec3 = [0, 1, 2].map((k) => -(f[k] - T * l.inward[k])) as Vec3;
    const S = Math.hypot(q[0], q[1], q[2]);
    if (st.legSlip[i]) {
      if (!track) return;
      const m = Math.hypot(st.legF[3 * i], st.legF[3 * i + 1], st.legF[3 * i + 2]);
      if (m > 0 && Math.abs(m - cap) > 1e-3 * cap) {
        for (let k = 0; k < 3; k++) st.legF[3 * i + k] *= cap / m;
        forces = true;
      }
      return;
    }
    if (S > cap * (1 + 1e-6)) {
      st.legSlip[i] = 1;
      for (let k = 0; k < 3; k++) st.legF[3 * i + k] = track ? (q[k] / S) * cap : 0;
      stiff = true;
    }
  });
  return { stiff, forces };
}

/** O mesmo que `updateState`, para a estática: devolve se mudou alguma coisa. */
export function advanceState(fem: Fem, st: FemState, u: Float64Array): boolean {
  const r = updateState(fem, st, u);
  return r.stiff || r.forces;
}

/* ---------- estática ---------- */

export interface StaticSolution {
  u: Float64Array;
  /** tirantes esticados */
  taut: Uint8Array;
  /** estado final (tirantes, atrito, molas flambadas) */
  state: FemState;
  /** a matriz não fatorou (mecanismo) */
  singular: boolean;
}

/**
 * Solução estática com o que não é linear, por voltas até parar de mudar (no máximo 60):
 * - tirantes só à tração: começam ligados; desliga os frouxos (alongamento ≤ folga) e liga os que esticaram;
 *   esticado: N = k·(δ − folga) → k em K e k·folga em F;
 * - atrito nas esferas (M14) e molas flambadas (M15): `advanceState`.
 */
export function solveStatic(fem: Fem, F: Float64Array, start?: FemState): StaticSolution {
  const nt = fem.ties.length;
  const st = start ? cloneState(start) : freshState(fem);
  let u = new Float64Array(fem.n);
  for (let it = 0; it < 60; it++) {
    const K = withState(fem, st);
    const rhs = Float64Array.from(F);
    stateForces(fem, st, rhs);
    if (!K.factor()) return { u, taut: st.taut, state: st, singular: true };
    u = K.solve(rhs);
    const s = tieStretch(fem, u);
    const next = Uint8Array.from(s, (x, i) => (x > fem.ties[i].gap + 1e-9 ? 1 : 0));
    let changed = false;
    for (let i = 0; i < nt; i++) if (next[i] !== st.taut[i]) changed = true;
    st.taut = next;
    if (advanceState(fem, st, u)) changed = true;
    if (!changed) break;
  }
  return { u, taut: st.taut, state: st, singular: false };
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
  /** molas flambadas (M15) e pontas que giram na esfera porque o atrito não segurou (M14) */
  buckled: number;
  slipped: number;
  /** modo da flambagem do conjunto (graus de fem; o maior vale 1), quando conferida */
  mode: Float64Array | null;
  /** a flambagem do conjunto, como saiu da conta (para não refazer) */
  bk: Buckling | null;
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
export function report(fem: Fem, u: Float64Array, loads: Loads, state?: FemState | Uint8Array, opts?: { buckling?: boolean; known?: Buckling | null }): Report {
  const P = fem.P;
  const st = state && !(state instanceof Uint8Array) ? state : null;
  const taut = state instanceof Uint8Array ? state : st?.taut;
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
    const bent = !!st?.buckled[bi];
    if (bent) {
      // mola flambada (M15): sem a rigidez no eixo, com a carga de flambagem constante
      const fa = mat12vec(b.Kax, ue);
      const post = postOf(fem, bi);
      const N0 = -(1 - post) * b.Pcr;
      for (let k = 0; k < 12; k++) f[k] -= (1 - post) * fa[k];
      for (let k = 0; k < 3; k++) (f[k] -= N0 * b.d[k]), (f[6 + k] += N0 * b.d[k]);
    }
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
    // flambada: não rompe por isso (ela fica curva e o resto da carga vai para as outras peças)
    const rbk = bent ? 0.9 : N < 0 ? -N / b.Pcr : 0;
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
    if (rbk > 0)
      push({
        kind: "flambagem", where: { kind: "member", id: b.member }, ratio: rbk,
        text: () => bent ? `a ${nm} flambou: fica curva com ${f1(b.Pcr)} N (≈ ${f1((b.Pcr / G) * 1000, 0)} g) e passa o resto para as outras peças` : `a ${nm} flamba (compressão ${f1(-N)} N; flamba com ${f1(b.Pcr)} N ≈ ${f1((b.Pcr / G) * 1000, 0)} g)`,
      });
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
  // placas: o canto que escorrega de lado vira estado (segura com o atrito); rompe o ímã que descola e a placa que
  // escorrega inteira (o canto saiu da esfera: mais de um raio de escorregamento)
  const away = new Float64Array(fem.plates.length);
  const held = new Float64Array(fem.plates.length);
  fem.legs.forEach((l, li) => {
    const f = legForce(fem, st, li, u);
    if (st?.legSlip[li]) away[l.plate] = Math.max(away[l.plate], Math.hypot(...cross(legGap(l, u), l.inward)));
    for (let k = 0; k < 3; k++) onNode[3 * l.node + k] -= f[k];
    const T = dot(f, l.inward);
    const S = Math.hypot(...cross(f, l.inward));
    const capS = legShearCap(fem, T);
    held[l.plate] += capS;
    const slid = !!st?.legSlip[li];
    const r = slid ? Math.max(T > 0 ? T / P.capPlate : 0, 0.9) : T >= 0 ? T / P.capPlate + S / capS : S / capS;
    plateUtil[l.plate] = Math.max(plateUtil[l.plate], r);
    push({
      kind: "placa", where: { kind: "plate", id: fem.plates[l.plate].id }, ratio: r,
      text: () =>
        slid && !(T > P.capPlate)
          ? `um canto da placa escorregou de lado na esfera (segura ${f1(capS)} N com o atrito)`
          : T > 0 && T / P.capPlate >= S / capS
            ? `o ímã de um canto da placa solta (puxa ${f1(T)} N; segura ${f1(P.capPlate)} N)`
            : `um canto da placa escorrega na esfera (de lado ${f1(S)} N; segura ${f1(capS)} N)`,
    });
  });
  fem.plates.forEach((p, i) => {
    if (away[i] <= P.ballR) return;
    // o que sobra sem apoio é o que a regularização (quase nada de rigidez) está segurando
    const loose = REG_T * Math.hypot(...[0, 1, 2].map((k) => (p.dofs[k] >= 0 ? u[p.dofs[k]] : 0)));
    const r = 1 + loose / Math.max(held[i], 1e-9);
    plateUtil[i] = Math.max(plateUtil[i], r);
    push({ kind: "placa", where: { kind: "plate", id: p.id }, ratio: r, text: () => `a placa solta: os cantos escorregam das esferas (juntos seguram ${f1(held[i])} N de lado)` });
  });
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
  let mode: Float64Array | null = null;
  let bkOut: Buckling | null = null;
  if (opts?.buckling || opts?.known) {
    const bk = opts.known ?? buckling(fem, axial, st ?? taut, u);
    bkOut = bk;
    if (bk && Number.isFinite(bk.lambda)) {
      lambda = bk.lambda;
      mode = bk.mode ?? null;
      const id = bk.node >= 0 ? fem.nodes[bk.node] : (maxNode ?? fem.nodes[0]);
      const lam = bk.lambda;
      push({
        kind: "flambagem", where: { kind: "node", id }, ratio: lam > 1e-3 ? 1 / lam : 1000,
        text: () =>
          lam < 0.05
            ? "a estrutura não fica de pé: tomba de lado com estas cargas (falta travar; veja a Estaticidade)"
            : lam < 1
              ? `a estrutura não fica de pé: tomba de lado com ${f1(lam)}× estas cargas (falta travar; veja a Estaticidade)`
              : `o conjunto flamba com ${f1(lam)}× as cargas de agora (carga crítica da estrutura)`,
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
    buckled: st ? st.buckled.reduce((a, b) => a + b, 0) : 0,
    slipped: st ? st.slip.reduce((a, b) => a + b, 0) : 0,
    mode,
    bk: bkOut,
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

/**
 * Estática completa para a tela: o estado não linear (tirantes, atrito, molas flambadas), a flambagem do conjunto e,
 * se a estrutura fica de pé (λ > 1), a segunda ordem (P-Δ) para os deslocamentos e as conferências.
 */
export function staticFull(fem: Fem, loads: Loads): { u: Float64Array; state: FemState; singular: boolean; report: Report; second: boolean } {
  const s = solveStatic(fem, loads.F);
  const first = report(fem, s.u, loads, s.state, { buckling: true });
  const no = { u: s.u, state: s.state, singular: s.singular, report: first, second: false };
  if (s.singular || first.lambda === null || first.lambda <= 1 || !first.bk) return no;
  const u2 = secondOrder(fem, loads.F, s.state, first.axial, s.u);
  if (!u2) return no;
  return { u: u2, state: s.state, singular: false, report: report(fem, u2, loads, s.state, { known: first.bk }), second: true };
}
