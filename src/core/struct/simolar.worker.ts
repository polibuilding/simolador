// Simolar fora da tela (R6): a estaticidade e "o que falta travar" rodam num Web Worker, para a montagem não travar
// em estruturas grandes. Recebe uma cópia do modelo, do catálogo da sessão e do estoque (a conta não vê mudanças
// feitas depois do pedido) e devolve as partes com as sugestões.
import type { Catalog } from "../catalog";
import type { InventoryConfig } from "../inventory";
import type { Model } from "../model";
import { simolarParts, type SimolarRequest } from "./simolarRun";

self.onmessage = (e: MessageEvent<SimolarRequest & { id: number }>) => {
  const { id, model, catalog, inventory } = e.data;
  try {
    const parts = simolarParts(catalog as Catalog, model as Model, inventory as InventoryConfig);
    (self as unknown as Worker).postMessage({ id, parts });
  } catch (err) {
    (self as unknown as Worker).postMessage({ id, error: String((err as Error)?.message ?? err) });
  }
};
