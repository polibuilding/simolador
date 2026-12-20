import { describe, expect, it } from "vitest";
import { catalog } from "../../src/core/catalog";
import { anglePair, setPairAngle } from "../../src/core/angles";
import { addConnector, addMember, addSupport, emptyModel, findNodeAt, len, sub, type Model, type Vec3 } from "../../src/core/model";

const id = (m: Model, p: Vec3) => findNodeAt(m, p)!.id;
function portico(): Model {
  let m = emptyModel();
  m = addSupport(m, [3, 0, 3]).model;
  m = addSupport(m, [9, 0, 3]).model;
  m = addMember(m, "B6", id(m, [3, 0, 3]), [3, 6, 3]).model;
  m = addMember(m, "B6", id(m, [9, 0, 3]), [9, 6, 3]).model;
  m = addMember(m, "B6", id(m, [3, 6, 3]), [9, 6, 3]).model;
  return m;
}
const bars = (m: Model) => Object.keys(m.members);
const lengthsKept = (a: Model, b: Model) => Object.values(a.members).every((x) => Math.abs(len(sub(a.nodes[x.a].pos, a.nodes[x.b].pos)) - len(sub(b.nodes[x.a].pos, b.nodes[x.b].pos))) < 1e-3);

describe("ângulo entre duas peças, pela rigidez das ligações (E20)", () => {
  it("pórtico de esferas (GC = rótula): pilar e viga mudam de ângulo, o pórtico balança", () => {
    const m = portico();
    const [pilar, , viga] = bars(m);
    const pr = anglePair(catalog, m, { kind: "member", id: pilar }, { kind: "member", id: viga })!;
    expect(pr.angle).toBeCloseTo(90, 6);
    const r = setPairAngle(catalog, m, pr, 80);
    expect(r.error).toBeUndefined();
    const pr2 = anglePair(catalog, r.model!, { kind: "member", id: pilar }, { kind: "member", id: viga })!;
    expect(pr2.angle).toBeCloseTo(80, 1);
    expect(lengthsKept(m, r.model!)).toBe(true);
    // as GCs não saem do lugar
    expect(r.model!.nodes[id(m, [3, 0, 3])].pos).toEqual([3, 0, 3]);
  });

  it("com RC90 no canto, o ângulo não muda e o rodapé diz o que trava", () => {
    let m = portico();
    m = addConnector(m, { code: "RC90", node: id(m, [3, 6, 3]), dirs: [[0, -1, 0], [1, 0, 0]] }).model;
    m = addConnector(m, { code: "RC90", node: id(m, [9, 6, 3]), dirs: [[0, -1, 0], [-1, 0, 0]] }).model;
    const [pilar, , viga] = bars(m);
    const pr = anglePair(catalog, m, { kind: "member", id: pilar }, { kind: "member", id: viga })!;
    expect(setPairAngle(catalog, m, pr, 80).error).toMatch(/rigidez.*RC/);
  });

  it("GC e mola: inclinação com a chapa (o pórtico tomba junto)", () => {
    const m = portico();
    const [pilar] = bars(m);
    const gc = id(m, [3, 0, 3]);
    const pr = anglePair(catalog, m, { kind: "node", id: gc }, { kind: "member", id: pilar })!;
    expect(pr.kind).toBe("base");
    expect(pr.angle).toBeCloseTo(90, 6);
    const r = setPairAngle(catalog, m, pr, 75);
    expect(r.error).toBeUndefined();
    expect(anglePair(catalog, r.model!, { kind: "node", id: gc }, { kind: "member", id: pilar })!.angle).toBeCloseTo(75, 1);
    expect(lengthsKept(m, r.model!)).toBe(true);
  });

  it("GC e mola: abaixo de 40° com a chapa a regra G12 recusa", () => {
    let m = emptyModel();
    m = addSupport(m, [3, 0, 3]).model;
    m = addMember(m, "B6", id(m, [3, 0, 3]), [3, 6, 3]).model;
    const pr = anglePair(catalog, m, { kind: "node", id: id(m, [3, 0, 3]) }, { kind: "member", id: bars(m)[0] })!;
    expect(setPairAngle(catalog, m, pr, 60).error).toBeUndefined();
    expect(setPairAngle(catalog, m, pr, 30).error).toBeTruthy();
  });
});
