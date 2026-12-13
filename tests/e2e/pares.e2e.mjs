// Edição por pares (E16): duas GCs → polígono regular de 10 lados pelo painel da direita.
import { assert, load, mola, openApp } from "./lib.mjs";

export default async function () {
  const { browser, page, errors } = await openApp();
  try {
    await load(page, mola("Decágono", [{ id: "g1", kind: "support", pos: [6, 0, 1] }, { id: "g2", kind: "support", pos: [9, 0, 1] }]), { adjustable: true });
    await page.evaluate(() => {
      const s = window.__simolador.store.getState();
      s.setMulti([{ kind: "node", id: "g1" }, { kind: "node", id: "g2" }]);
      s.setPropsOpen(true);
    });
    await page.waitForTimeout(300);
    await page.locator(".pair-poly button", { hasText: "esquerda" }).click();
    await page.waitForTimeout(300);
    const gcs = await page.evaluate(() => Object.values(window.__simolador.store.getState().history.present.nodes).filter((n) => n.kind === "support").length);
    assert(gcs === 10, `decágono: 10 GCs (vieram ${gcs})`);
    assert(!errors.length, `erros na página: ${errors.join(" | ")}`);
  } finally {
    await browser.close();
  }
}
