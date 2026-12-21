// Pede o cálculo da estrutura ao Web Worker (2.0.0-beta.29), como o Simolar da estaticidade (`simolarClient.ts`).
// Sem worker (navegador antigo, testes) ou se ele falhar, o mesmo motor roda aqui: o resultado é igual.
import { FemEngine, type DynAdvanceReply, type DynAdvanceRequest, type DynInfo, type DynStartRequest, type StaticRequest, type StaticResult, type UntilReply, type UntilRequest } from "../core/fem/engine";

let worker: Worker | null | undefined;
let inline: FemEngine | null = null;
/** onde rodou a última conta (para os testes de interface) */
export let femWhere: "worker" | "tela" | null = null;
let seq = 0;
const waiting = new Map<number, { ok: (r: unknown) => void; fail: (e: Error) => void }>();

function getWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker = typeof Worker === "undefined" ? null : new Worker(new URL("../core/fem/fem.worker.ts", import.meta.url), { type: "module" });
  } catch {
    worker = null;
  }
  if (worker) {
    worker.onmessage = (e: MessageEvent<{ id: number; result?: unknown; error?: string }>) => {
      const w = waiting.get(e.data.id);
      if (!w) return;
      waiting.delete(e.data.id);
      if (e.data.error !== undefined) w.fail(new Error(e.data.error));
      else (femWhere = "worker"), w.ok(e.data.result);
    };
    worker.onerror = () => {
      for (const [, w] of waiting) w.fail(new Error("sem worker"));
      waiting.clear();
      worker?.terminate();
      worker = null;
    };
  }
  return worker;
}

function call<T>(op: string, args?: unknown): Promise<T> {
  const w = getWorker();
  const local = () => {
    femWhere = "tela";
    inline ??= new FemEngine();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (inline as any)[op](args) as T;
  };
  if (!w) return Promise.resolve().then(local);
  const id = ++seq;
  return new Promise<T>((ok, fail) => {
    waiting.set(id, { ok: ok as (r: unknown) => void, fail });
    try {
      w.postMessage({ id, op, args });
    } catch (err) {
      waiting.delete(id);
      fail(err as Error);
    }
  });
}

export const femStatic = (r: StaticRequest) => call<StaticResult>("static", r);
export const femUntil = (r: UntilRequest) => call<UntilReply>("until", r);
export const femDynStart = (r: DynStartRequest) => call<DynInfo>("dynStart", r);
export const femDynAdvance = (r: DynAdvanceRequest) => call<DynAdvanceReply>("dynAdvance", r);
export const femDynStop = () => call<void>("dynStop");
