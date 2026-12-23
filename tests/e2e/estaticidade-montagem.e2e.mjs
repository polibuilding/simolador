// Estaticidade na montagem (3.1.0, regras M3 e M10–M15): o botão entre Pranchas e Simolar abre o painel sem sair da
// montagem; além dos vínculos, a estrutura com o peso próprio (o cálculo do Simolar). O pórtico de esferas não fica
// de pé: ▶ mostra como ele tomba (para fora do plano) e "O que segura" põe as RC90 na base; com elas, fica de pé
// e mostra quanto desce.
// "Ensaiar no Simolar" leva aos ensaios.
import { assert, load, mola, openApp, OUT } from "./lib.mjs";

const portico = mola("Pórtico", [
  { id: "g1", kind: "support", pos: [3, 0, 3] }, { id: "g2", kind: "support", pos: [9, 0, 3] },
  { id: "a", kind: "sphere", pos: [3, 6, 3] }, { id: "b", kind: "sphere", pos: [9, 6, 3] },
], [{ id: "m1", code: "B6", a: "g1", b: "a" }, { id: "m2", code: "B6", a: "g2", b: "b" }, { id: "m3", code: "B6", a: "a", b: "b" }]);

export default async function () {
  const { browser, page, errors } = await openApp();
  try {
    await load(page, portico, { camera: "iso" });
    // o botão fica entre Pranchas e Simolar
    const names = await page.locator(".tb-right > button, .tb-right > .statics-menu > button").allInnerTexts();
    const i = names.findIndex((t) => /Estaticidade/.test(t));
    assert(i > 0 && /Pranchas/.test(names[i - 1]) && /Simolar/.test(names[i + 1]), `Estaticidade entre Pranchas e Simolar (${names.join(" | ")})`);
    await page.getByRole("button", { name: /^Estaticidade/ }).click();
    const panel = page.locator(".sim-panel");
    const weight = panel.locator(".sim-weight");
    await weight.waitFor({ timeout: 15000 });
    assert(!(await page.locator(".sim-env").isVisible()), "o painel abre na montagem");
    let text = await weight.innerText();
    assert(/Não fica de pé/.test(text), `pórtico de esferas: não fica de pé com o peso próprio (${text})`);
    // ▶ como tomba: a cena da montagem anima
    await weight.locator(".sim-play").click();
    await page.waitForTimeout(900);
    const moved = await page.evaluate(() => {
      const s = window.__simolador.store.getState().simShow;
      return s ? Math.hypot(...[0, 1, 2].map((k) => s.model.nodes.a.pos[k] - [3, 6, 3][k])) : -1;
    });
    assert(moved > 0.05, `mostra como tomba (a esfera andou ${moved})`);
    await page.screenshot({ path: `${OUT}/estaticidade-tomba.png` });
    await weight.locator(".sim-play").click();
    // o que segura: passar o mouse mostra a peça; clicar põe e recalcula
    const holds = weight.locator(".sim-locks button");
    assert((await holds.count()) >= 1, "sugere o que segura");
    await holds.first().hover();
    await page.waitForTimeout(200);
    assert(await page.evaluate(() => window.__simolador.store.getState().ghost?.kind === "cand"), "passar o mouse mostra a peça");
    for (let k = 0; k < 6; k++) {
      await weight.waitFor({ timeout: 15000 });
      text = await weight.innerText();
      if (/Fica de pé/.test(text)) break;
      const b = weight.locator(".sim-locks button");
      if (!(await b.count())) break;
      await b.first().click();
      await page.waitForTimeout(600);
    }
    await panel.locator(".sim-weight").waitFor({ timeout: 15000 });
    text = await panel.locator(".sim-weight").innerText();
    assert(/Fica de pé/.test(text) && /desce/.test(text), `com as diagonais, fica de pé e mostra quanto desce (${text})`);
    // o pórtico tomba para fora do plano dele: o que segura é a RC90 na base, no outro plano
    const rcs = await page.evaluate(() => Object.values(window.__simolador.store.getState().history.present.connectors).filter((c) => c.code === "RC90" && c.base).length);
    assert(rcs >= 1, `pôs RC90 na base (${rcs})`);
    await page.screenshot({ path: `${OUT}/estaticidade-de-pe.png` });
    // Esc fecha o painel; o botão abre de novo; "Ensaiar no Simolar" abre os ensaios e fecha o painel
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    assert(!(await panel.isVisible()), "Esc fecha o painel");
    await page.getByRole("button", { name: /^Estaticidade/ }).click();
    await panel.getByRole("button", { name: /Ensaiar no Simolar/ }).click();
    await page.locator(".sim-env").waitFor({ timeout: 5000 });
    await page.getByRole("button", { name: /Montagem/ }).click();
    await page.waitForTimeout(300);
    assert(!(await panel.isVisible()), "o painel não fica aberto atrás do Simolar");
    assert(!errors.length, `erros na página: ${errors.join(" | ")}`);
  } finally {
    await browser.close();
  }
}
