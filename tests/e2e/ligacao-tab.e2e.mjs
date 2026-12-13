// Ligar duas esferas com uma mola (E2c) e o Tab que troca quem anda (E17): só a segunda → as duas → só a primeira.
import { assert, clickAt, hover, load, mola, openApp } from "./lib.mjs";

const portico = mola("Tab", [
  { id: "g1", kind: "support", pos: [3, 0, 6] }, { id: "t1", kind: "sphere", pos: [3, 6, 6] },
  { id: "g2", kind: "support", pos: [11, 0, 6] }, { id: "t2", kind: "sphere", pos: [11, 6, 6] },
], [{ id: "m1", code: "B6", a: "g1", b: "t1" }, { id: "m2", code: "B6", a: "g2", b: "t2" }]);

export default async function () {
  const { browser, page, errors } = await openApp();
  try {
    const res = {};
    for (const tabs of [0, 1, 2]) {
      await load(page, portico, { camera: "front" });
      await page.evaluate(() => window.__simolador.store.getState().arm("B6"));
      await clickAt(page, [3, 6, 6]);
      await hover(page, [11, 6, 6]);
      for (let i = 0; i < tabs; i++) (await page.keyboard.press("Tab"), await page.waitForTimeout(250));
      await clickAt(page, [11, 6, 6], { wait: 400 });
      res[tabs] = await page.evaluate(() => {
        const n = window.__simolador.store.getState().history.present.nodes;
        return { t1: n.t1.pos[0], t2: n.t2.pos[0], m: Object.keys(window.__simolador.store.getState().history.present.members).length };
      });
    }
    assert(res[0].m === 3 && res[0].t1 === 3 && res[0].t2 < 11, `só a segunda: ${JSON.stringify(res[0])}`);
    assert(res[1].t1 > 3 && res[1].t2 < 11 && Math.abs((res[1].t1 - 3) - (11 - res[1].t2)) < 0.05, `as duas por igual: ${JSON.stringify(res[1])}`);
    assert(res[2].t1 > 3 && res[2].t2 === 11, `só a primeira: ${JSON.stringify(res[2])}`);
    assert(!errors.length, `erros na página: ${errors.join(" | ")}`);
  } finally {
    await browser.close();
  }
}
