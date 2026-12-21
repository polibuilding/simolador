// Pórtico simples (o exemplo do programa) com uma força na viga (equipe 21/12): a escala automática conta a flecha
// ao longo das molas, e não só o deslocamento das esferas; antes, as esferas quase paradas faziam a escala ir a
// 1000× e a viga "caía" para fora da tela.
import { assert, mola, openApp, OUT } from "./lib.mjs";

const portico = mola(
  "Pórtico simples",
  [
    { id: "n1", kind: "support", pos: [3, 0, 3] },
    { id: "n2", kind: "support", pos: [9, 0, 3] },
    { id: "n3", kind: "sphere", pos: [3, 6, 3] },
    { id: "n5", kind: "sphere", pos: [9, 6, 3] },
  ],
  [
    { id: "m4", code: "B6", a: "n1", b: "n3" },
    { id: "m6", code: "B6", a: "n2", b: "n5" },
    { id: "m7", code: "B6", a: "n3", b: "n5" },
  ],
);

export default async function () {
  const { browser, page, errors } = await openApp();
  try {
    await page.evaluate((f) => window.__simolador.store.getState().load(f), portico);
    await page.waitForTimeout(400);
    await page.getByRole("button", { name: /Simolar/ }).click();
    await page.locator(".sim-env").waitFor({ timeout: 5000 });
    await page.waitForTimeout(600);
    await page.locator(".simv-tools").getByRole("button", { name: /Força na barra/ }).click();
    await page.evaluate(() => window.__simolador.sim.store.getState().addLoad({ kind: "barra", member: "m7", t: 0.3, dir: "-Z", g: 20 }));
    await page.locator(".simv-results").getByText("Maior deslocamento").waitFor({ timeout: 8000 });
    await page.waitForTimeout(400);
    const st = await page.evaluate(() => {
      const s = window.__simolador.sim.store.getState();
      return { exag: s.exagNow, max: s.res?.maxDisp };
    });
    assert(st.max > 0.3 && st.max < 3, `a flecha da viga entra no maior deslocamento (${st.max} mm)`);
    assert(st.exag <= 20, `a escala automática fica razoável (×${st.exag})`);
    // a deformada desenhada fica perto da estrutura: nenhum ponto a mais de 15 % do tamanho dela
    const far = await page.evaluate(() => {
      const s = window.__simolador.sim.store.getState();
      return s.res.maxDisp * s.exagNow / s.geom.size;
    });
    assert(far < 0.15, `a viga deformada fica perto (${far})`);
    await page.screenshot({ path: `${OUT}/simolar-portico.png` });
    assert(!errors.length, `erros na página: ${errors.join(" | ")}`);
  } finally {
    await browser.close();
  }
}
