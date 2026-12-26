// Diagonais que só puxam, na estabilidade (3.2.4, regra M12). Num X, tombar para um lado estica uma diagonal e afrouxa a
// outra. Até a 3.2.3 a conta punha as duas pela metade: isso é a média dos dois lados, e quem decide é o pior. Uma torre
// "de pé com 1,15×" tombava no ensaio da mesa vibratória com a mesa parada.
//
// Com K₁ = a rigidez com todas as diagonais inteiras e b_i o alongamento de cada uma, a energia de um movimento u é
//   uᵀ·K₁·u − Σ k_i·mín(0, b_i·u)²
// (a frouxa devolve o que K₁ contou a mais). A estrutura fica de pé se isso é positivo para todo u, ou seja, se o maior
//   R = Σ k_i·mín(0, b_i·u)² / uᵀ·K₁·u
// é menor que 1. O numerador é convexo: a iteração u ← K₁⁻¹·Σ k_i·mín(0, b_i·u)·b_i nunca desce (método da potência
// generalizado), e a conta toda cabe numa matriz do tamanho do número de diagonais (S = Bᵀ·K₁⁻¹·B).
import type { Fem } from "./build";
import type { Skyline } from "./skyline";
import { addTieForce, tieStretch } from "./solve";

export interface TieSpace {
  /** diagonais consideradas (índices de fem.ties) */
  ids: number[];
  /** K₁⁻¹·b de cada uma */
  Z: Float64Array[];
  /** alongamento da linha i com força unitária na coluna j */
  S: Float64Array;
}

/** `K1`: rigidez com as diagonais `ids` inteiras, já fatorada. */
export function tieSpace(fem: Fem, K1: Skyline, ids: number[]): TieSpace {
  const m = ids.length;
  const S = new Float64Array(m * m);
  const Z = ids.map((id, j) => {
    const b = new Float64Array(fem.n);
    addTieForce(fem, id, 1, b, -1);
    const z = K1.solve(b);
    const s = tieStretch(fem, z);
    for (let i = 0; i < m; i++) S[i * m + j] = s[ids[i]];
    return z;
  });
  return { ids, Z, S };
}

/** Maior R (ver o topo do arquivo) e o movimento (alongamento de cada diagonal) que o dá. `start`: chute de antes. */
export function worstLean(fem: Fem, T: TieSpace, start?: Float64Array | null): { R: number; s: Float64Array } {
  const { ids, S } = T;
  const m = ids.length;
  const k = ids.map((i) => fem.ties[i].k);
  // um passo: s → S·k·mín(0, s); R(s) = Σk·mín(0,s′)²/… sai do próprio passo (quociente de Rayleigh)
  const step = (s: Float64Array): { s: Float64Array; R: number } => {
    const c = Float64Array.from(s, (v, i) => k[i] * Math.min(0, v));
    const o = new Float64Array(m);
    for (let i = 0; i < m; i++) {
      let t = 0;
      for (let j = 0; j < m; j++) t += S[i * m + j] * c[j];
      o[i] = t;
    }
    // u = K₁⁻¹·B·c: uᵀ·K₁·u = cᵀ·S·c = c·o
    let e = 0;
    let q = 0;
    let big = 0;
    for (let i = 0; i < m; i++) (e += c[i] * o[i]), (q += k[i] * Math.min(0, o[i]) ** 2), (big = Math.max(big, Math.abs(o[i])));
    if (big > 0) for (let i = 0; i < m; i++) o[i] /= big;
    return { s: o, R: e > 0 ? q / e : 0 };
  };
  const climb = (s: Float64Array, n: number) => {
    let r = step(s);
    for (let it = 1; it < n; it++) {
      const x = step(r.s);
      const done = Math.abs(x.R - r.R) < 1e-6 * x.R;
      r = x;
      if (done && it > 5) break;
    }
    return r;
  };
  if (start) return climb(start, 200);
  // começos: o movimento de cada diagonal, para os dois lados; os melhores vão até o fim
  const tries: { s: Float64Array; R: number }[] = [];
  for (let j = 0; j < m; j++)
    for (const g of [1, -1]) tries.push(climb(Float64Array.from({ length: m }, (_, i) => g * S[i * m + j]), 8));
  tries.sort((a, b) => b.R - a.R);
  let best = tries[0] ?? { s: new Float64Array(m), R: 0 };
  for (const t of tries.slice(0, 6)) {
    const r = climb(t.s, 200);
    if (r.R >= best.R) best = r;
  }
  return best;
}

/**
 * Equilíbrio K₁·u = F + B·c(s), com c = k·mín(s, folga) (o que K₁ contou a mais nas frouxas). Cada volta desce a energia
 * (a parte que se tira é convexa), então chega ao equilíbrio mesmo quando as diagonais esticadas de agora, sozinhas,
 * não seguram: a estrutura encosta um pouco para o lado e as outras esticam. `from`: alongamentos de partida.
 */
export function settle(fem: Fem, K1: Skyline, T: TieSpace, F: Float64Array, from: Float64Array): Float64Array | null {
  const { ids, S, Z } = T;
  const m = ids.length;
  const u = K1.solve(F);
  const all = tieStretch(fem, u);
  const s0 = ids.map((i) => all[i]);
  const c = new Float64Array(m);
  const limit = 10 * fem.size;
  const s = from;
  for (let it = 0; it < 20000; it++) {
    let diff = 0;
    for (let i = 0; i < m; i++) {
      const t = fem.ties[ids[i]];
      const v = t.k * Math.min(s[i], t.gap);
      diff = Math.max(diff, Math.abs(v - c[i]));
      c[i] = v;
    }
    let far = 0;
    for (let i = 0; i < m; i++) {
      let t = s0[i];
      for (let j = 0; j < m; j++) t += S[i * m + j] * c[j];
      s[i] = t;
      far = Math.max(far, Math.abs(t));
    }
    if (!(far < limit)) return null;
    if (it > 2 && diff < 1e-10) break;
  }
  for (let j = 0; j < m; j++) if (c[j]) for (let i = 0; i < u.length; i++) u[i] += c[j] * Z[j][i];
  return u;
}
