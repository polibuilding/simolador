// Vista Barras do Simolar (M19): que símbolo vai em cada nó, pelas convenções da resistência dos materiais.
import { describe, expect, it } from "vitest";
import { catalog as cat } from "../../src/core/catalog";
import { addConnector, addMember, addSupport, emptyModel, findNodeAt, type Model, type Vec3 } from "../../src/core/model";
import { FemEngine } from "../../src/core/fem/engine";
import { barSymbols } from "../../src/core/sim/symbols";

const id = (m: Model, p: Vec3) => findNodeAt(m, p)!.id;
const Z = 6;
function portal(flat: boolean): Model {
  let m: Model = flat ? { ...emptyModel(), flat: Z } : emptyModel();
  m = addSupport(m, [3, 0, Z]).model;
  m = addSupport(m, [9, 0, Z]).model;
  m = addMember(m, "B6", id(m, [3, 0, Z]), [3, 6, Z]).model;
  m = addMember(m, "B6", id(m, [9, 0, Z]), [9, 6, Z]).model;
  return addMember(m, "B6", id(m, [3, 6, Z]), [9, 6, Z]).model;
}
const rc = (m: Model, p: Vec3, dirs: Vec3[], base = false) => addConnector(m, { code: "RC90", node: id(m, p), dirs, ...(base ? { base: true } : {}) }).model;
const symbols = (m: Model) => {
  const r = new FemEngine().static({ catalog: cat, model: m, lc: { selfWeight: true, loads: [] } });
  const s = barSymbols(r.geometry);
  const at = (p: Vec3) => r.geometry.nodes.indexOf(id(m, p));
  return { sup: (p: Vec3) => s.supports.filter((x) => x.node === at(p)), hin: (p: Vec3) => s.hinges.filter((x) => x.node === at(p)) };
};

describe("símbolos do modelo de barras (M19)", () => {
  it("2D: GC = apoio fixo; GC com RC = engaste; canto sem RC = rótula; com RC = nó rígido", () => {
    let m = portal(true);
    m = rc(m, [3, 0, Z], [[0, 1, 0], [1, 0, 0]], true);
    m = rc(m, [3, 6, Z], [[0, -1, 0], [1, 0, 0]]);
    const s = symbols(m);
    expect(s.sup([3, 0, Z]).map((x) => x.kind)).toEqual(["engaste"]);
    expect(s.hin([3, 0, Z])).toEqual([]);
    expect(s.sup([9, 0, Z]).map((x) => x.kind)).toEqual(["fixo"]);
    expect(s.hin([9, 0, Z]).length).toBe(1);
    expect(s.hin([3, 6, Z])).toEqual([]);
    expect(s.hin([9, 6, Z])).toMatchObject([{ node: expect.any(Number) }]);
    expect(s.hin([9, 6, Z])[0].end).toBeUndefined();
  });
  it("3D: a RC na base engasta só no plano dela; duas, em lados perpendiculares, nas duas direções", () => {
    const one = rc(portal(false), [3, 0, Z], [[0, 1, 0], [1, 0, 0]], true);
    expect(symbols(one).sup([3, 0, Z]).map((x) => [x.kind, Math.round((Math.abs(x.yaw) * 180) / Math.PI)])).toEqual([["engaste", 0], ["fixo", 90]]);
    const two = rc(one, [3, 0, Z], [[0, 1, 0], [0, 0, 1]], true);
    expect(symbols(two).sup([3, 0, Z]).map((x) => x.kind)).toEqual(["engaste", "engaste"]);
    // a GC sem RC é rótula nas duas direções
    expect(symbols(one).sup([9, 0, Z]).map((x) => x.kind)).toEqual(["fixo", "fixo"]);
  });
  it("viga contínua (CC) com pilar articulado embaixo: o círculo fica na ponta do pilar", () => {
    let m: Model = { ...emptyModel(), flat: Z };
    m = addSupport(m, [9, 0, Z]).model;
    m = addMember(m, "B6", id(m, [9, 0, Z]), [9, 6, Z]).model;
    m = addMember(m, "B6", id(m, [9, 6, Z]), [3, 6, Z]).model;
    m = addMember(m, "B6", id(m, [9, 6, Z]), [15, 6, Z]).model;
    m = addConnector(m, { code: "CC", node: id(m, [9, 6, Z]), dirs: [[1, 0, 0]], side: [0, 1, 0] }).model;
    const h = symbols(m).hin([9, 6, Z]);
    expect(h.length).toBe(1);
    expect(h[0].end).toBeDefined();
    // pontas livres: sem símbolo
    expect(symbols(m).hin([3, 6, Z])).toEqual([]);
  });
});
