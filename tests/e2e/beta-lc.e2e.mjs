// Cópia própria da BETA: editada na oficial (que não conhece as LC), a estrutura volta com as ligações super leves.
import { assert, BASE, load, mola, openApp } from "./lib.mjs";

export default async function () {
  if (!process.env.E2E_URL?.includes("/beta/") && process.env.E2E_CANAL !== "beta") return; // só faz sentido no build da BETA
  const { browser, page, errors } = await openApp();
  try {
    await load(page, mola("LC", [{ id: "g1", kind: "support", pos: [3, 0, 3] }, { id: "a", kind: "sphere", pos: [3, 6, 3], ball: "LC" }], [{ id: "m1", code: "B6", a: "g1", b: "a" }]));
    // a oficial gravou por cima, sem o campo ball (e com outro texto)
    await page.evaluate(() => {
      const f = JSON.parse(localStorage.getItem("simolador:autosave"));
      for (const n of f.nodes) delete n.ball;
      f.name = "editada na oficial";
      localStorage.setItem("simolador:autosave", JSON.stringify(f, null, 2));
    });
    await page.goto(BASE);
    await page.waitForFunction(() => window.__simolador);
    const r = await page.evaluate(() => {
      const s = window.__simolador.store.getState();
      return { ball: s.history.present.nodes.a?.ball, hint: s.hint, name: s.name };
    });
    assert(r.ball === "LC", `a LC devia voltar (veio ${r.ball})`);
    assert(r.name === "editada na oficial", "o resto da estrutura é o da oficial");
    assert(/peça da 2\.x voltou/.test(r.hint ?? ""), `o rodapé devia avisar (veio "${r.hint}")`);
    assert(!errors.length, `erros na página: ${errors.join(" | ")}`);
  } finally {
    await browser.close();
  }
}
