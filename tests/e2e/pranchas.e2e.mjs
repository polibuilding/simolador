// Pranchas da 2.x (F2, F21): título = nome da estrutura (editar renomeia), massa, kits mínimos, peças variáveis escuras.
import { assert, clickAt, load, mola, openApp } from "./lib.mjs";

export default async function () {
  const { browser, page, errors } = await openApp();
  try {
    await load(page, mola("Pórtico Ajustável", [
      { id: "g1", kind: "support", pos: [3, 0, 3] }, { id: "g2", kind: "support", pos: [8, 0, 3] },
      { id: "a", kind: "sphere", pos: [3, 6, 3] }, { id: "b", kind: "sphere", pos: [8, 6, 3], ball: "LC" },
    ], [{ id: "m1", code: "B6", a: "g1", b: "a" }, { id: "m2", code: "B6", a: "g2", b: "b" }]), { adjustable: true, camera: "front" });
    await page.evaluate(() => window.__simolador.store.getState().arm("BX"));
    await clickAt(page, [3, 6, 3]);
    await clickAt(page, [8, 6, 3]);
    await page.keyboard.press("Escape");
    const codes = await page.evaluate(() => Object.values(window.__simolador.store.getState().history.present.members).map((m) => m.code).sort().join(","));
    assert(codes === "B5,B6,B6", `barra ajustável B5 entre as esferas (veio ${codes})`);
    await page.evaluate(() => window.__simolador.store.getState().setSheetsOpen(true));
    await page.waitForSelector(".sheet-paper svg");
    await page.waitForTimeout(800);
    const cover = (await page.locator('figure[data-sheet="0"] .sheet-paper').textContent()).replace(/\s+/g, " ");
    assert(/Massa estimada/.test(cover), "capa sem massa estimada");
    assert(/Kits mínimos para montar: KIT 1/.test(cover), "capa sem kits mínimos abaixo da lista");
    assert(!/Planta \(entre centros\) \S+ × 0 mm/.test(cover), "estrutura plana não deve mostrar × 0");
    const dark = await page.locator('figure[data-sheet="2"] .sheet-paper svg [fill="#2b2b2b"]').count();
    assert(dark >= 2, `peças variáveis escuras na vista (vieram ${dark})`);
    const title = page.locator('figure[data-sheet="1"] .sheet-paper [data-edit="title"]').first();
    await title.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    const bb = await title.boundingBox();
    await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2);
    await page.mouse.down();
    await page.mouse.up();
    await page.waitForSelector(".sheet-edit", { timeout: 5000 });
    await page.locator(".sheet-edit").fill("Torre Leve");
    await page.locator(".sheet-edit").press("Enter");
    await page.waitForTimeout(400);
    const name = await page.evaluate(() => window.__simolador.store.getState().name);
    assert(name === "Torre Leve", `renomear pela prancha (veio ${name})`);
    // o Esc não sai das pranchas (equipe 21/12); o botão Montagem volta
    await page.mouse.click(5, 300);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    assert(await page.evaluate(() => window.__simolador.store.getState().sheetsOpen), "o Esc não sai das pranchas");
    await page.getByRole("button", { name: /Montagem/ }).first().click();
    await page.waitForTimeout(300);
    assert(!(await page.evaluate(() => window.__simolador.store.getState().sheetsOpen)), "o botão Montagem volta à montagem");
    assert(!errors.length, `erros na página: ${errors.join(" | ")}`);
  } finally {
    await browser.close();
  }
}
