// Cálculo da estrutura (2.0.0-beta.29, plano §10.8, regras M10–M12): conferido contra contas fechadas e contra o
// balanço medido no TFG da UPC (caso V1 de casos-de-validacao.md).
import { describe, expect, it } from "vitest";
import { catalog } from "../../src/core/catalog";
import { emptyModel, type Model } from "../../src/core/model";
import { buildFem, femParams } from "../../src/core/fem/build";
import { assembleLoads, type LoadCase } from "../../src/core/fem/loads";
import { dispPoints, report, SAMPLES } from "../../src/core/fem/report";
import { fricCap, solveStatic, staticFull } from "../../src/core/fem/solve";
import { DynSession } from "../../src/core/fem/dynamic";
import { Skyline, rcm } from "../../src/core/fem/skyline";
import { untilFailure } from "../../src/core/fem/until";
import { FemEngine } from "../../src/core/fem/engine";
import { axialTone } from "../../src/ui/simScale";
import { G, gfToN, type Load } from "../../src/core/sim/setup";
import { loadTotal } from "../../src/core/sim/forces";

const M = catalog.settings.modulo_mm as number;
/** esfera rótula perfeita (sem o giro da ponta na esfera, M14): para as contas fechadas de viga */
const ideal = { ...catalog, settings: { ...catalog.settings, esfera_giro_fator: 0 } } as typeof catalog;
const none: LoadCase = { selfWeight: false, loads: [] };
const at = (lc: LoadCase, loads: Load[]): LoadCase => ({ ...lc, loads });

describe("cor da força normal (M18)", () => {
  it("pelo valor, entre as pontas; nas duas cores, só o sinal (e cinza sem força)", () => {
    expect(axialTone(-0.5, [1, 2], false)).toBe(-0.5);
    expect(axialTone(0.5, [1, 2], false)).toBe(0.25);
    expect(axialTone(-9, [1, 2], false)).toBe(-1);
    expect([-0.5, -0.002, 0.002, 9].map((n) => axialTone(n, [1, 2], true))).toEqual([-1, -1, 1, 1]);
    expect(axialTone(1e-6, [1, 2], true)).toBe(0);
  });
});

describe("resolvedor em perfil", () => {
  it("resolve um sistema simétrico positivo e bate com a multiplicação", () => {
    const n = 6;
    const first = Int32Array.from([0, 0, 1, 0, 2, 3]);
    const K = new Skyline(first);
    for (let j = 0; j < n; j++) {
      K.add(j, j, 10 + j);
      if (j > first[j]) K.add(first[j], j, -1.5);
      if (j - 1 >= first[j]) K.add(j - 1, j, 0.7);
    }
    const x = Float64Array.from([1, -2, 3, 0.5, -1, 2]);
    const b = K.mul(x);
    const F = K.clone();
    expect(F.factor()).toBe(true);
    const y = F.solve(b);
    for (let i = 0; i < n; i++) expect(y[i]).toBeCloseTo(x[i], 10);
  });
  it("Cuthill–McKee devolve todos os vértices uma vez", () => {
    const adj = [[1], [0, 2], [1, 3], [2], [5], [4]];
    expect([...rcm(adj)].sort()).toEqual([0, 1, 2, 3, 4, 5]);
  });
});

/** pilar B6 em GC + RC90 na base (no plano X; com `both`, outra no plano Z), esfera em cima */
function cantilever(both = false): Model {
  const m = emptyModel();
  m.nodes = { g: { id: "g", kind: "support", pos: [3, 0, 3] }, t: { id: "t", kind: "sphere", pos: [3, 6, 3] } };
  m.members = { p: { id: "p", code: "B6", a: "g", b: "t" } };
  m.connectors = { r: { id: "r", code: "RC90", node: "g", dirs: [[0, 1, 0], [1, 0, 0]], base: true } };
  if (both) m.connectors.s = { id: "s", code: "RC90", node: "g", dirs: [[0, 1, 0], [0, 0, 1]], base: true };
  return m;
}

/** a mesma conta à mão: mola da RC na base + trecho flexível engastado com braço rígido na ponta */
function cantileverByHand(Pn: number, kRot?: number) {
  const p = femParams(catalog);
  const L = 6 * M;
  const oa = p.ballR + Math.max(p.terminal, p.rcRigid);
  const ob = p.ballR + p.terminal;
  const Lf = L - oa - ob;
  const EI = p.EI;
  const spring = ((Pn * L) / (kRot ?? p.kRc)) * L;
  const flexEnd = (Pn * Lf ** 3) / (3 * EI) + (Pn * ob * Lf ** 2) / (2 * EI);
  const rotEnd = (Pn * Lf ** 2) / (2 * EI) + (Pn * ob * Lf) / EI;
  return spring + flexEnd + rotEnd * ob;
}

describe("estática", () => {
  it("balanço com RC90 na base: bate com a conta à mão (mola da RC + trechos rígidos)", () => {
    const m = cantilever();
    const fem = buildFem(catalog, m);
    const P = gfToN(11);
    const lc = at(none, [{ id: "1", kind: "no", node: "t", dir: "+X", g: 11 }]);
    const loads = assembleLoads(fem, lc);
    const s = solveStatic(fem, loads.F);
    const u = s.u[fem.nd[3 * fem.index.get("t")!]];
    expect(u).toBeCloseTo(cantileverByHand(P), 2);
  });
  it("V1 (TFG): B6 em GC + RC90 com 11 g na ponta abaixa 8,0 mm (±10 %)", () => {
    const fem = buildFem(catalog, cantilever());
    const loads = assembleLoads(fem, at(none, [{ id: "1", kind: "no", node: "t", dir: "+X", g: 11 }]));
    const u = solveStatic(fem, loads.F).u[fem.nd[3 * fem.index.get("t")!]];
    expect(u).toBeGreaterThan(7.2);
    expect(u).toBeLessThan(8.8);
  });
  it("biapoiada com força no meio: P/(6EI)·((L/2)³ − a³), com os braços rígidos a", () => {
    const m = emptyModel();
    m.nodes = { a: { id: "a", kind: "support", pos: [0, 6, 0] }, b: { id: "b", kind: "support", pos: [12, 6, 0] } };
    m.members = { v: { id: "v", code: "B12", a: "a", b: "b" } };
    const fem = buildFem(ideal, m);
    const loads = assembleLoads(fem, at(none, [{ id: "1", kind: "barra", member: "v", t: 0.5, dir: "-Z", g: 20 }]));
    const s = solveStatic(fem, loads.F);
    const d = dispPoints(fem, s.u, loads);
    const mid = SAMPLES / 2;
    const p = femParams(catalog);
    const a = p.ballR + p.terminal;
    const L = 12 * M;
    const exact = (gfToN(20) / (6 * p.EI)) * ((L / 2) ** 3 - a ** 3);
    expect(-d[mid * 3 + 1]).toBeCloseTo(exact, 3);
  });
  it("carga distribuída em triângulo na viga biapoiada: flecha da conta fechada; e igual a muitas forças pequenas somadas", () => {
    const m = emptyModel();
    m.nodes = { g1: { id: "g1", kind: "support", pos: [0, 0, 0] }, g2: { id: "g2", kind: "support", pos: [12, 0, 0] } };
    m.members = { v: { id: "v", code: "B12", a: "g1", b: "g2" } };
    const fem = buildFem(ideal, m);
    const p = femParams(catalog);
    const L = 12 * M;
    const solve = (loads: Load[]) => {
      const l = assembleLoads(fem, at(none, loads));
      const s = solveStatic(fem, l.F);
      return { u: s.u, d: dispPoints(fem, s.u, l), r: report(fem, s.u, l, s.taut) };
    };
    const [q0, q1] = [1, 4]; // g/cm
    const A = solve([{ id: "1", kind: "linha", member: "v", q0, q1, dir: "-Z" }]);
    // trabalho virtual: ∫ M·m/EI no trecho que flete (as pontas são retas), com a força de 1 no meio
    const w = (x: number) => (gfToN(q0) + ((gfToN(q1) - gfToN(q0)) * x) / L) / 10; // N/mm
    const [w0, w1] = [w(0), w(L)];
    const Ra = (L * (2 * w0 + w1)) / 6;
    const Mx = (x: number) => Ra * x - (w0 * x * x) / 2 - ((w1 - w0) * x ** 3) / (6 * L);
    const a = p.ballR + p.terminal;
    const n = 20000;
    let mid = 0;
    for (let i = 0; i < n; i++) {
      const x = a + ((L - 2 * a) * (i + 0.5)) / n;
      mid += (Mx(x) * Math.min(x, L - x)) / 2 / p.EI * ((L - 2 * a) / n);
    }
    expect(-A.d[(SAMPLES / 2) * 3 + 1]).toBeCloseTo(mid, 3);
    // as GC seguram a carga toda
    expect(A.r.reaction[1]).toBeCloseTo(((w0 + w1) * L) / 2, 5);
    // 400 forças concentradas somam a mesma deformada
    const N = 400;
    const many = Array.from({ length: N }, (_, i): Load => {
      const t = (i + 0.5) / N;
      return { id: `p${i}`, kind: "barra", member: "v", t, dir: "-Z", g: ((q0 + (q1 - q0) * t) * L) / 10 / N };
    });
    const B = solve(many);
    for (let k = 0; k < A.d.length; k++) expect(A.d[k]).toBeCloseTo(B.d[k], 2);
  });
  it("carga distribuída na placa: em triângulo, o lado cheio desce mais e as GC seguram o total; até romper mantém a forma", () => {
    const m = emptyModel();
    const C = [[3, 3], [9, 3], [9, 9], [3, 9]];
    C.forEach(([x, z], i) => {
      m.nodes[`g${i}`] = { id: `g${i}`, kind: "support", pos: [x, 0, z] };
      m.nodes[`t${i}`] = { id: `t${i}`, kind: "sphere", pos: [x, 6, z] };
      m.members[`p${i}`] = { id: `p${i}`, code: "B6", a: `g${i}`, b: `t${i}` };
      m.connectors[`r${i}`] = { id: `r${i}`, code: "RC90", node: `g${i}`, dirs: [[0, 1, 0], [1, 0, 0]], base: true };
      m.connectors[`s${i}`] = { id: `s${i}`, code: "RC90", node: `g${i}`, dirs: [[0, 1, 0], [0, 0, 1]], base: true };
    });
    m.plates = { q: { id: "q", code: "P6x6", corners: ["t0", "t1", "t2", "t3"] } };
    const fem = buildFem(catalog, m);
    const l: Load = { id: "1", kind: "placa", plate: "q", q0: 0, q1: 0.5, from: 0, dir: "-Z" };
    const loads = assembleLoads(fem, at(none, [l]));
    const s = solveStatic(fem, loads.F);
    const r = report(fem, s.u, loads, s.state);
    expect(r.reaction[1]).toBeCloseTo(gfToN(loadTotal(catalog, m, l)), 4);
    const axial = (id: string) => -r.axial[fem.barOf.get(id)!];
    expect(axial("p2")).toBeGreaterThan(axial("p0") * 1.5);
    expect(axial("p2")).toBeCloseTo(axial("p3"), 3);
    const res = untilFailure(fem, at(none, [l]), "1");
    expect(res.kind).toBe("rompe");
    if (res.kind === "rompe") {
      const k = assembleLoads(fem, { ...at(none, [l]), only: { id: "1", g: res.g } });
      const k0 = Math.max(...loads.F.map(Math.abs));
      expect(Math.max(...k.F.map(Math.abs)) / k0).toBeCloseTo(res.g / 0.5, 6);
    }
  });
  it("pórtico com uma diagonal: segura para um lado (folga + alongamento); para o outro vira mecanismo (esferas rótulas)", () => {
    const m = emptyModel();
    m.nodes = {
      g1: { id: "g1", kind: "support", pos: [0, 0, 0] }, g2: { id: "g2", kind: "support", pos: [6, 0, 0] },
      a: { id: "a", kind: "sphere", pos: [0, 6, 0] }, b: { id: "b", kind: "sphere", pos: [6, 6, 0] },
    };
    m.members = {
      p1: { id: "p1", code: "B6", a: "g1", b: "a" }, p2: { id: "p2", code: "B6", a: "g2", b: "b" },
      v: { id: "v", code: "B6", a: "a", b: "b" }, d: { id: "d", code: "D6x6", a: "g1", b: "b" },
    };
    const fem = buildFem(ideal, m);
    const p = femParams(catalog);
    const P = 0.1;
    const g = (P / 9.80665) * 1000;
    const push = assembleLoads(fem, at(none, [{ id: "1", kind: "no", node: "a", dir: "+X", g }]));
    const s = solveStatic(fem, push.F);
    const ux = s.u[fem.nd[3 * fem.index.get("a")!]];
    const expected = Math.SQRT2 * (p.gapDiag + (Math.SQRT2 * P) / p.kDiag);
    expect(ux).toBeCloseTo(expected, 1);
    const r = report(fem, s.u, push, s.taut);
    expect(r.failures.find((f) => f.kind === "mecanismo")).toBeUndefined();
    const back = assembleLoads(fem, at(none, [{ id: "1", kind: "no", node: "a", dir: "-X", g }]));
    const s2 = solveStatic(fem, back.F);
    expect(report(fem, s2.u, back, s2.taut).failures[0]?.kind).toBe("mecanismo");
  });
  it("placa: corpo rígido (os cantos andam juntos) e a carga nela vai para a estrutura", () => {
    const m = emptyModel();
    const C = [[3, 3], [9, 3], [9, 9], [3, 9]];
    C.forEach(([x, z], i) => {
      m.nodes[`g${i}`] = { id: `g${i}`, kind: "support", pos: [x, 0, z] };
      m.nodes[`t${i}`] = { id: `t${i}`, kind: "sphere", pos: [x, 6, z] };
      m.members[`p${i}`] = { id: `p${i}`, code: "B6", a: `g${i}`, b: `t${i}` };
      m.connectors[`r${i}`] = { id: `r${i}`, code: "RC90", node: `g${i}`, dirs: [[0, 1, 0], [1, 0, 0]], base: true };
      m.connectors[`s${i}`] = { id: `s${i}`, code: "RC90", node: `g${i}`, dirs: [[0, 1, 0], [0, 0, 1]], base: true };
    });
    m.plates = { q: { id: "q", code: "P6x6", corners: ["t0", "t1", "t2", "t3"] } };
    const fem = buildFem(catalog, m);
    const loads = assembleLoads(fem, at(none, [{ id: "1", kind: "no", node: "t0", dir: "+X", g: 5 }]));
    const s = solveStatic(fem, loads.F);
    // corpo rígido: os lados da placa não mudam de comprimento (ela pode transladar e girar)
    const d = (i: number) => [0, 1, 2].map((k) => s.u[fem.nd[3 * fem.index.get(`t${i}`)! + k]]);
    for (const [i, j] of [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2]]) {
      const pi = m.nodes[`t${i}`].pos;
      const pj = m.nodes[`t${j}`].pos;
      const e = [0, 1, 2].map((k) => pj[k] - pi[k]);
      const L = Math.hypot(...e);
      const stretch = [0, 1, 2].reduce((acc, k) => acc + (d(j)[k] - d(i)[k]) * (e[k] / L), 0);
      expect(Math.abs(stretch)).toBeLessThan(1e-3 * Math.hypot(...d(0)));
    }
    expect(d(0)[0]).toBeGreaterThan(0);
    // as quatro GC dividem a força de lado
    const r = report(fem, s.u, loads, s.taut);
    expect(r.reaction[0]).toBeCloseTo(-gfToN(5), 4);
  });
  it("peso próprio: a soma das reações é o peso", () => {
    const m = cantilever();
    const fem = buildFem(catalog, m);
    const loads = assembleLoads(fem, { selfWeight: true, loads: [] });
    const s = solveStatic(fem, loads.F);
    const r = report(fem, s.u, loads, s.taut);
    const total = fem.massG.reduce((a, b) => a + b, 0);
    expect(r.reaction[1]).toBeCloseTo(gfToN(total), 5);
  });
  it("rompimento: a RC90 escorrega primeiro no balanço; até romper acha a carga", () => {
    const m = cantilever();
    const fem = buildFem(catalog, m);
    const p = femParams(catalog);
    const res = untilFailure(fem, { selfWeight: false, loads: [{ id: "1", kind: "no", node: "t", dir: "+X", g: 5 }] }, "1");
    expect(res.kind).toBe("rompe");
    if (res.kind !== "rompe") return;
    // M = P·L na mola da RC: rompe com P = M_solta / L
    expect(gfToN(res.g)).toBeCloseTo(p.mRc / (6 * M), 2);
    expect(res.check.kind).toBe("rc");
  });
  it("flambagem: B12 entre GC e esfera ≈ 95 g com a rótula perfeita e ≈ 125 g com o giro na esfera (V6)", () => {
    const m = emptyModel();
    m.nodes = { a: { id: "a", kind: "support", pos: [0, 0, 0] }, b: { id: "b", kind: "sphere", pos: [0, 12, 0] } };
    m.members = { c: { id: "c", code: "B12", a: "a", b: "b" } };
    const grams = (cat: typeof catalog) => (buildFem(cat, m).bars[0].Pcr / 9.81) * 1000;
    // com as pontas retas, a mola flamba entre os comprimentos de esfera a esfera (94 g) e só do trecho flexível (123 g)
    expect(grams(ideal)).toBeGreaterThan(93);
    expect(grams(ideal)).toBeLessThan(96);
    expect(grams(catalog)).toBeGreaterThan(118);
    expect(grams(catalog)).toBeLessThan(130);
  });
  it("a RC90 segura a mola num plano só: no outro, a B12 flamba quase como sem ligação (3.2.4)", () => {
    const m = emptyModel();
    m.nodes = {
      a: { id: "a", kind: "support", pos: [0, 0, 0] }, b: { id: "b", kind: "support", pos: [12, 0, 0] },
      c: { id: "c", kind: "sphere", pos: [0, 12, 0] }, d: { id: "d", kind: "sphere", pos: [12, 12, 0] },
    };
    m.members = { p: { id: "p", code: "B12", a: "a", b: "c" }, q: { id: "q", code: "B12", a: "b", b: "d" }, v: { id: "v", code: "B12", a: "c", b: "d" } };
    const free = buildFem(catalog, m).bars[0].Pcr;
    m.connectors = {
      r: { id: "r", code: "RC90", node: "a", dirs: [[0, 1, 0], [1, 0, 0]], base: true },
      s: { id: "s", code: "RC90", node: "c", dirs: [[0, -1, 0], [1, 0, 0]] },
    };
    const held = buildFem(catalog, m).bars[0].Pcr;
    // antes: 3,73 N (Euler com K = 0,7, como se travasse nos dois planos)
    expect(held).toBeLessThan(1.8);
    // e pôr uma ligação nunca deixa a mola mais fraca
    expect(held).toBeGreaterThan(free * 0.95);
  });
  it("o peso da mola e o da placa passam pela mola e pelos cantos; a reação é o peso todo", () => {
    const m = emptyModel();
    m.nodes = { a: { id: "a", kind: "support", pos: [0, 0, 0] }, b: { id: "b", kind: "support", pos: [12, 0, 0] } };
    m.members = { v: { id: "v", code: "B12", a: "a", b: "b" } };
    const fem = buildFem(ideal, m);
    const loads = assembleLoads(fem, { selfWeight: true, loads: [] });
    const s = staticFull(fem, loads);
    const b = fem.bars[0];
    const q = ((catalog.pieces.B12.weightG! / 1000) * G) / b.L;
    const mid = dispPoints(fem, s.u, loads)[3 * (SAMPLES / 2) + 1];
    // viga biapoiada com pontas retas: entre a flecha do trecho flexível e a do vão inteiro
    expect(-mid).toBeGreaterThan((5 * q * b.Lf ** 4) / (384 * b.EI));
    expect(-mid).toBeLessThan((5 * q * b.L ** 4) / (384 * b.EI));
    expect(s.report.reaction[1]).toBeCloseTo((fem.massG.reduce((x, y) => x + y, 0) / 1000) * G, 4);
    // cada ímã segura de lado metade do peso da mola
    expect(s.report.memberUtil[0]).toBeCloseTo((q * b.L) / 2 / fem.P.capBarShear, 2);
  });
});

describe("flambagem do conjunto (3.3)", () => {
  const top = (g: number): LoadCase => ({ selfWeight: false, loads: [{ id: "a", kind: "no", node: "t", dir: "-Z", g } as Load] });
  /** B12 em pé na GC, topo livre; RC90 na base nas duas direções (balanço nos dois planos) */
  const pillar = (stiff: boolean) => {
    const m = emptyModel();
    m.nodes = { g: { id: "g", kind: "support", pos: [3, 0, 3] }, t: { id: "t", kind: "sphere", pos: [3, 12, 3] } };
    m.members = { p: { id: "p", code: "B12", a: "g", b: "t", ...(stiff ? { stiff: true } : {}) } };
    m.connectors = {
      r: { id: "r", code: "RC90", node: "g", dirs: [[0, 1, 0], [1, 0, 0]], base: true },
      s: { id: "s", code: "RC90", node: "g", dirs: [[0, 1, 0], [0, 0, 1]], base: true },
    };
    return m;
  };
  it("barra quase rígida sobre as molas de rotação das RC: P = k/L", () => {
    const fem = buildFem(catalog, pillar(true));
    const p = femParams(catalog);
    const lc = top(10);
    const loads = assembleLoads(fem, lc);
    const s = solveStatic(fem, loads.F);
    const r = report(fem, s.u, loads, s.taut, { buckling: true });
    const Pcr = gfToN(10) * (r.lambda ?? 0);
    // as duas RC90 seguram no plano do modo: a mola de uma e a de "fora do plano" da outra; a mola enrijecida ainda
    // flete um pouco: um pouco abaixo de k/L
    const kL = (p.kRc + p.kRcOut) / (12 * M);
    expect(Pcr).toBeLessThan(kL * 1.001);
    expect(Pcr).toBeGreaterThan(kL * 0.9);
  });
  it("V7: pilar B12 em balanço flamba com ≈ 25–30 g (a conferência de cada mola dava 207 g)", () => {
    const fem = buildFem(catalog, pillar(false));
    const res = untilFailure(fem, top(10), "a");
    expect(res.kind).toBe("rompe");
    if (res.kind !== "rompe") return;
    expect(res.check.kind).toBe("flambagem");
    expect(res.g).toBeGreaterThan(20);
    expect(res.g).toBeLessThan(35);
  });
  it("pórtico de esferas (GC sem RC90) não fica de pé com o peso próprio", () => {
    const m = emptyModel();
    m.nodes = {
      g1: { id: "g1", kind: "support", pos: [3, 0, 3] }, g2: { id: "g2", kind: "support", pos: [9, 0, 3] },
      a: { id: "a", kind: "sphere", pos: [3, 6, 3] }, b: { id: "b", kind: "sphere", pos: [9, 6, 3] },
    };
    m.members = { c1: { id: "c1", code: "B6", a: "g1", b: "a" }, c2: { id: "c2", code: "B6", a: "g2", b: "b" }, v: { id: "v", code: "B6", a: "a", b: "b" } };
    const fem = buildFem(catalog, m);
    const loads = assembleLoads(fem, { selfWeight: true, loads: [] });
    const s = solveStatic(fem, loads.F);
    const r = report(fem, s.u, loads, s.taut, { buckling: true });
    expect(r.worst?.kind).toBe("flambagem");
    expect(r.worst?.text).toMatch(/não fica de pé/);
  });
  it("tração não flamba: pendurado, sem flambagem do conjunto", () => {
    const m = emptyModel();
    m.nodes = { g: { id: "g", kind: "support", pos: [3, 12, 3] }, t: { id: "t", kind: "sphere", pos: [3, 0, 3] } };
    m.members = { p: { id: "p", code: "B12", a: "g", b: "t" } };
    const fem = buildFem(catalog, m);
    const loads = assembleLoads(fem, top(20));
    const s = solveStatic(fem, loads.F);
    expect(report(fem, s.u, loads, s.taut, { buckling: true }).lambda).toBeNull();
  });
});

describe("dinâmica", () => {
  it("mesa sozinha: vibração livre com a frequência e o amortecimento da aba Física", () => {
    const m = emptyModel();
    m.nodes = { g: { id: "g", kind: "support", pos: [3, 0, 3] } };
    const fem = buildFem(catalog, m, { tableAxis: [1, 0, 0] });
    const p = femParams(catalog);
    const Mt = (p.tableMass + fem.massG[0]) * 1e-6;
    const f = Math.sqrt(p.tableK / 1000 / Mt) / (2 * Math.PI);
    const ses = new DynSession(fem, none, { tableV0: 100, dt: 0.0005 });
    expect(ses.f1).toBeCloseTo(f, 3);
    // primeiro pico ≈ V0/ω (um pouco menos, pelo amortecimento)
    let peak = 0;
    for (let i = 0; i < 400; i++) (ses.step(), (peak = Math.max(peak, ses.base())));
    const w = 2 * Math.PI * f;
    expect(peak).toBeLessThan(100 / w);
    expect(peak).toBeGreaterThan(0.8 * (100 / w));
  });
  it("balanço com esfera: 1ª frequência ≈ √(k/m)/2π da conta à mão (5–6 Hz no TFG)", () => {
    const m = cantilever(true);
    const fem = buildFem(catalog, m);
    const ses = new DynSession(fem, none, {});
    // rigidez lateral da conta à mão e a massa do topo; com as duas RC90, a de lado soma a rigidez "fora do plano"
    const p = femParams(catalog);
    const k = gfToN(1) / cantileverByHand(gfToN(1), p.kRc + p.kRcOut);
    const mt = fem.massG[fem.index.get("t")!] * 1e-6;
    expect(ses.f1).toBeCloseTo(Math.sqrt(k / mt) / (2 * Math.PI), 1);
    expect(ses.f1).toBeGreaterThan(3);
    expect(ses.f1).toBeLessThan(8);
  });
  it("base vibrando na ressonância cresce; longe dela, quase nada", () => {
    const m = cantilever(true);
    const fem = buildFem(catalog, m);
    const run = (f: number) => {
      const ses = new DynSession(fem, none, { shakeAxis: [1, 0, 0] });
      let peak = 0;
      const top = fem.nd[3 * fem.index.get("t")!];
      const w = 2 * Math.PI * f;
      for (let i = 0; i < 3000; i++) {
        ses.step(-1 * w * w * Math.sin(w * ses.t));
        peak = Math.max(peak, Math.abs(ses.u[top]));
      }
      return peak;
    };
    const f1 = new DynSession(fem, none, {}).f1;
    expect(run(f1)).toBeGreaterThan(5 * run(f1 / 4));
  });
});

describe("ponta da mola na esfera e mola flambada (3.1.0, M14 e M15)", () => {
  const portal = (): Model => {
    const m = emptyModel();
    m.nodes = {
      g1: { id: "g1", kind: "support", pos: [3, 0, 3] }, g2: { id: "g2", kind: "support", pos: [9, 0, 3] },
      a: { id: "a", kind: "sphere", pos: [3, 6, 3] }, b: { id: "b", kind: "sphere", pos: [9, 6, 3] },
    };
    m.members = { c1: { id: "c1", code: "B6", a: "g1", b: "a" }, c2: { id: "c2", code: "B6", a: "g2", b: "b" }, v: { id: "v", code: "B6", a: "a", b: "b" } };
    return m;
  };
  it("a rigidez do giro é ímã × raio (sem carga) e a esfera ganha rotações só com duas pontas ou mais", () => {
    const p = femParams(catalog);
    expect(p.kFric).toBeCloseTo(p.capBar * p.ballR, 6);
    const fem = buildFem(catalog, portal());
    // 2 GC (uma ponta cada, contra a chapa) + 2 esferas com 2 pontas cada
    expect(fem.fric.length).toBe(6);
    expect(fem.fric.filter((f) => f.db === null).length).toBe(2);
  });
  it("biapoiada em GC: o giro segura um pouco (flecha entre a rotulada e a engastada)", () => {
    const m = emptyModel();
    m.nodes = { a: { id: "a", kind: "support", pos: [0, 6, 0] }, b: { id: "b", kind: "support", pos: [12, 6, 0] } };
    m.members = { v: { id: "v", code: "B12", a: "a", b: "b" } };
    const mid = (cat: typeof catalog) => {
      const fem = buildFem(cat, m);
      const loads = assembleLoads(fem, at(none, [{ id: "1", kind: "barra", member: "v", t: 0.5, dir: "-Z", g: 20 }]));
      const s = solveStatic(fem, loads.F);
      return -dispPoints(fem, s.u, loads)[(SAMPLES / 2) * 3 + 1];
    };
    const pinned = mid(ideal);
    const real = mid(catalog);
    expect(real).toBeLessThan(pinned);
    expect(real).toBeGreaterThan(0.5 * pinned);
  });
  it("o giro escorrega acima de atrito × (ímã + compressão) × raio: vira rótula com esse momento", () => {
    const m = portal();
    const fem = buildFem(catalog, m);
    const push = (g: number) => {
      const loads = assembleLoads(fem, at(none, [{ id: "1", kind: "no", node: "a", dir: "+X", g }]));
      return solveStatic(fem, loads.F);
    };
    expect(push(2).state.slip.some(Boolean)).toBe(false);
    const big = push(40);
    expect(big.state.slip.some(Boolean)).toBe(true);
    const i = big.state.slip.indexOf(1);
    const cap = fricCap(fem, 0);
    expect(Math.hypot(big.state.slipM[3 * i], big.state.slipM[3 * i + 1], big.state.slipM[3 * i + 2])).toBeGreaterThan(0.5 * cap);
  });
  it("pórtico de esferas: tomba com um empurrão pequeno (a GC é rótula; o giro na esfera segura pouco)", () => {
    const fem = buildFem(catalog, portal());
    const res = untilFailure(fem, { selfWeight: false, loads: [{ id: "1", kind: "no", node: "a", dir: "+X", g: 1 }] }, "1");
    expect(res.kind).toBe("rompe");
    if (res.kind === "rompe") expect(res.g).toBeLessThan(30);
  });
  it("mola flambada fica com a carga de flambagem e passa o resto para a placa ao lado (não rompe por isso)", () => {
    // duas B12 em pé, com uma placa P6x12 entre elas apoiada nas GC (como as paredes da torre)
    const m = emptyModel();
    m.nodes = {
      g1: { id: "g1", kind: "support", pos: [3, 0, 3] }, g2: { id: "g2", kind: "support", pos: [9, 0, 3] },
      a: { id: "a", kind: "sphere", pos: [3, 12, 3] }, b: { id: "b", kind: "sphere", pos: [9, 12, 3] },
    };
    m.members = { p1: { id: "p1", code: "B12", a: "g1", b: "a" }, p2: { id: "p2", code: "B12", a: "g2", b: "b" }, v: { id: "v", code: "B6", a: "a", b: "b" } };
    m.plates = { q: { id: "q", code: "P6x12", corners: ["g1", "g2", "b", "a"] } };
    const fem = buildFem(catalog, m);
    const Pcr = fem.bars[0].Pcr;
    const loads = assembleLoads(fem, at(none, ["a", "b"].map((n, i) => ({ id: `${i}`, kind: "no" as const, node: n, dir: "-Z" as const, g: 400 }))));
    const s = solveStatic(fem, loads.F);
    expect(s.state.buckled[0] && s.state.buckled[1]).toBeTruthy();
    const r = report(fem, s.u, loads, s.state);
    expect(-r.axial[0]).toBeCloseTo(Pcr, 1);
    expect(r.buckled).toBe(2);
    expect(r.failures.find((f) => f.kind === "flambagem" || f.kind === "mecanismo")).toBeUndefined();
    expect(r.reaction[1]).toBeCloseTo(gfToN(800), 3);
  });
  it("sem outro caminho, a mola flambada não segura: desce demais (mecanismo)", () => {
    const m = emptyModel();
    m.nodes = { g: { id: "g", kind: "support", pos: [3, 0, 3] }, t: { id: "t", kind: "sphere", pos: [3, 12, 3] } };
    m.members = { p: { id: "p", code: "B12", a: "g", b: "t" } };
    const fem = buildFem(catalog, m);
    const loads = assembleLoads(fem, at(none, [{ id: "1", kind: "no", node: "t", dir: "-Z", g: 200 }]));
    const s = solveStatic(fem, loads.F);
    expect(s.state.buckled[0]).toBe(1);
    expect(report(fem, s.u, loads, s.state).failures[0]?.kind).toBe("mecanismo");
  });
  it("segunda ordem: com λ > 1, o deslocamento de lado cresce ≈ 1/(1 − 1/λ)", () => {
    const m = cantilever();
    m.connectors.s = { id: "s", code: "RC90", node: "g", dirs: [[0, 1, 0], [0, 0, 1]], base: true };
    const fem = buildFem(catalog, m);
    const loads = assembleLoads(fem, at(none, [{ id: "1", kind: "no", node: "t", dir: "-Z", g: 8 }, { id: "2", kind: "no", node: "t", dir: "+X", g: 1 }]));
    const lin = solveStatic(fem, loads.F);
    const full = staticFull(fem, loads);
    expect(full.second).toBe(true);
    const lam = full.report.lambda!;
    expect(lam).toBeGreaterThan(1);
    const t = fem.nd[3 * fem.index.get("t")!];
    const amp = full.u[t] / lin.u[t];
    expect(amp).toBeGreaterThan(1);
    expect(amp).toBeCloseTo(1 / (1 - 1 / lam), 0);
  });
});

describe("mesa da competição", () => {
  // 3.1.2: nos lados A e D (empurrão em −Z e −X) as GC andavam ao contrário da mesa e pareciam deslizar nela
  it("as GC andam junto com a mesa, batendo de qualquer lado, e a mesa vai para longe da bola", () => {
    for (const [side, axis, sign] of [["A", 2, -1], ["B", 0, 1], ["C", 2, 1], ["D", 0, -1]] as const) {
      const e = new FemEngine();
      const i = e.dynStart({ catalog, model: cantilever(true), lc: { selfWeight: true, loads: [] }, mode: "mesa", table: { side, ballG: 50, heightMm: 100 } });
      const r = e.dynAdvance({ t: 0.04 });
      expect(r.frame.base[axis] * sign).toBeGreaterThan(0.1);
      const g = i.geometry.support.findIndex((v) => v === 1);
      for (let k = 0; k < 3; k++) expect(Math.abs(r.frame.node[3 * g + k])).toBeLessThan(1e-6);
    }
  });
});
