import { describe, expect, it } from "vitest";
import { buildCatalog } from "../../src/core/catalog";
import catalogJson from "../../data/catalog.json";
import kitsJson from "../../data/kits.json";
import { ADJ_BAR, adjustablePiece } from "../../src/core/adjustable";
import { polyPlatePiece } from "../../src/core/adjustPlate";
import { mergeUserPieces } from "../../src/core/userCatalog";
import { fromKitFile, registerUserPieces, toKitFile } from "../../src/core/userPieces";
import type { Vec3 } from "../../src/core/model";

const fresh = () => buildCatalog(catalogJson, kitsJson);
const tri: Vec3[] = [[0, 0, 0], [6, 0, 0], [3, 0, 5.196]];
const tri2: Vec3[] = [[0, 0, 0], [4, 0, 0], [2, 0, 5]]; // outro triângulo

describe("catálogo de peças criadas e .kit (2.0.0-beta.17)", () => {
  it(".kit sai e volta com as mesmas peças", () => {
    const a = fresh();
    const p3 = polyPlatePiece(a, tri);
    registerUserPieces(a, [p3, adjustablePiece(a, ADJ_BAR, 5)]);
    const kit = JSON.parse(JSON.stringify(toKitFile(a, "Equipe", [p3.code, "B5"])));
    const b = fresh();
    const r = mergeUserPieces(b, fromKitFile(kit).pieces);
    expect(r.codes.sort()).toEqual(["B5", "P3"]);
    expect(r.added.length).toBe(2);
    expect(b.pieces.P3.outline).toEqual(p3.outline);
  });

  it("placa com o mesmo formato é a mesma; outro formato com o mesmo código ganha código novo", () => {
    const a = fresh();
    registerUserPieces(a, [polyPlatePiece(a, tri)]); // P3 = equilátero
    const b = fresh();
    registerUserPieces(b, [polyPlatePiece(b, tri2)]); // P3 = outro triângulo
    const r = mergeUserPieces(b, fromKitFile(JSON.parse(JSON.stringify(toKitFile(a, "x")))).pieces);
    expect(r.renamed).toEqual([["P3", "P3-2"]]);
    expect(b.pieces["P3-2"].outline).toEqual(a.pieces.P3.outline);
    // abrir de novo não duplica
    const again = mergeUserPieces(b, fromKitFile(JSON.parse(JSON.stringify(toKitFile(a, "x")))).pieces);
    expect(again.codes).toEqual(["P3-2"]);
    expect(again.added).toEqual([]);
  });

  it("código de peça do kit é recusado; barra com o mesmo código é a mesma", () => {
    const b = fresh();
    registerUserPieces(b, [adjustablePiece(b, ADJ_BAR, 5)]);
    const r = mergeUserPieces(b, [{ ...adjustablePiece(b, ADJ_BAR, 5) }, { ...adjustablePiece(b, ADJ_BAR, 6), code: "B6" }]);
    expect(r.codes).toEqual(["B5"]);
    expect(r.refused[0]).toMatch(/B6 já é uma peça do kit/);
  });
});

describe("nome das placas retangulares criadas: P(lado)x(lado) (2.0.0-beta.20)", () => {
  it("quadrado e retângulo ganham os lados no nome; losango continua P4", () => {
    const cat = fresh();
    const sq = polyPlatePiece(cat, [[0, 0, 0], [5, 0, 0], [5, 0, 5], [0, 0, 5]]);
    expect(sq.code).toBe("P5x5");
    expect(sq.name).toBe("Placa ajustável 5 × 5");
    registerUserPieces(cat, [sq]);
    const re = polyPlatePiece(cat, [[0, 0, 0], [7.25, 0, 0], [7.25, 0, 4.5], [0, 0, 4.5]]);
    expect(re.code).toBe("P4.5x7.25");
    // o mesmo retângulo, girado e em pé: a mesma peça
    registerUserPieces(cat, [re]);
    expect(polyPlatePiece(cat, [[0, 0, 0], [0, 4.5, 0], [0, 4.5, 7.25], [0, 0, 7.25]]).code).toBe("P4.5x7.25");
    // com as medidas de uma placa do kit (sem estoque dela): não pega o nome da peça do kit
    expect(polyPlatePiece(cat, [[0, 0, 0], [6, 0, 0], [6, 0, 6], [0, 0, 6]]).code).toBe("P6x6-2");
    // losango: número de lados
    expect(polyPlatePiece(cat, [[0, 0, 0], [6, 0, 0], [9, 0, 5.196], [3, 0, 5.196]]).code).toBe("P4");
  });
});
