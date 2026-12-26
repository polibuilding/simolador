// Carga de flambagem de cada mola dentro da estrutura (3.2.4, regra M12): com as esferas das pontas paradas, a mola é
// uma coluna com o giro de cada ponta seguro pelo que existe ali: as RC e CC (cada uma só nos eixos que trava), o
// ímã na esfera (M14) e as molas vizinhas, que também fletem. Sai exata, no plano mais fraco (`memberCritical`).
//
// Antes era Euler com um comprimento efetivo pelo número de pontas com ligação (1, 0,85 e 0,7): uma B12 com RC90 nas
// duas pontas "aguentava" 3,7 N, mas a RC trava um plano só; no outro, ela flamba com cerca de 1 N.
import type { Vec3 } from "../model";
import type { Fem } from "./build";
import { memberCritical, type EndHold } from "./column";

interface Around {
  /** pontas de mola em cada nó (barra e se é a ponta a) */
  ends: { bar: number; atA: boolean }[][];
  springs: number[][];
  fric: number[][];
  /** já calculadas, pelo atrito que escorregou nos dois nós */
  memo: Map<string, number>;
}
const cache = new WeakMap<Fem, Around>();

function around(fem: Fem): Around {
  let a = cache.get(fem);
  if (a) return a;
  const nn = fem.nodes.length;
  const lists = () => Array.from({ length: nn }, () => [] as number[]);
  a = { ends: Array.from({ length: nn }, () => []), springs: lists(), fric: lists(), memo: new Map() };
  fem.bars.forEach((b, i) => (a!.ends[b.a].push({ bar: i, atA: true }), a!.ends[b.b].push({ bar: i, atA: false })));
  fem.springs.forEach((s, i) => a!.springs[s.node].push(i));
  fem.fric.forEach((f, i) => a!.fric[f.node].push(i));
  cache.set(fem, a);
  return a;
}

const FLAT_HOLD = 1e8;

/** Quanto o nó segura o giro da ponta `end` da barra `bi`, nos dois eixos perpendiculares a ela. */
function holdAt(fem: Fem, ar: Around, bi: number, atA: boolean, slip: Uint8Array | null): EndHold {
  const b = fem.bars[bi];
  const node = atA ? b.a : b.b;
  const e1: Vec3 = [b.R[3], b.R[4], b.R[5]];
  const e2: Vec3 = [b.R[6], b.R[7], b.R[8]];
  // sistema das rotações do nó: a ponta estudada (0), a esfera (1) e as outras pontas (2…)
  const others = ar.ends[node].filter((e) => e.bar !== bi || e.atA !== atA);
  const n = 3 * (2 + others.length);
  const K = Array.from({ length: n }, () => new Float64Array(n));
  const slot = new Map<number, number>([[b.dofs[atA ? 3 : 9], 0]]);
  others.forEach((o, i) => {
    const bo = fem.bars[o.bar];
    slot.set(bo.dofs[o.atA ? 3 : 9], 6 + 3 * i);
    // a vizinha flete com a outra esfera como rótula: k = 3·EI·L²/((Lf + o)³ − o³), o = braço reto de lá; não segura
    // o giro em torno dela mesma
    const far = o.atA ? bo.ob : bo.oa;
    const k = (3 * bo.EI * bo.L ** 2) / ((bo.Lf + far) ** 3 - far ** 3);
    for (let p = 0; p < 3; p++) for (let q = 0; q < 3; q++) K[6 + 3 * i + p][6 + 3 * i + q] += k * ((p === q ? 1 : 0) - bo.d[p] * bo.d[q]);
  });
  const join = (sa: number, sb: number, k: number, axes: Vec3[]) => {
    for (const a of axes)
      for (let p = 0; p < 3; p++)
        for (let q = 0; q < 3; q++) {
          const v = k * a[p] * a[q];
          K[sa + p][sa + q] += v;
          if (sb < 0) continue;
          K[sb + p][sb + q] += v;
          K[sa + p][sb + q] -= v;
          K[sb + p][sa + q] -= v;
        }
  };
  for (const i of ar.springs[node]) {
    const s = fem.springs[i];
    join(slot.get(s.da[0])!, s.db ? slot.get(s.db[0])! : -1, s.k, s.axes);
  }
  let own: { axes: Vec3[]; k: number; ball: boolean } | null = null;
  for (const i of ar.fric[node]) {
    if (slip?.[i]) continue;
    const f = fem.fric[i];
    if (f.bar === bi && slot.get(f.da[0]) === 0) own = { axes: f.axes, k: f.k, ball: !!f.db };
    else join(slot.get(f.da[0])!, f.db ? 3 : -1, f.k, f.axes);
  }
  if (fem.model.flat !== undefined) for (let s = 0; s < n; s += 3) for (const k of [0, 1]) K[s + k][s + k] += FLAT_HOLD;
  for (let i = 0; i < n; i++) K[i][i] += 1e-6;
  // elimina as outras pontas: sobram a ponta estudada e a esfera
  const eliminate = (A: Float64Array[], from: number, to: number) => {
    for (let p = to - 1; p >= from; p--)
      for (let i = 0; i < p; i++) {
        const m = A[i][p] / A[p][p];
        if (m !== 0) for (let j = 0; j < p; j++) A[i][j] -= m * A[p][j];
      }
  };
  eliminate(K, 6, n);
  const grow = fem.P.rollC;
  const onAxes = (A: Float64Array[]): [number, number, number] => {
    const q = (x: Vec3, y: Vec3) => {
      let s = 0;
      for (let p = 0; p < 3; p++) for (let r = 0; r < 3; r++) s += x[p] * A[p][r] * y[r];
      return s;
    };
    return [q(e1, e1), q(e1, e2), q(e2, e2)];
  };
  if (!own) {
    eliminate(K, 3, 6);
    const v = onAxes(K);
    return () => v;
  }
  const { axes, k, ball } = own;
  return (P) => {
    const A = K.slice(0, 6).map((r) => r.slice(0, 6));
    for (const a of axes)
      for (let p = 0; p < 3; p++)
        for (let q = 0; q < 3; q++) {
          const v = (k + P * grow) * a[p] * a[q];
          A[p][q] += v;
          if (!ball) continue;
          A[3 + p][3 + q] += v;
          A[p][3 + q] -= v;
          A[3 + p][q] -= v;
        }
    eliminate(A, 3, 6);
    return onAxes(A);
  };
}

/** Carga de flambagem (N) da mola `bi`, com o atrito que já escorregou (`slip`) nas esferas das pontas. */
export function criticalOf(fem: Fem, bi: number, slip: Uint8Array | null = null): number {
  const ar = around(fem);
  const b = fem.bars[bi];
  let key = String(bi);
  if (slip) for (const nd of [b.a, b.b]) for (const i of ar.fric[nd]) if (slip[i]) key += `,${i}`;
  let v = ar.memo.get(key);
  if (v === undefined) {
    v = memberCritical(b.EI, b.Lf, b.oa, b.ob, holdAt(fem, ar, bi, true, slip), holdAt(fem, ar, bi, false, slip));
    ar.memo.set(key, v);
  }
  return v;
}
