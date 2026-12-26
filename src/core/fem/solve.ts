// Solução estática do cálculo (3.1, plano §10.8; regras M10–M16): o estado não linear (tirantes, giro na esfera, molas
// flambadas, cantos de placa), a primeira ordem e o equilíbrio de segunda ordem. As cargas estão em `loads.ts`; os
// esforços e as conferências, em `report.ts`.
import type { Vec3 } from "../model";
import { leanTo, onlyLean, tangent, tiesHold } from "./buckling";
import { mat12Tvec } from "./beam";
import { cross, dot, rotSpring, type Fem, type FemFric, type FemLeg, type FemTie } from "./build";
import { columnLoadShift } from "./column";
import type { Loads } from "./loads";
import { criticalOf } from "./member";
import { report, type Report } from "./report";
import type { Skyline } from "./skyline";

/* ---------- tirantes ---------- */

/** Alongamento de cada tirante (mm) na solução u. */
export function tieStretch(fem: Fem, u: Float64Array, out = new Float64Array(fem.ties.length)): Float64Array {
  fem.ties.forEach((t, i) => (out[i] = tieStretchOne(t, u)));
  return out;
}
export function tieStretchOne(t: FemTie, u: Float64Array): number {
  let s = 0;
  for (let k = 0; k < 3; k++) {
    const da = t.dofs[k];
    const db = t.dofs[3 + k];
    s += t.d[k] * ((db >= 0 ? u[db] : 0) - (da >= 0 ? u[da] : 0));
  }
  return s;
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
  /** carga de flambagem que a conta do conjunto achou para uma mola (N; Infinity = vale a dela, `criticalOf`) */
  limit: Float64Array;
  /** canto de placa que escorregou de lado na esfera (segura de lado só o atrito, constante; 3 por canto) */
  legSlip: Uint8Array;
  legF: Float64Array;
}

/**
 * Rigidez axial que sobra na mola flambada, como fração da reta: pela elástica, a carga quase não sobe enquanto ela
 * encurta (ΔN ≈ Pcr·Δ/(2·L)); a fração é Pcr/(2·EA). Sem outro caminho para a carga, a estrutura desce muito
 * (o "mecanismo" da conferência).
 */
export const postOf = (fem: Fem, st: FemState | null, bi: number) => Math.min(0.5, pcrOf(fem, st, bi) / (2 * fem.P.EA));

/** Carga de flambagem da mola no estado de agora (o atrito que escorregou nas pontas não segura o giro). */
export const pcrOf = (fem: Fem, st: FemState | null, bi: number) => (st ? Math.min(st.limit[bi], criticalOf(fem, bi, st.slip)) : fem.bars[bi].Pcr);

export function freshState(fem: Fem): FemState {
  return {
    taut: new Uint8Array(fem.ties.length).fill(1),
    slip: new Uint8Array(fem.fric.length),
    slipM: new Float64Array(3 * fem.fric.length),
    buckled: new Uint8Array(fem.bars.length),
    limit: new Float64Array(fem.bars.length).fill(Infinity),
    legSlip: new Uint8Array(fem.legs.length),
    legF: new Float64Array(3 * fem.legs.length),
  };
}

export function cloneState(st: FemState): FemState {
  return { taut: st.taut.slice(), slip: st.slip.slice(), slipM: st.slipM.slice(), buckled: st.buckled.slice(), limit: st.limit.slice(), legSlip: st.legSlip.slice(), legF: st.legF.slice() };
}

/** Força normal de cada barra (N; + tração) pelo alongamento, com o estado (flambada: Pcr e o pouco que sobra). */
export function barAxial(fem: Fem, st: FemState | null, u: Float64Array, bi: number): number {
  const b = fem.bars[bi];
  const e = barStretch(fem, u, bi);
  const kax = fem.P.EA / b.Lf;
  if (!st?.buckled[bi]) return kax * e;
  const post = postOf(fem, st, bi);
  return post * kax * e - (1 - post) * pcrOf(fem, st, bi);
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
    if (st.buckled[i]) addBlockTo(K, b.dofs, b.Kax, 12, -(1 - postOf(fem, st, i)));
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
    const N0 = -(1 - postOf(fem, st, i)) * pcrOf(fem, st, i);
    for (let k = 0; k < 3; k++) {
      if (b.dofs[k] >= 0) out[b.dofs[k]] += N0 * b.d[k];
      if (b.dofs[6 + k] >= 0) out[b.dofs[6 + k]] -= N0 * b.d[k];
    }
  });
}

/** Alongamento do trecho de cada barra (mm) na solução u. */
export function barStretch(fem: Fem, u: Float64Array, bi: number): number {
  const b = fem.bars[bi];
  let e = 0;
  for (let k = 0; k < 3; k++) e += b.d[k] * ((b.dofs[6 + k] >= 0 ? u[b.dofs[6 + k]] : 0) - (b.dofs[k] >= 0 ? u[b.dofs[k]] : 0));
  return e;
}

/**
 * Atualiza a flambagem e o atrito pela solução u. Devolve o que mudou: `stiff` (muda K: flambou, voltou reta ou o
 * atrito escorregou) e `forces` (só o momento do atrito que já escorregava acompanhou a compressão; `track`).
 * A mola flambada volta a ficar reta quando estica de novo além do encurtamento da flambagem. O atrito que escorregou
 * não volta a segurar (perde energia; do lado seguro). `bars: false`: sem as molas (a dinâmica cuida delas).
 */
export function updateState(fem: Fem, st: FemState, u: Float64Array, track = true, bars = true): { stiff: boolean; forces: boolean } {
  let stiff = false;
  let forces = false;
  const N = Float64Array.from(fem.bars, (_, i) => barAxial(fem, st, u, i));
  if (bars) fem.bars.forEach((b, i) => {
    // o limite só importa perto dele: longe, nem calcula (na dinâmica isto roda a cada passo)
    if (!st.buckled[i] && !(-N[i] > 0)) return;
    const Pcr = pcrOf(fem, st, i);
    if (!st.buckled[i] && -N[i] > Pcr * (1 + 1e-6)) (st.buckled[i] = 1), (stiff = true);
    else if (st.buckled[i] && barStretch(fem, u, i) > (-Pcr / (fem.P.EA / b.Lf)) * (1 - 1e-6)) (st.buckled[i] = 0), (stiff = true);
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
  /** o estado parou de mudar */
  converged: boolean;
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
    if (!K.factor()) return { u, taut: st.taut, state: st, singular: true, converged: true };
    u = K.solve(rhs);
    const s = tieStretch(fem, u);
    const next = Uint8Array.from(s, (x, i) => (x > fem.ties[i].gap + 1e-9 ? 1 : 0));
    let changed = false;
    for (let i = 0; i < nt; i++) if (next[i] !== st.taut[i]) changed = true;
    st.taut = next;
    if (advanceState(fem, st, u)) changed = true;
    if (!changed) return { u, taut: st.taut, state: st, singular: false, converged: true };
  }
  return { u, taut: st.taut, state: st, singular: false, converged: false };
}

/** Força normal de cada barra e tirante (N; + tração) na solução u. */
export function axialForces(fem: Fem, st: FemState, u: Float64Array): Float64Array {
  const s = tieStretch(fem, u);
  const nb = fem.bars.length;
  return Float64Array.from({ length: nb + fem.ties.length }, (_, i) =>
    i < nb ? barAxial(fem, st, u, i) : st.taut[i - nb] ? fem.ties[i - nb].k * Math.max(0, s[i - nb] - fem.ties[i - nb].gap) : 0,
  );
}

/** O que a força normal muda nas cargas de dentro das barras (graus de fem), ou null se nada. */
export function loadShift(fem: Fem, st: FemState, N: ArrayLike<number>, loads: Loads, F: Float64Array) {
  fem.bars.forEach((b, i) => {
    if (st.buckled[i]) return;
    const sh = columnLoadShift(b.EI, N[i], b.Lf, loads.bar[i].loads);
    if (!sh) return;
    const fn = mat12Tvec(b.A, sh);
    for (let k = 0; k < 12; k++) if (b.dofs[k] >= 0) F[b.dofs[k]] += fn[k];
  });
}

/** Equilíbrio na forma deformada (segunda ordem), com o estado não linear. */
export interface Equilibrium {
  u: Float64Array;
  state: FemState;
  /** força normal usada na rigidez (null: só a primeira ordem, porque a estrutura não fica de pé) */
  N: Float64Array | null;
  singular: boolean;
  /** as voltas pararam de mudar */
  converged: boolean;
}

/**
 * Segunda ordem (regra M10): K(N)·u = F, com N e o estado (tirantes, atrito, molas flambadas) da própria solução, por
 * voltas até parar de mudar. K(N) é a exata da viga-coluna. Se K(N) não é positiva definida, a estrutura não fica de
 * pé com estas cargas: devolve a primeira ordem, com `N` null.
 */
export function equilibrium(fem: Fem, loads: Loads, start?: FemState): Equilibrium {
  const s = solveStatic(fem, loads.F, start);
  const first: Equilibrium = { u: s.u, state: s.state, N: null, singular: s.singular, converged: s.converged };
  if (s.singular) return first;
  const st = cloneState(s.state);
  let u = s.u;
  let N = axialForces(fem, st, u);
  for (let it = 0; it < 60; it++) {
    const K = tangent(fem, st, N);
    if (!K) return first;
    const holds = K.factor();
    const rhs = Float64Array.from(loads.F);
    stateForces(fem, st, rhs, holds);
    loadShift(fem, st, N, loads, rhs);
    if (holds) u = K.solve(rhs);
    else {
      // as diagonais esticadas de agora não seguram: a estrutura encosta para um lado até outras esticarem
      const v = leanTo(fem, st, N, rhs, u);
      if (!v) return first;
      u = v;
    }
    let changed = false;
    if (it < 40) {
      const x = tieStretch(fem, u);
      fem.ties.forEach((t, i) => {
        const on = x[i] > t.gap + 1e-9 ? 1 : 0;
        if (on !== st.taut[i]) (st.taut[i] = on), (changed = true);
      });
      if (advanceState(fem, st, u)) changed = true;
    }
    const M = axialForces(fem, st, u);
    let big = 1e-6;
    let diff = 0;
    for (let i = 0; i < M.length; i++) (big = Math.max(big, Math.abs(M[i]))), (diff = Math.max(diff, Math.abs(M[i] - N[i])));
    if (!changed && diff <= 1e-7 * big) return { u, state: st, N, singular: false, converged: true };
    N = M;
  }
  return { u, state: st, N, singular: false, converged: false };
}

/**
 * Estática completa para a tela: o equilíbrio de segunda ordem com o estado não linear, as conferências e a flambagem
 * do conjunto. Se quem flamba é uma mola sozinha (as esferas não andam), ela fica curva com essa carga (M15) e a conta
 * recomeça com o resto passando para as outras. `lambda: false`: não calcula λ quando a estrutura fica de pé (na busca
 * do "até romper", basta saber isso).
 */
export function staticFull(fem: Fem, loads: Loads, opts: { lambda?: boolean } = {}): { u: Float64Array; state: FemState; singular: boolean; report: Report; falls: boolean; second: boolean; N: Float64Array | null; converged: boolean } {
  let start: FemState | undefined;
  for (let turn = 0; ; turn++) {
    const e = equilibrium(fem, loads, start);
    const stands = !!e.N;
    const ask = (buckling: boolean) => report(fem, e.u, loads, e.state, { buckling: !e.singular && buckling, second: e.N, falls: !stands });
    const quick = opts.lambda === false && !e.singular;
    const r = ask(!quick || (!stands && !onlyLean(fem, axialForces(fem, e.state, e.u), e.state, e.u)));
    // na busca, só interessa se cai: as diagonais seguram o pior lado? (λ sai no fim, uma vez)
    const falls = !stands || (quick && (r.worst?.ratio ?? 0) < 1 && !tiesHold(fem, e.N!, e.state, e.u));
    const bi = r.bk && r.bk.lambda < 1 ? r.bk.bar : -1;
    if (bi >= 0 && turn < fem.bars.length) {
      start = freshState(fem);
      start.limit.set(e.state.limit);
      start.limit[bi] = r.bk!.lambda * Math.max(0, -axialForces(fem, e.state, e.u)[bi]) * (1 - 1e-3);
      continue;
    }
    return { u: e.u, state: e.state, singular: e.singular, report: r, falls, second: stands, N: e.N, converged: e.converged };
  }
}
