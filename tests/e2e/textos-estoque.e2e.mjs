// 3.0.1 (equipe, 23/12): rodapé numa linha só e com o essencial; reguláveis contadas na paleta pelo total dos pacotes
// (o alcance de cada modelo continua limitando, e o rodapé diz quantos pacotes faltam); Configurações com Peças
// (o cabo junto) e Medidas gerais sem as peças; créditos sem o Desafio Poli-USP.
import { assert, clickAt, load, mola, openApp, OUT } from "./lib.mjs";

export default async function () {
  const { browser, page, errors } = await openApp();
  try {
    // vazio: a frase de começo
    const hint = page.locator(".hint-line");
    assert((await hint.innerText()).trim() === "Clique numa peça à esquerda para começar.", `frase inicial (${await hint.innerText()})`);
    assert((await hint.evaluate((e) => getComputedStyle(e).whiteSpace)) === "nowrap", "o rodapé fica numa linha");

    // reguláveis: 1 pacote = 8 barras (2 de cada alcance); a terceira do mesmo alcance é recusada e o rodapé diz quantos pacotes
    const g = [3, 8, 13, 18].map((x, i) => ({ id: `g${i}`, kind: "support", pos: [x, 0, 3] }));
    const t = [3, 8, 13, 18].map((x, i) => ({ id: `t${i}`, kind: "sphere", pos: [x, 6, 3] }));
    const f = mola("Reguláveis", [...g, ...t], g.map((_, i) => ({ id: `p${i}`, code: "B6", a: `g${i}`, b: `t${i}` })), {
      inventory: { kits: { 1: 2, 2: 1, REG: 1 }, unlimited: false },
    });
    await load(page, f, { adjustable: true, camera: "front" });
    const bx = page.locator('.palette [data-code="BX"]');
    assert(/0\/8|8\/8/.test(await bx.innerText()), `a BX mostra o total do pacote (${await bx.innerText()})`);
    // B5 (esferas a 5 M): duas cabem no pacote (A.B4-B6), a terceira não
    await page.evaluate(() => window.__simolador.store.getState().arm("BX"));
    for (const [a, b] of [[[3, 6, 3], [8, 6, 3]], [[8, 6, 3], [13, 6, 3]]]) {
      await clickAt(page, a);
      await clickAt(page, b);
    }
    const codes = await page.evaluate(() => Object.values(window.__simolador.store.getState().history.present.members).map((m) => m.code));
    assert(/6\/8/.test(await bx.innerText()), `duas usadas: 6/8 (${await bx.innerText()}; ${codes})`);
    await clickAt(page, [13, 6, 3]);
    await page.mouse.move(0, 0);
    const q = await page.evaluate(() => window.__simolador.project([18, 6, 3]));
    await page.mouse.move(q.x, q.y, { steps: 4 });
    await page.waitForTimeout(300);
    const msg = await hint.innerText();
    assert(/precisa de 2 pacotes de Reguláveis/.test(msg), `o rodapé diz quantos pacotes (${msg})`);
    await page.screenshot({ path: `${OUT}/reguláveis.png` });
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");

    // Configurações: Peças com o cabo; sem a aba do cabo; créditos sem o Desafio
    await page.evaluate(() => window.__simolador.store.setState({ settingsOpen: true, settingsTab: "pecas" }));
    const win = page.locator(".cfg-adv-win");
    await win.waitFor();
    const tabs = await win.locator(".cfg-tabs").innerText();
    assert(!/Cabo e enrijecedor/.test(tabs), "sem a aba do cabo");
    assert(/Cabo: distância entre bolinhas/.test(await win.locator(".cfg-content").innerText()), "o cabo está em Peças");
    assert(!(await win.locator(".cfg-content .cfg-lead").count()), "sem o texto de topo em Peças");
    await win.locator(".cfg-tabs button", { hasText: "Medidas gerais" }).click();
    const gen = await win.locator(".cfg-content").innerText();
    assert(/Tolerância de encaixe/.test(gen) && !/Esfera: diâmetro/.test(gen), "Medidas gerais sem as peças");
    await win.locator(".cfg-tabs button", { hasText: "Sobre" }).click();
    const credits = await win.locator(".cfg-content p.cfg-foot").last().innerText();
    assert(/Poli Mola/.test(credits) && !/Desafio/.test(credits), `créditos sem o Desafio Poli-USP (${credits})`);
    // contato da equipe (3.0.2): o e-mail nos créditos e o botão que manda o relatório
    assert((await win.locator('a[href="mailto:polibuildingusp@gmail.com"]').count()) === 1, "o e-mail da equipe nos créditos");
    assert(await win.getByRole("button", { name: "Enviar para a equipe" }).isVisible(), "botão de enviar o relatório");
    assert(!errors.length, `erros na página: ${errors.join(" | ")}`);
  } finally {
    await browser.close();
  }
}
