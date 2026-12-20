// R1 (2.0.0-beta.20, E2i): diagonais e tirantes contam na estabilidade. Mastro com quatro estais: o topo fica
// travado pelas diagonais (duplo clique e painel); com dois estais em lados vizinhos, "as diagonais seguram um lado".
import { assert, load, mola, openApp, OUT } from "./lib.mjs";

const mast = (stays) => mola("Mastro", [
  { id: "g", kind: "support", pos: [6, 0, 6] }, { id: "t", kind: "sphere", pos: [6, 6, 6] },
  ...stays.map((p, i) => ({ id: `e${i}`, kind: "support", pos: p })),
], [{ id: "m", code: "B6", a: "g", b: "t" }, ...stays.map((_, i) => ({ id: `d${i}`, code: "D6x6", a: "t", b: `e${i}` }))]);

export default async function () {
  const { browser, page, errors } = await openApp();
  try {
    await load(page, mast([[0, 0, 6], [12, 0, 6], [6, 0, 0], [6, 0, 12]]), { camera: "iso" });
    // duplo clique na mola do mastro: o conjunto não mexe, as diagonais seguram (E2i)
    const q = await page.evaluate(() => window.__simolador.project([6, 3, 6]));
    await page.mouse.move(q.x, q.y, { steps: 3 });
    await page.mouse.dblclick(q.x, q.y);
    await page.waitForTimeout(500);
    const hint = await page.evaluate(() => window.__simolador.store.getState().hint ?? "");
    assert(/Travado pelas diagonais/.test(hint), `duplo clique na mola: travado pelas diagonais (veio "${hint}")`);
    // duplo clique na esfera do topo ("mover só o nó"): o rodapé diz que ela está presa, não "leve pelo caminho"
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    const t = await page.evaluate(() => window.__simolador.project([6, 6, 6]));
    await page.mouse.move(t.x, t.y, { steps: 3 });
    await page.mouse.dblclick(t.x, t.y);
    await page.waitForTimeout(500);
    const h2 = await page.evaluate(() => window.__simolador.store.getState().hint ?? "");
    assert(/não deixam ela sair do lugar/.test(h2), `duplo clique no topo: presa (veio "${h2}")`);
    await page.evaluate(() => { const s = window.__simolador.store.getState(); s.select({ kind: "node", id: "t" }); s.setPropsOpen(true); });
    await page.waitForTimeout(300);
    const panel = await page.locator(".props").innerText();
    assert(/travada pelas diagonais/.test(panel), "o painel diz: travada pelas diagonais");
    await page.screenshot({ path: `${OUT}/estabilidade-tirantes.png` });

    await page.keyboard.press("Escape");
    await load(page, mast([[0, 0, 6], [6, 0, 0]]), { camera: "iso" });
    await page.evaluate(() => { const s = window.__simolador.store.getState(); s.select({ kind: "node", id: "t" }); s.setPropsOpen(true); });
    await page.waitForTimeout(400);
    const p2 = await page.locator(".props").innerText();
    assert(/as diagonais seguram um lado/.test(p2), `dois estais: segura um lado (painel: ${p2.slice(0, 200)})`);
    assert(!errors.length, `erros na página: ${errors.join(" | ")}`);
  } finally {
    await browser.close();
  }
}
