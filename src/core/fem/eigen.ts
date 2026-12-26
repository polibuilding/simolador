// Autovalores do cálculo (3.2.4): iteração em subespaço, usada na flambagem do conjunto e na 1ª frequência.
import type { Skyline } from "./skyline";

/** Autovalores e vetores de uma simétrica pequena (Jacobi). */
function jacobi(A: number[][]): { values: number[]; vectors: number[][] } {
  const n = A.length;
  const a = A.map((r) => r.slice());
  const v: number[][] = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => Number(i === j)));
  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += a[i][j] ** 2;
    if (off < 1e-24) break;
    for (let p = 0; p < n; p++)
      for (let q = p + 1; q < n; q++) {
        if (Math.abs(a[p][q]) < 1e-300) continue;
        const th = (a[q][q] - a[p][p]) / (2 * a[p][q]);
        const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1));
        const c = 1 / Math.sqrt(t * t + 1);
        const s = t * c;
        for (let k = 0; k < n; k++) {
          const akp = a[k][p], akq = a[k][q];
          a[k][p] = c * akp - s * akq;
          a[k][q] = s * akp + c * akq;
        }
        for (let k = 0; k < n; k++) {
          const apk = a[p][k], aqk = a[q][k];
          a[p][k] = c * apk - s * aqk;
          a[q][k] = s * apk + c * aqk;
        }
        for (let k = 0; k < n; k++) {
          const vkp = v[k][p], vkq = v[k][q];
          v[k][p] = c * vkp - s * vkq;
          v[k][q] = s * vkp + c * vkq;
        }
      }
  }
  return { values: a.map((r, i) => r[i]), vectors: v };
}

export const dotv = (a: Float64Array, b: Float64Array) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
};
export const unit = (x: Float64Array) => {
  let m = 0;
  for (let i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i]));
  if (m > 0) for (let i = 0; i < x.length; i++) x[i] /= m;
  return x;
};
/** números pseudoaleatórios fixos (o resultado não muda de uma conta para outra) */
export const fixedRandom = () => {
  let seed = 12345;
  return () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) - 0.5;
};

/**
 * Maior autovalor de G·φ = μ·K·φ e o modo, por iteração em subespaço (6 vetores, Rayleigh–Ritz; Bathe). `Kf` = K
 * fatorada; `mul` = G·x. Serve à flambagem (G = −K_G, μ = 1/λ) e à 1ª frequência (G = massa, μ = 1/ω²). Vários vetores
 * de uma vez acertam também quando os primeiros modos têm valores quase iguais (X e Y numa torre quadrada). `tol`: precisão de μ.
 */
export function subspace(Kf: Skyline, mul: (x: Float64Array) => Float64Array, tol = 1e-7): { mu: number; mode: Float64Array } {
  const n = Kf.n;
  const rnd = fixedRandom();
  let p = Math.min(6, n);
  let X: Float64Array[] = Array.from({ length: p }, () => Float64Array.from({ length: n }, rnd));
  let best = 0;
  let mode: Float64Array = X[0];
  for (let it = 0; it < 40; it++) {
    // K·Y = G·X: não precisa multiplicar por K
    const KY = X.map((x) => mul(x));
    const Y = KY.map((x) => Kf.solve(x));
    const GY = Y.map((y) => mul(y));
    const Kr = Y.map((yi) => KY.map((ky) => dotv(yi, ky)));
    const Gr = Y.map((yi) => GY.map((gy) => dotv(yi, gy)));
    // Kr = L·Lᵀ; C = L⁻¹·Gr·L⁻ᵀ (simétrica); μ = autovalores de C; λ = 1/μ
    const L: number[][] = Array.from({ length: p }, () => new Array(p).fill(0));
    let bad = -1;
    for (let i = 0; i < p && bad < 0; i++)
      for (let j = 0; j <= i; j++) {
        let s = Kr[i][j];
        for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
        if (i === j) {
          if (!(s > 1e-13 * Kr[i][i])) bad = i;
          else L[i][i] = Math.sqrt(s);
        } else L[i][j] = s / L[j][j];
      }
    if (bad >= 0) {
      // G tem poucos modos (poucas massas, poucas molas comprimidas): o vetor a mais é combinação dos outros
      if (p === 1) return { mu: 0, mode };
      X = X.filter((_, i) => i !== bad);
      p--;
      continue;
    }
    const inv = (b: number[]) => {
      const x = new Array(p).fill(0);
      for (let i = 0; i < p; i++) {
        let s = b[i];
        for (let k = 0; k < i; k++) s -= L[i][k] * x[k];
        x[i] = s / L[i][i];
      }
      return x;
    };
    const W = Gr.map((row) => inv(row)); // (L⁻¹·Gr)ᵀ por linhas, pois Gr é simétrica
    const C = Array.from({ length: p }, (_, i) => inv(W.map((w) => w[i])));
    for (let i = 0; i < p; i++) for (let j = 0; j < i; j++) C[i][j] = C[j][i] = 0.5 * (C[i][j] + C[j][i]);
    const { values, vectors } = jacobi(C);
    const order = values.map((_, i) => i).sort((a, b) => values[b] - values[a]);
    // z = L⁻ᵀ·w
    const back = (w: number[]) => {
      const z = new Array(p).fill(0);
      for (let i = p - 1; i >= 0; i--) {
        let s = w[i];
        for (let k = i + 1; k < p; k++) s -= L[k][i] * z[k];
        z[i] = s / L[i][i];
      }
      return z;
    };
    X = order.map((oi) => {
      const z = back(vectors.map((r) => r[oi]));
      const x = new Float64Array(n);
      for (let j = 0; j < p; j++) for (let i = 0; i < n; i++) x[i] += z[j] * Y[j][i];
      let m = 0;
      for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(x[i]));
      if (m > 0) for (let i = 0; i < n; i++) x[i] /= m;
      return x;
    });
    const mu = values[order[0]];
    mode = X[0];
    if (it > 3 && Math.abs(mu - best) <= tol * Math.abs(mu)) {
      best = mu;
      break;
    }
    best = mu;
  }
  return { mu: best, mode };
}
