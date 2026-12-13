// Placa ajustável de N lados (2.0.0-beta.7): clicar as esferas do contorno e fechar na primeira.
import { assert, clickAt, load, mola, openApp, OUT } from "./lib.mjs";

export default async function () {
  const { browser, page, errors } = await openApp();
  try {
    const R = 6 / (2 * Math.sin(Math.PI / 5));
    const pts = Array.from({ length: 5 }, (_, i) => {
      const t = Math.PI / 2 + (2 * Math.PI * i) / 5;
      return [9 + R * Math.cos(t), 8 + R * Math.sin(t), 3].map((v) => Math.round(v * 1e4) / 1e4);
    });
    const nodes = pts.map((p, i) => ({ id: `v${i}`, kind: "sphere", pos: p }));
    const members = pts.map((_, i) => ({ id: `m${i}`, code: "B6", a: `v${i}`, b: `v${(i + 1) % 5}` }));
    await load(page, mola("Pentágono", nodes, members), { adjustable: true, camera: "front" });
    await page.evaluate(() => window.__simolador.store.getState().arm("PX"));
    for (const p of pts) await clickAt(page, p);
    const hint = await page.evaluate(() => window.__simolador.store.getState().hint);
    await clickAt(page, pts[0], { wait: 500 }); // fecha
    const r = await page.evaluate(() => {
      const s = window.__simolador.store.getState();
      const pl = Object.values(s.history.present.plates);
      return { n: pl.length, code: pl[0]?.code, corners: pl[0]?.corners.length, from: s.plateFrom.length };
    });
    assert(r.n === 1 && r.code === "P5" && r.corners === 5, `placa P5 de 5 cantos (veio ${JSON.stringify(r)}; rodapé: ${hint})`);
    assert(r.from === 0, "o contorno zera depois de pôr a placa");
    await page.screenshot({ path: `${OUT}/placa-ajustavel.png` });
    assert(!errors.length, `erros na página: ${errors.join(" | ")}`);
  } finally {
    await browser.close();
  }
}
