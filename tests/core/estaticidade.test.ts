// Estaticidade (Fase R, passo R3; regras M1–M3): classificação por parte e "o que falta travar".
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { buildCatalog, type Catalog } from "../../src/core/catalog";
import catalogJson from "../../data/catalog.json";
import kitsJson from "../../data/kits.json";
import { addConnector, addMember, addSupport, emptyModel, findNodeAt, type Model, type Vec3 } from "../../src/core/model";
import { applyCandidate } from "../../src/core/snapping";
import { fromFile } from "../../src/core/serialization";
import { lockSuggestions, modeFrames, staticsReport } from "../../src/core/struct/statics";

const cat: Catalog = buildCatalog(catalogJson as never, kitsJson as never);
const inv = { kits: { 1: 3, 2: 2 }, unlimited: true };
const id = (m: Model, p: Vec3) => findNodeAt(m, p)!.id;
const one = (m: Model) => staticsReport(cat, m)[0];

function tripod(legs: number): Model {
  let m = emptyModel();
  const top: Vec3 = [0, 4.8, 0];
  for (let k = 0; k < legs; k++) {
    const a = (k * 2 * Math.PI) / 3 + (k === 3 ? Math.PI / 3 : 0);
    const g: Vec3 = [3.6 * Math.cos(a), 0, 3.6 * Math.sin(a)];
    m = addSupport(m, g).model;
    m = addMember(m, "B6", id(m, g), top).model;
  }
  return m;
}
function portico(): Model {
  let m = emptyModel();
  m = addSupport(m, [3, 0, 3]).model;
  m = addSupport(m, [9, 0, 3]).model;
  m = addMember(m, "B6", id(m, [3, 0, 3]), [3, 6, 3]).model;
  m = addMember(m, "B6", id(m, [9, 0, 3]), [9, 6, 3]).model;
  m = addMember(m, "B6", id(m, [3, 6, 3]), [9, 6, 3]).model;
  return m;
}

describe("classificação (M1)", () => {
  it("critérios do plano §15 (R3)", () => {
    expect(one(tripod(3))).toMatchObject({ kind: "isostatica", free: 0, degree: 0 });
    expect(one(tripod(4))).toMatchObject({ kind: "hiperestatica", degree: 1 });
    expect(one(portico())).toMatchObject({ kind: "hipostatica", free: 3, oneSide: 0 });
    const d = addMember(portico(), "D6x6", id(portico(), [3, 0, 3]), [9, 6, 3]).model;
    expect(one(d)).toMatchObject({ kind: "hipostatica", free: 2, oneSide: 1 });
  });

  it("a CC são 2 vínculos: o balanço de dois lances engastado, com CC no meio, é isostático (3.2.0)", () => {
    let m = addSupport(emptyModel(), [3, 0, 3]).model;
    m = addMember(m, "B6", id(m, [3, 0, 3]), [3, 6, 3]).model;
    m = addMember(m, "B6", id(m, [3, 6, 3]), [3, 12, 3]).model;
    const g = id(m, [3, 0, 3]);
    m = addConnector(m, { code: "RC90", node: g, dirs: [[0, 1, 0], [1, 0, 0]], base: true }).model;
    m = addConnector(m, { code: "RC90", node: g, dirs: [[0, 1, 0], [0, 0, 1]], base: true }).model;
    m = addConnector(m, { code: "CC", node: id(m, [3, 6, 3]), dirs: [[0, 1, 0]], side: [1, 0, 0] }).model;
    expect(one(m)).toMatchObject({ kind: "isostatica", free: 0, degree: 0 });
  });

  it("parte solta (sem GC) e Estrutura 01", () => {
    let m = emptyModel();
    m = addSupport(m, [3, 0, 3]).model;
    m = addMember(m, "B6", id(m, [3, 0, 3]), [3, 6, 3]).model;
    // uma mola solta, sem GC, ao lado do pilar
    const solta: Model = {
      ...m,
      nodes: { ...m.nodes, sa: { id: "sa", kind: "sphere", pos: [12, 6, 3] }, sb: { id: "sb", kind: "sphere", pos: [12, 12, 3] } },
      members: { ...m.members, ms: { id: "ms", code: "B6", a: "sa", b: "sb" } },
    };
    const parts = staticsReport(cat, solta);
    expect(parts.map((x) => x.kind).sort()).toEqual(["hipostatica", "solta"]);
    const e = fromFile(JSON.parse(readFileSync("examples/estrutura-01-desafio-2022.mola", "utf8"))).model;
    const r = one(e);
    expect(r.free).toBe(0);
    expect(r.kind).toBe("hiperestatica");
    expect(r.degree).toBeGreaterThan(0);
  });
});

describe("movimento na cena (M2)", () => {
  it("o pórtico balança: os quadros mudam as esferas de cima e mantêm as molas", () => {
    const p = one(portico());
    expect(p.modes.length).toBe(3);
    const { frames, start } = modeFrames(p, p.modes[0]);
    expect(start).toBeGreaterThan(0);
    expect(frames.length).toBeGreaterThan(10);
    const i = p.mech.index.get(id(portico(), [3, 6, 3]))!;
    const j = p.mech.index.get(id(portico(), [9, 6, 3]))!;
    for (const x of frames) {
      const L = Math.hypot(x[3 * i] - x[3 * j], x[3 * i + 1] - x[3 * j + 1], x[3 * i + 2] - x[3 * j + 2]);
      expect(L).toBeCloseTo(6, 4);
    }
  });

  it("um lado só: o movimento só afrouxa a diagonal", () => {
    const m0 = portico();
    const m = addMember(m0, "D6x6", id(m0, [3, 0, 3]), [9, 6, 3]).model;
    const p = one(m);
    const side = p.modes.find((x) => x.oneSide)!;
    const { frames, start } = modeFrames(p, side);
    expect(start).toBe(0);
    expect(frames.length).toBeGreaterThan(3);
    const a = p.mech.index.get(id(m, [3, 0, 3]))!;
    const b = p.mech.index.get(id(m, [9, 6, 3]))!;
    for (const x of frames) expect(Math.hypot(x[3 * a] - x[3 * b], x[3 * a + 1] - x[3 * b + 1], x[3 * a + 2] - x[3 * b + 2])).toBeLessThanOrEqual(Math.hypot(6, 6) + 1e-4);
  });
});

describe("o que falta travar (M3)", () => {
  it("pórtico: as sugestões, aplicadas, tiram todos os movimentos dos dois lados", () => {
    let m = portico();
    const sug = lockSuggestions(cat, inv, m, one(m));
    expect(sug.length).toBeGreaterThan(0);
    expect(sug.reduce((s, x) => s + x.gain, 0)).toBe(3);
    // a diagonal vem com a outra (X): aplicadas todas, o pórtico fica travado dos dois lados
    expect(sug.filter((s) => s.cross).length).toBe(1);
    for (const s of sug) m = applyCandidate(m, s.cand);
    expect(one(m).kind).toMatch(/isostatica|hiperestatica/);
  });

  it("diagonal sozinha: sugere a outra (X) para travar o outro lado", () => {
    const m0 = portico();
    let m = addMember(m0, "D6x6", id(m0, [3, 0, 3]), [9, 6, 3]).model;
    // tira os movimentos para fora do plano com RC90 na base (no plano perpendicular): fica só o lado
    const p = one(m);
    const sug = lockSuggestions(cat, inv, m, p);
    const x = sug.find((s) => s.what === "diagonal" && s.cand.kind === "member");
    expect(x).toBeTruthy();
    for (const s of sug) m = applyCandidate(m, s.cand);
    expect(one(m).kind).not.toBe("hipostatica");
    expect(one(m).kind).not.toBe("um-lado");
  });

  it("estrutura travada: nada a sugerir", () => {
    expect(lockSuggestions(cat, inv, tripod(3), one(tripod(3)))).toEqual([]);
  });
});
