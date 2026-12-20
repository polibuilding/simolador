// Pede a conta do Simolar ao Web Worker (R6). Sem worker (navegador antigo, testes), ou se ele falhar, faz a mesma
// conta aqui mesmo: o resultado é igual, só a tela espera.
import type { Catalog } from "../core/catalog";
import type { InventoryConfig } from "../core/inventory";
import type { Model } from "../core/model";
import { simolarParts, type SimolarPart } from "../core/struct/simolarRun";

let worker: Worker | null | undefined;
/** onde rodou a última conta (para os testes de interface) */
export let simolarWhere: "worker" | "tela" | null = null;
let seq = 0;
const waiting = new Map<number, { ok: (p: SimolarPart[]) => void; fail: (e: Error) => void }>();

function getWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker = typeof Worker === "undefined" ? null : new Worker(new URL("../core/struct/simolar.worker.ts", import.meta.url), { type: "module" });
  } catch {
    worker = null;
  }
  if (worker) {
    worker.onmessage = (e: MessageEvent<{ id: number; parts?: SimolarPart[]; error?: string }>) => {
      const w = waiting.get(e.data.id);
      if (!w) return;
      waiting.delete(e.data.id);
      if (e.data.parts) (simolarWhere = "worker"), w.ok(e.data.parts);
      else w.fail(new Error(e.data.error ?? "erro no Simolar"));
    };
    worker.onerror = () => {
      // o worker não carregou: daqui em diante, a conta é feita na tela
      for (const [, w] of waiting) w.fail(new Error("sem worker"));
      waiting.clear();
      worker?.terminate();
      worker = null;
    };
  }
  return worker;
}

/** A conta do Simolar para `model`: no worker, se houver; senão, na tela. */
export function runSimolar(catalog: Catalog, model: Model, inventory: InventoryConfig): Promise<SimolarPart[]> {
  const inline = () => ((simolarWhere = "tela"), simolarParts(catalog, model, inventory));
  const w = getWorker();
  if (!w) return Promise.resolve().then(inline);
  const id = ++seq;
  return new Promise<SimolarPart[]>((ok, fail) => {
    waiting.set(id, { ok, fail });
    try {
      w.postMessage({ id, model, catalog, inventory });
    } catch (err) {
      waiting.delete(id);
      fail(err as Error);
    }
  }).catch(() => inline());
}
