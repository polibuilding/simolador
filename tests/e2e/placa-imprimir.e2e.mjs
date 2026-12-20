// Placa criada para imprimir em 3D (2.0.0-beta.16, P8; botão flutuante desde a beta.17): com a P5 criada escolhida
// na paleta aparece o ícone de imprimir ao lado da paleta; o clique baixa P5.stl (STL binário em mm, frente lisa na mesa) e o rodapé diz o tamanho e o ímã dos furos.
import { readFileSync } from "node:fs";
import { assert, clickAt, hover, load, mola, openApp, OUT } from "./lib.mjs";

const R = 6 / (2 * Math.sin(Math.PI / 5));
const pent = Array.from({ length: 5 }, (_, i) => {
  const t = Math.PI / 2 + (2 * Math.PI * i) / 5;
  return { id: `a${i}`, kind: "sphere", pos: [5 + R * Math.cos(t), 8 + R * Math.sin(t), 3].map((v) => Math.round(v * 1e4) / 1e4) };
});
const ring = Array.from({ length: 5 }, (_, i) => ({ id: `m${i}`, code: "B6", a: `a${i}`, b: `a${(i + 1) % 5}` }));

export default async function () {
  const { browser, page, errors } = await openApp();
  try {
    await load(page, mola("Pentágono", pent, ring), { adjustable: true, camera: "front" });
    await page.evaluate(() => window.__simolador.store.getState().arm("PX"));
    await hover(page, [5, 8, 3]);
    await clickAt(page, [5, 8, 3], { wait: 500 }); // cria a P5
    assert(await page.locator(".piece-acts").count() === 0, "sem placa criada escolhida, não há botão de imprimir");
    await page.evaluate(() => window.__simolador.store.getState().arm("P5"));
    const btn = page.locator('.piece-acts button[data-act="stl"]');
    await btn.waitFor({ timeout: 3000 });
    // flutua fora da paleta, ao lado da linha da P5 (como a lixeira do corte nas pranchas)
    const pal = await page.locator(".palette").boundingBox();
    const bb = await btn.boundingBox();
    assert(bb.x > pal.x + pal.width, `o botão fica fora da paleta (x ${bb.x} > ${pal.x + pal.width})`);
    const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 20000 }), btn.click()]);
    assert(dl.suggestedFilename() === "P5.stl", `nome do arquivo (veio ${dl.suggestedFilename()})`);
    const path = `${OUT}/P5.stl`;
    await dl.saveAs(path);
    const buf = readFileSync(path);
    const n = buf.readUInt32LE(80);
    assert(n > 100 && buf.length === 84 + 50 * n, `STL binário com ${n} triângulos e ${buf.length} bytes`);
    let zMin = Infinity, zMax = -Infinity;
    for (let f = 0; f < n; f++) for (let k = 0; k < 3; k++) {
      const z = buf.readFloatLE(84 + 50 * f + 12 + 12 * k + 8);
      zMin = Math.min(zMin, z); zMax = Math.max(zMax, z);
    }
    assert(Math.abs(zMin) < 1e-3 && zMax > 2 && zMax < 10, `na mesa, em mm (z de ${zMin} a ${zMax})`);
    await page.waitForFunction(() => /P5\.stl baixado/.test(window.__simolador.store.getState().hint ?? ""), null, { timeout: 5000 });
    await page.screenshot({ path: `${OUT}/placa-imprimir.png` });
    assert(!errors.length, `erros na página: ${errors.join(" | ")}`);
  } finally {
    await browser.close();
  }
}
