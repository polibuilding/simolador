// Cabos (2.0.0-beta.11, K10/K11): anel e clip múltiplo não se colocam; o cabo vai a esferas, bolinhas de outro cabo
// ou pontos no ar (clique no vazio, ↑/↓ altura), e o programa escolhe a peça de cada ponto: 2 pontas no ar = um clip;
// 3 = anel pequeno; cabos a menos de 20° numa esfera = clip múltiplo.
import { arm, assert, clickAt, hover, load, mola, openApp, OUT } from "./lib.mjs";

const use = (page) => page.evaluate(() => {
  const s = window.__simolador.store.getState();
  const m = s.history.present;
  const air = Object.values(m.nodes).filter((n) => n.kind === "ring").length;
  const ropes = Object.values(m.members).filter((x) => x.code === "CABLE").length;
  return { air, ropes, txt: document.querySelector(".hint, .status, footer")?.textContent ?? "" };
});

export default async function () {
  const { browser, page, errors } = await openApp();
  try {
    const nodes = [
      { id: "g1", kind: "support", pos: [0, 0, 0] }, { id: "t1", kind: "sphere", pos: [0, 12, 0] },
      { id: "g2", kind: "support", pos: [24, 0, 0] }, { id: "t2", kind: "sphere", pos: [24, 12, 0] },
      { id: "g3", kind: "support", pos: [12, 0, 0] },
    ];
    const members = [{ id: "p1", code: "B12", a: "g1", b: "t1" }, { id: "p2", code: "B12", a: "g2", b: "t2" }];
    await load(page, mola("Cabo no ar", nodes, members, { inventory: { kits: { 1: 2, 2: 2, 3: 1 }, unlimited: true } }), { camera: "front" });
    const palette = await page.evaluate(() => [...document.querySelectorAll(".palette .piece strong")].map((e) => e.textContent));
    assert(!palette.includes("RING-P") && !palette.includes("RING-M") && !palette.includes("MCLIP-C"), `anel e clip múltiplo fora da paleta (veio ${palette})`);
    await arm(page, "CABLE");
    await page.mouse.move(700, 450);
    for (let i = 0; i < 2; i++) await page.keyboard.press("ArrowUp"); // altura 8 M
    // da torre 1 até um ponto no ar no meio, depois do ponto até a torre 2
    await clickAt(page, [0, 12, 0], { wait: 300 });
    await hover(page, [12, 8, 0]);
    await clickAt(page, [12, 8, 0], { wait: 400 });
    let u = await use(page);
    assert(u.air === 1 && u.ropes === 1, `cabo até um ponto no ar (veio ${JSON.stringify(u)})`);
    await clickAt(page, [12, 8, 0], { wait: 300 });
    await clickAt(page, [24, 12, 0], { wait: 400 });
    u = await use(page);
    assert(u.air === 1 && u.ropes === 2, `dois cabos no mesmo ponto no ar (veio ${JSON.stringify(u)})`);
    // terceiro cabo no ponto: vira anel pequeno
    await clickAt(page, [12, 8, 0], { wait: 300 });
    await clickAt(page, [12, 0, 0], { wait: 400 });
    u = await use(page);
    assert(u.ropes === 3, `terceiro cabo (veio ${JSON.stringify(u)})`);
    await page.evaluate(() => {
      const s = window.__simolador.store.getState();
      const n = Object.values(s.history.present.nodes).find((x) => x.kind === "ring");
      s.disarm();
      s.select({ kind: "node", id: n.id });
      s.setPropsOpen(true);
      return n.id;
    });
    await page.waitForTimeout(300);
    const title = await page.evaluate(() => document.querySelector(".props h2")?.textContent ?? "");
    assert(/RING-P/.test(title), `com 3 cabos o ponto vira anel pequeno (veio ${title})`);
    await page.screenshot({ path: `${OUT}/cabo-anel.png` });
    // clip múltiplo: um cabo da torre 1 quase na direção do primeiro (a menos de 20°)
    await page.evaluate(() => window.__simolador.store.getState().select(null));
    await arm(page, "CABLE");
    await page.mouse.move(700, 450);
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowUp"); // altura 10
    await clickAt(page, [0, 12, 0], { wait: 300 });
    await hover(page, [10, 10, 3]);
    await clickAt(page, [10, 10, 3], { wait: 400 });
    await page.evaluate(() => {
      const s = window.__simolador.store.getState();
      s.disarm();
      s.select({ kind: "node", id: "t1" });
      s.setPropsOpen(true);
    });
    await page.waitForTimeout(300);
    const props = await page.evaluate(() => document.querySelector(".props")?.textContent ?? "");
    assert(/clip múltiplo/.test(props), `os dois cabos da torre 1 vão num clip múltiplo (painel: ${props.slice(0, 300)})`);
    await page.screenshot({ path: `${OUT}/cabo-multiplo.png` });
    assert(!errors.length, `erros na página: ${errors.join(" | ")}`);
  } finally {
    await browser.close();
  }
}
