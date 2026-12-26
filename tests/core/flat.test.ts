// Modo 2D (3.2.0, regras T1–T7): a marca `flat` prende a montagem ao plano da frente; sem ela, nada muda.
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { catalog as cat } from "../../src/core/catalog";
import { addConnector, addMember, addSupport, emptyModel, findNodeAt, type Model, type Vec3 } from "../../src/core/model";
import { isFlat, planarZ, toFlat, toSpace } from "../../src/core/flat";
import { allCandidates, connectorCandidates, memberCandidates } from "../../src/core/snapping";
import { nodeMoveOptions } from "../../src/core/nodeMove";
import { globalMoveOptions, moveScopes } from "../../src/core/globalMove";
import { validateMember, validateMovedModel, validateSupport } from "../../src/core/rules";
import { fromFile, toFile } from "../../src/core/serialization";
import { reachAction, supportReach } from "../../src/core/reach";
import { lockPlan, staticsReport } from "../../src/core/struct/statics";
import { buildFem } from "../../src/core/fem/build";
import { assembleLoads, type LoadCase } from "../../src/core/fem/loads";
import { solveStatic, staticFull } from "../../src/core/fem/solve";
import { makeClip, pasteClip } from "../../src/core/clipboard";

const inv = { kits: { 1: 3, 2: 2 }, unlimited: true };
const id = (m: Model, p: Vec3) => findNodeAt(m, p)!.id;
const Z = 6;
const one = (m: Model) => staticsReport(cat, m)[0];

function portal(flat = true, z = Z): Model {
  let m: Model = emptyModel();
  if (flat) m = { ...m, flat: z };
  m = addSupport(m, [3, 0, z]).model;
  m = addSupport(m, [9, 0, z]).model;
  m = addMember(m, "B6", id(m, [3, 0, z]), [3, 6, z]).model;
  m = addMember(m, "B6", id(m, [9, 0, z]), [9, 6, z]).model;
  m = addMember(m, "B6", id(m, [3, 6, z]), [9, 6, z]).model;
  return m;
}
const corner = (m: Model, x: number, dx: number, y = 6, dy = -1) =>
  addConnector(m, { code: "RC90", node: id(m, [x, y, Z]), dirs: [[0, dy, 0], [dx, 0, 0]] }).model;
const foot = (m: Model, x: number, dx: number) =>
  addConnector(m, { code: "RC90", node: id(m, [x, 0, Z]), dirs: [[0, 1, 0], [dx, 0, 0]], base: true }).model;

describe("a chave (T1)", () => {
  it("vazio: o plano é o meio da chapa; com peças, o plano delas; ida e volta não mexe em nada", () => {
    expect(toFlat(cat, emptyModel()).model!.flat).toBe(6);
    const p = portal(false, 3);
    const f = toFlat(cat, p).model!;
    expect(f.flat).toBe(3);
    expect(toSpace(f)).toEqual(p);
    expect(isFlat(toSpace(f))).toBe(false);
  });
  it("estrutura com profundidade não vai para 2D", () => {
    const e = fromFile(JSON.parse(readFileSync("examples/estrutura-01-desafio-2022.mola", "utf8"))).model;
    expect(planarZ(e)).toBeNull();
    expect(toFlat(cat, e)).toEqual({ reason: "fora" });
  });
  it("chapa girada fora de 90° não vai para 2D", () => {
    expect(toFlat(cat, { ...emptyModel(), boards: [{ id: "b1", x: 0, z: 0, rot: 30 }] })).toEqual({ reason: "chapa" });
  });
  it("o arquivo guarda o 2D; marca que não bate com as peças é ignorada", () => {
    const f = JSON.parse(JSON.stringify(toFile(portal(), inv, "p", 14.87)));
    expect(f.flat).toBe(Z);
    expect(fromFile(f).model.flat).toBe(Z);
    expect(fromFile({ ...f, flat: 2 }).model.flat).toBeUndefined();
    expect("flat" in JSON.parse(JSON.stringify(toFile(portal(false), inv, "p", 14.87)))).toBe(false);
  });
});

describe("montagem no plano (T2, T3)", () => {
  const m = portal();
  it("GC só na linha do plano; barra e diagonal só no plano", () => {
    const gcs = allCandidates(cat, inv, { ...emptyModel(), flat: Z }, "GC");
    expect(gcs.length).toBe(19);
    expect(gcs.every((c) => c.kind === "support" && c.pos[2] === Z)).toBe(true);
    expect(validateSupport(cat, inv, m, [6, 0, 5]).ok).toBe(false);
    for (const code of ["B6", "B12", "D6x6"]) {
      for (const inclined of [false, true]) {
        const cs = memberCandidates(cat, inv, m, code, id(m, [3, 6, Z]), { inclined });
        expect(cs.length).toBeGreaterThan(0);
        expect(cs.every((c) => c.kind === "member" && Math.abs(c.toPos[2] - Z) < 1e-6)).toBe(true);
      }
    }
    expect(validateMember(cat, inv, m, "B6", id(m, [3, 6, Z]), [3, 6, Z + 6]).errors[0]).toMatch(/2D/);
  });
  it("RC nos cantos e na base, só no plano", () => {
    const base = connectorCandidates(cat, inv, m, "RC90", id(m, [3, 0, Z]));
    expect(base.filter((c) => c.check.ok).length).toBe(2);
    expect(base.every((c) => c.kind === "connector" && c.spec.dirs.every((d) => Math.abs(d[2]) < 1e-6))).toBe(true);
    expect(connectorCandidates(cat, inv, m, "RC90", id(m, [3, 6, Z])).filter((c) => c.check.ok).length).toBeGreaterThan(0);
  });
  it("CC: em cima, embaixo ou na frente, nunca atrás", () => {
    let v: Model = { ...emptyModel(), flat: Z };
    v = addSupport(v, [3, 0, Z]).model;
    v = addMember(v, "B6", id(v, [3, 0, Z]), [3, 6, Z]).model;
    v = addMember(v, "B6", id(v, [3, 6, Z]), [9, 6, Z]).model;
    v = addMember(v, "B6", id(v, [9, 6, Z]), [15, 6, Z]).model;
    const cc = connectorCandidates(cat, inv, v, "CC", id(v, [9, 6, Z])).filter((c) => c.check.ok);
    expect(cc.length).toBeGreaterThan(0);
    expect(cc.every((c) => c.kind === "connector" && c.spec.side![2] >= 0)).toBe(true);
    expect(cc[0].kind === "connector" && Math.abs(cc[0].spec.side![2])).toBeLessThan(1e-6);
  });
  it("mover e colar para fora do plano é recusado", () => {
    const out: Model = { ...m, nodes: Object.fromEntries(Object.entries(m.nodes).map(([k, n]) => [k, { ...n, pos: [n.pos[0], n.pos[1], n.pos[2] + 1] as Vec3 }])) };
    expect(validateMovedModel(cat, out, new Set(Object.keys(m.nodes))).ok).toBe(false);
    const clip = makeClip(m, Object.keys(m.members).map((k) => ({ kind: "member" as const, id: k })))!;
    expect(pasteClip(cat, inv, m, clip, [12, 0, Z]).model.flat).toBe(Z);
    expect(pasteClip(cat, inv, m, clip, [15, 0, Z]).check.ok).toBe(true); // divide a GC do meio
    expect(pasteClip(cat, inv, m, clip, [15, 0, Z + 3]).check.ok).toBe(false);
  });
});

describe("GC perto da estrutura", () => {
  it("o círculo de alcance vira os dois pontos na linha do plano", () => {
    let m: Model = { ...emptyModel(), flat: Z };
    m = addSupport(m, [3, 0, Z]).model;
    m = addMember(m, "B6", id(m, [3, 0, Z]), [3 + 6 * Math.cos(1.2), 6 * Math.sin(1.2), Z]).model;
    const g = supportReach(cat, inv, m);
    expect(g.length).toBeGreaterThan(0);
    expect(g.every((x) => x.r === 0 && x.center[2] === Z)).toBe(true);
    const ok = g.map((x) => reachAction(cat, inv, m, x, x.center)).filter((x) => x.check.ok);
    expect(ok.length).toBeGreaterThan(0);
  });
});

describe("mover (T4)", () => {
  it("esfera de uma mola: circunferência no plano; de duas: os dois pontos", () => {
    let m: Model = { ...emptyModel(), flat: Z };
    m = addSupport(m, [3, 0, Z]).model;
    m = addMember(m, "B6", id(m, [3, 0, Z]), [3, 6, Z]).model;
    const s = nodeMoveOptions(cat, m, id(m, [3, 6, Z]));
    expect(s.locus?.kind).toBe("circle");
    expect(s.options.length).toBeGreaterThan(5);
    expect(s.options.every((o) => Math.abs(o.pos[2] - Z) < 1e-6)).toBe(true);
    m = addSupport(m, [9, 0, Z]).model;
    const t: Vec3 = [6, Math.sqrt(27), Z];
    let v: Model = { ...emptyModel(), flat: Z };
    v = addSupport(v, [3, 0, Z]).model;
    v = addSupport(v, [9, 0, Z]).model;
    v = addMember(v, "B6", id(v, [3, 0, Z]), t).model;
    v = addMember(v, "B6", id(v, [9, 0, Z]), findNodeAt(v, t)!.pos).model;
    expect(nodeMoveOptions(cat, v, findNodeAt(v, t)!.id).options.every((o) => Math.abs(o.pos[2] - Z) < 1e-6)).toBe(true);
  });
  it("pórtico articulado: uma liberdade só, no plano (em 3D são 3)", () => {
    const g = globalMoveOptions(cat, portal(), { kind: "node", id: id(portal(), [3, 6, Z]) });
    expect(g.mode).toBe("path");
    const g3 = globalMoveOptions(cat, portal(false), { kind: "node", id: id(portal(false), [3, 6, Z]) });
    expect(g3.mode).toBe("free");
    expect(moveScopes(cat, portal(), { kind: "node", id: id(portal(), [3, 6, Z]) }).length).toBeGreaterThan(0);
  });
});

describe("estaticidade no plano (T5)", () => {
  it("pórtico: hipostático, isostático com uma RC90, e os graus de sempre da resistência dos materiais", () => {
    expect(one(portal())).toMatchObject({ kind: "hipostatica", free: 1 });
    const r1 = corner(portal(), 3, 1);
    expect(one(r1)).toMatchObject({ kind: "isostatica", free: 0, degree: 0 });
    const r2 = corner(r1, 9, -1); // biarticulado
    expect(one(r2)).toMatchObject({ kind: "hiperestatica", degree: 1 });
    const r4 = foot(foot(r2, 3, 1), 9, -1); // biengastado
    expect(one(r4)).toMatchObject({ kind: "hiperestatica", degree: 3 });
  });
  it("treliça com uma diagonal, balanço engastado e viga com CC", () => {
    const d = addMember(portal(), "D6x6", id(portal(), [3, 0, Z]), [9, 6, Z]).model;
    expect(one(d).kind).toBe("um-lado");
    let c: Model = { ...emptyModel(), flat: Z };
    c = addSupport(c, [3, 0, Z]).model;
    c = addMember(c, "B6", id(c, [3, 0, Z]), [3, 6, Z]).model;
    expect(one(c)).toMatchObject({ kind: "hipostatica", free: 1 });
    expect(one(foot(c, 3, 1))).toMatchObject({ kind: "isostatica", degree: 0 });
    // o mesmo balanço de dois lances com uma CC no meio: continua isostático
    let v = addMember(foot(c, 3, 1), "B6", id(c, [3, 6, Z]), [3, 12, Z]).model;
    v = addConnector(v, { code: "CC", node: id(v, [3, 6, Z]), dirs: [[0, 1, 0]], side: [1, 0, 0] }).model;
    expect(one(v)).toMatchObject({ kind: "isostatica", free: 0, degree: 0 });
  });
  it("o que falta travar: uma peça resolve o pórtico", () => {
    const r = lockPlan(cat, inv, portal(), one(portal()));
    expect(r.left).toBe(0);
    expect(r.list.length).toBeLessThanOrEqual(2);
  });
});

describe("cálculo no plano (T6)", () => {
  const lc: LoadCase = { selfWeight: true, loads: [{ id: "1", kind: "no", node: "", dir: "+X", g: 5 }] };
  const run = (m: Model) => {
    const fem = buildFem(cat, m);
    const loads = assembleLoads(fem, { ...lc, loads: [{ ...lc.loads[0], node: id(m, [3, 6, Z]) } as never] });
    return { fem, r: staticFull(fem, loads) };
  };
  const stiff = (m: Model) => foot(foot(corner(corner(m, 3, 1), 9, -1), 3, 1), 9, -1);
  const ux = (fem: ReturnType<typeof buildFem>, u: Float64Array, m: Model) => u[fem.nd[3 * fem.index.get(id(m, [3, 6, Z]))!]];
  it("nada sai do plano, e a conta linear no plano é igual à do 3D", () => {
    const m = stiff(portal());
    const a = run(m);
    expect(a.r.singular).toBe(false);
    for (let i = 0; i < a.fem.nodes.length; i++) {
      const dz = a.fem.nd[3 * i + 2];
      if (dz >= 0) expect(Math.abs(a.r.u[dz])).toBeLessThan(1e-6);
    }
    const lin = [m, toSpace(m)].map((x) => {
      const fem = buildFem(cat, x);
      const loads = assembleLoads(fem, { ...lc, loads: [{ ...lc.loads[0], node: id(x, [3, 6, Z]) } as never] });
      return ux(fem, solveStatic(fem, loads.F).u, x);
    });
    expect(lin[0]).toBeGreaterThan(0.1);
    expect(lin[0]).toBeCloseTo(lin[1], 6);
  });
  it("a flambagem para fora do plano não conta: o pórtico que tombaria de lado no 3D fica de pé no 2D", () => {
    const m = stiff(portal());
    const flat = run(m).r.report.lambda!;
    expect(flat).toBeGreaterThan(5);
    expect(run(toSpace(m)).r.report.lambda!).toBeLessThan(flat / 3);
  });
});
