// R5 em estimativas (2.0.0-beta.26): a aba Física da planilha chega ao programa com fonte e status, dentro dos
// limites das Configurações, e o Kit 3 tem massa (estimada) para o peso da estrutura.
import { describe, expect, it } from "vitest";
import { buildCatalog } from "../../src/core/catalog";
import catalogJson from "../../data/catalog.json";
import kitsJson from "../../data/kits.json";
import { applyConfig, checkConfig, emptyOverrides, fieldError, PHYSICS_FIELDS } from "../../src/core/config";
import { structureMass } from "../../src/core/inventory";
import { addMember, addSupport, emptyModel, findNodeAt } from "../../src/core/model";

const cat = buildCatalog(catalogJson as never, kitsJson as never);

describe("parâmetros físicos (aba Física)", () => {
  it("cada campo das Configurações › Física tem valor, fonte, status e ensaio", () => {
    const info = new Map((cat.physics ?? []).map((p) => [p.key, p]));
    expect(info.size).toBe(PHYSICS_FIELDS.length);
    for (const f of PHYSICS_FIELDS) {
      const p = info.get(f.key);
      expect(p, f.key).toBeTruthy();
      expect(["medido", "calculado", "estimado"]).toContain(p!.status);
      expect(p!.source.length, f.key).toBeGreaterThan(2);
      expect(fieldError(f, Number(cat.settings[f.key])), f.key).toBeNull();
    }
    // o único medido de verdade é o EI (TFG); o resto é estimativa até a equipe medir
    expect(info.get("mola_EI_Nmm2")!.status).toBe("medido");
    expect(cat.settings.mola_EI_Nmm2).toBe(2966);
    expect(checkConfig(cat)).toEqual([]);
  });

  it("trocar um valor nas Configurações mantém a lista física e marca o peso digitado", () => {
    const ov = emptyOverrides();
    ov.settings.ima_mola_esfera_N = 2.2;
    ov.pieces.CABLE = { weightG: 14 };
    const c = applyConfig(cat, ov);
    expect(c.settings.ima_mola_esfera_N).toBe(2.2);
    expect(c.physics?.length).toBe(cat.physics?.length);
    expect(cat.pieces.CABLE.weightStatus).toBe("estimado");
    expect(c.pieces.CABLE.weightStatus).toBeUndefined();
  });
});

describe("massas do Kit 3 (estimadas)", () => {
  it("todas as peças têm massa, e o cabo entra no peso da estrutura", () => {
    for (const p of Object.values(cat.pieces)) if (p.origin !== "user") expect(p.weightG, p.code).toBeGreaterThan(0);
    for (const c of ["CABLE", "CABLE-C", "CLIP-C", "BS6", "BS12"]) expect(cat.pieces[c].weightStatus, c).toBe("estimado");
    expect(cat.pieces.B6.weightStatus).toBe("pesado");
    let m = emptyModel();
    m = addSupport(m, [3, 0, 3]).model;
    m = addSupport(m, [9, 0, 3]).model;
    const a = findNodeAt(m, [3, 0, 3])!.id;
    m = addMember(m, "B6", a, [3, 6, 3]).model;
    m = addMember(m, "CABLE", findNodeAt(m, [3, 6, 3])!.id, [9, 0, 3]).model;
    const mass = structureMass(m, cat);
    expect(mass.missing).toEqual([]);
    expect(mass.g).toBeGreaterThan(2 * 31.75 + 4.75 + 13.9);
  });
});
