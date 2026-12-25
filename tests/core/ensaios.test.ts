// Ambiente de ensaios do Simolar (2.0.0-beta.27, regras M4–M9): massas nos nós, cargas, vento, mesa e vibração.
import { describe, expect, it } from "vitest";
import { catalog } from "../../src/core/catalog";
import { structureMass } from "../../src/core/inventory";
import { emptyModel, type Model } from "../../src/core/model";
import { cleanSetup, defaultSetup, dirVector, gfToN, nToGf, type SimSetup, shakeDir, worldOf } from "../../src/core/sim/setup";
import { loadForces, loadTotal, lumpedMasses, plateArea, plateLoad, selfWeightForces, staticForces, windForces } from "../../src/core/sim/forces";
import { FemEngine } from "../../src/core/fem/engine";
import { ballAt, ballRadiusMm, exitSpeed, isSmallSide, smallSide, tableAt, tableRect, tableRun } from "../../src/core/sim/table";
import { maxAmp, peakAccelG, shakeStart, shakeStep } from "../../src/core/sim/shake";

/** pórtico: 2 GC, 2 pilares B6, 2 esferas, viga B6, RC90 na base de um pilar e uma placa P6x6 deitada no topo */
function portal(): Model {
  const m = emptyModel();
  m.nodes = {
    g1: { id: "g1", kind: "support", pos: [3, 0, 3] },
    g2: { id: "g2", kind: "support", pos: [9, 0, 3] },
    a: { id: "a", kind: "sphere", pos: [3, 6, 3] },
    b: { id: "b", kind: "sphere", pos: [9, 6, 3] },
    c: { id: "c", kind: "sphere", pos: [3, 6, 9] },
    d: { id: "d", kind: "sphere", pos: [9, 6, 9] },
  };
  m.members = {
    p1: { id: "p1", code: "B6", a: "g1", b: "a" },
    p2: { id: "p2", code: "B6", a: "g2", b: "b" },
    v: { id: "v", code: "B6", a: "a", b: "b" },
    v2: { id: "v2", code: "B6", a: "c", b: "d" },
    l1: { id: "l1", code: "B6", a: "a", b: "c" },
    l2: { id: "l2", code: "B6", a: "b", b: "d" },
  };
  m.plates = { q: { id: "q", code: "P6x6", corners: ["a", "b", "d", "c"] } };
  return m;
}

describe("massas nos nós", () => {
  it("somam o mesmo do resumo, e a esfera fica no nó dela", () => {
    const m = portal();
    const ms = lumpedMasses(catalog, m);
    expect(ms.total).toBeCloseTo(structureMass(m, catalog).g, 6);
    expect(Object.values(ms.node).reduce((s, x) => s + x, 0)).toBeCloseTo(ms.total, 6);
    const C = catalog.pieces.C.weightG!;
    const B6 = catalog.pieces.B6.weightG!;
    const P = catalog.pieces.P6x6.weightG!;
    // esfera a: ela + metade do pilar, da viga e da ligação lateral + um quarto da placa
    expect(ms.node.a).toBeCloseTo(C + (3 * B6) / 2 + P / 4, 6);
    // o que fica nas GC não pesa sobre a estrutura
    expect(ms.carried).toBeCloseTo(ms.total - ms.node.g1 - ms.node.g2, 6);
  });
  it("peso próprio: a soma das forças é o peso total, para baixo", () => {
    const m = portal();
    const f = selfWeightForces(catalog, m);
    expect(f.total[1]).toBeCloseTo(-gfToN(structureMass(m, catalog).g), 9);
    expect(f.total[0]).toBeCloseTo(0, 12);
  });
});

describe("cargas do usuário", () => {
  it("gramas-força e newtons", () => {
    expect(gfToN(1000)).toBeCloseTo(9.80665, 9);
    expect(nToGf(gfToN(37))).toBeCloseTo(37, 9);
  });
  it("direções da tela: Z é a altura (y do mundo), Y é o z do mundo", () => {
    expect(dirVector("-Z")).toEqual([0, -1, 0]);
    expect(dirVector("+Y")).toEqual([0, 0, 1]);
    expect(dirVector("-X")).toEqual([-1, 0, 0]);
  });
  it("força num ponto da barra vai às pontas pela alavanca (soma e momento iguais)", () => {
    const m = portal();
    const f = loadForces(catalog, m, [{ id: "1", kind: "barra", member: "v", t: 0.25, dir: "-Z", g: 100 }]);
    expect(f.f.a[1]).toBeCloseTo(-gfToN(75), 9);
    expect(f.f.b[1]).toBeCloseTo(-gfToN(25), 9);
  });
  it("carga distribuída na mola: em triângulo, um terço vai para a ponta do zero e dois terços para a outra", () => {
    const m = portal();
    const total = (6 * (catalog.settings.modulo_mm as number)) / 10 / 2 * 10; // 0 a 10 g/cm
    const l = { id: "1", kind: "linha", member: "v", q0: 0, q1: 10, dir: "-Z" } as const;
    expect(loadTotal(catalog, m, l)).toBeCloseTo(total, 9);
    const f = loadForces(catalog, m, [l]);
    expect(f.f.a[1]).toBeCloseTo(-gfToN(total / 3), 9);
    expect(f.f.b[1]).toBeCloseTo(-gfToN((2 * total) / 3), 9);
  });
  it("carga distribuída na placa: uniforme, igual para os cantos; em triângulo, metade do total a um terço do lado cheio", () => {
    const m = portal();
    const area = plateArea(catalog, m, "q")!.area / 100;
    const l = { id: "1", kind: "placa", plate: "q", q0: 1, q1: 1, from: 0, dir: "-Z" } as const;
    const f = loadForces(catalog, m, [l]);
    for (const c of ["a", "b", "c", "d"]) expect(f.f[c][1]).toBeCloseTo(-gfToN(area / 4), 9);
    for (const from of [0, 1, 2, 3]) {
      const t = { ...l, q0: 0, q1: 2, from };
      const w = plateLoad(catalog, m, "q", 0, 2, from)!;
      expect(w.g).toBeCloseTo(area, 6);
      // resultante a 1/6 do lado, do centro para o lado cheio
      const c = plateArea(catalog, m, "q")!.center;
      expect(Math.hypot(...w.at.map((v, i) => v - c[i]))).toBeCloseTo((Math.sqrt(area) * 10) / 6, 6);
      const g = loadForces(catalog, m, [t]);
      expect(g.total[1]).toBeCloseTo(-gfToN(area), 9);
      // a mesma resultante no mesmo ponto: soma e momento iguais
      for (const k of [0, 2]) {
        const mom = Object.entries(g.f).reduce((s, [id, v]) => s + v[1] * worldOf(catalog, m.nodes[id].pos)[k], 0);
        expect(mom / g.total[1]).toBeCloseTo(w.at[k], 6);
      }
      expect(m.plates.q.corners.map((id, i) => [id, w.pts[i].q] as const).filter(([, q]) => q < 1e-9).length).toBe(2);
    }
  });
  it("área da placa é a da peça (com o desconto), não a dos centros", () => {
    const g = plateArea(catalog, portal(), "q")!;
    const side = 6 * (catalog.settings.modulo_mm as number) - (catalog.settings.placa_desconto_mm as number);
    expect(Math.abs(g.normal[1])).toBeCloseTo(1, 9);
    expect(g.area).toBeGreaterThan(side * side - 60);
    expect(g.area).toBeLessThanOrEqual(side * side);
  });
  it("cargas de peças que saíram somem do ensaio", () => {
    const m = portal();
    const s: SimSetup = { ...defaultSetup(catalog), loads: [{ id: "1", kind: "no", node: "a", dir: "+X", g: 10 }, { id: "2", kind: "no", node: "zz", dir: "+X", g: 10 }] };
    expect(cleanSetup(m, s).loads.map((l) => l.id)).toEqual(["1"]);
    const ok = { ...s, loads: [s.loads[0]] };
    expect(cleanSetup(m, ok)).toBe(ok);
  });
  it("todas juntas: peso próprio + cargas", () => {
    const m = portal();
    const s: SimSetup = { ...defaultSetup(catalog), loads: [{ id: "1", kind: "no", node: "a", dir: "+X", g: 50 }] };
    const f = staticForces(catalog, m, s, false);
    expect(f.total[0]).toBeCloseTo(gfToN(50), 9);
    expect(f.total[1]).toBeCloseTo(-gfToN(structureMass(m, catalog).g), 9);
  });
});

describe("vento", () => {
  it("uma mola de lado recebe Cd·q·d·L; de frente para o vento, nada", () => {
    const m = emptyModel();
    m.nodes = { a: { id: "a", kind: "support", pos: [0, 0, 0] }, b: { id: "b", kind: "support", pos: [6, 0, 0] } };
    m.members = { x: { id: "x", code: "B6", a: "a", b: "b" } };
    const s = catalog.settings;
    const rho = s.vento_densidade_ar_kg_m3 as number;
    const q = 0.5 * rho * 10 * 10;
    const L = 6 * (s.modulo_mm as number);
    const across = windForces(catalog, m, 90, 10);
    expect(across.q).toBeCloseTo(q, 9);
    expect(across.total[2]).toBeCloseTo((s.vento_cd_barra as number) * q * (s.barra_diametro_mm as number) * L * 1e-6, 9);
    const along = windForces(catalog, m, 0, 10);
    expect(Math.hypot(...along.total)).toBeCloseTo(0, 12);
  });
  it("placa de frente recebe toda a área; deitada, nada", () => {
    const m = portal();
    const w = windForces(catalog, m, 0, 8);
    const g = plateArea(catalog, m, "q")!;
    // a placa está deitada: não pega vento horizontal
    const plateOnly = { ...m, members: {}, nodes: Object.fromEntries(Object.entries(m.nodes).map(([k, n]) => [k, { ...n, kind: "support" as const }])) };
    expect(Math.hypot(...windForces(catalog, plateOnly, 0, 8).total)).toBeCloseTo(0, 12);
    expect(g.area).toBeGreaterThan(0);
    expect(w.total[0]).toBeGreaterThan(0);
  });
});

describe("mesa da competição", () => {
  const m = portal();
  const s = catalog.settings;
  it("tampo em volta das chapas; o lado menor é a lateral do lado curto", () => {
    const r = tableRect(catalog, m, 40);
    const W = (s.chapa_modulos_x as number) * (s.modulo_mm as number);
    expect(r.x1 - r.x0).toBeCloseTo(W + 80, 6);
    expect(smallSide(r)).toBe("D");
    expect(isSmallSide(r, "B")).toBe(true);
    expect(isSmallSide(r, "A")).toBe(false);
  });
  it("bola rolando: v = √(2gh/(1+k)); bola de aço de 100 g tem ≈ Ø 29 mm", () => {
    expect(exitSpeed(250, 0.4)).toBeCloseTo(Math.sqrt((2 * 9.80665 * 0.25) / 1.4), 9);
    expect(2 * ballRadiusMm(100)).toBeCloseTo(29, 0);
  });
  it("batida: quantidade de movimento e restituição; mesa vibra na frequência da aba Física", () => {
    const struct = structureMass(m, catalog).g;
    const run = tableRun(catalog, m, { side: "D", ballG: 100, heightMm: 250 }, struct);
    const M = ((s.mesa_massa_g as number) + struct) / 1000;
    const mb = 0.1;
    const e = s.bola_restituicao as number;
    // conservação da quantidade de movimento: m·v = m·v' + M·V0
    expect(mb * run.v).toBeCloseTo(mb * run.vBall + M * run.V0, 9);
    // restituição: velocidade de afastamento = e × de aproximação
    expect(run.V0 - run.vBall).toBeCloseTo(e * run.v, 9);
    expect(run.f).toBeCloseTo(Math.sqrt((s.mesa_rigidez_N_m as number) / M) / (2 * Math.PI), 9);
    // a mesa é empurrada para −x (a bola vem da direita)
    expect(run.push).toEqual([-1, 0, -0]);
    // com os valores padrão, da ordem do vídeo da equipe (≈ 5 mm, ±30 %)
    expect(run.amp).toBeGreaterThan(2.5);
    expect(run.amp).toBeLessThan(7);
    // amplitude ≈ V0/ω (pouco amortecimento no primeiro quarto de período)
    expect(run.amp).toBeLessThan((run.V0 / (2 * Math.PI * run.f)) * 1000);
  });
  it("a bola sai do topo, bate no tempo da batida e a mesa só anda depois", () => {
    const run = tableRun(catalog, m, { side: "D", ballG: 100, heightMm: 250 }, 300);
    expect(ballAt(run, 0, 0)).toEqual(run.top);
    const p = ballAt(run, run.tImpact, 0);
    expect(p[0]).toBeCloseTo(run.contact[0], 6);
    expect(tableAt(run, run.tImpact * 0.99)).toBe(0);
    expect(Math.abs(tableAt(run, run.tImpact + 1 / (4 * run.f)))).toBeGreaterThan(0.5);
    // a altura de soltura é a pedida
    expect(run.top[1] - run.bend[1]).toBeCloseTo(250, 6);
  });
});

describe("mesa vibratória", () => {
  it("aceleração de pico A·ω²; limite pelo curso e pela aceleração", () => {
    expect(peakAccelG(1, 248.5)).toBeCloseTo(1, 2);
    expect(maxAmp(0.5)).toBe(25);
    expect(peakAccelG(10, maxAmp(10))).toBeCloseTo(2, 6);
  });
  it("mudar a frequência no meio não dá salto (fase integrada)", () => {
    const base = { ...defaultSetup(catalog).shake, freq: 2, ampMm: 5 };
    let st = shakeStart();
    let u = 0;
    for (let i = 0; i < 300; i++) ({ state: st, u } = shakeStep(st, base, 1 / 60));
    const before = u;
    const r = shakeStep(st, { ...base, freq: 8 }, 1 / 240);
    // um passo curto anda no máximo A·2π·f·dt (sem salto de fase, que seria até 2A = 10 mm)
    expect(Math.abs(r.u - before)).toBeLessThanOrEqual(5 * 2 * Math.PI * 8 * (1 / 240) * 1.01);
    expect(st.amp).toBeGreaterThan(4.9);
  });
  it("varredura vai de f0 a f1", () => {
    const sw = { ...defaultSetup(catalog).shake, mode: "varredura" as const, f0: 1, f1: 5, sweepS: 10 };
    let st = shakeStart();
    for (let i = 0; i < 600; i++) st = shakeStep(st, sw, 1 / 60).state;
    expect(st.freq).toBeCloseTo(5, 6);
  });
});

describe("direção da vibração e câmera lenta (3.1.1, M8)", () => {
  it("o ângulo vai de X (0°) a Y (90°, z do mundo)", () => {
    expect(shakeDir(0)).toEqual([1, 0, 0]);
    expect(shakeDir(90)).toEqual([0, 0, 1]);
    expect(shakeDir(30)[0]).toBeCloseTo(Math.cos(Math.PI / 6), 9);
    expect(shakeDir(30)[2]).toBeCloseTo(0.5, 9);
  });
  const post = () => {
    const m = emptyModel();
    m.nodes = { g: { id: "g", kind: "support", pos: [3, 0, 3] }, t: { id: "t", kind: "sphere", pos: [3, 6, 3] } };
    m.members = { p: { id: "p", code: "B6", a: "g", b: "t" } };
    m.connectors = {
      r: { id: "r", code: "RC90", node: "g", dirs: [[0, 1, 0], [1, 0, 0]], base: true },
      s: { id: "s", code: "RC90", node: "g", dirs: [[0, 1, 0], [0, 0, 1]], base: true },
    };
    return m;
  };
  const run = (angle: number, dt: number) => {
    const e = new FemEngine();
    const lc = { selfWeight: true, loads: [] };
    const shake = { ...defaultSetup(catalog).shake, angle, freq: 2, ampMm: 1 };
    e.dynStart({ catalog, model: post(), lc, mode: "vibracao", angle });
    const trace: number[] = [];
    let frame = null;
    for (let t = dt; t < 0.5; t += dt) {
      const r = e.dynAdvance({ t, shake });
      trace.push(...r.trace);
      frame = r.frame;
    }
    return { trace, frame: frame! };
  };
  it("a 45° o pilar responde igual em X e em Y; a base anda na direção", () => {
    const { frame } = run(45, 0.02);
    const i = 3; // o topo é o segundo nó
    expect(frame.node[i]).toBeCloseTo(frame.node[i + 2], 4);
    expect(frame.base[0]).toBeCloseTo(frame.base[2], 9);
  });
  it("em câmera lenta (pedidos de 1 passo), o gráfico não fica vazio", () => {
    expect(run(0, 0.002).trace.length).toBeGreaterThan(150);
  });
});
