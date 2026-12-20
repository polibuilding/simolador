// R5 em estimativas (2.0.0-beta.26): Configurações › Física mostra cada valor com o status (medido, estimado) e,
// trocado pela equipe, "seu valor". O peso estimado do Kit 3 aparece marcado na aba Peças.
import { assert, OUT, openApp } from "./lib.mjs";

export default async function () {
  const { browser, page, errors } = await openApp();
  try {
    await page.evaluate(() => window.__simolador.store.setState({ settingsOpen: true, settingsTab: "fisica" }));
    await page.waitForTimeout(400);
    const est = await page.locator(".cfg-chip.estimado").count();
    const med = await page.locator(".cfg-chip.medido").count();
    assert(est >= 20 && med >= 1, `status na aba Física (estimados ${est}, medidos ${med})`);
    const input = page.getByLabel("Mola × esfera: força para soltar");
    await input.fill("2,2");
    await input.blur();
    await page.waitForTimeout(150);
    assert((await page.locator(".cfg-chip.mine").count()) === 1, "o valor trocado vira 'seu valor'");
    await page.screenshot({ path: `${OUT}/config-fisica.png` });
    await page.getByRole("button", { name: /^Peças/ }).click();
    await page.waitForTimeout(200);
    assert((await page.locator(".cfg-table .cfg-chip.estimado").count()) >= 8, "pesos estimados do Kit 3 marcados na aba Peças");
    assert(!errors.length, `erros na página: ${errors.join(" | ")}`);
  } finally {
    await browser.close();
  }
}
