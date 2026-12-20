// A conta do Simolar (M1–M3) num lugar só: a mesma no Web Worker e na tela (quando não há worker).
import type { Catalog } from "../catalog";
import type { InventoryConfig } from "../inventory";
import type { Model } from "../model";
import { lockPlan, staticsReport, type LockSuggestion, type PartStatics } from "./statics";

export type SimolarPart = PartStatics & { locks: LockSuggestion[]; left: number };
export interface SimolarRequest { model: Model; catalog: Catalog; inventory: InventoryConfig }

export function simolarParts(catalog: Catalog, model: Model, inventory: InventoryConfig): SimolarPart[] {
  return staticsReport(catalog, model).map((p) => {
    try {
      const { list, left } = lockPlan(catalog, inventory, model, p);
      return { ...p, locks: list, left };
    } catch {
      return { ...p, locks: [], left: 0 };
    }
  });
}
