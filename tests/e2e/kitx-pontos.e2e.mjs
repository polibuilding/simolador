// Pontos verdes do Kit X (2.0.0-beta.8): vão fechado → placa num clique; RC na base em qualquer ângulo (GC e mola).
import { assert, clickAt, load, mola, openApp, OUT } from "./lib.mjs";

export default async function () {
  const { browser, page, errors } = await openApp();
  try {
    // pórtico em pé no plano x–y com viga a 6: o vão de cima de uma caixa não existe aqui; usa um quadro fechado no ar
    const sq = [[3, 6, 3], [9, 6, 3], [9, 12, 3], [3, 12, 3]];
    const nodes = [
      { id: "g1", kind: "support", pos: [3, 0, 3] }, { id: "g2", kind: "support", pos: [9, 0, 3] },
      ...sq.map((p, i) => ({ id: `q${i}`, kind: "sphere", pos: p })),
    ];
    const members = [
      { id: "c1", code: "B6", a: "g1", b: "q0" }, { id: "c2", code: "B6", a: "g2", b: "q1" },
      ...sq.map((_, i) => ({ id: `e${i}`, code: "B6", a: `q${i}`, b: `q${(i + 1) % 4}` })),
    ];
    await load(page, mola("Quadro", nodes, members), { adjustable: true, camera: "front" });
    await page.evaluate(() => window.__simolador.store.getState().arm("PX"));
    await clickAt(page, [6, 9, 3], { wait: 500 }); // centro do quadro de cima
    const plates = await page.evaluate(() => Object.values(window.__simolador.store.getState().history.present.plates).map((p) => p.code));
    assert(plates.join() === "P6x6", `o vão fechado vira a P6x6 do kit (veio ${plates.join()})`);

    // RC na base de uma mola inclinada a 60° da chapa: clique na GC e depois na mola
    const t = Math.PI / 3;
    const tip = [6 + 6 * Math.cos(t), 6 * Math.sin(t), 6].map((v) => Math.round(v * 1e4) / 1e4);
    await load(page, mola("Inclinada", [{ id: "g", kind: "support", pos: [6, 0, 6] }, { id: "a", kind: "sphere", pos: tip }], [{ id: "m", code: "B6", a: "g", b: "a" }]), { adjustable: true, camera: "front" });
    await page.evaluate(() => window.__simolador.store.getState().arm("RCX"));
    await clickAt(page, [6, 0, 6]); // a GC
    // na mola, do lado de baixo (agudo, para onde ela tomba): cursor um pouco à direita do meio
    await clickAt(page, [6 + 3 * Math.cos(t) + 0.15, 3 * Math.sin(t) - 0.1, 6], { wait: 500 });
    const rc = await page.evaluate(() => Object.values(window.__simolador.store.getState().history.present.connectors).map((c) => `${c.code}${c.base ? " base" : ""}`));
    assert(rc.join() === "RC60 base", `RC60 na base (veio ${rc.join()})`);
    await page.screenshot({ path: `${OUT}/rc-base.png` });
    assert(!errors.length, `erros na página: ${errors.join(" | ")}`);
  } finally {
    await browser.close();
  }
}
