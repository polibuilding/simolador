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
    // a P4 da paleta: cor pela mini-paleta
    await arm(page, "P4");
    await page.click(".piece-color .color-swatch");
    await page.waitForTimeout(200);
    await page.locator(".color-chan input").nth(0).fill("40");
    await page.locator(".color-chan input").nth(1).fill("120");
    await page.locator(".color-chan input").nth(2).fill("200");
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${OUT}/cor-pecas.png` });
    const color = await page.evaluate(() => window.__simolador.catalog.pieces.P4.color);
    assert(color === "#2878c8", `a P4 ficou na cor escolhida (veio ${color})`);
    await page.mouse.click(700, 120); // fora da mini-paleta: fecha e guarda nas recentes
    await page.waitForTimeout(200);
    const recent = await page.evaluate(() => JSON.parse(localStorage.getItem("simolador:cores-recentes") ?? "[]"));
    assert(recent[0] === "#2878c8", `a cor entrou nas recentes (veio ${recent})`);
    const saved = await page.evaluate(() => JSON.parse(window.__simolador.store.getState().serialize(false)).pieces.find((p) => p.code === "P4")?.color);
    assert(saved === "#2878c8", `a cor vai no arquivo (veio ${saved})`);
    const auto = await page.evaluate(() => JSON.parse(localStorage.getItem("simolador:autosave")).pieces.find((p) => p.code === "P4")?.color);
    assert(auto === "#2878c8", `a cópia automática guardou a cor (veio ${auto})`);
    // e a placa nova vai no outro rombo com um clique no ponto verde
    await hover(page, [18.5, 4 + h / 2, 3]);
    await clickAt(page, [18.5, 4 + h / 2, 3], { wait: 500 });
    s = await present(page);
    assert(s.plates === "P4,P4", `a P4 vai no outro rombo (veio ${s.plates})`);
    await page.screenshot({ path: `${OUT}/cor-pecas-cena.png` });
    assert(!errors.length, `erros na página: ${errors.join(" | ")}`);
  } finally {
    await browser.close();
  }
}
