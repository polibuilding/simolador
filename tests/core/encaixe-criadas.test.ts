import { describe, expect, it } from "vitest";
import { buildCatalog, type Catalog } from "../../src/core/catalog";
import { polyPlatePiece } from "../../src/core/adjustPlate";
import { rcBetween, rcPiece } from "../../src/core/adjustRc";
import { mergeUserPieces } from "../../src/core/userCatalog";
import { addMember, addSupport, emptyModel, findNodeAt, type Model, type Vec3 } from "../../src/core/model";
import { allCandidates } from "../../src/core/snapping";
import { fromKitFile, registerUserPieces, toKitFile } from "../../src/core/userPieces";
import catalogJson from "../../data/catalog.json";
import kitsJson from "../../data/kits.json";

const fresh = (): Catalog => buildCatalog(catalogJson as never, kitsJson as never);
const inv = { kits: { 1: 2, 2: 2 }, unlimited: false };
/** esferas soltas (sem molas) nas posições dadas */
function spheres(ps: Vec3[]): Model {
  const m = emptyModel();
  ps.forEach((p, i) => (m.nodes[`s${i}`] = { id: `s${i}`, kind: "sphere", pos: p }));
  return m;
}
const tri345: Vec3[] = [[0, 6, 0], [4, 6, 0], [0, 6, 3]]; // triângulo retângulo 3-4-5, deitado
const okCands = (cat: Catalog, m: Model, code: string) => allCandidates(cat, inv, m, code).filter((c) => c.check.ok);

describe("placas e RC criadas encontram onde encaixar (2.0.0-beta.19)", () => {
  it("placa triangular: esferas que formam o mesmo triângulo, sem molas, em outro plano e espelhado", () => {
    const cat = fresh();
    const p = polyPlatePiece(cat, tri345);
    registerUserPieces(cat, [p]);
    const m = spheres([
      [10, 6, 0], [14, 6, 0], [10, 6, 3], // o mesmo, deitado em outro lugar
      [20, 2, 5], [20, 6, 5], [23, 2, 5], // em pé (plano x–y), girado
      [30, 6, 0], [26, 6, 0], [30, 6, 3], // espelhado
      [40, 6, 0], [44, 6, 0], [40, 6, 4], // outro triângulo (não serve)
    ]);
    const c = okCands(cat, m, p.code);
    expect(c.length).toBe(3);
  });

  it("obstrução no plano: uma mola atravessando o miolo tira o lugar", () => {
    const cat = fresh();
    const p = polyPlatePiece(cat, [[0, 6, 0], [6, 6, 0], [3, 6, 5.1962]]);
    registerUserPieces(cat, [p]);
    let m = spheres([[0, 6, 0], [6, 6, 0], [3, 6, 5.1962]]);
    expect(okCands(cat, m, p.code).length).toBe(1);
    m = addSupport(m, [3, 0, 2]).model;
    m = addMember(m, "B12", findNodeAt(m, [3, 0, 2])!.id, [3, 12, 2]).model; // pilar furando a placa
    expect(okCands(cat, m, p.code).length).toBe(0);
  });

  it("pentágono: acha também o pentágono girado em pé", () => {
    const cat = fresh();
    const R = 6 / (2 * Math.sin(Math.PI / 5));
    const pent = (c: Vec3, plane: "xz" | "xy"): Vec3[] => Array.from({ length: 5 }, (_, i) => {
      const t = (2 * Math.PI * i) / 5;
      const a = R * Math.cos(t), b = R * Math.sin(t);
      return (plane === "xz" ? [c[0] + a, c[1], c[2] + b] : [c[0] + a, c[1] + b, c[2]]).map((v) => Math.round(v * 1e4) / 1e4) as Vec3;
    });
    const p = polyPlatePiece(cat, pent([0, 6, 0], "xz"));
    registerUserPieces(cat, [p]);
    const m = spheres([...pent([20, 6, 0], "xz"), ...pent([40, 12, 0], "xy")]);
    expect(okCands(cat, m, p.code).length).toBe(2);
  });

  it("RC criada: os cantos entre molas com o mesmo ângulo", () => {
    const cat = fresh();
    let m = emptyModel();
    m = addSupport(m, [6, 0, 6]).model;
    m = addMember(m, "B6", findNodeAt(m, [6, 0, 6])!.id, [6, 6, 6]).model;
    const t = (120 * Math.PI) / 180;
    m = addMember(m, "B6", findNodeAt(m, [6, 6, 6])!.id, [6 + 6 * Math.sin(t), 6 - 6 * Math.cos(t), 6].map((v) => Math.round(v * 1e4) / 1e4) as Vec3).model;
    const [col, beam] = Object.keys(m.members);
    const r = rcBetween(cat, inv, m, col, beam);
    const code = r.piece!.code;
    expect(code).toBe("RC120");
    // o mesmo canto, noutro pilar sem a RC: aparece
    m = addSupport(m, [20, 0, 6]).model;
    m = addMember(m, "B6", findNodeAt(m, [20, 0, 6])!.id, [20, 6, 6]).model;
    m = addMember(m, "B6", findNodeAt(m, [20, 6, 6])!.id, [20 + 6 * Math.sin(t), 6 - 6 * Math.cos(t), 6].map((v) => Math.round(v * 1e4) / 1e4) as Vec3).model;
    expect(okCands(cat, m, code).length).toBeGreaterThanOrEqual(2);
  });

  it("RC criada que volta de um .kit (ou do catálogo) guarda o ângulo e encaixa", () => {
    const a = fresh();
    const rc = rcPiece(a, 120);
    registerUserPieces(a, [rc]);
    const kit = JSON.parse(JSON.stringify(toKitFile(a, "x", [rc.code])));
    const cat = fresh();
    mergeUserPieces(cat, fromKitFile(kit).pieces);
    expect(cat.pieces.RC120.geometry.angleDeg).toBe(120);
    let m = emptyModel();
    m = addSupport(m, [6, 0, 6]).model;
    m = addMember(m, "B6", findNodeAt(m, [6, 0, 6])!.id, [6, 6, 6]).model;
    const t = (120 * Math.PI) / 180;
    m = addMember(m, "B6", findNodeAt(m, [6, 6, 6])!.id, [6 + 6 * Math.sin(t), 6 - 6 * Math.cos(t), 6].map((v) => Math.round(v * 1e4) / 1e4) as Vec3).model;
    expect(okCands(cat, m, "RC120").length).toBeGreaterThanOrEqual(1);
  });
});
