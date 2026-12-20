// RC de qualquer ângulo (2.0.0-beta.7): clique numa mola e depois em outra da mesma esfera.
import { readFileSync } from "node:fs";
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

    // 2.0.0-beta.19 (P8): a RC120 escolhida na paleta tem o ícone de imprimir; baixa RC120.stl na espessura da RC90
    await page.evaluate(() => window.__simolador.store.getState().arm("RC120"));
    const stl = page.locator('.piece-acts button[data-act="stl"]');
    await stl.waitFor({ timeout: 3000 });
    assert(!(await stl.getAttribute("class"))?.includes("off"), "a RC120 dá para imprimir com o ímã de 3 mm");
    const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 20000 }), stl.click()]);
    assert(dl.suggestedFilename() === "RC120.stl", `nome do arquivo (veio ${dl.suggestedFilename()})`);
    const path = `${OUT}/RC120.stl`;
    await dl.saveAs(path);
    const buf = readFileSync(path);
    const n = buf.readUInt32LE(80);
    let zMax = 0;
    for (let f = 0; f < n; f++) for (let k = 0; k < 3; k++) zMax = Math.max(zMax, buf.readFloatLE(84 + 50 * f + 12 + 12 * k + 8));
    assert(Math.abs(zMax - 6) < 0.01, `deitada, com 6 mm de espessura (veio ${zMax})`);
    // ímã grande demais: o ícone fica apagado e o clique diz por quê
    await page.evaluate(() => { const c = window.__simolador.catalog; c.settings.ima_impressao_diametro_mm = 7; window.__simolador.store.setState({ colorRev: window.__simolador.store.getState().colorRev + 1 }); });
    await page.waitForTimeout(200);
    assert((await stl.getAttribute("class"))?.includes("off"), "com ímã de 7 mm, o ícone fica apagado");
    await stl.click();
    const hint = await page.evaluate(() => window.__simolador.store.getState().hint);
    assert(/não dá para imprimir com o ímã de 7/.test(hint), `o rodapé diz por quê: ${hint}`);
    assert(!errors.length, `erros na página: ${errors.join(" | ")}`);
  } finally {
    await browser.close();
  }
}
