import { describe, expect, it } from "vitest";
import { buildCatalog, type Catalog } from "../../src/core/catalog";
import { addPolyPlate, outlineArea, polyPlatePiece, sameShape } from "../../src/core/adjustPlate";
import { addMember, addSupport, emptyModel, findNodeAt, type Model, type Vec3 } from "../../src/core/model";
import { validatePolyPlate } from "../../src/core/rules";
import catalogJson from "../../data/catalog.json";
import kitsJson from "../../data/kits.json";

const fresh = (): Catalog => buildCatalog(catalogJson as never, kitsJson as never);

/** pentágono regular de lado `s` em pé (plano x–y), a 6 M do chão, com as barras do contorno; esferas soltas no ar */
function pentagon(_cat: Catalog, s = 6, z = 3): { m: Model; ids: string[] } {
  let m = emptyModel();
  const R = s / (2 * Math.sin(Math.PI / 5));
  const pts: Vec3[] = Array.from({ length: 5 }, (_, i) => {
    const t = Math.PI / 2 + (2 * Math.PI * i) / 5;
    return [9 + R * Math.cos(t), 8 + R * Math.sin(t), z];
  });
  m = addSupport(m, [9, 0, z]).model;
  const lowest = pts.reduce((a, b) => (b[1] < a[1] ? b : a));
  m = addMember(m, "B6", findNodeAt(m, [9, 0, z])!.id, [9, 2, z]).model; // pé até perto do pentágono (só para não ficar solto)
  for (const p of pts) m = { ...m, nextId: m.nextId + 1, nodes: { ...m.nodes, [`v${m.nextId}`]: { id: `v${m.nextId}`, kind: "sphere", pos: p } } };
  void lowest;
  const ids = pts.map((p) => findNodeAt(m, p)!.id);
  return { m, ids };
}

describe("placa ajustável de N lados (2.0.0-beta.7)", () => {
  it("pentágono regular: P5, área certa, e outro igual (girado) usa a mesma peça", () => {
    const cat = fresh();
    const { m, ids } = pentagon(cat);
    const r = addPolyPlate(cat, m, ids);
    expect(r.check.errors).toEqual([]);
    expect(r.piece!.code).toBe("P5");
    expect(outlineArea(r.piece!.outline!)).toBeCloseTo((5 * 36) / (4 * Math.tan(Math.PI / 5)), 2);
    // a mesma forma em outro lugar e começando de outro canto (ordem invertida): mesma peça
    const { m: m2, ids: ids2 } = pentagon(cat, 6, 9);
    const p2 = polyPlatePiece(cat, [...ids2].reverse().map((id) => m2.nodes[id].pos));
    expect(p2.code).toBe("P5");
    // pentágono maior: formato novo, P5-2
    const { m: m3, ids: ids3 } = pentagon(cat, 7, 9);
    expect(polyPlatePiece(cat, ids3.map((id) => m3.nodes[id].pos)).code).toBe("P5-2");
  });

  it("recusa: fora do plano, lados cruzados, côncava, esfera repetida", () => {
    const cat = fresh();
    const { m, ids } = pentagon(cat);
    const bent: Model = { ...m, nodes: { ...m.nodes, [ids[2]]: { ...m.nodes[ids[2]], pos: [m.nodes[ids[2]].pos[0], m.nodes[ids[2]].pos[1], 5] } } };
    expect(validatePolyPlate(cat, bent, ids).errors[0]).toMatch(/mesmo plano/);
    expect(validatePolyPlate(cat, m, [ids[0], ids[2], ids[1], ids[3], ids[4]]).errors[0]).toMatch(/cruzariam/);
    expect(validatePolyPlate(cat, m, [ids[0], ids[1], ids[1]]).errors[0]).toMatch(/uma vez só/);
    // côncava: puxa um canto para dentro
    const c = m.nodes[ids[0]].pos;
    const dent: Model = { ...m, nodes: { ...m.nodes, [ids[0]]: { ...m.nodes[ids[0]], pos: [c[0], c[1] - 4, c[2]] } } };
    expect(validatePolyPlate(cat, dent, ids).errors[0]).toMatch(/convexa/);
  });

  it("sameShape: girado e espelhado valem; lados diferentes não", () => {
    const sq: [number, number][] = [[0, 0], [2, 0], [2, 1], [0, 1]];
    expect(sameShape(sq, [[5, 5], [5, 7], [4, 7], [4, 5]])).toBe(true);
    expect(sameShape(sq, [...sq].reverse())).toBe(true);
    expect(sameShape(sq, [[0, 0], [2, 0], [2, 2], [0, 2]])).toBe(false);
  });
});
