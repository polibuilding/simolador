// Peças criadas (2.0.0-beta.10): escolhidas na paleta, mostram onde cabem e vão com um clique no ponto verde (a RC
// criada no canto do mesmo ângulo, não na esfera); a bolinha "Cor" abre a mini-paleta (R, G, B e recentes, S5).
import { arm, assert, clickAt, hover, load, mola, openApp, OUT } from "./lib.mjs";

const h = 3 * Math.sqrt(3);
const rombo = (x0, pre, y0 = 4) => [[0, 0], [6, 0], [9, h], [3, h]].map(([x, y], i) => ({ id: `${pre}${i}`, kind: "sphere", pos: [x0 + x, y0 + y, 3].map((v) => Math.round(v * 1e4) / 1e4) }));
const ring = (pre) => [0, 1, 2, 3].map((i) => ({ id: `${pre}m${i}`, code: "B6", a: `${pre}${i}`, b: `${pre}${(i + 1) % 4}` }));
const present = (page) => page.evaluate(() => {
  const m = window.__simolador.store.getState().history.present;
  return { plates: Object.values(m.plates).map((p) => p.code).sort().join(), conns: Object.values(m.connectors).map((c) => c.code).sort().join() };
});

export default async function () {
  const { browser, page, errors } = await openApp();
  try {
    await load(page, mola("Quatro rombos", [...rombo(0, "a"), ...rombo(14, "b"), ...rombo(0, "c", 14), ...rombo(14, "d", 14)], [...ring("a"), ...ring("b"), ...ring("c"), ...ring("d")]), { adjustable: true, camera: "front" });
    // cria a placa (P4) e a RC de 60° no primeiro rombo
    await arm(page, "PX");
    await clickAt(page, [4.5, 4 + h / 2, 3], { wait: 500 });
    await arm(page, "RCX");
    await hover(page, [0.87, 14.5, 3]);
    await clickAt(page, [0.87, 14.5, 3], { wait: 500 });
    let s = await present(page);
    assert(s.plates === "P4" && s.conns === "RC60", `criou P4 e RC60 (veio ${JSON.stringify(s)})`);
    // a RC60 da paleta vai no canto de 60° do outro rombo, clicando no ponto verde do canto
    await arm(page, "RC60");
    await hover(page, [14.87, 14.5, 3]);
    await clickAt(page, [14.87, 14.5, 3], { wait: 500 });
    s = await present(page);
    assert(s.conns === "RC60,RC60", `a RC60 vai no canto do mesmo ângulo (veio ${s.conns})`);
    const node = await page.evaluate(() => Object.values(window.__simolador.store.getState().history.present.connectors).map((c) => c.node).sort().join());
    assert(node === "c0,d0", `cada RC60 no seu canto (veio ${node})`);
    // a P4 da paleta vai no outro rombo com um clique no ponto verde
    await arm(page, "P4");
    await hover(page, [18.5, 4 + h / 2, 3]);
    await clickAt(page, [18.5, 4 + h / 2, 3], { wait: 500 });
    s = await present(page);
    assert(s.plates === "P4,P4", `a P4 vai no outro rombo (veio ${s.plates})`);
    // a cor não fica na paleta (equipe 13/12): só no painel lateral
    const inPalette = await page.evaluate(() => !!document.querySelector(".palette .piece-color"));
    assert(!inPalette, "a paleta não tem a opção de cor");
    await page.evaluate(() => window.__simolador.store.getState().disarm());
    const sel = (kind, i) => page.evaluate(({ kind, i }) => {
      const st = window.__simolador.store.getState();
      const m = st.history.present;
      const id = Object.values(kind === "plate" ? m.plates : m.connectors)[i].id;
      st.select({ kind, id });
      st.setPropsOpen(true);
    }, { kind, i });
    // P4 selecionada: roda de cores e R, G, B no painel
    await sel("plate", 0);
    await page.waitForTimeout(300);
    await page.click(".piece-color.panel .color-swatch");
    await page.waitForTimeout(200);
    await page.locator(".color-sv").click({ position: { x: 150, y: 20 } });
    const wheel = await page.evaluate(() => window.__simolador.catalog.pieces.P4.color);
    assert(wheel && wheel !== "#000000", `a roda de cores pinta a P4 (veio ${wheel})`);
    await page.locator(".color-rgb input").nth(0).fill("40");
    await page.locator(".color-rgb input").nth(1).fill("120");
    await page.locator(".color-rgb input").nth(2).fill("200");
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${OUT}/cor-pecas.png` });
    const color = await page.evaluate(() => window.__simolador.catalog.pieces.P4.color);
    assert(color === "#2878c8", `a P4 ficou na cor escolhida (veio ${color})`);
    await page.click(".props h2"); // fora da mini-paleta: fecha e guarda nas recentes
    await page.waitForTimeout(200);
    const recent = await page.evaluate(() => JSON.parse(localStorage.getItem("simolador:cores-recentes") ?? "[]"));
    assert(recent[0] === "#2878c8", `a cor entrou nas recentes (veio ${recent})`);
    const saved = await page.evaluate(() => JSON.parse(window.__simolador.store.getState().serialize(false)).pieces.find((p) => p.code === "P4")?.color);
    assert(saved === "#2878c8", `a cor vai no arquivo (veio ${saved})`);
    const auto = await page.evaluate(() => JSON.parse(localStorage.getItem("simolador:autosave")).pieces.find((p) => p.code === "P4")?.color);
    assert(auto === "#2878c8", `a cópia automática guardou a cor (veio ${auto})`);
    // RC60 selecionada: vermelho pelo código
    await sel("connector", 0);
    await page.waitForTimeout(300);
    await page.click(".piece-color.panel .color-swatch");
    await page.locator(".piece-color.panel .color-hex input").first().fill("#d03030");
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${OUT}/cor-painel.png` });
    const rc = await page.evaluate(() => window.__simolador.catalog.pieces.RC60.color);
    assert(rc === "#d03030", `o painel pinta a RC60 (veio ${rc})`);
    await page.click(".props h2");
    // conta-gotas: a P4 copia a cor da RC60 clicando nela na cena
    await sel("plate", 0);
    await page.waitForTimeout(300);
    await page.click(".piece-color.panel .color-swatch");
    await page.click(".color-drop");
    const on = await page.evaluate(() => window.__simolador.store.getState().dropper);
    assert(on && on[0] === "P4", `o conta-gotas fica ligado para a P4 (veio ${on})`);
    const rcNode = await page.evaluate(() => { const m = window.__simolador.store.getState().history.present; const c = Object.values(m.connectors)[0]; return m.nodes[c.node].pos; });
    await clickAt(page, [rcNode[0] + 0.55, rcNode[1] + 0.25, rcNode[2]], { wait: 400 });
    const dropped = await page.evaluate(() => ({ c: window.__simolador.catalog.pieces.P4.color, d: window.__simolador.store.getState().dropper, n: Object.keys(window.__simolador.store.getState().history.present.plates).length }));
    assert(dropped.c === "#d03030" && !dropped.d && dropped.n === 2, `o conta-gotas copia a cor sem colocar peça (veio ${JSON.stringify(dropped)})`);
    await page.screenshot({ path: `${OUT}/cor-pecas-cena.png` });
    assert(!errors.length, `erros na página: ${errors.join(" | ")}`);
  } finally {
    await browser.close();
  }
}
