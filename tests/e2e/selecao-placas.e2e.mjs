// Seleção por retângulo com placas criadas (2.0.0-beta.14): a placa de 3 lados quebrava a seleção ("algo deu errado…");
// colar uma placa criada a conferia como retângulo do kit.
import { arm, assert, clickAt, load, mola, openApp } from "./lib.mjs";

export default async function () {
  const { browser, page, errors } = await openApp();
  try {
    const h = 3 * Math.sqrt(3);
    const tri = (x0, pre) => [[0, 0], [6, 0], [3, h]].map(([x, y], i) => ({ id: `${pre}${i}`, kind: "sphere", pos: [x0 + x, 4 + y, 3].map((v) => Math.round(v * 1e4) / 1e4) }));
    const ring = (pre) => [0, 1, 2].map((i) => ({ id: `${pre}m${i}`, code: "B6", a: `${pre}${i}`, b: `${pre}${(i + 1) % 3}` }));
    await load(page, mola("Triângulos", [...tri(0, "a"), ...tri(12, "b")], [...ring("a"), ...ring("b")]), { adjustable: true, camera: "front" });
    await arm(page, "PX");
    await clickAt(page, [3, 4 + h / 3, 3], { wait: 500 });
    const plates = await page.evaluate(() => Object.values(window.__simolador.store.getState().history.present.plates).map((p) => p.code + ":" + p.corners.length));
    assert(plates.length === 1 && plates[0].endsWith(":3"), `placa de 3 lados criada (veio ${plates})`);
    await page.evaluate(() => window.__simolador.store.getState().disarm());
    // retângulo nos dois sentidos, com a placa dentro
    for (const [a, b] of [[[260, 100], [1100, 780]], [[1100, 780], [260, 100]]]) {
      await page.mouse.move(...a);
      await page.mouse.down();
      await page.mouse.move(...b, { steps: 20 });
      await page.mouse.up();
      await page.waitForTimeout(400);
      const s = await page.evaluate(() => { const s = window.__simolador.store.getState(); return { n: s.multi.length, hint: s.hint }; });
      assert(!/deu errado/.test(s.hint ?? "") && s.n >= 13, `a seleção por retângulo pega a placa de 3 lados (veio ${JSON.stringify(s)})`);
      const hasPlate = await page.evaluate(() => window.__simolador.store.getState().multi.some((x) => x.kind === "plate"));
      assert(hasPlate, "a placa entra na seleção");
    }
    assert(!errors.length, `erros na página: ${errors.join(" | ")}`);
  } finally {
    await browser.close();
  }
}
