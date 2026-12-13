// Ajudas dos testes de interface (Playwright): abrir o programa, carregar um modelo, clicar em pontos do modelo.
// O gancho window.__simolador (store, project, catalog) vem do próprio programa (src/main.tsx).
import { chromium } from "playwright";

export const BASE = process.env.E2E_URL ?? "http://localhost:4173/simolador/";
export const OUT = process.env.E2E_OUT ?? "tests/e2e/saida";

export async function openApp({ width = 1400, height = 900, scale = 1 } = {}) {
  const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale, acceptDownloads: true });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
  await page.goto(BASE);
  await page.waitForFunction(() => window.__simolador);
  await page.waitForTimeout(500);
  return { browser, page, errors };
}

/** Carrega um .mola (objeto) e espera a cena. */
export async function load(page, file, opts = {}) {
  await page.evaluate(({ f, o }) => {
    const s = window.__simolador.store.getState();
    s.load(f);
    if (o.adjustable) s.setAdjustable(true);
    if (o.camera) s.setCamera(o.camera);
  }, { f: file, o: opts });
  await page.waitForTimeout(500);
}

export const state = (page, fn) => page.evaluate(fn);

/** Clica num ponto do modelo (coordenadas do modelo, y para cima), chegando com o mouse como uma pessoa. */
export async function clickAt(page, p, { wait = 300 } = {}) {
  const q = await page.evaluate((p) => window.__simolador.project(p), p);
  await page.mouse.move(q.x - 4, q.y - 4);
  await page.mouse.move(q.x, q.y, { steps: 3 });
  await page.waitForTimeout(200);
  await page.mouse.click(q.x, q.y);
  await page.waitForTimeout(wait);
}

export async function hover(page, p) {
  const q = await page.evaluate((p) => window.__simolador.project(p), p);
  await page.mouse.move(q.x - 4, q.y - 4);
  await page.mouse.move(q.x, q.y, { steps: 3 });
  await page.waitForTimeout(250);
}

/** Pega uma peça da paleta pelo código (com a chave Ajustável ligada, aparecem as da 2.x). */
export async function arm(page, code) {
  await page.evaluate((c) => window.__simolador.store.getState().arm(c), code);
  await page.waitForTimeout(150);
}

export function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

/** Modelo .mola mínimo (formato 1: nós, membros, ligações). */
export const mola = (name, nodes, members = [], extra = {}) => ({
  format: "simolador", version: 1, name, moduleMm: 14.87, inventory: { kits: { 1: 3, 2: 2 }, unlimited: true },
  nodes, members, connectors: [], ...extra,
});
