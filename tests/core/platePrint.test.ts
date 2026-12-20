import { describe, expect, it } from "vitest";
import { catalog, type Catalog } from "../../src/core/catalog";
import { polyPlatePiece } from "../../src/core/adjustPlate";
import { registerUserPieces } from "../../src/core/userPieces";
import { pieceStl, platePrintGeometry, plateStl } from "../../src/render/platePrint";
import { platePrintCheck, printCheck, rcPrintShape } from "../../src/core/printShape";
import { rcPiece } from "../../src/core/adjustRc";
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

describe("RC criada para imprimir e ímã que não cabe (2.0.0-beta.19, P8)", () => {
  const withRc = (deg: number) => {
    const cat: Catalog = { ...catalog, settings: { ...catalog.settings }, pieces: { ...catalog.pieces }, kits: { ...catalog.kits } };
    const p = rcPiece(cat, deg);
    registerUserPieces(cat, [p]);
    return { cat, code: p.code };
  };
  it("RC120: lisa, com a espessura da RC90 e um furo no chanfro", async () => {
    const { cat, code } = withRc(120);
    const r = rcPrintShape(cat, code);
    expect(r.error).toBeUndefined();
    const { data, print } = await pieceStl(cat, code);
    expect(print.size[2]).toBeCloseTo(cat.settings.rc90_espessura_mm, 3);
    // volume = área × espessura − o furo
    const o = r.shape!.outline;
    const area = Math.abs(o.reduce((s, a, i) => { const b = o[(i + 1) % o.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;
    const hole = Math.PI * 1.5 * 1.5 * 2;
    expect(print.volume).toBeGreaterThan(area * print.size[2] - hole * 1.2);
    expect(print.volume).toBeLessThan(area * print.size[2] - hole * 0.8);
    expect(new DataView(data).getUint32(80, true)).toBeGreaterThan(20);
  });
  it("ângulo fechado: o ímã não cabe no chanfro e a peça não dá para fazer (diz por quê)", () => {
    const { cat, code } = withRc(70);
    expect(rcPrintShape(cat, code).error).toMatch(/face que encosta na esfera tem .* mm/);
    (cat.settings as Record<string, number>).ima_impressao_diametro_mm = 2;
    expect(rcPrintShape(cat, code).error).toBeUndefined(); // com um ímã menor, cabe
    expect(printCheck(cat, code)).toEqual({ error: undefined });
  });
  it("placa com canto muito fechado: o chanfro não cabe o ímã", async () => {
    const { cat, code } = created([[0, 0, 0], [12, 0, 0], [6, 0, 1.6]]); // cantos de ≈ 15°
    expect(platePrintCheck(cat, code).error).toMatch(/chanfro mais estreito/);
    await expect(platePrintGeometry(cat, code)).rejects.toThrow(/não dá para imprimir/);
    expect(printCheck(catalog, "B6")).toBeNull();
  });
});
