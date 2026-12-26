// O cálculo contra casos publicados (3.2.4). As ligações viram as ideais do livro (esfera sem raio, terminal zero, RC
// quase rígida), para a resposta do programa ser a da teoria. Fontes em docs/casos-de-validacao.md, tabela L.
import { describe, expect, it } from "vitest";
import { catalog } from "../../src/core/catalog";
import { emptyModel, type Model, type Vec3 } from "../../src/core/model";
import { buildFem, type Fem } from "../../src/core/fem/build";
import { buckling } from "../../src/core/fem/buckling";
import { columnShapes, columnTerms, memberCritical } from "../../src/core/fem/column";
import { DynSession } from "../../src/core/fem/dynamic";
import { assembleLoads, type LoadCase } from "../../src/core/fem/loads";
import { dispPoints, SAMPLES } from "../../src/core/fem/report";
import { solveStatic, staticFull } from "../../src/core/fem/solve";
import { gfToN, type Load } from "../../src/core/sim/setup";

const M = catalog.settings.modulo_mm as number;
const EI = 2966;
const cat = {
  ...catalog,
  settings: {
    ...catalog.settings, esfera_diametro_mm: 1e-6, mola_terminal_mm: 0, rc90_trecho_rigido_mm: 0, rc90_rigidez_Nmm_rad: 1e9,
    rc90_rigidez_fora_Nmm_rad: 1e9, esfera_giro_fator: 0, mola_EA_efetiva_N: 1e7, diagonal_rigidez_N_mm: 1e3,
  },
} as typeof catalog;
const g = (N: number) => N / gfToN(1);
const X: Vec3 = [1, 0, 0];
const Y: Vec3 = [0, 1, 0];
const Z: Vec3 = [0, 0, 1];
const node = (m: Model, id: string, pos: Vec3, sup = false) => (m.nodes[id] = { id, kind: sup ? "support" : "sphere", pos } as never);
const bar = (m: Model, id: string, a: string, b: string, code = "B12") => (m.members[id] = { id, code, a, b } as never);
const rc = (m: Model, id: string, n: string, d1: Vec3, d2: Vec3, base = false) => (m.connectors[id] = { id, code: "RC90", node: n, dirs: [d1, d2], ...(base ? { base } : {}) } as never);
const P = (id: string, n: string, dir: string, N: number) => ({ id, kind: "no", node: n, dir, g: g(N) }) as Load;
const lc = (...loads: Load[]): LoadCase => ({ selfWeight: false, loads });
const at = (fem: Fem, u: Float64Array, n: string, k: number) => u[fem.nd[3 * fem.index.get(n)! + k]];

/** pilar em balanço (engaste embaixo nos dois planos), altura em módulos */
function cantilever(h = 12): Model {
  const m = emptyModel();
  node(m, "g", [0, 0, 0], true);
  node(m, "t", [0, h, 0]);
  bar(m, "c", "g", "t", `B${h}`);
  rc(m, "r", "g", Y, X, true);
  rc(m, "s", "g", Y, Z, true);
  return m;
}
/** pórtico plano (2D): vão L e altura h em módulos; base rotulada ou engastada */
function portal(L: number, h: number, fixed: boolean): Model {
  const m = { ...emptyModel(), flat: 0 } as Model;
  node(m, "a", [0, 0, 0], true);
  node(m, "b", [L, 0, 0], true);
  node(m, "c", [0, h, 0]);
  node(m, "d", [L, h, 0]);
  bar(m, "p1", "a", "c", `B${h}`);
  bar(m, "p2", "b", "d", `B${h}`);
  bar(m, "v", "c", "d", `B${L}`);
  rc(m, "k1", "c", [0, -1, 0], X);
  rc(m, "k2", "d", [0, -1, 0], [-1, 0, 0]);
  if (fixed) (rc(m, "f1", "a", Y, X, true), rc(m, "f2", "b", Y, X, true));
  return m;
}
/** raiz de f entre a e b */
function root(f: (x: number) => number, a: number, b: number) {
  for (let i = 0; i < 80; i++) {
    const c = (a + b) / 2;
    if (f(a) * f(c) <= 0) b = c;
    else a = c;
  }
  return (a + b) / 2;
}

describe("L1–L2: coluna (Timoshenko e Gere, cap. 2)", () => {
  const L = 100;
  const Pe = (Math.PI ** 2 * EI) / L ** 2;
  const fix = () => [1e9, 0, 1e9] as [number, number, number];
  it("as quatro condições de ponta: 1, 2,0457 e 4 vezes Euler; presa num plano só, vale o plano fraco", () => {
    expect(memberCritical(EI, L, 0, 0) / Pe).toBeCloseTo(1, 6);
    expect(memberCritical(EI, L, 0, 0, fix) / Pe).toBeCloseTo(2.0457, 3);
    expect(memberCritical(EI, L, 0, 0, fix, fix) / Pe).toBeCloseTo(4, 4);
    expect(memberCritical(EI, L, 0, 0, () => [1e9, 0, 0], () => [1e9, 0, 0]) / Pe).toBeCloseTo(1, 6);
  });
  it("em balanço: λ = π²EI/4L²", () => {
    const fem = buildFem(cat, cantilever());
    const Pcr = (Math.PI ** 2 * EI) / (4 * (12 * M) ** 2);
    expect(staticFull(fem, assembleLoads(fem, lc(P("1", "t", "-Z", 0.4 * Pcr)))).report.lambda).toBeCloseTo(2.5, 2);
  });
  it("funções de estabilidade: contínuas em N = 0 e com o equilíbrio certo (k11·L = 2·k12 + N)", () => {
    for (const N of [-1.1, -0.3, -2.9e-4, 2.9e-4, 0.3, 40]) {
      const [k11, k12, k22, k24] = columnTerms(EI, N, L);
      expect(k11 * L).toBeCloseTo(2 * k12 + N, 8);
      expect(k12 * L).toBeCloseTo(k22 + k24, 6);
      expect(columnShapes(EI, N, L, 0).map((v) => Math.round(v * 1e6) / 1e6)).toEqual([1, 0, 0, 0]);
      columnShapes(EI, N, L, L).forEach((v, i) => expect(v).toBeCloseTo(i === 2 ? 1 : 0, 5));
    }
    const [a, b] = [columnTerms(EI, -2.96e-4, L), columnTerms(EI, -2.97e-4, L)];
    a.forEach((v, i) => expect(Math.abs(v - b[i]) / Math.abs(v)).toBeLessThan(1e-6));
  });
});

describe("L3–L4: segunda ordem (problemas de referência da AISC 360, comentário do cap. C)", () => {
  it("caso 2, balanço com carga em cima e de lado: M = HL·tan α/α (2,273 na verificação do STAAD) e a flecha exata", () => {
    const L = 12 * M;
    const Pn = (1.2264 ** 2 * EI) / L ** 2;
    const H = 0.002;
    const fem = buildFem(cat, cantilever());
    const s = staticFull(fem, assembleLoads(fem, lc(P("p", "t", "-Z", Pn), P("h", "t", "+X", H))));
    const d = at(fem, s.u, "t", 0);
    const al = Math.sqrt((Pn * L * L) / EI);
    expect((H * L + Pn * d) / (H * L)).toBeCloseTo(2.273, 2);
    expect(d / ((H * L ** 3) / (3 * EI))).toBeCloseTo((3 * (Math.tan(al) - al)) / al ** 3, 3);
    // e a chapa segura exatamente o que foi aplicado (até a 3.2.3 saía 1/(1 − 1/λ) vezes maior)
    expect(s.report.reaction[0]).toBeCloseTo(-H, 5);
    expect(s.report.reaction[1]).toBeCloseTo(Pn, 5);
  });
  it("caso 1, coluna rotulada com carga distribuída de lado: a flecha do meio cresce como na fórmula fechada", () => {
    const m = { ...emptyModel(), flat: 0 } as Model;
    node(m, "g", [0, 0, 0], true);
    node(m, "k", [12, 0, 0], true);
    node(m, "t", [0, 12, 0]);
    node(m, "r", [12, 12, 0]);
    bar(m, "c", "g", "t");
    bar(m, "c2", "k", "r");
    bar(m, "v", "t", "r");
    (["x1:g:r", "x2:k:t"]).forEach((s) => { const [id, a, b] = s.split(":"); m.members[id] = { id, code: "D6x12", a, b } as never; });
    const fem = buildFem(cat, m);
    const L = 12 * M;
    const q = 4e-4;
    const Pn = 0.5;
    const l = assembleLoads(fem, lc(P("p", "t", "-Z", Pn), { id: "q", kind: "linha", member: "c", dir: "+X", q0: g(q) * 10, q1: g(q) * 10 } as Load));
    const s = staticFull(fem, l);
    const bi = fem.barOf.get("c")!;
    const pts = dispPoints(fem, s.u, l, [0, 0, 0], s.N);
    const x = (i: number) => pts[3 * (bi * (SAMPLES + 1) + i)];
    const mid = x(SAMPLES / 2) - (x(0) + x(SAMPLES)) / 2;
    const w = (Math.sqrt(-s.N![bi] / EI) * L) / 2;
    const ex = ((5 * q * L ** 4) / (384 * EI)) * ((12 * (2 / Math.cos(w) - 2 - w * w)) / (5 * w ** 4));
    expect(mid / ex).toBeCloseTo(1, 2);
    expect(ex / ((5 * q * L ** 4) / (384 * EI))).toBeGreaterThan(1.5);
  });
});

describe("L5–L8: pórticos", () => {
  const L = 12 * M;
  const load = (m: Model, ...l: Load[]) => {
    const fem = buildFem(cat, m);
    const loads = assembleLoads(fem, lc(...l));
    return { fem, loads, s: solveStatic(fem, loads.F), full: staticFull(fem, loads) };
  };
  it("flambagem de lado com a base rotulada: kL·tan kL = 6 → 1,82 EI/L² (Timoshenko e Gere)", () => {
    const k = root((x) => x * Math.tan(x) - 6, 1, 1.5);
    const Pcr = (k * k * EI) / L ** 2;
    expect(k * k).toBeCloseTo(1.82, 2);
    const r = load(portal(12, 12, false), P("1", "c", "-Z", Pcr / 2), P("2", "d", "-Z", Pcr / 2)).full.report;
    expect(r.lambda).toBeCloseTo(2, 2);
  });
  it("flambagem de lado com a base engastada: kL·cot kL = −6 → 7,38 EI/L²", () => {
    const k = root((x) => x / Math.tan(x) + 6, 2, 3);
    const Pcr = (k * k * EI) / L ** 2;
    const r = load(portal(12, 12, true), P("1", "c", "-Z", Pcr / 2), P("2", "d", "-Z", Pcr / 2)).full.report;
    expect(r.lambda).toBeCloseTo(2, 2);
  });
  it("quadro quadrado travado de lado: 16,47 EI/L² (Timoshenko e Gere; verificação do SolidWorks)", () => {
    const m = portal(12, 12, false);
    bar(m, "w", "a", "b");
    rc(m, "k3", "a", Y, X);
    rc(m, "k4", "b", Y, [-1, 0, 0]);
    m.members.x1 = { id: "x1", code: "D6x12", a: "a", b: "d" } as never;
    m.members.x2 = { id: "x2", code: "D6x12", a: "b", b: "c" } as never;
    const Pcr = (16.47 * EI) / L ** 2;
    const { fem, full } = load(m, P("1", "c", "-Z", Pcr / 4), P("2", "d", "-Z", Pcr / 4));
    expect(full.report.lambda! / 4).toBeCloseTo(1, 2);
    // é uma mola que flamba, com as esferas paradas
    expect(full.report.bk!.bar).toBeGreaterThanOrEqual(0);
    expect(full.report.failures.length + fem.ties.length).toBe(2);
  });
  it("força de lado: M = Hh/2 e δ = Hh³/6EI + Hh²L/12EI (base rotulada); δ = Hh³/12EI·(3k+2)/(6k+1) (engastada)", () => {
    const h = 6 * M;
    const H = 0.01;
    const a = load(portal(12, 6, false), P("1", "c", "+X", H));
    const da = (at(a.fem, a.s.u, "c", 0) + at(a.fem, a.s.u, "d", 0)) / 2;
    expect(da / ((H * h ** 3) / (6 * EI) + (H * h * h * L) / (12 * EI))).toBeCloseTo(1, 2);
    const k = h / L;
    const b = load(portal(12, 6, true), P("1", "c", "+X", H));
    const db = (at(b.fem, b.s.u, "c", 0) + at(b.fem, b.s.u, "d", 0)) / 2;
    expect(db / (((H * h ** 3) / (12 * EI)) * ((3 * k + 2) / (6 * k + 1)))).toBeCloseTo(1, 2);
  });
  it("carga distribuída na viga: empuxo qL²/(4h(2k+3)) nas bases rotuladas (Kleinlogel)", () => {
    const h = 6 * M;
    const q = 0.002;
    const { fem, s } = load(portal(12, 6, false), { id: "q", kind: "linha", member: "v", dir: "-Z", q0: g(q) * 10, q1: g(q) * 10 } as Load);
    // o empuxo é a compressão da viga
    const bi = fem.barOf.get("v")!;
    const b = fem.bars[bi];
    const N = (fem.P.EA / b.Lf) * (at(fem, s.u, "d", 0) - at(fem, s.u, "c", 0));
    expect(-N / ((q * L * L) / (4 * h * (2 * (h / L) + 3)))).toBeCloseTo(1, 2);
  });
});

describe("L13: giro na esfera, pela conta do bloco sobre o cilindro (fica em pé se a metade da espessura for menor que o raio)", () => {
  it("mola quase rígida em pé na GC, com peso em cima: P = F·r/(L − 2r); as duas pontas numa coluna emendada: 2F·r/(L − 4r)", () => {
    const real = { ...catalog, settings: { ...catalog.settings, enrijecedor_fator_EI: 1e6, esfera_giro_fator: 1 } } as typeof catalog;
    const F = catalog.settings.ima_mola_esfera_N as number;
    const r = (catalog.settings.esfera_diametro_mm as number) / 2;
    const m = emptyModel();
    node(m, "g", [0, 0, 0], true);
    node(m, "t", [0, 6, 0]);
    bar(m, "b", "g", "t", "B6");
    (m.members.b as { stiff?: boolean }).stiff = true;
    const L = 6 * M;
    const one = buildFem(real, m);
    const P1 = (F * r) / (L - 2 * r);
    expect(staticFull(one, assembleLoads(one, lc(P("1", "t", "-Z", P1 / 2)))).report.lambda! / 2).toBeCloseTo(1, 2);
    // coluna de duas molas com o topo seguro de lado por duas GC (as molas de cima não comprimem)
    const q = emptyModel();
    node(q, "g", [0, 0, 0], true);
    node(q, "s", [0, 6, 0]);
    node(q, "h", [0, 12, 0], true);
    bar(q, "b", "g", "s", "B6");
    bar(q, "c", "h", "s", "B6");
    for (const x of ["b", "c"]) (q.members[x] as { stiff?: boolean }).stiff = true;
    const two = buildFem(real, q);
    const st = solveStatic(two, new Float64Array(two.n));
    const N = Float64Array.from([-0.1, -0.1]);
    const bk = buckling(two, N, st.state, st.u)!;
    expect((bk.lambda * 0.1) / ((2 * F * r) / (L - 4 * r))).toBeCloseTo(1, 2);
  });
});

describe("L12: quadro rotulado travado por um X que só puxa", () => {
  it("vale o pior lado: a diagonal esticada comprime o pilar, que encurta (k em série), e não a média dos dois lados", () => {
    const soft = { ...cat, settings: { ...cat.settings, mola_EA_efetiva_N: 60, diagonal_rigidez_N_mm: 2 } } as typeof catalog;
    const m = { ...emptyModel(), flat: 0 } as Model;
    node(m, "a", [0, 0, 0], true);
    node(m, "b", [6, 0, 0], true);
    node(m, "c", [0, 6, 0]);
    node(m, "d", [6, 6, 0]);
    bar(m, "p1", "a", "c", "B6");
    bar(m, "p2", "b", "d", "B6");
    bar(m, "v", "c", "d", "B6");
    for (const id of ["p1", "p2", "v"]) (m.members[id] as { stiff?: boolean }).stiff = true;
    m.members.x1 = { id: "x1", code: "D6x6", a: "a", b: "d" } as never;
    m.members.x2 = { id: "x2", code: "D6x6", a: "b", b: "c" } as never;
    const h = 6 * M;
    const kb = 60 / h; // pilar e viga
    // energia: ½k′c²·x_d² + ½k_b·(x_c − x_d)² − ½(P/h)(x_c² + x_d²), com k′ = 1/(1/k + s²/k_b)
    const kd = 0.5 / (1 / 2 + 0.5 / kb);
    const pcr = (kd + 2 * kb - Math.sqrt((kd + 2 * kb) ** 2 - 4 * kd * kb)) / 2;
    const P0 = (pcr * h) / 200; // carga pequena: os pilares encurtam décimos de milímetro
    const fem = buildFem(soft, m);
    const r = staticFull(fem, assembleLoads(fem, lc(P("1", "c", "-Z", P0), P("2", "d", "-Z", P0)))).report;
    expect(r.lambda! / 200).toBeCloseTo(1, 2);
    // a média dos dois lados daria bem mais
    const half = (0.5 * 2 + 2 * kb - Math.sqrt((0.5 * 2 + 2 * kb) ** 2 - 4 * 0.5 * 2 * kb)) / 2;
    expect(half / pcr).toBeGreaterThan(1.15);
  });
});

describe("L9–L11: vibração", () => {
  const free = { ...cat, settings: { ...cat.settings, amortecimento_fracao: 0.05 } } as typeof catalog;
  it("a compressão abaixa a frequência: f = f₀·√(1 − P/Pcr) (Virgin, Duke; Blevins)", () => {
    const L = 12 * M;
    const Pcr = (Math.PI ** 2 * EI) / (4 * L * L);
    const f = (r: number) => {
      const fem = buildFem(free, cantilever());
      return new DynSession(fem, lc(P("1", "t", "-Z", r * Pcr)), { shakeAxis: X, dt: 0.002 }).f1;
    };
    const f0 = f(1e-6);
    // com a massa em cima, a relação linear é aproximada: a forma do modo muda pouco (< 1,5 %)
    for (const r of [0.25, 0.5, 0.75]) expect((f(r) / f0) ** 2 / (1 - r)).toBeCloseTo(1, 1);
  });
  it("vibração livre: a amplitude cai pelo decremento logarítmico do amortecimento", () => {
    const fem = buildFem(free, cantilever(6));
    const d = new DynSession(fem, lc(), { shakeAxis: X, dt: 0.001 });
    const i = fem.nd[3 * fem.index.get("t")!];
    d.v[i] = 50;
    const peaks: number[] = [];
    let [p1, p2] = [0, 0];
    while (peaks.length < 5 && d.t < 10) {
      d.step(0);
      if (p1 > p2 && p1 > d.u[i]) peaks.push(p1);
      [p2, p1] = [p1, d.u[i]];
    }
    const del = Math.log(peaks[0] / peaks[4]) / 4;
    expect(del / Math.hypot(2 * Math.PI, del)).toBeCloseTo(0.05, 3);
  });
  it("ressonância na mesa vibratória: a estrutura anda 1/(2ζ) vezes a base", () => {
    const fem = buildFem(free, cantilever(6));
    const d = new DynSession(fem, lc(), { shakeAxis: X, dt: 0.001 });
    const i = fem.nd[3 * fem.index.get("t")!];
    const w = 2 * Math.PI * d.f1;
    let big = 0;
    const cycles = 40 / d.f1;
    while (d.t < cycles) {
      d.step(-(w * w) * 0.1 * Math.sin(w * (d.t + d.dt)));
      if (d.t > 0.8 * cycles) big = Math.max(big, Math.abs(d.u[i]));
    }
    expect(big / 0.1).toBeCloseTo(10, 0);
  });
});
