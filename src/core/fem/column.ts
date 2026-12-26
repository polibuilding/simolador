// Mola comprimida (viga-coluna): as funções de estabilidade exatas (Livesley e Chandler, 1956; Timoshenko e Gere,
// "Theory of Elastic Stability", cap. 1), que juntam a flexão e a força normal numa conta só (3.2.4, regras M10 e M12).
//
// A equação EI·v'''' − N·v'' = 0 (N > 0 tração) tem solução fechada, então uma viga por mola já dá o valor exato: a
// flecha de segunda ordem (P-Δ e P-δ) e a carga crítica, inclusive quando quem flamba é uma mola só, entre as esferas.
// Com a viga cúbica comum, esse caso saía até 22 % acima do certo (e, com as duas pontas presas, nem aparecia).
import type { Vec3 } from "../model";
import type { MemberLoad } from "./beam";

/** Rigidez de flexão num plano: [k11, k12, k22, k24] de [v1, θ1, v2, θ2] (k13 = −k11, k14 = k12, k23 = k34 = −k12). */
export function columnTerms(EI: number, N: number, L: number): [number, number, number, number] {
  const a = (N * L * L) / EI;
  const e = EI / L;
  if (Math.abs(a) < 1e-3) {
    // perto de zero, as fórmulas fechadas perdem casas: cúbica mais a rigidez geométrica (erro ~ a² ≈ 10⁻⁹)
    return [((12 + 1.2 * a) * e) / (L * L), ((6 + 0.1 * a) * e) / L, (4 + (2 * a) / 15) * e, (2 - a / 30) * e];
  }
  const p = Math.sqrt(Math.abs(a));
  if (a < 0) {
    const s = Math.sin(p);
    const c = Math.cos(p);
    const D = 2 - 2 * c - p * s;
    return [(e * p ** 3 * s) / D / (L * L), (e * p * p * (1 - c)) / D / L, (e * p * (s - p * c)) / D, (e * p * (p - s)) / D];
  }
  // tração: dividido por cosh para não estourar em trações enormes
  const t = Math.tanh(p);
  const h = 1 / Math.cosh(p);
  const D = 2 * h - 2 + p * t;
  return [(e * p ** 3 * t) / D / (L * L), (e * p * p * (1 - h)) / D / L, (e * p * (p - t)) / D, (e * p * (t - p * h)) / D];
}

/** Compressão que flamba o trecho flexível com as duas pontas presas (4π²EI/L²): acima dela não há equilíbrio reto. */
export const clampedLoad = (EI: number, L: number) => (4 * Math.PI ** 2 * EI) / (L * L);

/** Rigidez local 12×12 da mola com a força normal N (os mesmos graus e sinais de `localStiffness`). */
export function localColumn(EA: number, EI: number, GJ: number, L: number, N: number): Float64Array {
  const k = new Float64Array(144);
  const s = (i: number, j: number, v: number) => ((k[i * 12 + j] += v), i !== j && (k[j * 12 + i] += v));
  const a = EA / L;
  const t = GJ / L;
  const [b1, b2, b3, b4] = columnTerms(EI, N, L);
  s(0, 0, a); s(6, 6, a); s(0, 6, -a);
  s(3, 3, t); s(9, 9, t); s(3, 9, -t);
  s(1, 1, b1); s(7, 7, b1); s(1, 7, -b1);
  s(1, 5, b2); s(1, 11, b2); s(7, 5, -b2); s(7, 11, -b2);
  s(5, 5, b3); s(11, 11, b3); s(5, 11, b4);
  s(2, 2, b1); s(8, 8, b1); s(2, 8, -b1);
  s(2, 4, -b2); s(2, 10, -b2); s(8, 4, b2); s(8, 10, b2);
  s(4, 4, b3); s(10, 10, b3); s(4, 10, b4);
  return k;
}

/** As quatro formas da mola (v no ponto x para cada grau [v1, θ1, v2, θ2] = 1) com a força normal N. */
export function columnShapes(EI: number, N: number, L: number, x: number): [number, number, number, number] {
  const e = x / L;
  const a = (N * L * L) / EI;
  if (Math.abs(a) < 1e-3) return [1 - 3 * e * e + 2 * e ** 3, L * (e - 2 * e * e + e ** 3), 3 * e * e - 2 * e ** 3, L * (-e * e + e ** 3)];
  const [k11, k12, k22, k24] = columnTerms(EI, N, L);
  const k = Math.sqrt(Math.abs(N) / EI);
  const z = k * x;
  // v = v0 + θ0·x + m·C(x) + s·S(x), com m = v''(0) e s = v'''(0)
  const C = N < 0 ? (1 - Math.cos(z)) / (k * k) : (Math.cosh(z) - 1) / (k * k);
  const S = N < 0 ? (z - Math.sin(z)) / k ** 3 : (Math.sinh(z) - z) / k ** 3;
  const row1 = [k11, k12, -k11, k12];
  const row2 = [k12, k22, -k12, k24];
  return [0, 1, 2, 3].map((i) => {
    const v0 = i === 0 ? 1 : 0;
    const t0 = i === 1 ? 1 : 0;
    const m = -row2[i] / EI;
    const s = (row1[i] + N * t0) / EI;
    return v0 + t0 * x + m * C + s * S;
  }) as [number, number, number, number];
}

const GP = [0.0198550717512319, 0.1016667612931866, 0.2372337950418355, 0.4082826787521751, 0.5917173212478249, 0.7627662049581645, 0.8983332387068134, 0.9801449282487681];
const GW = [0.0506142681451881, 0.1111905172266872, 0.1568533229389436, 0.1813418916891810, 0.1813418916891810, 0.1568533229389436, 0.1111905172266872, 0.0506142681451881];

/**
 * O que a força normal muda nas cargas nodais (locais) das cargas dentro da mola: ∫ q·(forma com N − forma sem N).
 * Pelo teorema da reciprocidade, essas cargas dão os deslocamentos dos nós exatos também em segunda ordem.
 */
export function columnLoadShift(EI: number, N: number, L: number, loads: MemberLoad[]): Float64Array | null {
  if (!loads.length || Math.abs((N * L * L) / EI) < 1e-3) return null;
  const f = new Float64Array(12);
  const put = (x: number, py: number, pz: number) => {
    const h = columnShapes(EI, N, L, x);
    const h0 = columnShapes(EI, 0, L, x);
    const d = h.map((v, i) => v - h0[i]);
    f[1] += py * d[0]; f[5] += py * d[1]; f[7] += py * d[2]; f[11] += py * d[3];
    f[2] += pz * d[0]; f[4] -= pz * d[1]; f[8] += pz * d[2]; f[10] -= pz * d[3];
  };
  for (const l of loads) {
    if (l.kind === "point") put(l.x, l.p[1], l.p[2]);
    else
      GP.forEach((g, i) => {
        const w = GW[i] * L;
        const q = l.kind === "udl" ? l.q : (l.qa.map((v, k) => v + (l.qb[k] - v) * g) as Vec3);
        put(g * L, q[1] * w, q[2] * w);
      });
  }
  return f;
}

/** Ponta da mola para a carga crítica: rigidez de giro (N·mm/rad) nos dois eixos perpendiculares, com a compressão P. */
export type EndHold = (P: number) => [number, number, number];
export const FREE_END: EndHold = () => [0, 0, 0];

/** A simétrica 4×4 é positiva definida? (Cholesky) */
function positive4(A: number[][]): boolean {
  const L = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
  for (let i = 0; i < 4; i++)
    for (let j = 0; j <= i; j++) {
      let s = A[i][j];
      for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
      if (i === j) {
        if (!(s > 0)) return false;
        L[i][i] = Math.sqrt(s);
      } else L[i][j] = s / L[j][j];
    }
  return true;
}

/**
 * Carga de flambagem (N) de uma mola com as esferas das pontas paradas: trecho flexível Lf, braços retos `oa` e `ob`
 * e a rigidez de giro que cada ponta tem ([xx, xy, yy] nos dois eixos perpendiculares, que pode crescer com a
 * compressão). Exata: a menor P em que a rigidez 4×4 das duas pontas deixa de ser positiva definida.
 */
export function memberCritical(EI: number, Lf: number, oa: number, ob: number, a: EndHold = FREE_END, b: EndHold = FREE_END): number {
  const ok = (P: number) => {
    const [k11, k12, k22, k24] = columnTerms(EI, -P, Lf);
    // com as esferas paradas, girar a ponta leva o começo do trecho flexível: v1 = oa·θa, v2 = −ob·θb
    const aa = k22 + 2 * oa * k12 + oa * oa * k11 - P * oa;
    const bb = k22 + 2 * ob * k12 + ob * ob * k11 - P * ob;
    const ab = k24 + (oa + ob) * k12 + oa * ob * k11;
    const [ax, axy, ay] = a(P);
    const [bx, bxy, by] = b(P);
    return positive4([[aa + ax, axy, ab, 0], [axy, aa + ay, 0, ab], [ab, 0, bb + bx, bxy], [0, ab, bxy, bb + by]]);
  };
  let lo = 0;
  let hi = clampedLoad(EI, Lf) * (1 - 1e-9);
  if (ok(hi)) return hi;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (ok(mid)) lo = mid;
    else hi = mid;
  }
  return lo;
}
