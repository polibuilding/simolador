// Espaço com a placa selecionada (2.0.0-beta.15, P7): vira a placa (o lado liso vai para o outro lado); de novo, volta.
import { assert, load, mola, openApp } from "./lib.mjs";

export default async function () {
  const { browser, page, errors } = await openApp();
  try {
    const sq = [[0, 6, 0], [6, 6, 0], [6, 6, 6], [0, 6, 6]].map((p, i) => ({ id: `n${i}`, kind: "sphere", pos: p }));
    const bars = [0, 1, 2, 3].map((i) => ({ id: `m${i}`, code: "B6", a: `n${i}`, b: `n${(i + 1) % 4}` }));
    await load(page, mola("Placa", sq, bars, { plates: [{ id: "p", code: "P6x6", corners: ["n0", "n1", "n2", "n3"] }] }), {});
    await page.evaluate(() => window.__simolador.store.getState().select({ kind: "plate", id: "p" }));
    await page.mouse.move(700, 400);
    const flip = () => page.evaluate(() => !!window.__simolador.store.getState().history.present.plates.p.flip);
    await page.keyboard.press(" ");
    await page.waitForTimeout(200);
    assert(await flip(), "Espaço vira a placa");
    const tool = await page.evaluate(() => window.__simolador.store.getState().tool.kind);
    assert(tool === "select", `Espaço com placa selecionada não arma peça (veio ${tool})`);
    const saved = await page.evaluate(() => JSON.parse(window.__simolador.store.getState().serialize(false)).plates[0].flip);
    assert(saved === true, `a placa virada vai no arquivo (veio ${saved})`);
    await page.keyboard.press(" ");
    await page.waitForTimeout(200);
    assert(!(await flip()), "Espaço de novo volta");
    await page.keyboard.press("Control+z");
    await page.waitForTimeout(200);
    assert(await flip(), "Ctrl+Z desfaz a volta");
    assert(!errors.length, `erros na página: ${errors.join(" | ")}`);
  } finally {
    await browser.close();
  }
}
