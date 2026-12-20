// 2.0.0-beta.19 (P6): placa criada encaixa em qualquer conjunto de esferas com o mesmo formato, sem precisar de
// molas em volta. Triângulo P3 feito com o PX; outro igual, só de esferas soltas e girado, recebe a P3 pelo ponto verde.
import { assert, clickAt, hover, load, mola, openApp, OUT } from "./lib.mjs";

export default async function () {
  const { browser, page, errors } = await openApp();
  try {
    const tri = [[2, 6, 2], [8, 6, 2], [2, 6, 10]]; // triângulo retângulo 6-8-10, deitado
    const other = [[14, 6, 10], [14, 6, 2], [20, 6, 10]]; // o mesmo, girado e espelhado, mais adiante
    const nodes = [...tri, ...other].map((p, i) => ({ id: `s${i}`, kind: "sphere", pos: p }));
    await load(page, mola("Triângulos", nodes), { adjustable: true, camera: "top" });
    await page.evaluate(() => window.__simolador.store.getState().arm("PX"));
    for (const p of [...tri, tri[0]]) await clickAt(page, p, { wait: 250 });
    const code = await page.evaluate(() => Object.values(window.__simolador.store.getState().history.present.plates)[0]?.code);
    assert(code === "P3", `a placa criada é a P3 (veio ${code})`);
    await page.evaluate((c) => window.__simolador.store.getState().arm(c), code);
    const c = other.reduce((a, p) => a.map((v, k) => v + p[k] / 3), [0, 0, 0]);
    await hover(page, c);
    await page.screenshot({ path: `${OUT}/placa-encaixe.png` });
    await clickAt(page, c, { wait: 400 });
    const plates = await page.evaluate(() => Object.values(window.__simolador.store.getState().history.present.plates).map((p) => p.code));
    assert(plates.length === 2 && plates.every((x) => x === "P3"), `a P3 entrou no triângulo de esferas soltas (veio ${JSON.stringify(plates)})`);
    assert(!errors.length, `erros na página: ${errors.join(" | ")}`);
  } finally {
    await browser.close();
  }
}
