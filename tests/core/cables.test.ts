import { describe, expect, it } from "vitest";
import { catalog } from "../../src/core/catalog";
import { defaultInventory, usage } from "../../src/core/inventory";
import { addRing, addSupport, emptyModel, findNodeAt, type Model, type Vec3 } from "../../src/core/model";
import { ballsPerRoll, kit3Usage, nodeEnd, ropeChains, ropeLink, ropePlan, ropeSpec } from "../../src/core/rope";
import { validateMember } from "../../src/core/rules";
import { validateRing } from "../../src/core/rulesCable";
import { validateRope } from "../../src/core/rulesCable";

const id = (m: Model, p: Vec3) => findNodeAt(m, p)!.id;
const inv = { ...defaultInventory(catalog), unlimited: true };
const rope = (m: Model, a: string, b: string) => ropeLink(m, "CABLE", { node: a }, { node: b }).model;

describe("ponto no ar (K10): a peça sai do que chega nele", () => {
  it("com 2 pontas, um CABLE CLIP C só; sem cabo, o ponto sai do modelo", async () => {
    let m = emptyModel();
    for (const p of [[0, 0, 0], [12, 0, 0]] as Vec3[]) m = addSupport(m, p).model;
    const a = ropeLink(m, "CABLE", { node: id(m, [0, 0, 0]) }, { air: [6, 6, 0] });
    m = a.model;
    const air = a.b;
    expect(nodeEnd(m, air)).toBe("join");
    m = rope(m, id(m, [12, 0, 0]), air);
    const u = usage(m, catalog);
    expect(u["RING-P"] ?? 0).toBe(0);
    // 2 CABLE C nas GC, 2 clips nelas e 1 clip no ar unindo as duas pontas
    expect(u["CABLE-C"]).toBe(2);
    expect(u["CLIP-C"]).toBe(3);
    const { removeMember } = await import("../../src/core/model");
    for (const mid of Object.keys(m.members)) m = removeMember(m, mid);
    expect(m.nodes[air]).toBeUndefined();
  });
  it("com 6 pontas, anel médio", () => {
    let m = emptyModel();
    const ps: Vec3[] = [[0, 0, 0], [12, 0, 0], [0, 0, 10], [12, 0, 10], [6, 0, 0], [6, 0, 10]];
    for (const p of ps) m = addSupport(m, p).model;
    const r = addRing(m, [6, 8, 5], "RING-P");
    m = r.model;
    for (const p of ps) m = rope(m, id(m, p), r.id);
    const u = usage(m, catalog);
    expect(u["RING-M"]).toBe(1);
    expect(u["RING-P"] ?? 0).toBe(0);
  });
  it("com 3 pontas, anel pequeno", () => {
    let m = emptyModel();
    for (const p of [[0, 0, 0], [12, 0, 0], [6, 0, 10]] as Vec3[]) m = addSupport(m, p).model;
    expect(validateRing(catalog, inv, m, [6, 6, 3], "RING-P").ok).toBe(true);
    expect(validateRing(catalog, inv, m, [6, 0.2, 3], "RING-P").ok).toBe(false);
    const r = addRing(m, [6, 6, 3], "RING-P");
    m = r.model;
    for (const p of [[0, 0, 0], [12, 0, 0], [6, 0, 10]] as Vec3[]) {
      expect(validateRope(catalog, inv, m, id(m, p), r.id).ok).toBe(true);
      m = rope(m, id(m, p), r.id);
    }
    expect(nodeEnd(m, r.id)).toBe("ring-p");
    const u = usage(m, catalog);
    expect(u["RING-P"]).toBe(1);
    expect(u["C"] ?? 0).toBe(0);
    // 3 cabos: 3 CABLE C (nas GC) e 6 clips (3 nas GC + 3 no anel)
    expect(u["CABLE-C"]).toBe(3);
    expect(u["CLIP-C"]).toBe(6);
    // anel não recebe molas
    expect(validateMember(catalog, inv, m, "B6", r.id, [6, 12, 3]).ok).toBe(false);
  });
});

describe("clip de múltiplos cabos (K11): automático, só quando os cabos não cabem separados", () => {
  it("dois cabos a menos de 20° na GC vão num clip múltiplo; o terceiro, longe, com a sua CABLE C", () => {
    let m = emptyModel();
    for (const p of [[0, 0, 0], [12, 0, 0], [12, 0, 3], [0, 0, 12]] as Vec3[]) m = addSupport(m, p).model;
    const top = addRing(m, [12, 8, 0], "RING-P");
    m = top.model;
    const top2 = addRing(m, [12, 8, 3], "RING-P");
    m = top2.model;
    const far = addRing(m, [0, 8, 12], "RING-P");
    m = far.model;
    const g = id(m, [0, 0, 0]);
    // os dois primeiros saem quase na mesma direção (≈ 12°): o terceiro pede outro lado
    expect(validateRope(catalog, inv, m, g, top.id).ok).toBe(true);
    m = rope(m, g, top.id);
    expect(validateRope(catalog, inv, m, g, top2.id).ok).toBe(true);
    m = rope(m, g, top2.id);
    m = rope(m, g, far.id);
    const u = kit3Usage(catalog, m);
    expect(u["MCLIP-C"]).toBe(1);
    expect(ropeChains(catalog, m).filter((c) => c.ends.includes("multi")).length).toBe(2);
    // na GC: 2 CABLE C (um grupo + um sozinho); 1 CLIP-C do sozinho; no ar, 1 clip em cada ponto (1 ponta cada)
    expect(u["CABLE-C"]).toBe(2);
    expect(u["CLIP-C"]).toBe(1 + 3);
  });
});

describe("plano de corte: emenda e sem cortar", () => {
  const cap = ballsPerRoll(ropeSpec(catalog));
  const fake = (balls: number[], uncut: number[] = []) => {
    // modelo sem cabos; os pedaços entram como `extra` um a um
    const m = emptyModel();
    return { m, balls, uncut };
  };
  it("pedaço maior que um rolo vira duas partes com uma emenda", () => {
    const { m } = fake([]);
    const p = ropePlan(catalog, m, { id: "x", balls: cap + 50, cutMm: (cap + 50) * 3.15 });
    expect(p.rolls.length).toBe(2);
    expect(p.splices).toBe(1);
    expect(p.rolls.flat().filter((c) => c.id === "x").map((c) => c.part)).toEqual([1, 2]);
  });
  it("cabo sem cortar ocupa um rolo só para ele", () => {
    let m = emptyModel();
    m = addSupport(m, [0, 0, 0]).model;
    m = addSupport(m, [12, 0, 0]).model;
    m = rope(m, id(m, [0, 0, 0]), id(m, [12, 0, 0]));
    const mid = Object.keys(m.members)[0];
    m = { ...m, members: { ...m.members, [mid]: { ...m.members[mid], uncut: true } } };
    const p = ropePlan(catalog, m, { id: "y", balls: 10, cutMm: 31.5 });
    expect(p.rolls.length).toBe(2);
    expect(p.rolls[0][0].uncut).toBe(true);
  });
});
