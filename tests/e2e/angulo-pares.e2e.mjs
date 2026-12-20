// E20 (2.0.0-beta.18): duas peças selecionadas → o ângulo entre elas no painel, pela rigidez das ligações.
// Pórtico de esferas: pilar + viga a 80° (o pórtico balança); GC + pilar a 75° com a chapa; com RC90, não muda.
import { readFileSync } from "node:fs";
import { assert, load, openApp, OUT } from "./lib.mjs";

const f = JSON.parse(readFileSync("examples/portico-simples.mola", "utf8"));

export default async function () {
  const { browser, page, errors } = await openApp();
  try {
    await load(page, f, { camera: "front" });
    const ids = await page.evaluate(() => {
      const m = window.__simolador.store.getState().history.present;
      const P = (id) => m.nodes[id].pos;
      const ms = Object.values(m.members);
      const pilar = ms.find((x) => P(x.a)[0] === 3 && P(x.b)[0] === 3 && P(x.a)[1] !== P(x.b)[1]);
      const viga = ms.find((x) => P(x.a)[1] === 6 && P(x.b)[1] === 6);
      const gc = Object.values(m.nodes).find((n) => n.kind === "support" && n.pos[0] === 3);
      return { pilar: pilar.id, viga: viga.id, gc: gc.id };
    });
    const pick = (a, b) => page.evaluate(([a, b]) => { const s = window.__simolador.store.getState(); s.setMulti([a, b]); s.setPropsOpen(true); }, [a, b]);
    const angleOf = () => page.evaluate(({ pilar, viga }) => {
      const m = window.__simolador.store.getState().history.present;
      const P = (id) => m.nodes[id].pos;
      const A = m.members[pilar], B = m.members[viga];
      const c = [A.a, A.b].find((n) => n === B.a || n === B.b);
      const u = P(A.a === c ? A.b : A.a).map((v, i) => v - P(c)[i]), v = P(B.a === c ? B.b : B.a).map((x, i) => x - P(c)[i]);
      const d = u.reduce((s, x, i) => s + x * v[i], 0) / Math.hypot(...u) / Math.hypot(...v);
      return (Math.acos(d) * 180) / Math.PI;
    }, ids);

    // pilar + viga: 80°
    await pick({ kind: "member", id: ids.pilar }, { kind: "member", id: ids.viga });
    await page.waitForTimeout(300);
    const field = page.locator(".props .num-field input").first();
    assert(await page.locator(".props", { hasText: "Entre as duas molas" }).count() === 1, "o painel mostra o ângulo entre as molas");
    await field.fill("80");
    await field.press("Enter");
    await page.waitForTimeout(400);
    const a1 = await angleOf();
    assert(Math.abs(a1 - 80) < 0.2, `pilar e viga a 80° (veio ${a1})`);
    await page.screenshot({ path: `${OUT}/angulo-pares.png` });

    // GC + pilar: inclinação com a chapa
    await page.evaluate(() => window.__simolador.store.getState().undo());
    await pick({ kind: "node", id: ids.gc }, { kind: "member", id: ids.pilar });
    await page.waitForTimeout(300);
    assert(await page.locator(".props", { hasText: "Entre a GC e a mola" }).count() === 1, "o painel mostra a inclinação da mola");
    await field.fill("75");
    await field.press("Enter");
    await page.waitForTimeout(400);
    const tilt = await page.evaluate(({ pilar }) => {
      const m = window.__simolador.store.getState().history.present;
      const A = m.members[pilar];
      const a = m.nodes[A.a].pos, b = m.nodes[A.b].pos;
      return (Math.asin(Math.abs(b[1] - a[1]) / Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])) * 180) / Math.PI;
    }, ids);
    assert(Math.abs(tilt - 75) < 0.2, `pilar a 75° da chapa (veio ${tilt})`);
    assert(!errors.length, `erros na página: ${errors.join(" | ")}`);
  } finally {
    await browser.close();
  }
}
