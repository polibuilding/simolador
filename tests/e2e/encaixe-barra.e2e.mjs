// 3.2.2 (B7, G9): a barra de baixo tem três bolinhas de encaixe (sem a roxa) e as teclas 4, 5 e 6 dão a direção das barras.
import { assert, openApp, OUT } from "./lib.mjs";

export default async function () {
  const { browser, page, errors } = await openApp({ width: 1400, height: 900 });
  try {
    const dots = await page.locator(".dock .dock-dot").count();
    assert(dots === 3, `três bolinhas de encaixe (${dots})`);
    const state = () => page.evaluate(() => { const s = window.__simolador.store.getState(); return { bar: s.barMode, ...s.guides }; });
    for (const [key, mode] of [["5", "passo"], ["6", "livre"], ["4", "eixos"]]) {
      await page.keyboard.press(key);
      const s = await state();
      assert(s.bar === mode, `tecla ${key} = ${mode} (${s.bar})`);
      assert(s.blue && s.yellow, "as teclas de direção não mexem nas bolinhas");
    }
    await page.keyboard.press("7");
    assert((await state()).bar === "eixos", "a tecla 7 não faz nada");
    await page.keyboard.press("3");
    assert(!(await state()).yellow, "3 desliga os amarelos e laranja");
    await page.locator(".dock").screenshot({ path: `${OUT}/encaixe-barra.png` });
    assert(!errors.length, errors.join("\n"));
  } finally {
    await browser.close();
  }
}
