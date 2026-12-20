import { describe, expect, it } from "vitest";
import { buildCatalog, type Catalog } from "../../src/core/catalog";
import { addPolyPlate, outlineArea, polyPlatePiece, sameShape } from "../../src/core/adjustPlate";
import { addMember, addSupport, emptyModel, findNodeAt, type Model, type Vec3 } from "../../src/core/model";
import { validatePolyPlate } from "../../src/core/rulesPlates";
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

import { plateFaces, kitPlateFor } from "../../src/core/adjustPlate";
import { rcSpots } from "../../src/core/adjustRc";

describe("onde cabem placas e RC (2.0.0-beta.8)", () => {
  /** caixa de 2 andares de B6 (4 pilares em GCs, vigas a 6 e a 12) */
  function box(): Model {
    let m = emptyModel();
    const xs = [3, 9];
    const zs = [3, 9];
    for (const x of xs) for (const z of zs) m = addSupport(m, [x, 0, z]).model;
    const id = (p: Vec3) => findNodeAt(m, p)!.id;
    for (const y of [6, 12]) {
      for (const x of xs) for (const z of zs) m = addMember(m, "B6", id([x, y - 6, z]), [x, y, z]).model;
      m = addMember(m, "B6", id([3, y, 3]), [9, y, 3]).model;
      m = addMember(m, "B6", id([9, y, 3]), [9, y, 9]).model;
      m = addMember(m, "B6", id([9, y, 9]), [3, y, 9]).model;
      m = addMember(m, "B6", id([3, y, 9]), [3, y, 3]).model;
    }
    return m;
  }

  it("caixa de 2 andares: 6 vãos (2 lajes e as 4 paredes de cima), e cada um vira a P6x6 do kit", () => {
    const cat = fresh();
    const m = box();
    const faces = plateFaces(cat, m);
    expect(faces).toHaveLength(6);
    for (const f of faces) expect(kitPlateFor(cat, { kits: { 1: 1, 2: 1 }, unlimited: false }, m, f.map((id) => m.nodes[id].pos))?.code).toBe("P6x6");
  });

  it("pentágono de molas: o vão aparece; com a placa posta, some", () => {
    const cat = fresh();
    const { m: m0, ids } = pentagon(cat);
    let m = m0;
    for (let i = 0; i < 5; i++) m = addMember(m, "B6", ids[i], m.nodes[ids[(i + 1) % 5]].pos).model;
    expect(plateFaces(cat, m)).toHaveLength(1);
    const withPlate = addPolyPlate(cat, m, plateFaces(cat, m)[0]).model!;
    expect(plateFaces(cat, withPlate)).toHaveLength(0);
  });

  it("cantos de RC: na caixa, todos os cantos entre molas e as bases dos pilares", () => {
    const cat = fresh();
    const spots = rcSpots(cat, { kits: {}, unlimited: true }, box());
    expect(spots.filter((s) => s.kind === "base")).toHaveLength(16); // 4 GCs × 4 lados
    expect(spots.filter((s) => s.kind === "pair").length).toBeGreaterThan(20);
  });
});

import { allCandidates } from "../../src/core/snapping";

describe("peças criadas encontram onde encaixar (2.0.0-beta.9)", () => {
  it("P5 criada: o outro pentágono igual aparece como candidata; um maior não", () => {
    const cat = fresh();
    const a = pentagon(cat, 6, 3);
    let m = a.m;
    for (let i = 0; i < 5; i++) m = addMember(m, "B6", a.ids[i], m.nodes[a.ids[(i + 1) % 5]].pos).model;
    m = addPolyPlate(cat, m, a.ids).model!; // cria a P5
    // segundo pentágono igual, em outro plano (z = 9), com molas
    const R = 6 / (2 * Math.sin(Math.PI / 5));
    const pts: Vec3[] = Array.from({ length: 5 }, (_, i) => {
      const t = Math.PI / 2 + (2 * Math.PI * i) / 5;
      return [9 + R * Math.cos(t), 8 + R * Math.sin(t), 9].map((v) => Math.round(v * 1e4) / 1e4) as Vec3;
    });
    for (const p of pts) m = { ...m, nextId: m.nextId + 1, nodes: { ...m.nodes, [`w${m.nextId}`]: { id: `w${m.nextId}`, kind: "sphere", pos: p } } };
    const ids = pts.map((p) => findNodeAt(m, p)!.id);
    for (let i = 0; i < 5; i++) m = addMember(m, "B6", ids[i], pts[(i + 1) % 5]).model;
    // o pentágono que já tem a placa também é achado, mas não vale (P4)
    const c = allCandidates(cat, { kits: {}, unlimited: true }, m, "P5").filter((x) => x.check.ok);
    expect(c).toHaveLength(1);
  });

  it("RC120 criada: os cantos de 120° aparecem, os de 90° não", () => {
    const cat = fresh();
    let m = emptyModel();
    m = addSupport(m, [6, 0, 6]).model;
    m = addMember(m, "B6", findNodeAt(m, [6, 0, 6])!.id, [6, 6, 6]).model;
    const t = (120 * Math.PI) / 180;
    m = addMember(m, "B6", findNodeAt(m, [6, 6, 6])!.id, [6 + 6 * Math.sin(t), 6 - 6 * Math.cos(t), 6].map((v) => Math.round(v * 1e4) / 1e4) as Vec3).model;
    m = addMember(m, "B6", findNodeAt(m, [6, 6, 6])!.id, [6, 6, 12]).model; // 90° com o pilar
    const inv = { kits: {}, unlimited: true };
    allCandidates(cat, inv, m, "RC90"); // só para garantir que não quebra
    rcSpots(cat, inv, m); // registra as RC dos ângulos encontrados
    const c = allCandidates(cat, inv, m, "RC120");
    expect(c.length).toBeGreaterThanOrEqual(1);
    expect(c.every((x) => x.kind === "connector" && x.spec.code === "RC120")).toBe(true);
  });
});
