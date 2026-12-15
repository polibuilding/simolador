import { describe, expect, it } from "vitest";
import { catalog, type Catalog } from "../../src/core/catalog";
import { polyPlatePiece } from "../../src/core/adjustPlate";
import { registerUserPieces } from "../../src/core/userPieces";
import { platePrintGeometry, plateStl } from "../../src/render/platePrint";
import type { Vec3 } from "../../src/core/model";

function created(ps: Vec3[]) {
  const cat: Catalog = { ...catalog, settings: { ...catalog.settings }, pieces: { ...catalog.pieces }, kits: { ...catalog.kits } };
  const p = polyPlatePiece(cat, ps);
  registerUserPieces(cat, [p]);
  return { cat, code: p.code };
}
const tri: Vec3[] = [[0, 0, 0], [6, 0, 0], [3, 0, 5.196]];
const quad: Vec3[] = [[0, 0, 0], [6, 0, 0], [6, 0, 6], [0, 0, 6]];

describe("placa criada para impressão 3D (P8)", () => {
  it("sai em mm, com a frente lisa na mesa e o tamanho da placa", async () => {
    const { cat, code } = created(quad);
    const pr = await platePrintGeometry(cat, code);
    const M = cat.settings.modulo_mm;
    expect(pr.size[2]).toBeCloseTo(cat.settings.placa_espessura_mm, 1);
    expect(pr.size[0]).toBeGreaterThan(6 * M - 20);
    expect(pr.size[0]).toBeLessThan(6 * M + 1);
    let zMin = Infinity;
    for (let k = 2; k < pr.triangles.length; k += 3) zMin = Math.min(zMin, pr.triangles[k]);
    expect(zMin).toBeCloseTo(0, 4);
  });
  it("os furos dos ímãs tiram volume, maior com ímã maior", async () => {
    const { cat, code } = created(tri);
    const s = cat.settings as Record<string, number>;
    s.ima_impressao_diametro_mm = 1; s.ima_impressao_altura_mm = 1;
    const small = (await platePrintGeometry(cat, code)).volume;
    s.ima_impressao_diametro_mm = 3; s.ima_impressao_altura_mm = 2;
    const big = (await platePrintGeometry(cat, code)).volume;
    const hole = Math.PI * 1.5 * 1.5 * 2 - Math.PI * 0.5 * 0.5 * 1;
    expect(small - big).toBeGreaterThan(3 * hole * 0.8);
    expect(small - big).toBeLessThan(3 * hole * 1.2);
  });
  it("gera um STL binário", async () => {
    const { cat, code } = created(tri);
    const { data } = await plateStl(cat, code);
    const n = new DataView(data).getUint32(80, true);
    expect(n).toBeGreaterThan(50);
    expect(data.byteLength).toBe(84 + 50 * n);
  });
});
