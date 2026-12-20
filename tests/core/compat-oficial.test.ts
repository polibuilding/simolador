// Ida e volta do .mola entre a oficial (1.10.9) e a BETA (2.x) (R6): as duas dividem o navegador, então o arquivo
// salvo por uma tem de abrir na outra. A oficial é a cópia fixa de tests/compat/oficial-1.10.9/serialization.ts.
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "fs";
import * as oficial from "../compat/oficial-1.10.9/serialization";
import { buildCatalog, type Catalog } from "../../src/core/catalog";
import catalogJson from "../../data/catalog.json";
import kitsJson from "../../data/kits.json";
import { addMember, addSupport, emptyModel, findNodeAt, type Model, type Vec3 } from "../../src/core/model";
import { fromFile, toFile } from "../../src/core/serialization";
import { ADJ_BAR, ADJ_TIE, adjustablePiece, ensureAdjustable } from "../../src/core/adjustable";
import { userPiecesUsed } from "../../src/core/userPieces";

const inv = { kits: { 1: 3, 2: 2 }, unlimited: true };
const id = (m: Model, p: Vec3) => findNodeAt(m, p)!.id;
const kitOnly = (cat: Catalog, m: Model) => ({
  nodes: Object.values(m.nodes).map((n) => [n.id, n.kind, n.pos.map((v) => +v.toFixed(9))]).sort(),
  members: Object.values(m.members).filter((x) => cat.pieces[x.code]?.origin !== "user").map((x) => [x.id, x.code, x.a, x.b]).sort(),
  connectors: Object.values(m.connectors).filter((c) => cat.pieces[c.code]?.origin !== "user").map((c) => [c.id, c.code, c.node]).sort(),
  plates: Object.values(m.plates).filter((p) => cat.pieces[p.code]?.origin !== "user").map((p) => [p.id, p.code, p.corners]).sort(),
});
const json = (x: unknown) => JSON.parse(JSON.stringify(x));

/** Montagem da 2.x: pórtico com uma esfera super leve, barra e tirante criados, chapa extra e placa virada. */
function model2x(cat: Catalog): Model {
  let m = emptyModel();
  m = addSupport(m, [3, 0, 3]).model;
  m = addSupport(m, [9, 0, 3]).model;
  m = addMember(m, "B6", id(m, [3, 0, 3]), [3, 6, 3]).model;
  m = addMember(m, "B6", id(m, [9, 0, 3]), [9, 6, 3]).model;
  m = addMember(m, "B6", id(m, [3, 6, 3]), [9, 6, 3]).model;
  const bar = adjustablePiece(cat, ADJ_BAR, 5.12);
  const tie = adjustablePiece(cat, ADJ_TIE, Math.hypot(6, 6));
  ensureAdjustable(cat, bar);
  ensureAdjustable(cat, tie);
  m = addMember(m, bar.code, id(m, [9, 6, 3]), [9, 6, 3 + 5.12]).model;
  m = addMember(m, tie.code, id(m, [3, 0, 3]), [9, 6, 3]).model;
  const top = id(m, [3, 6, 3]);
  return { ...m, nodes: { ...m.nodes, [top]: { ...m.nodes[top], ball: "LC" } } };
}

describe("ida e volta do .mola entre a oficial 1.10.9 e a 2.x (R6)", () => {
  it("o mesmo número de formato (a oficial não pede 'arquivo mais novo')", () => {
    expect(oficial.VERSION).toBe(3);
    const f = toFile(emptyModel(), inv, "x", 14.87);
    expect(f.version).toBe(oficial.VERSION);
  });

  it("arquivo da oficial abre na 2.x igual (exemplos)", () => {
    const cat = buildCatalog(catalogJson as never, kitsJson as never);
    for (const name of readdirSync("examples").filter((x) => x.endsWith(".mola"))) {
      const raw = JSON.parse(readFileSync(`examples/${name}`, "utf8"));
      const o = oficial.fromFile(raw);
      const saved = json(oficial.toFile(o.model, o.inventory, o.name, 14.87, o.sheet, "1.10.9"));
      const b = fromFile(saved);
      expect(kitOnly(cat, b.model), name).toEqual(kitOnly(cat, o.model as Model));
      expect(b.name).toBe(o.name);
      expect(b.inventory).toEqual(o.inventory);
    }
  });

  it("arquivo da 2.x abre na oficial: as peças do kit ficam; o que ela não conhece fica de fora sem quebrar", () => {
    const cat = buildCatalog(catalogJson as never, kitsJson as never);
    const m = model2x(cat);
    const file = json(toFile(m, inv, "Pórtico 2x", 14.87, undefined, "2.0.0-beta.24", userPiecesUsed(cat, m)));
    expect(file.pieces.length).toBe(2);
    const o = oficial.fromFile(file);
    expect(kitOnly(cat, o.model as Model)).toEqual(kitOnly(cat, m));
    // a oficial abre a esfera super leve como C (ela não conhece a LC)
    expect(Object.values(o.model.nodes as Record<string, { ball?: string }>).some((n) => n.ball)).toBe(false);
    // as peças criadas vêm junto no arquivo (A9), para a oficial poder registrá-las
    expect(o.pieces.length).toBe(2);
  });

  it("2.x → oficial → 2.x: as peças do kit voltam iguais", () => {
    const cat = buildCatalog(catalogJson as never, kitsJson as never);
    const m = model2x(cat);
    const file = json(toFile(m, inv, "Pórtico 2x", 14.87, undefined, "2.0.0-beta.24", userPiecesUsed(cat, m)));
    const o = oficial.fromFile(file);
    const back = fromFile(json(oficial.toFile(o.model, o.inventory, o.name, 14.87, o.sheet, "1.10.9", o.pieces)));
    expect(kitOnly(cat, back.model)).toEqual(kitOnly(cat, m));
  });

  it("2.x → 2.x não perde nada (LC, peças criadas)", () => {
    const cat = buildCatalog(catalogJson as never, kitsJson as never);
    const m = model2x(cat);
    const back = fromFile(json(toFile(m, inv, "Pórtico 2x", 14.87, undefined, "2.0.0-beta.24", userPiecesUsed(cat, m))));
    expect(Object.values(back.model.nodes).filter((n) => n.ball === "LC").length).toBe(1);
    expect(Object.values(back.model.members).map((x) => x.code).sort()).toEqual(Object.values(m.members).map((x) => x.code).sort());
  });
});
