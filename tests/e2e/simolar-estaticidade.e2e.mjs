// R3 (2.0.0-beta.22, M1–M3): Simolar com a estaticidade. Pórtico de esferas: hipostática com 3 movimentos livres;
// o movimento anima na cena; "o que falta travar" põe a diagonal e a outra (X) e as RC90 na base; no fim, travado.
import { assert, load, mola, openApp, OUT } from "./lib.mjs";

const portico = mola("Pórtico", [
  { id: "g1", kind: "support", pos: [3, 0, 3] }, { id: "g2", kind: "support", pos: [9, 0, 3] },
  { id: "a", kind: "sphere", pos: [3, 6, 3] }, { id: "b", kind: "sphere", pos: [9, 6, 3] },
], [{ id: "m1", code: "B6", a: "g1", b: "a" }, { id: "m2", code: "B6", a: "g2", b: "b" }, { id: "m3", code: "B6", a: "a", b: "b" }]);

export default async function () {
  const { browser, page, errors } = await openApp();
  try {
    await load(page, portico, { camera: "iso" });
    // desde 2.0.0-beta.27 o Simolar abre o ambiente de ensaios; a estaticidade é um dos ensaios da barra
    await page.getByRole("button", { name: /Simolar/ }).click();
    await page.locator(".sim-env").waitFor({ timeout: 5000 });
    await page.locator(".simv-tools").getByRole("button", { name: /Estaticidade/ }).click();
    const panel = page.locator(".sim-panel");
    await panel.getByText("Hipostática").waitFor({ timeout: 5000 });
    let text = await panel.innerText();
    assert((await page.evaluate(() => window.__simolador.simolarWhere())) === "worker", "a conta rodou no Web Worker (R6)");
    assert(/3 movimentos livres/.test(text), `pórtico: 3 movimentos livres (veio ${text})`);
    // o movimento na cena: as esferas de cima andam
    await panel.locator(".sim-part:not(.sim-weight) .sim-play").click();
    await page.waitForTimeout(700);
    const moved = await page.evaluate(() => {
      const s = window.__simolador.store.getState().simShow;
      return s ? Math.hypot(...[0, 1, 2].map((k) => s.model.nodes.a.pos[k] - [3, 6, 3][k])) : -1;
    });
    assert(moved > 0.05, `o movimento anima (a esfera andou ${moved})`);
    await page.screenshot({ path: `${OUT}/simolar-movimento.png` });
    // Esc para o movimento (e não fecha o painel)
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    assert(await page.evaluate(() => window.__simolador.store.getState().simShow === null), "Esc para o movimento");
    assert(await panel.isVisible(), "o painel continua aberto");
    // o que falta travar: passar o mouse mostra o fantasma
    const locks = panel.locator(".sim-part:not(.sim-weight) .sim-locks button");
    const n = await locks.count();
    assert(n >= 3, `sugestões (${n})`);
    await locks.first().hover();
    await page.waitForTimeout(200);
    assert(await page.evaluate(() => window.__simolador.store.getState().ghost?.kind === "cand"), "passar o mouse mostra a peça");
    await page.screenshot({ path: `${OUT}/simolar-sugestao.png` });
    // pôr todas, uma a uma (a lista é recalculada depois de cada uma)
    for (let k = 0; k < 8; k++) {
      await panel.locator(".sim-class").first().waitFor();
      const left = panel.locator(".sim-part:not(.sim-weight) .sim-locks button");
      if (!(await left.count())) break;
      await left.first().click();
      await page.waitForTimeout(400);
    }
    text = await panel.innerText();
    assert(/Isostática|Hiperestática/.test(text), `travado no fim (veio ${text})`);
    const members = await page.evaluate(() => Object.values(window.__simolador.store.getState().history.present.members).map((m) => m.code).sort());
    assert(members.filter((c) => c === "D6x6").length === 2, `as duas diagonais em X (${members})`);
    await page.screenshot({ path: `${OUT}/simolar-travado.png` });
    // mudar a estrutura: pede para recalcular
    await page.evaluate(() => window.__simolador.store.getState().undo());
    await panel.getByText("A estrutura mudou.").waitFor({ timeout: 2000 });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    assert(!(await panel.isVisible()), "Esc fecha o painel");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    assert(await page.locator(".sim-env").isVisible(), "o Esc não sai do Simolar");
    await page.getByRole("button", { name: /Montagem/ }).click();
    await page.waitForTimeout(300);
    assert(!(await page.locator(".sim-env").isVisible()), "o botão Montagem volta à montagem");
    assert(!errors.length, `erros na página: ${errors.join(" | ")}`);
  } finally {
    await browser.close();
  }
}
