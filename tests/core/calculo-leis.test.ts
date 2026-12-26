// Leis que valem para qualquer estrutura, em estruturas sorteadas (3.2.4): equilíbrio, giro do modelo, reciprocidade de
// Maxwell–Betti, superposição, e a flambagem conferida por um limite independente.
import { describe, expect, it } from "vitest";
import { catalog } from "../../src/core/catalog";
import type { Model, Vec3 } from "../../src/core/model";
import { buildFem, type Fem } from "../../src/core/fem/build";
import { buckling, tangent } from "../../src/core/fem/buckling";
import { DynSession } from "../../src/core/fem/dynamic";
import { criticalOf } from "../../src/core/fem/member";
import { assembleLoads, type LoadCase, type Loads } from "../../src/core/fem/loads";
import { axialForces, solveStatic, staticFull } from "../../src/core/fem/solve";
import { untilFailure } from "../../src/core/fem/until";
import { loadPeak, withPeak, type Load } from "../../src/core/sim/setup";
import { randomCase } from "./sorteio";

const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);
/** soma das cargas (N) */
const total = (fem: Fem, lo: Loads, lc: LoadCase): Vec3 => {
  const s: Vec3 = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    fem.nodes.forEach((_, i) => (s[k] += lo.node[3 * i + k]));
    lo.bar.forEach((b) => (s[k] += b.feq[k] + b.feq[6 + k]));
  }
  if (lc.selfWeight) for (const p of fem.plates) s[1] -= ((catalog.pieces[fem.model.plates[p.id].code].weightG ?? 0) / 1000) * 9.81;
  return s;
};

describe("leis gerais em estruturas sorteadas", () => {
  it("equilíbrio: em segunda ordem, com atrito, tirantes e molas flambadas, a chapa segura exatamente as cargas", () => {
    let stood = 0;
    for (const s of SEEDS)
      for (const amp of [0.5, 2, 6]) {
        const { m, lc } = randomCase(s, { amp });
        const fem = buildFem(catalog, m);
        const lo = assembleLoads(fem, lc);
        const r = staticFull(fem, lo);
        expect(r.converged, `semente ${s}, ${amp}`).toBe(true);
        expect(r.u.every(Number.isFinite)).toBe(true);
        if (!r.second) continue;
        stood++;
        const F = total(fem, lo, lc);
        const e = Math.max(...F.map((v, k) => Math.abs(v + r.report.reaction[k])));
        expect(e / Math.max(0.02, Math.hypot(...F)), `semente ${s}, ${amp}`).toBeLessThan(5e-3);
      }
    expect(stood).toBeGreaterThan(60);
  });

  it("girar a estrutura em volta da vertical não muda nada (λ, forças, deslocamento)", () => {
    for (const s of SEEDS.slice(0, 15)) {
      const { m, lc: l0 } = randomCase(s, { amp: 0.7 });
      const lc = { ...l0, loads: l0.loads.filter((l) => l.dir === "-Z" || l.dir === "+Z") };
      const th = 0.7;
      const rot = (v: Vec3): Vec3 => [v[0] * Math.cos(th) - v[2] * Math.sin(th), v[1], v[0] * Math.sin(th) + v[2] * Math.cos(th)];
      const q: Model = JSON.parse(JSON.stringify(m));
      for (const n of Object.values(q.nodes)) n.pos = rot(n.pos);
      for (const c of Object.values(q.connectors)) {
        c.dirs = c.dirs.map(rot);
        if (c.side) c.side = rot(c.side);
      }
      const run = (x: Model) => {
        const fem = buildFem(catalog, x);
        return staticFull(fem, assembleLoads(fem, lc)).report;
      };
      const [a, b] = [run(m), run(q)];
      if (a.lambda !== null) expect(b.lambda! / a.lambda, `semente ${s}`).toBeCloseTo(1, 2);
      expect(Math.abs(b.maxDisp - a.maxDisp) / Math.max(0.1, a.maxDisp), `semente ${s}`).toBeLessThan(2e-3);
      a.axial.forEach((v, i) => expect(Math.abs(v - b.axial[i])).toBeLessThan(2e-3));
    }
  });

  it("Maxwell–Betti e superposição (primeira ordem, sem tirantes nem atrito que escorrega)", () => {
    const grip = { ...catalog, settings: { ...catalog.settings, atrito_contato: 1e6, ima_mola_esfera_lateral_N: 1e6 } } as typeof catalog;
    for (const s of SEEDS.slice(0, 15)) {
      const { m, lc } = randomCase(s, { ties: false });
      const fem = buildFem(grip, m);
      const A = assembleLoads(fem, { selfWeight: true, loads: [] }).F.map((v) => v * 0.05);
      const B = assembleLoads(fem, { selfWeight: false, loads: lc.loads }).F.map((v) => v * 0.05);
      const solve = (F: Float64Array) => solveStatic(fem, F).u;
      const [ua, ub, uab] = [solve(A), solve(B), solve(A.map((v, i) => v + B[i]))];
      const dot = (x: Float64Array, y: Float64Array) => x.reduce((t, v, i) => t + v * y[i], 0);
      const scale = Math.sqrt(dot(A, ua) * dot(B, ub));
      expect(Math.abs(dot(A, ub) - dot(B, ua)) / scale, `semente ${s}`).toBeLessThan(1e-6);
      const big = uab.reduce((t, v) => Math.max(t, Math.abs(v)), 0);
      expect(uab.every((v, i) => Math.abs(v - ua[i] - ub[i]) < 1e-6 * big)).toBe(true);
    }
  });

  it("λ é a fronteira: logo abaixo a rigidez é positiva definida, logo acima não; e nunca passa da carga de cada mola em mais de 0,5 %", () => {
    let seen = 0;
    for (const s of SEEDS) {
      const { m, lc } = randomCase(s, { ties: false, amp: 0.7 });
      const fem = buildFem(catalog, m);
      const st = solveStatic(fem, assembleLoads(fem, lc).F);
      const N = axialForces(fem, st.state, st.u);
      const bk = buckling(fem, N, st.state, st.u);
      if (!bk || !(bk.lambda < 500)) continue;
      seen++;
      const stable = (l: number) => tangent(fem, st.state, N.map((v) => v * l))?.factor() ?? false;
      expect(stable(bk.lambda * 0.997), `semente ${s}`).toBe(true);
      expect(stable(bk.lambda * 1.003), `semente ${s}`).toBe(false);
      fem.bars.forEach((_, i) => {
        if (N[i] < -1e-3 && !st.state.buckled[i]) expect(bk.lambda).toBeLessThan((clampOf(fem, i) / -N[i]) * 1.001);
      });
    }
    expect(seen).toBeGreaterThan(25);
  });

  it("dois métodos: quem fica de pé por pouco (λ ≈ 1,1), com diagonais que só puxam, continua de pé depois de um empurrão no ensaio no tempo", () => {
    const grip = { ...catalog, settings: { ...catalog.settings, atrito_contato: 1e6, ima_mola_esfera_lateral_N: 1e6 } } as typeof catalog;
    let seen = 0;
    for (const s of [5, 13, 43, 88, 174, 180]) {
      const { m, lc } = randomCase(s, { amp: 0.6 });
      const fem = buildFem(grip, m);
      const l0 = staticFull(fem, assembleLoads(fem, lc)).report.lambda!;
      const grow = (l: Load): Load => withPeak(l, loadPeak(l) * l0 * 0.9);
      const near = { ...lc, loads: lc.loads.map(grow) };
      const lam = staticFull(fem, assembleLoads(fem, near)).report.lambda!;
      if (!(lam > 1.02 && lam < 1.35)) continue;
      seen++;
      const d = new DynSession(fem, near, { shakeAxis: [1, 0, 0], dt: 0.002 });
      expect(d.N).not.toBeNull();
      const u0 = d.u.slice();
      for (let i = 0; i < fem.n; i++) if (fem.M[i] > 0) d.v[i] = 3 * Math.sin(17.3 * i + s);
      const far = (t: number) => {
        let x = 0;
        while (d.t < t) {
          d.step(0);
          for (let i = 0; i < fem.n; i++) if (fem.M[i] > 0) x = Math.max(x, Math.abs(d.u[i] - u0[i]));
        }
        return x;
      };
      const T = 6 / d.f1;
      const early = far(T / 2);
      expect(far(T), `semente ${s}`).toBeLessThan(early);
    }
    expect(seen).toBeGreaterThan(3);
  });

  it("até romper: um pouco menos de carga fica de pé, e a carga achada rompe", () => {
    for (const s of SEEDS.slice(0, 12)) {
      const { m, lc } = randomCase(s, { amp: 0.4 });
      const fem = buildFem(catalog, m);
      const id = lc.loads[0].id;
      const r = untilFailure(fem, lc, id);
      if (r.kind !== "rompe") continue;
      const worst = (g: number) => {
        const x = staticFull(fem, assembleLoads(fem, { ...lc, only: { id, g } }));
        return x.singular ? 9 : (x.report.worst?.ratio ?? 0);
      };
      expect(worst(r.g), `semente ${s}`).toBeGreaterThanOrEqual(1);
      expect(worst(r.g * 0.98), `semente ${s}`).toBeLessThan(1);
    }
  });
});

/** a maior carga que a mola pode ter (pontas presas): 4π²EI/Lf² */
const clampOf = (fem: Fem, i: number) => (expect(criticalOf(fem, i)).toBeGreaterThan(0), (4 * Math.PI ** 2 * fem.bars[i].EI) / fem.bars[i].Lf ** 2);
