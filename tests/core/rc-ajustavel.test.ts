import { describe, expect, it } from "vitest";
import { buildCatalog, type Catalog } from "../../src/core/catalog";
import { rcBetween } from "../../src/core/adjustRc";
import { addMember, addSupport, emptyModel, findNodeAt, type Model, type Vec3 } from "../../src/core/model";
import { buildMech } from "../../src/core/mechanism";
import { validateMovedModel } from "../../src/core/rules";
import catalogJson from "../../data/catalog.json";
import kitsJson from "../../data/kits.json";

const fresh = (): Catalog => buildCatalog(catalogJson as never, kitsJson as never);
const inv = { kits: { 1: 2, 2: 2 }, unlimited: false };

/** pilar B6 numa GC e uma viga B6 saindo do topo inclinada (ângulo `deg` com o pilar, no plano x–y) */
function corner(deg: number): { m: Model; col: string; beam: string } {
  let m = emptyModel();
  m = addSupport(m, [6, 0, 6]).model;
  m = addMember(m, "B6", findNodeAt(m, [6, 0, 6])!.id, [6, 6, 6]).model;
  const t = (deg * Math.PI) / 180;
  const tip: Vec3 = [6 + 6 * Math.sin(t), 6 - 6 * Math.cos(t), 6];
  m = addMember(m, "B6", findNodeAt(m, [6, 6, 6])!.id, tip.map((v) => Math.round(v * 1e4) / 1e4) as Vec3).model;
  const [col, beam] = Object.keys(m.members);
  return { m, col, beam };
}

describe("RC de qualquer ângulo (2.0.0-beta.7)", () => {
  it("120°: cria a RC120, preta, e ela trava o ângulo (mecanismo)", () => {
    const cat = fresh();
    const { m, col, beam } = corner(120);
    const r = rcBetween(cat, inv, m, col, beam);
    expect(r.check.errors).toEqual([]);
    expect(r.piece!.code).toBe("RC120");
    expect(r.piece!.origin).toBe("user");
    expect(cat.pieces.RC120.geometry.angleDeg).toBe(120);
    const mech = buildMech(cat, r.model!, new Set(Object.keys(r.model!.nodes)));
    expect(mech.dists.length).toBeGreaterThan(2); // as duas molas e a RC (distância entre as pontas)
    expect(validateMovedModel(cat, r.model!, new Set()).ok).toBe(true);
  });

  it("90°: usa a RC90 do kit", () => {
    const cat = fresh();
    const { m, col, beam } = corner(90);
    const r = rcBetween(cat, inv, m, col, beam);
    expect(r.piece!.code).toBe("RC90");
    expect(r.check.ok).toBe(true);
  });

  it("ângulo com decimal e passo de 0,1°; alinhadas: CC", () => {
    const cat = fresh();
    const r = rcBetween(cat, inv, corner(72.46).m, ...(Object.keys(corner(72.46).m.members) as [string, string]));
    expect(r.piece!.code).toBe("RC72.5");
    const s = corner(180);
    expect(rcBetween(cat, inv, s.m, s.col, s.beam).check.errors[0]).toMatch(/CC/);
  });

  it("não cabe duas no mesmo canto", () => {
    const cat = fresh();
    const { m, col, beam } = corner(110);
    const once = rcBetween(cat, inv, m, col, beam).model!;
    expect(rcBetween(cat, inv, once, col, beam).check.errors[0]).toMatch(/já tem uma RC110/);
  });
});

import { baseSides, rcAtBase } from "../../src/core/adjustRc";

describe("RC na base em qualquer ângulo (2.0.0-beta.8)", () => {
  /** GC com uma B6 inclinada `deg` em relação à chapa, tombando para +x */
  function leaning(deg: number): { m: Model; gc: string; bar: string } {
    let m = emptyModel();
    m = addSupport(m, [6, 0, 6]).model;
    const t = (deg * Math.PI) / 180;
    const tip = [6 + 6 * Math.cos(t), 6 * Math.sin(t), 6].map((v) => Math.round(v * 1e4) / 1e4) as Vec3;
    m = addMember(m, "B6", findNodeAt(m, [6, 0, 6])!.id, tip).model;
    return { m, gc: findNodeAt(m, [6, 0, 6])!.id, bar: Object.keys(m.members)[0] };
  }

  it("mola a 60° da chapa: lado agudo RC60 e obtuso RC120; a RC trava o tombamento no plano dela", () => {
    const cat = fresh();
    const { m, gc, bar } = leaning(60);
    const sides = baseSides(cat, m, gc, bar);
    expect(sides.map((s) => Math.round(s.angle))).toEqual([60, 120]);
    const r = rcAtBase(cat, inv, m, gc, bar, sides[0].side);
    expect(r.check.errors).toEqual([]);
    expect(r.piece!.code).toBe("RC60");
    const r2 = rcAtBase(cat, inv, r.model!, gc, bar, sides[1].side);
    expect(r2.piece!.code).toBe("RC120");
    const mech = buildMech(cat, r.model!, new Set(Object.keys(r.model!.nodes)));
    expect(mech.planes?.length).toBe(1);
  });

  it("pilar em pé: 4 lados e RC90 do kit", () => {
    const cat = fresh();
    const { m, gc, bar } = leaning(90);
    const sides = baseSides(cat, m, gc, bar);
    expect(sides).toHaveLength(4);
    const r = rcAtBase(cat, inv, m, gc, bar, sides[0].side);
    expect(r.piece!.code).toBe("RC90");
    expect(r.check.ok).toBe(true);
  });
});
