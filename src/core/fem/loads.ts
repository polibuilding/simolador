// Cargas do cálculo (3.1, plano §10.8; regras M5 e M10): peso próprio, forças, cargas distribuídas e vento nos graus do modelo.
import type { Vec3 } from "../model";
import { G, dirVector, gfToN, loadPeak, withPeak, type Load, type SimSetup } from "../sim/setup";
import { plateLoad, windForces } from "../sim/forces";
import { linearLoadLocal, mat12Tvec, pointLoadLocal, uniformLoadLocal, type MemberLoad } from "./beam";
import { cross, dot, type Fem } from "./build";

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
  const put = (bi: number, fn: Float64Array) => {
    const ds = fem.bars[bi].dofs;
    for (let k = 0; k < 12; k++) {
      bar[bi].feq[k] += fn[k];
      if (ds[k] >= 0) F[ds[k]] += fn[k];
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
      // no trecho reto da ponta: força no nó e momento na rotação da ponta, como carga da barra (o ímã a segura)
      const o = s <= b.oa ? 0 : 6;
      const arm = o ? s - b.L : s;
      const m = cross([b.d[0] * arm, b.d[1] * arm, b.d[2] * arm], f);
      const fn = new Float64Array(12);
      for (let k = 0; k < 3; k++) (fn[o + k] = f[k]), (fn[o + 3 + k] = m[k]);
      put(bi, fn);
      return;
    } else {
      bar[bi].loads.push({ kind: "point", x: s - b.oa, p: loc });
      fl = pointLoadLocal(loc, s - b.oa, b.Lf);
    }
    put(bi, mat12Tvec(b.A, fl));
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
    put(bi, fn);
  };
  // força na placa, no ponto `at` (sem ele, no centro): fora do centro, o corpo rígido recebe também o momento
  const plateAt = (pi: number, f: Vec3, at?: Vec3) => {
    const p = fem.plates[pi];
    for (let k = 0; k < 3; k++) if (p.dofs[k] >= 0) F[p.dofs[k]] += f[k];
    if (!at) return;
    const m = cross([at[0] - p.center[0], at[1] - p.center[1], at[2] - p.center[2]], f);
    for (let k = 0; k < 3; k++) if (p.dofs[3 + k] >= 0) F[p.dofs[3 + k]] += m[k];
  };
  // peso próprio (g → N): o da mola ao longo dela e o da placa nela mesma, para passarem pelos ímãs e pela flexão
  // (3.2.4; antes iam direto para as esferas); o das esferas, ligações e tirantes, nos nós. O total é o mesmo.
  if (lc.selfWeight) {
    const g = Float64Array.from(fem.massG);
    const w = (code: string) => fem.cat.pieces[code]?.weightG ?? 0;
    const down: Vec3 = [0, -1, 0];
    fem.bars.forEach((b, bi) => {
      const m = w(b.code);
      if (!(m > 0)) return;
      g[b.a] -= m / 2;
      g[b.b] -= m / 2;
      const q = ((m / 1000) * G) / b.L;
      alongBar(bi, down, q, q);
    });
    fem.plates.forEach((p, pi) => {
      const m = w(fem.model.plates[p.id]?.code ?? "");
      if (!(m > 0)) return;
      for (const c of p.corners) g[c] -= m / p.corners.length;
      plateAt(pi, [0, -(m / 1000) * G, 0]);
    });
    for (let i = 0; i < fem.nodes.length; i++) atNode(i, [0, -(g[i] / 1000) * G, 0]);
  }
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
