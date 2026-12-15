import { describe, expect, it } from "vitest";
import { catalog } from "../../src/core/catalog";
import { plateShape, type P2 } from "../../src/core/plateShape";

const M = catalog.settings.modulo_mm as number;
const rect = (a: number, b: number): P2[] => [[0, 0], [a * M, 0], [a * M, b * M], [0, b * M]];

describe("forma da placa (fotos da equipe, 13/12)", () => {
  it("P6x6: cantos chanfrados, aba e um ímã por canto; sem nervuras nem blocos", () => {
    const s = plateShape(catalog, "P6x6", rect(6, 6));
    expect(s.outline.length).toBe(8);
    expect(s.inner.length).toBe(8);
    expect(s.magnets.length).toBe(4);
    expect(s.ribs.length).toBe(0);
    expect(s.blocks.length).toBe(0);
    // lado da placa = vão − desconto, menos os dois chanfros
    const side = 6 * M - (catalog.settings.placa_desconto_mm as number);
    const c = catalog.settings.placa_chanfro_mm as number;
    expect(Math.hypot(s.outline[2][0] - s.outline[1][0], s.outline[2][1] - s.outline[1][1])).toBeCloseTo(side - 2 * c, 6);
  });
  it("o ímã fica no meio da face do chanfro, olhando para fora do canto (equipe 15/12)", () => {
    const s = plateShape(catalog, "P6x6", rect(6, 6));
    for (let i = 0; i < 4; i++) {
      const a = s.outline[2 * i];
      const b = s.outline[2 * i + 1];
      expect(s.magnets[i][0]).toBeCloseTo((a[0] + b[0]) / 2, 6);
      expect(s.magnets[i][1]).toBeCloseTo((a[1] + b[1]) / 2, 6);
      // para fora: do centro da placa para o canto
      const c: P2 = [3 * M, 3 * M];
      const out = [s.magnets[i][0] - c[0], s.magnets[i][1] - c[1]];
      expect(out[0] * s.magnetDirs[i][0] + out[1] * s.magnetDirs[i][1]).toBeGreaterThan(0);
    }
    expect(s.magnetD).toBeLessThanOrEqual(s.t);
  });
  it("P6x12: nervuras em X e um bloco no meio de cada lado de 12M", () => {
    const s = plateShape(catalog, "P6x12", rect(12, 6));
    expect(s.ribs.length).toBe(2);
    expect(s.blocks.length).toBe(2);
  });
  it("placa de 3 lados: forma sem erro, um ímã por canto", () => {
    const h = 3 * Math.sqrt(3) * M;
    const s = plateShape(catalog, "P3", [[0, 0], [6 * M, 0], [3 * M, h]]);
    expect(s.outline.length).toBe(6);
    expect(s.magnets.length).toBe(3);
    for (const [x, y] of s.magnets) expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
  });
});
