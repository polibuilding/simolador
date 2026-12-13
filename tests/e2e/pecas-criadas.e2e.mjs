// Peças criadas encontram onde encaixar (2.0.0-beta.9): depois de criar a P5 num pentágono, a P5 da paleta
// mostra o outro pentágono igual e vai nele com um clique; a RC120 criada vai em outro canto de 120°.
import { assert, clickAt, hover, load, mola, openApp, OUT } from "./lib.mjs";

const R = 6 / (2 * Math.sin(Math.PI / 5));
const pent = (cx, z, pre) => Array.from({ length: 5 }, (_, i) => {
  const t = Math.PI / 2 + (2 * Math.PI * i) / 5;
  return { id: `${pre}${i}`, kind: "sphere", pos: [cx + R * Math.cos(t), 8 + R * Math.sin(t), z].map((v) => Math.round(v * 1e4) / 1e4) };
});
const ring = (pre) => Array.from({ length: 5 }, (_, i) => ({ id: `${pre}m${i}`, code: "B6", a: `${pre}${i}`, b: `${pre}${(i + 1) % 5}` }));

export default async function () {
  const { browser, page, errors } = await openApp();
  try {
    const a = pent(5, 3, "a");
    const b = pent(17, 3, "b");
    await load(page, mola("Dois pentágonos", [...a, ...b], [...ring("a"), ...ring("b")]), { adjustable: true, camera: "front" });
    await page.evaluate(() => window.__simolador.store.getState().arm("PX"));
    await hover(page, [5, 8, 3]);
    await clickAt(page, [5, 8, 3], { wait: 500 }); // ponto verde do primeiro: cria a P5
    await page.evaluate(() => window.__simolador.store.getState().arm("P5"));
    await hover(page, [17, 8, 3]);
    await clickAt(page, [17, 8, 3], { wait: 500 });
    const plates = await page.evaluate(() => Object.values(window.__simolador.store.getState().history.present.plates).map((p) => p.code).sort().join());
    assert(plates === "P5,P5", `a P5 criada vai no outro pentágono (veio ${plates})`);
    await page.screenshot({ path: `${OUT}/pecas-criadas.png` });
    assert(!errors.length, `erros na página: ${errors.join(" | ")}`);
  } finally {
    await browser.close();
  }
}
