// Cálculo da estrutura fora da tela (2.0.0-beta.29): o mesmo motor da tela (`engine.ts`), num Web Worker, para a
// montagem e a animação não travarem. Um pedido por vez; a resposta leva o mesmo `id`.
import { FemEngine } from "./engine";

const engine = new FemEngine();
type Req = { id: number; op: "static" | "until" | "dynStart" | "dynAdvance" | "dynStop"; args?: unknown };

self.onmessage = (e: MessageEvent<Req>) => {
  const { id, op, args } = e.data;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const result = (engine as any)[op](args);
    (self as unknown as Worker).postMessage({ id, result });
  } catch (err) {
    (self as unknown as Worker).postMessage({ id, error: String((err as Error)?.message ?? err) });
  }
};
