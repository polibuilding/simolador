// Flambagem do conjunto e segunda ordem (regras M10 e M12; plano §10.3, etapa 3.3).
//
// λ é quantas vezes as cargas de agora (peso próprio, cargas e vento) a estrutura aguenta antes de flambar: λ < 1 não
// fica de pé. Desde a 3.2.4 a conta é exata: a rigidez de cada mola com a força normal λ·N vem das funções de
// estabilidade (`column.ts`), e a carga crítica é o menor λ em que a matriz deixa de ser positiva definida (contagem
// de Wittrick e Williams, 1970, com as molas engastadas abaixo de 4π²EI/L²). Pega o pilar em balanço, o pórtico que
// anda de lado, a treliça que sai do plano e também a mola que flamba sozinha entre as esferas, com uma viga por mola.
//
// Caminho: um chute por cima (autovalor linear, iteração em subespaço) e a conferência pela fatoração; se o certo é
// mais baixo, a busca usa a forma do modo (quociente de Rayleigh) e termina em poucas fatorações.
import { congruent, localGeometric, localStiffness } from "./beam";
import { rotSpring, type Fem } from "./build";
import { clampedLoad, columnShapes, localColumn } from "./column";
import { dotv, subspace, unit } from "./eigen";
import { criticalOf } from "./member";
import type { Skyline } from "./skyline";
import { tieStretch, withState, type FemState } from "./solve";
import { settle, tieSpace, worstLean } from "./ties";

export interface Buckling {
  /** fator de carga crítico (λ; Infinity se as cargas não comprimem nada que flambe) */
  lambda: number;
  /** nó que mais anda no modo (−1: nenhum) */
  node: number;
  /** a mola que flamba sozinha, entre as esferas (as esferas quase não andam); −1: é o conjunto */
  bar: number;
  /** forma do modo (graus de liberdade de fem; o maior vale 1) */
  mode?: Float64Array;
}

const addTo = (K: Skyline, ds: ArrayLike<number>, M: ArrayLike<number>, m: number, scale = 1) => {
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
};

/** N/L·(I − d·dᵀ) entre os dois nós, em blocos de 3 afastados `gap` (3 no tirante, 6 na barra). */
function chord(N: number, L: number, d: ArrayLike<number>, m: number): Float64Array {
  const M = new Float64Array(m * m);
  const h = m / 2;
  for (let p = 0; p < 3; p++)
    for (let q = 0; q < 3; q++) {
      const v = (N / L) * ((p === q ? 1 : 0) - d[p] * d[q]);
      M[p * m + q] = v;
      M[(p + h) * m + q + h] = v;
      M[p * m + q + h] = -v;
      M[(p + h) * m + q] = -v;
    }
  return M;
}

/** Mudança da rigidez de uma barra (12×12, graus do nó) pela força normal N: flexão exata e braços retos. */
export function barShift(fem: Fem, bi: number, N: number, linear = false): Float64Array {
  const b = fem.bars[bi];
  const { EA } = fem.P;
  let k: Float64Array;
  if (linear) k = localGeometric(N, b.Lf);
  else {
    k = localColumn(EA, b.EI, b.EI, b.Lf, N);
    const k0 = localStiffness(EA, b.EI, b.EI, b.Lf);
    for (let i = 0; i < 144; i++) k[i] -= k0[i];
  }
  const M = congruent(k, b.A);
  // trechos retos das pontas (esfera e ligação): também carregam N; girando θ, a ponta anda θ×r e a energia é
  // N·a·|θ⊥|²/2 → N·a·(I − d·dᵀ) nas rotações da ponta (sem isso, um pilar quase rígido sobre a RC sairia com k/L_f)
  for (const [arm, r] of [[b.oa, 3], [b.ob, 9]] as const)
    for (let p = 0; p < 3; p++) for (let q = 0; q < 3; q++) M[(r + p) * 12 + r + q] += N * arm * ((p === q ? 1 : 0) - b.d[p] * b.d[q]);
  return M;
}

/**
 * Soma em K o que as forças normais λ·`axial` fazem. Devolve false se uma mola passa da carga que flamba com as duas
 * pontas presas (aí não há equilíbrio reto).
 */
function addAxial(fem: Fem, K: Skyline, axial: ArrayLike<number>, st: FemState, lambda: number): boolean {
  for (let i = 0; i < fem.bars.length; i++) {
    const b = fem.bars[i];
    if (!st.buckled[i] && -lambda * axial[i] >= clampedLoad(b.EI, b.Lf) * (1 - 1e-9)) return false;
  }
  addForces(fem, K, axial, st, lambda, 1, false);
  return true;
}

function addForces(fem: Fem, K: Skyline, axial: ArrayLike<number>, st: FemState, f: number, sign: number, linear: boolean) {
  const nb = fem.bars.length;
  for (let i = 0; i < nb; i++) {
    const N = f * axial[i];
    if (!(Math.abs(N) > 1e-12)) continue;
    const b = fem.bars[i];
    // mola flambada (M15): a flexão dela já é a flambagem; para o conjunto, só a corda (P-Δ entre as esferas)
    addTo(K, b.dofs, st.buckled[i] ? chord(N, b.L, b.d, 12) : barShift(fem, i, N, linear), 12, sign);
  }
  // giro da ponta na esfera (M14): a compressão aperta a ponta contra a esfera e a segura mais (2·fator·C·r)
  fem.fric.forEach((x, i) => {
    const C = -f * axial[x.bar];
    if (C > 1e-12 && !st.slip[i]) addTo(K, [...x.da, ...(x.db ?? [-1, -1, -1])], rotSpring(fem.P.rollC * C, x.axes), 6, sign);
  });
  // tirante esticado: a tração estabiliza
  fem.ties.forEach((t, i) => {
    const N = f * axial[nb + i];
    if (!(N > 1e-12) || !st.taut[i]) return;
    const L = Math.hypot(...[0, 1, 2].map((k) => fem.pos[3 * t.b + k] - fem.pos[3 * t.a + k]));
    addTo(K, t.dofs, chord(N, L, t.d, 6), 6, sign);
  });
}

/**
 * K do estado com as forças normais (segunda ordem), ou null se uma mola passa da carga de pontas presas. `base`: o
 * estado da parte sem forças normais, quando é outro (a dinâmica põe as molas flambadas por fora).
 */
export function tangent(fem: Fem, st: FemState, axial: ArrayLike<number>, tieK?: (i: number) => number, base = st): Skyline | null {
  const K = withState(fem, base, tieK);
  return addAxial(fem, K, axial, st, 1) ? K : null;
}

/** Esticada com mais de 0,1 mm (≈ 0,2 N): segura para os dois lados. */
const FIRM = 0.1;
/** Frouxa por mais de 1 mm: não chega a segurar. */
const FAR = 1;

/**
 * Tirantes na estabilidade: `firm` = esticados de verdade (seguram para os dois lados); `loose` = os que estão perto de
 * zero (num X sem força, todos): só seguram o lado que estica (`ties.ts`).
 */
export function tieGroups(fem: Fem, u: Float64Array): { firm: Uint8Array; loose: number[] } {
  const s = tieStretch(fem, u);
  const firm = Uint8Array.from(s, (v, i) => (v - fem.ties[i].gap > FIRM ? 1 : 0));
  const loose = fem.ties.map((_, i) => i).filter((i) => !firm[i] && s[i] > fem.ties[i].gap - FAR);
  return { firm, loose };
}
const tieStiffness = (fem: Fem, g: { firm: Uint8Array; loose: number[] }, part: number) => {
  const k = Float64Array.from(fem.ties, (t, i) => (g.firm[i] ? t.k : 0));
  for (const i of g.loose) k[i] = part * fem.ties[i].k;
  return (i: number) => k[i];
};

/** A estrutura cai só porque as diagonais frouxas não seguram o pior lado (com a média dos dois, ela ficaria de pé)? */
export function onlyLean(fem: Fem, axial: ArrayLike<number>, st: FemState, u: Float64Array): boolean {
  const g = tieGroups(fem, u);
  return g.loose.length > 0 && !!tangent(fem, st, axial, tieStiffness(fem, g, 0.5))?.factor();
}

/** Com estas forças normais, os tirantes que só puxam seguram o pior lado? (R < 1; `ties.ts`) */
export function tiesHold(fem: Fem, axial: ArrayLike<number>, st: FemState, u: Float64Array): boolean {
  const g = tieGroups(fem, u);
  if (!g.loose.length) return true;
  const K1 = tangent(fem, st, axial, tieStiffness(fem, g, 1));
  return !!K1 && K1.factor() && worstLean(fem, tieSpace(fem, K1, g.loose)).R < 1;
}

/** Equilíbrio de segunda ordem quando as diagonais esticadas de agora não seguram sozinhas (`settle`). */
export function leanTo(fem: Fem, st: FemState, axial: ArrayLike<number>, rhs: Float64Array, u: Float64Array): Float64Array | null {
  const s = tieStretch(fem, u);
  const loose = fem.ties.map((_, i) => i).filter((i) => s[i] > fem.ties[i].gap - FAR);
  if (!loose.length) return null;
  const K1 = tangent(fem, st, axial, tieStiffness(fem, { firm: new Uint8Array(fem.ties.length), loose }, 1));
  if (!K1 || !K1.factor()) return null;
  const T = tieSpace(fem, K1, loose);
  const w = worstLean(fem, T);
  if (w.R >= 1) return null;
  // um empurrão de centésimos de milímetro no pior sentido, para não parar no equilíbrio reto (instável)
  return settle(fem, K1, T, rhs, Float64Array.from(loose, (i, j) => s[i] + 0.02 * w.s[j]));
}

/**
 * Carga crítica do conjunto. `axial`: força normal de cada barra e tirante (N, + tração); `st` e `u`: o estado e os
 * deslocamentos da estática. Devolve null se não há compressão que importe.
 */
export function buckling(fem: Fem, axial: ArrayLike<number>, st: FemState, u: Float64Array): Buckling | null {
  const n = fem.K.n;
  const nb = fem.bars.length;
  // nenhuma mola passa da carga de pontas presas: começo da busca por cima; por baixo, a carga de cada mola sozinha
  let top = Infinity;
  let guess = Infinity;
  for (let i = 0; i < nb; i++) {
    const C = -axial[i];
    if (!(C > 1e-6) || st.buckled[i]) continue;
    const b = fem.bars[i];
    top = Math.min(top, clampedLoad(b.EI, b.Lf) / C);
    guess = Math.min(guess, criticalOf(fem, i, st.slip) / C);
  }
  const compressed = top < Infinity || st.buckled.some((x) => x);
  if (!compressed || n === 0) return null;
  const groups = tieGroups(fem, u);
  // tirantes frouxos pela metade: é a média dos dois lados do tombamento, um limite por cima do λ certo
  const K = withState(fem, st, tieStiffness(fem, groups, 0.5));
  const at = (l: number): Skyline | null => {
    const A = K.clone();
    return addAxial(fem, A, axial, st, l) ? A : null;
  };
  const stable = (l: number) => {
    const A = at(l);
    return A && A.factor() ? A : null;
  };
  const Kf = K.clone();
  if (!Kf.factor()) return { lambda: 0, node: -1, bar: -1 };
  // chute por cima: −K_G linear, no mesmo perfil de K
  const G = K.clone();
  G.val.fill(0);
  addForces(fem, G, axial, st, 1, -1, true);
  const first = subspace(Kf, (x) => G.mul(x), 1e-4);
  let mode = first.mode;
  let hi = Math.min(first.mu > 0 ? 1 / first.mu : Infinity, top);
  if (!(hi < Infinity)) return { lambda: Infinity, node: -1, bar: -1 };
  let lam = hi;
  if (hi >= top || !stable(hi * (1 - 1e-3))) {
    // o certo é mais baixo: cerca com fatorações; de cada λ firme, o modo sai por iteração inversa e o quociente de
    // Rayleigh dele dá um novo limite por cima (qualquer forma dá um λ maior ou igual ao crítico)
    let lo = 0;
    let L: Skyline = Kf;
    let x = Float64Array.from(mode);
    let trial = guess < hi ? guess * 0.97 : hi / 2;
    for (let it = 0; it < 40 && hi - lo > 1e-3 * hi; it++) {
      const F = stable(trial);
      if (!F) {
        hi = trial;
        trial = lo > 0 ? (lo + hi) / 2 : hi / 4;
        if (hi < 1e-5) break;
        continue;
      }
      lo = trial;
      L = F;
      // forma do modo: iteração inversa com a diferença de K entre lo e um pouco acima
      const step = Math.min(0.02 * lo, 0.5 * (hi - lo));
      const A0 = at(lo)!;
      const A1 = at(lo + step);
      if (!A1) {
        trial = (lo + hi) / 2;
        continue;
      }
      for (let k = 0; k < 6; k++) {
        const g0 = A0.mul(x);
        const g1 = A1.mul(x);
        for (let i = 0; i < n; i++) g0[i] -= g1[i];
        x = unit(L.solve(g0));
      }
      mode = x;
      // raiz de xᵀ·K(λ)·x por secante, dentro da cerca
      let a = lo;
      let qa = dotv(x, A0.mul(x));
      let b = lo + step;
      let qb = dotv(x, A1.mul(x));
      for (let k = 0; k < 4 && qa !== qb; k++) {
        const c = b - (qb * (b - a)) / (qb - qa);
        if (!(c > lo) || !(c < hi)) break;
        const Ac = at(c);
        if (!Ac) break;
        [a, qa, b, qb] = [b, qb, c, dotv(x, Ac.mul(x))];
        if (Math.abs(b - a) < 1e-4 * b) break;
      }
      if (qb <= 1e-9 * Math.abs(qa) || Math.abs(b - a) < 1e-3 * b) hi = Math.min(hi, b * (1 + 1e-6));
      trial = Math.max(hi * (1 - 8e-4), lo + 0.5 * (hi - lo));
    }
    lam = hi;
  }
  if (groups.loose.length) {
    // o pior lado (ties.ts): o λ em que R = 1, com as diagonais frouxas segurando só quando esticam
    const all = tieStiffness(fem, groups, 1);
    const scaled = new Float64Array(axial.length);
    let warm: Float64Array | null = null;
    const lean = (l: number) => {
      for (let i = 0; i < scaled.length; i++) scaled[i] = l * axial[i];
      const K1 = tangent(fem, st, scaled, all);
      if (!K1 || !K1.factor()) return { R: 2, T: null, s: warm };
      const T = tieSpace(fem, K1, groups.loose);
      const w = worstLean(fem, T, warm);
      return { R: w.R, T, s: w.s };
    };
    let top = lean(lam * (1 - 2e-3));
    if (top.R > 1) {
      warm = top.s;
      let lo = 0;
      let glo = -1; // 1 − 1/R: negativo de pé, positivo caindo
      let hi = lam;
      let ghi = 1 - 1 / top.R;
      let known = false;
      for (let it = 0; it < 30 && hi - lo > 2e-3 * hi; it++) {
        const c = known ? hi - (ghi * (hi - lo)) / (ghi - glo) : hi * 0.7;
        const l = Math.min(Math.max(c, lo + 0.02 * (hi - lo)), hi - 0.02 * (hi - lo));
        const x = lean(l);
        const g = x.R > 0 ? 1 - 1 / x.R : -10;
        if (x.R > 1) (hi = l), (ghi = g), (top = x), (warm = x.s ?? warm);
        else {
          // confere com todos os começos antes de dizer que segura
          const again: { R: number; s: Float64Array } | null = x.T ? worstLean(fem, x.T) : null;
          if (again && again.R > 1) (hi = l), (ghi = 1 - 1 / again.R), (warm = again.s), (top = { R: again.R, T: x.T, s: again.s });
          else (lo = l), (glo = g), (known = true);
        }
        if (hi < 1e-5) break;
      }
      lam = hi;
      if (top.T && top.s) {
        const m = new Float64Array(n);
        top.T.ids.forEach((id, j) => {
          const c = fem.ties[id].k * Math.min(0, top.s![j]);
          for (let i = 0; i < n; i++) m[i] += c * top.T!.Z[j][i];
        });
        mode = unit(m);
      }
    }
  }
  // quem anda no modo: os nós ou o meio de uma mola?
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
  let bar = -1;
  let bow = 3 * Math.sqrt(big);
  for (let i = 0; i < nb; i++) {
    if (!(axial[i] < -1e-6) || st.buckled[i]) continue;
    const m = bowOf(fem, i, lam * axial[i], mode);
    if (m > bow) (bow = m), (bar = i);
  }
  return { lambda: lam, node, bar, mode };
}

/** Quanto o meio da mola sai da reta entre as esferas, na forma `x`, com a força normal N. */
function bowOf(fem: Fem, bi: number, N: number, x: Float64Array): number {
  const b = fem.bars[bi];
  const ue = Array.from(b.dofs, (d) => (d >= 0 ? x[d] : 0));
  const ul = (r: number) => {
    let s = 0;
    for (let k = 0; k < 12; k++) s += b.A[r * 12 + k] * ue[k];
    return s;
  };
  const h = columnShapes(b.EI, Math.max(N, -clampedLoad(b.EI, b.Lf) * 0.999), b.Lf, b.Lf / 2);
  const v = ul(1) * h[0] + ul(5) * h[1] + ul(7) * h[2] + ul(11) * h[3];
  const w = ul(2) * h[0] - ul(4) * h[1] + ul(8) * h[2] - ul(10) * h[3];
  const R = b.R;
  const mid = (r: number) => [0, 1, 2].reduce((s, k) => s + (R[r + k] * (ue[k] + ue[6 + k])) / 2, 0);
  return Math.hypot(v - mid(3), w - mid(6));
}
