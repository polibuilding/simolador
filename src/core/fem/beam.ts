// Elemento de viga espacial (Euler–Bernoulli) com trechos rígidos nas pontas (3.1, plano §10.8).
//
// A mola do kit flete no meio e é reta nas pontas: o terminal magnético (`mola_terminal_mm`) e o raio da esfera não
// fletem, e uma RC deixa reto o trecho que ela cobre (`rc90_trecho_rigido_mm`, Oliveira 2008). Então cada barra é
// um trecho flexível de comprimento Lf entre dois braços rígidos, presos ao centro das esferas.
//
// Graus de liberdade "do nó" de uma barra: [u_a (3), θ_a (3), u_b (3), θ_b (3)], com u no centro da esfera e θ a
// rotação da PONTA DA BARRA naquele nó (cada barra tem a sua: a esfera é rótula; as ligações rígidas acoplam essas
// rotações por molas de rotação). Unidades: N, mm, rad.
import type { Vec3 } from "../model";

/** Eixos locais (linhas de R): x ao longo da barra, y e z perpendiculares. */
export function frameOf(d: Vec3): Float64Array {
  const ref: Vec3 = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let y: Vec3 = [ref[1] * d[2] - ref[2] * d[1], ref[2] * d[0] - ref[0] * d[2], ref[0] * d[1] - ref[1] * d[0]];
  const ly = Math.hypot(...y);
  y = [y[0] / ly, y[1] / ly, y[2] / ly];
  const z: Vec3 = [d[1] * y[2] - d[2] * y[1], d[2] * y[0] - d[0] * y[2], d[0] * y[1] - d[1] * y[0]];
  return Float64Array.from([...d, ...y, ...z]);
}

/** Rigidez local 12×12 (u, v, w, θx, θy, θz em cada ponta). */
export function localStiffness(EA: number, EI: number, GJ: number, L: number): Float64Array {
  const k = new Float64Array(144);
  const s = (i: number, j: number, v: number) => ((k[i * 12 + j] += v), i !== j && (k[j * 12 + i] += v));
  const a = EA / L;
  const t = GJ / L;
  const b1 = (12 * EI) / L ** 3;
  const b2 = (6 * EI) / L ** 2;
  const b3 = (4 * EI) / L;
  const b4 = (2 * EI) / L;
  s(0, 0, a); s(6, 6, a); s(0, 6, -a);
  s(3, 3, t); s(9, 9, t); s(3, 9, -t);
  // v e θz
  s(1, 1, b1); s(7, 7, b1); s(1, 7, -b1);
  s(1, 5, b2); s(1, 11, b2); s(7, 5, -b2); s(7, 11, -b2);
  s(5, 5, b3); s(11, 11, b3); s(5, 11, b4);
  // w e θy
  s(2, 2, b1); s(8, 8, b1); s(2, 8, -b1);
  s(2, 4, -b2); s(2, 10, -b2); s(8, 4, b2); s(8, 10, b2);
  s(4, 4, b3); s(10, 10, b3); s(4, 10, b4);
  return k;
}

/**
 * Rigidez geométrica local (12×12) de uma viga com força normal N (N > 0 tração): só os termos de flexão, com as
 * mesmas funções de forma da rigidez (sem o termo de torção, que faria a mola girar em torno do próprio eixo à toa).
 * Com ela, (K + λ·K_G(N))·φ = 0 dá a carga crítica do conjunto (flambagem global, plano §10.3, etapa 3.3).
 */
export function localGeometric(N: number, L: number): Float64Array {
  const k = new Float64Array(144);
  const c = N / L;
  const s = (i: number, j: number, v: number) => ((k[i * 12 + j] += c * v), i !== j && (k[j * 12 + i] += c * v));
  const a = 6 / 5, b = L / 10, d = (2 * L * L) / 15, e = -(L * L) / 30;
  // v e θz (mesmo padrão de sinais da rigidez)
  s(1, 1, a); s(7, 7, a); s(1, 7, -a);
  s(1, 5, b); s(1, 11, b); s(7, 5, -b); s(7, 11, -b);
  s(5, 5, d); s(11, 11, d); s(5, 11, e);
  // w e θy
  s(2, 2, a); s(8, 8, a); s(2, 8, -a);
  s(2, 4, -b); s(2, 10, -b); s(8, 4, b); s(8, 10, b);
  s(4, 4, d); s(10, 10, d); s(4, 10, e);
  return k;
}

/**
 * Matriz A (12×12) que leva os graus "do nó" aos locais do trecho flexível: u_flex = u_nó + θ × r (r = braço rígido,
 * do centro da esfera até o começo do trecho flexível), girado para os eixos locais.
 */
export function offsetMap(R: Float64Array, ra: Vec3, rb: Vec3): Float64Array {
  const A = new Float64Array(144);
  // bloco [u_flex] = R·(u − [r]×·θ); [θ] = R·θ
  const put = (row0: number, col0: number, M: number[]) => {
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) A[(row0 + i) * 12 + col0 + j] = M[i * 3 + j];
  };
  const Rm = Array.from(R);
  const mul = (P: number[], Q: number[]) => {
    const o = new Array(9).fill(0);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) o[i * 3 + j] += P[i * 3 + k] * Q[k * 3 + j];
    return o;
  };
  // −[r]× : (−[r]×)·θ = θ × r
  const negCross = (r: Vec3) => [0, r[2], -r[1], -r[2], 0, r[0], r[1], -r[0], 0];
  put(0, 0, Rm);
  put(0, 3, mul(Rm, negCross(ra)));
  put(3, 3, Rm);
  put(6, 6, Rm);
  put(6, 9, mul(Rm, negCross(rb)));
  put(9, 9, Rm);
  return A;
}

/** Bᵀ·K·B para matrizes 12×12 (B = A). */
export function congruent(K: Float64Array, A: Float64Array): Float64Array {
  const KA = new Float64Array(144);
  for (let i = 0; i < 12; i++)
    for (let j = 0; j < 12; j++) {
      let s = 0;
      for (let k = 0; k < 12; k++) s += K[i * 12 + k] * A[k * 12 + j];
      KA[i * 12 + j] = s;
    }
  const out = new Float64Array(144);
  for (let i = 0; i < 12; i++)
    for (let j = 0; j < 12; j++) {
      let s = 0;
      for (let k = 0; k < 12; k++) s += A[k * 12 + i] * KA[k * 12 + j];
      out[i * 12 + j] = s;
    }
  return out;
}

export const mat12vec = (M: Float64Array, x: ArrayLike<number>, out = new Float64Array(12)) => {
  for (let i = 0; i < 12; i++) {
    let s = 0;
    for (let k = 0; k < 12; k++) s += M[i * 12 + k] * x[k];
    out[i] = s;
  }
  return out;
};
export const mat12Tvec = (M: Float64Array, x: ArrayLike<number>, out = new Float64Array(12)) => {
  for (let i = 0; i < 12; i++) {
    let s = 0;
    for (let k = 0; k < 12; k++) s += M[k * 12 + i] * x[k];
    out[i] = s;
  }
  return out;
};

/**
 * Cargas nodais consistentes (locais) de uma força concentrada `p` (local) a `x` do começo do trecho flexível.
 * Com as funções de forma de Hermite, os deslocamentos nos nós saem exatos.
 */
export function pointLoadLocal(p: Vec3, x: number, L: number): Float64Array {
  const f = new Float64Array(12);
  const e = Math.min(1, Math.max(0, x / L));
  const N1 = 1 - 3 * e * e + 2 * e ** 3;
  const N2 = L * (e - 2 * e * e + e ** 3);
  const N3 = 3 * e * e - 2 * e ** 3;
  const N4 = L * (-e * e + e ** 3);
  f[0] = p[0] * (1 - e);
  f[6] = p[0] * e;
  f[1] = p[1] * N1;
  f[5] = p[1] * N2;
  f[7] = p[1] * N3;
  f[11] = p[1] * N4;
  f[2] = p[2] * N1;
  f[4] = -p[2] * N2;
  f[8] = p[2] * N3;
  f[10] = -p[2] * N4;
  return f;
}

/** Cargas nodais consistentes (locais) de uma carga uniforme `q` (N/mm, local) ao longo do trecho flexível. */
export function uniformLoadLocal(q: Vec3, L: number): Float64Array {
  const f = new Float64Array(12);
  f[0] = f[6] = (q[0] * L) / 2;
  f[1] = f[7] = (q[1] * L) / 2;
  f[5] = (q[1] * L * L) / 12;
  f[11] = -(q[1] * L * L) / 12;
  f[2] = f[8] = (q[2] * L) / 2;
  f[4] = -(q[2] * L * L) / 12;
  f[10] = (q[2] * L * L) / 12;
  return f;
}

/** Cargas nodais consistentes (locais) de uma carga que varia em linha reta, de `qa` a `qb` (N/mm, local), no trecho flexível. */
export function linearLoadLocal(qa: Vec3, qb: Vec3, L: number): Float64Array {
  const f = new Float64Array(12);
  f[0] = (L * (2 * qa[0] + qb[0])) / 6;
  f[6] = (L * (qa[0] + 2 * qb[0])) / 6;
  const L2 = L * L;
  f[1] = (L * (7 * qa[1] + 3 * qb[1])) / 20;
  f[7] = (L * (3 * qa[1] + 7 * qb[1])) / 20;
  f[5] = (L2 * (3 * qa[1] + 2 * qb[1])) / 60;
  f[11] = -(L2 * (2 * qa[1] + 3 * qb[1])) / 60;
  f[2] = (L * (7 * qa[2] + 3 * qb[2])) / 20;
  f[8] = (L * (3 * qa[2] + 7 * qb[2])) / 20;
  f[4] = -(L2 * (3 * qa[2] + 2 * qb[2])) / 60;
  f[10] = (L2 * (2 * qa[2] + 3 * qb[2])) / 60;
  return f;
}

/** Flecha de engastamento perfeito (a parte que as funções de Hermite não veem), num ponto x do trecho flexível. */
export function fixedFixedDeflection(EI: number, L: number, loads: MemberLoad[], x: number): [number, number] {
  let v = 0;
  let w = 0;
  for (const l of loads) {
    if (l.kind === "udl") {
      const k = (x * x * (L - x) ** 2) / (24 * EI);
      v += l.q[1] * k;
      w += l.q[2] * k;
    } else if (l.kind === "lin") {
      // a parte uniforme (qa) mais o triângulo que vai de 0 a qb − qa
      const s = x * x * (L - x) ** 2;
      const k = s / (24 * EI);
      const kt = (s * (x + 2 * L)) / (120 * EI * L);
      v += l.qa[1] * k + (l.qb[1] - l.qa[1]) * kt;
      w += l.qa[2] * k + (l.qb[2] - l.qa[2]) * kt;
    } else {
      const a = Math.min(L, Math.max(0, l.x));
      const b = L - a;
      const one = (xx: number, aa: number, bb: number) => (bb * bb * xx * xx * (3 * aa * L - (3 * aa + bb) * xx)) / (6 * EI * L ** 3);
      const k = x <= a ? one(x, a, b) : one(L - x, b, a);
      v += l.p[1] * k;
      w += l.p[2] * k;
    }
  }
  return [v, w];
}

/** Carga numa barra (local, no trecho flexível): concentrada em x, uniforme ou em linha reta de qa a qb. */
export type MemberLoad = { kind: "point"; x: number; p: Vec3 } | { kind: "udl"; q: Vec3 } | { kind: "lin"; qa: Vec3; qb: Vec3 };
