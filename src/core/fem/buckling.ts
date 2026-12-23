// Flambagem do conjunto (2.0.0 → 3.1.0, plano §10.3, etapa 3.3; regra M12): a carga crítica da estrutura inteira,
// pelo problema de autovalor (K + λ·K_G)·φ = 0, com as forças normais da estática. λ é quantas vezes as cargas de
// agora (peso próprio, cargas e vento) a estrutura aguenta antes de flambar: λ < 1 flamba.
//
// Pega o que a conferência de cada mola (Euler, pontas travadas de lado) não pega: o pilar em balanço, o pórtico que
// desloca de lado (P-Δ) e a treliça que perde a estabilidade lateral. Uma viga por mola basta para esses modos (o
// balanço sai com erro < 1 %); a flambagem de uma mola travada nas pontas continua pela conferência de Euler.
//
// Conta: iteração em subespaço (6 vetores) com Rayleigh–Ritz e Jacobi no problema pequeno. K já fatorada pela estática.
import { congruent, localGeometric } from "./beam";
import { rotSpring, type Fem } from "./build";
import { Skyline } from "./skyline";
import { freshState, stateForces, tieStretch, withState, type FemState } from "./solve";

export interface Buckling {
  /** fator de carga crítico (λ; Infinity se as cargas não comprimem nada que flambe) */
  lambda: number;
  /** nó que mais anda no modo */
  node: number;
  /** forma do modo (graus de liberdade de fem; o maior vale 1) */
  mode?: Float64Array;
}

/** −K_G (positiva onde a compressão desestabiliza), no mesmo perfil de K. */
function geometric(fem: Fem, axial: ArrayLike<number>, taut?: Uint8Array, st?: FemState | null): Skyline {
  const bent = st?.buckled;
  const G = fem.K.clone();
  G.val.fill(0);
  const add = (ds: ArrayLike<number>, M: ArrayLike<number>, m: number) => {
    for (let i = 0; i < m; i++) {
      const di = ds[i];
      if (di < 0) continue;
      for (let j = i; j < m; j++) {
        const dj = ds[j];
        if (dj < 0) continue;
        const v = -M[i * m + j];
        if (v === 0) continue;
        if (di === dj) G.add(di, dj, i === j ? v : 2 * v);
        else G.add(di, dj, v);
      }
    }
  };
  fem.bars.forEach((b, i) => {
    const N = axial[i];
    if (!(Math.abs(N) > 1e-9)) return;
    if (bent?.[i]) {
      // mola flambada (M15): a flexão dela já é a flambagem; para o conjunto, só a corda (P-Δ entre as esferas)
      const L = b.L;
      const M = new Float64Array(144);
      for (let p = 0; p < 3; p++)
        for (let q = 0; q < 3; q++) {
          const v = (N / L) * ((p === q ? 1 : 0) - b.d[p] * b.d[q]);
          M[p * 12 + q] = v;
          M[(p + 6) * 12 + q + 6] = v;
          M[p * 12 + q + 6] = -v;
          M[(p + 6) * 12 + q] = -v;
        }
      add(b.dofs, M, 12);
      return;
    }
    add(b.dofs, congruent(localGeometric(N, b.Lf), b.A), 12);
    // trechos retos das pontas (esfera e ligação): também carregam N; girando θ, a ponta anda θ×r e a energia é
    // N·a·|θ⊥|²/2 → N·a·(I − d·dᵀ) nas rotações da ponta (sem isso, um pilar quase rígido sobre a RC sairia com k/L_f)
    for (const [arm, r0] of [[b.oa, 3], [b.ob, 9]] as const) {
      const M = new Float64Array(9);
      for (let p = 0; p < 3; p++) for (let q = 0; q < 3; q++) M[p * 3 + q] = N * arm * ((p === q ? 1 : 0) - b.d[p] * b.d[q]);
      add([b.dofs[r0], b.dofs[r0 + 1], b.dofs[r0 + 2]], M, 3);
    }
  });
  // giro da ponta na esfera (M14): a compressão aperta a ponta contra a esfera e a segura mais (fator·C·r); cresce
  // com a carga, então entra aqui (estabiliza: negativo em −K_G)
  fem.fric.forEach((f, i) => {
    const C = -axial[f.bar];
    if (!(C > 1e-9) || st?.slip[i]) return;
    add([...f.da, ...(f.db ?? [-1, -1, -1])], rotSpring(fem.P.fricFactor * C * fem.P.ballR, f.axes), 6);
  });
  // tirante esticado: N/L·(I − d·dᵀ) nas translações (a tração estabiliza)
  const nb = fem.bars.length;
  fem.ties.forEach((t, i) => {
    const N = axial[nb + i];
    if (!(N > 1e-9) || (taut && !taut[i])) return;
    const L = Math.hypot(...[0, 1, 2].map((k) => fem.pos[3 * t.b + k] - fem.pos[3 * t.a + k]));
    const M = new Float64Array(36);
    for (let p = 0; p < 3; p++)
      for (let q = 0; q < 3; q++) {
        const v = (N / L) * ((p === q ? 1 : 0) - t.d[p] * t.d[q]);
        M[p * 6 + q] = v;
        M[(p + 3) * 6 + q + 3] = v;
        M[p * 6 + q + 3] = -v;
        M[(p + 3) * 6 + q] = -v;
      }
    add(t.dofs, M, 6);
  });
  return G;
}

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

/**
 * K para a estabilidade: o giro na esfera que ainda segura entra inteiro; o que escorregou não; a mola flambada sem o
 * eixo (o estado da estática). Tirantes: os esticados inteiros; os frouxos só pelos milésimos de milímetro dos pilares
 * que encurtaram, pela metade (ao começar a tombar, eles esticam e seguram).
 */
function stabilityK(fem: Fem, st: FemState | null, taut: Uint8Array | undefined, u?: Float64Array): Skyline {
  const stretch = u ? tieStretch(fem, u) : null;
  return withState(fem, st ?? freshState(fem), (i) => {
    const t = fem.ties[i];
    if (!taut || taut[i]) return t.k;
    return stretch && stretch[i] > t.gap - 0.01 ? t.k / 2 : 0;
  });
}

/**
 * Carga crítica do conjunto. `axial`: força normal de cada barra e tirante (N, + tração), da estática; `taut`: os
 * tirantes esticados; `u`: os deslocamentos da estática. Devolve null se não há compressão que importe.
 *
 * Tirantes: o esticado entra inteiro; o que está frouxo só pelos milésimos de milímetro que os pilares encurtaram
 * (sem folga de verdade) entra pela metade: ao começar a tombar, ele estica e segura (num X, um de cada lado; é a
 * mesma ideia da 1ª frequência). O que tem folga (`diagonal_folga_mm`) não segura um começo de tombamento.
 */
export function buckling(fem: Fem, axial: ArrayLike<number>, state?: FemState | Uint8Array, u?: Float64Array): Buckling | null {
  const n = fem.K.n;
  const st = state && !(state instanceof Uint8Array) ? state : null;
  const taut = state instanceof Uint8Array ? state : st?.taut;
  const nb = fem.bars.length;
  let compressed = false;
  for (let i = 0; i < nb; i++) if (axial[i] < -1e-6) compressed = true;
  if (!compressed || n === 0) return null;
  const K = stabilityK(fem, st, taut, u);
  const Kf = K.clone();
  if (!Kf.factor()) return { lambda: 0, node: -1 };
  const G = geometric(fem, axial, taut, st);
  const p = Math.min(6, n);
  // começo: vetores pseudoaleatórios fixos (o resultado não muda de uma conta para outra)
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) - 0.5;
  let X: Float64Array[] = Array.from({ length: p }, () => Float64Array.from({ length: n }, rnd));
  let best = 0;
  let mode: Float64Array = X[0];
  for (let it = 0; it < 40; it++) {
    const Y = X.map((x) => Kf.solve(G.mul(x)));
    const KY = Y.map((y) => K.mul(y));
    const GY = Y.map((y) => G.mul(y));
    const dot = (a: Float64Array, b: Float64Array) => {
      let s = 0;
      for (let i = 0; i < n; i++) s += a[i] * b[i];
      return s;
    };
    const Kr = Y.map((yi) => KY.map((ky) => dot(yi, ky)));
    const Gr = Y.map((yi) => GY.map((gy) => dot(yi, gy)));
    // Kr = L·Lᵀ; C = L⁻¹·Gr·L⁻ᵀ (simétrica); μ = autovalores de C; λ = 1/μ
    const L: number[][] = Array.from({ length: p }, () => new Array(p).fill(0));
    let ok = true;
    for (let i = 0; i < p && ok; i++)
      for (let j = 0; j <= i; j++) {
        let s = Kr[i][j];
        for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
        if (i === j) {
          if (!(s > 1e-300)) ok = false;
          else L[i][i] = Math.sqrt(s);
        } else L[i][j] = s / L[j][j];
      }
    if (!ok) {
      // vetores ficaram dependentes: recomeça com um pouco de ruído
      X = Y.map((y) => Float64Array.from(y, (v) => v + 1e-6 * rnd()));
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
    if (it > 3 && Math.abs(mu - best) <= 1e-7 * Math.abs(mu)) {
      best = mu;
      break;
    }
    best = mu;
  }
  if (!(best > 0)) return { lambda: Infinity, node: -1 };
  // Conferência exata (3.1.0): K − λ·K_G é positiva definida para λ abaixo da carga crítica. A iteração em subespaço dá
  // um λ que nunca é menor que o de verdade (Rayleigh–Ritz) e, com muitos modos parecidos (vários pavimentos), pode
  // parar longe dele: se K − λ·K_G não fatorar um pouco abaixo dele, bisseção pela fatoração, e o modo por iteração
  // inversa logo abaixo da crítica.
  let lam = 1 / best;
  const at = (l: number): Skyline | null => {
    const A = K.clone();
    for (let i = 0; i < A.val.length; i++) A.val[i] -= l * G.val[i];
    return A.factor() ? A : null;
  };
  if (!at(lam * (1 - 1e-3))) {
    let lo = 0;
    let hi = lam;
    let A: Skyline | null = null;
    for (let it = 0; it < 40 && hi - lo > 2e-3 * hi; it++) {
      const mid = lo > 0 ? Math.sqrt(lo * hi) : hi / 8;
      const F = at(mid);
      if (F) (lo = mid), (A = F);
      else hi = mid;
      if (hi < 1e-4) break;
    }
    lam = hi;
    if (A) {
      let x = Float64Array.from({ length: n }, rnd);
      for (let it = 0; it < 12; it++) {
        const y = A.solve(G.mul(x));
        let m = 0;
        for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(y[i]));
        if (!(m > 0)) break;
        for (let i = 0; i < n; i++) y[i] /= m;
        x = y;
      }
      mode = x;
    }
    best = 1 / lam;
  }
  // nó que mais anda no modo (só as translações dos nós)
  let node = -1;
  let big = 0;
  fem.nodes.forEach((_, i) => {
    let s = 0;
    for (let k = 0; k < 3; k++) {
      const d = fem.nd[3 * i + k];
      if (d >= 0) s += mode[d] ** 2;
    }
    if (s > big) (big = s), (node = i);
  });
  return { lambda: 1 / best, node, mode };
}

/**
 * Segunda ordem (P-Δ, 3.1.0, regra M10): com as forças normais da primeira solução, (K − K_G)·u = F. A compressão
 * amolece a estrutura e o deslocamento de lado cresce (≈ 1/(1 − 1/λ)). Devolve null se não fatorar (λ < 1: não fica
 * de pé; a conferência da flambagem do conjunto diz isso).
 */
export function secondOrder(fem: Fem, F: Float64Array, st: FemState, axial: ArrayLike<number>, u0: Float64Array): Float64Array | null {
  const K = stabilityK(fem, st, st.taut, u0);
  const G = geometric(fem, axial, st.taut, st);
  for (let i = 0; i < K.val.length; i++) K.val[i] -= G.val[i];
  const rhs = Float64Array.from(F);
  stateForces(fem, st, rhs);
  if (!K.factor()) return null;
  const u = K.solve(rhs);
  for (let i = 0; i < u.length; i++) if (!Number.isFinite(u[i])) return null;
  return u;
}
