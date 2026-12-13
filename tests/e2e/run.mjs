// Testes de interface do siMOLAdor: sobe o `vite preview` com o build em dist/, abre o Chromium e roda cada
// tests/e2e/*.e2e.mjs. Uso: npm run build && npm run e2e  (ou: npm run e2e -- ligacao  para rodar só os que têm "ligacao").
import { spawn } from "node:child_process";
import { mkdirSync, readdirSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const base = process.env.SIMOLADOR_BASE ?? "/simolador/";
process.env.E2E_URL ??= `http://localhost:4173${base}`;
const filter = process.argv[2] ?? "";
const dir = new URL(".", import.meta.url).pathname;
mkdirSync(process.env.E2E_OUT ?? "tests/e2e/saida", { recursive: true });

const server = spawn("npx", ["vite", "preview", "--port", "4173", "--strictPort"], { stdio: "ignore", detached: true });
let failed = 0;
try {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(process.env.E2E_URL)).ok) break;
    } catch {
      /* ainda subindo */
    }
    await sleep(500);
  }
  const files = readdirSync(dir).filter((f) => f.endsWith(".e2e.mjs") && f.includes(filter)).sort();
  for (const f of files) {
    const t0 = Date.now();
    try {
      const mod = await import(`${dir}${f}`);
      await mod.default();
      console.log(`✓ ${f} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
    } catch (e) {
      failed++;
      console.log(`✗ ${f}: ${e?.message ?? e}`);
    }
  }
} finally {
  try {
    process.kill(-server.pid);
  } catch {
    /* já saiu */
  }
}
console.log(failed ? `${failed} teste(s) de interface falharam` : "testes de interface: todos passaram");
process.exit(failed ? 1 : 0);
