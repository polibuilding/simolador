// L6 (3.1.3): numa treliça, a CC não se oferece do lado das molas inclinadas; um arquivo antigo com ela cruzando abre
// com a CC selecionada, e o R a passa para um lado livre.
import { assert, mola, openApp, OUT } from "./lib.mjs";

const h = 3 * Math.sqrt(3);
const S = [["a", 0], ["o", 6], ["b", 12]];
const file = (side) => mola(
  "Treliça",
  [
    ...S.map(([id, x]) => ({ id, kind: "sphere", pos: [3 + x, 6, 6] })),
    { id: "t0", kind: "sphere", pos: [6, 6 + h, 6] }, { id: "t1", kind: "sphere", pos: [12, 6 + h, 6] },
    { id: "ga", kind: "support", pos: [3, 0, 6] }, { id: "gb", kind: "support", pos: [15, 0, 6] },
  ],
  [["ga", "a"], ["gb", "b"], ["a", "o"], ["o", "b"], ["a", "t0"], ["t0", "o"], ["o", "t1"], ["t1", "b"], ["t0", "t1"]].map(([a, b], i) => ({ id: `m${i}`, code: "B6", a, b })),
  side ? { connectors: [{ id: "c1", code: "CC", node: "o", dirs: [[1, 0, 0]], side }] } : {},
);

export default async function () {
  const { browser, page, errors } = await openApp();
  const st = (fn) => page.evaluate(fn);
  try {
    await page.evaluate((f) => window.__simolador.store.getState().load(f), file([0, 1, 0]));
    await page.waitForTimeout(500);
    const s = await st(() => { const x = window.__simolador.store.getState(); return { multi: x.multi, hint: x.hint }; });
    assert(s.multi.some((m) => m.id === "c1") && /cruza uma mola/.test(s.hint), `a CC que cruza vem selecionada (${JSON.stringify(s)})`);
    await page.screenshot({ path: `${OUT}/cc-cruzando.png` });
    await st(() => window.__simolador.store.setState({ multi: [], selection: { kind: "connector", id: "c1" } }));
    await page.keyboard.press("r");
    await page.waitForTimeout(400);
    const c = await st(() => Object.values(window.__simolador.store.getState().history.present.connectors));
    assert(c.length === 1 && c[0].side[1] < 0.5, `R passa a CC para um lado livre (${JSON.stringify(c)})`);
    await page.screenshot({ path: `${OUT}/cc-livre.png` });
    assert(!errors.length, `erros na página: ${errors.join(" | ")}`);
  } finally {
    await browser.close();
  }
}
