// RC de qualquer ângulo (2.0.0-beta.7): clique numa mola e depois em outra da mesma esfera.
import { assert, clickAt, load, mola, openApp, OUT } from "./lib.mjs";

export default async function () {
  const { browser, page, errors } = await openApp();
  try {
    const t = (120 * Math.PI) / 180;
    const tip = [6 + 6 * Math.sin(t), 6 - 6 * Math.cos(t), 6].map((v) => Math.round(v * 1e4) / 1e4);
    await load(page, mola("Canto de 120°", [
      { id: "g", kind: "support", pos: [6, 0, 6] }, { id: "a", kind: "sphere", pos: [6, 6, 6] }, { id: "b", kind: "sphere", pos: tip },
    ], [{ id: "col", code: "B6", a: "g", b: "a" }, { id: "beam", code: "B6", a: "a", b: "b" }]), { adjustable: true, camera: "front" });
    await page.evaluate(() => window.__simolador.store.getState().arm("RCX"));
    await clickAt(page, [6, 3.5, 6]); // meio do pilar
    const mid = [(6 + tip[0]) / 2, (6 + tip[1]) / 2, 6];
    await clickAt(page, mid); // passa o cursor na viga: fantasma da RC
    const r = await page.evaluate(() => {
      const s = window.__simolador.store.getState();
      return { codes: Object.values(s.history.present.connectors).map((c) => c.code), hint: s.hint, rcFrom: s.rcFrom };
    });
    assert(r.codes.length === 1 && r.codes[0] === "RC120", `RC120 no canto (veio ${JSON.stringify(r)})`);
    assert(r.rcFrom === null, "a escolha da primeira mola zera depois de pôr");
    await page.screenshot({ path: `${OUT}/rc-ajustavel.png` });
    assert(!errors.length, `erros na página: ${errors.join(" | ")}`);
  } finally {
    await browser.close();
  }
}
