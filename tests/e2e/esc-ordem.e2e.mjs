// Esc (2.0.0-beta.13, E18): cancela primeiro o comando, depois a seleção; só então recolhe o painel lateral.
import { arm, assert, load, mola, openApp } from "./lib.mjs";

const st = (page) => page.evaluate(() => {
  const s = window.__simolador.store.getState();
  return { tool: s.tool.kind, sel: !!s.selection, open: !!(s.propsOpen || s.propsPeek) };
});

export default async function () {
  const { browser, page, errors } = await openApp();
  try {
    await load(page, mola("Esc", [{ id: "g", kind: "support", pos: [3, 0, 3] }, { id: "t", kind: "sphere", pos: [3, 6, 3] }], [{ id: "p", code: "B6", a: "g", b: "t" }]), { camera: "front" });
    await page.evaluate(() => window.__simolador.store.getState().setPropsOpen(true));
    await arm(page, "B6");
    await page.mouse.move(700, 400);
    await page.keyboard.press("Escape");
    let s = await st(page);
    assert(s.tool === "select" && s.open, `1º Esc cancela a peça e o painel fica (veio ${JSON.stringify(s)})`);
    await page.evaluate(() => window.__simolador.store.getState().select({ kind: "member", id: "p" }));
    await page.keyboard.press("Escape");
    s = await st(page);
    assert(!s.sel && s.open, `Esc limpa a seleção e o painel fica (veio ${JSON.stringify(s)})`);
    await page.keyboard.press("Escape");
    s = await st(page);
    assert(!s.open, `sem nada para cancelar, Esc recolhe o painel (veio ${JSON.stringify(s)})`);
    assert(!errors.length, `erros na página: ${errors.join(" | ")}`);
  } finally {
    await browser.close();
  }
}
