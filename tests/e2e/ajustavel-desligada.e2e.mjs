// X11 (3.2.0): com a chave Ajustável desligada, as barras criadas não dão pontos de encaixe nem vão para a mão, mas
// continuam na lista (a montagem as usa); ligando de novo, tudo volta.
import { arm, assert, load, mola, openApp, OUT } from "./lib.mjs";

const file = mola(
  "Criadas",
  [{ id: "n1", kind: "support", pos: [3, 0, 6] }, { id: "n2", kind: "support", pos: [6.5, 0, 6] }, { id: "n3", kind: "sphere", pos: [3, 3.5, 6] }, { id: "n4", kind: "sphere", pos: [6.5, 3.5, 6] }],
  [["n1", "n3"], ["n2", "n4"], ["n3", "n4"]].map(([a, b], i) => ({ id: `m${i}`, code: "B3.5", a, b })),
  { pieces: [{ code: "B3.5", type: "bar", name: "Barra B3.5", spanM: [3.5], parent: "BX", origin: "user", geometry: { lengthMm: 38 } }] },
);

export default async function run() {
  const { browser, page, errors } = await openApp();
  const st = (fn, a) => page.evaluate(fn, a);
  const dots = () => st(() => window.__simolador.snaps());
  try {
    await load(page, file);
    assert(await st(() => window.__simolador.store.getState().adjustable), "arquivo com peça criada liga a chave");
    await arm(page, "GC");
    const on = await dots();
    assert(on.some((t) => /B3\.5/.test(t)), `ligada: há pontos da barra criada (${on.length})`);
    await st(() => window.__simolador.store.getState().setAdjustable(false));
    const off = await dots();
    assert(off.length > 0 && !off.some((t) => /B3\.5/.test(t)), `desligada: só os do kit (${off.filter((t) => /B3\.5/.test(t))})`);
    await page.keyboard.press("Escape");
    // a peça continua na lista, apagada; clicar nela só avisa
    const row = page.locator('[data-code="B3.5"]');
    assert((await row.count()) === 1 && /off-2x/.test(await row.getAttribute("class")), "a peça criada continua na lista");
    await row.click();
    const s = await st(() => ({ tool: window.__simolador.store.getState().tool.kind, hint: window.__simolador.store.getState().hint }));
    assert(s.tool === "select" && /ligue a chave Ajustável/.test(s.hint), `não vai para a mão: ${JSON.stringify(s)}`);
    await page.screenshot({ path: `${OUT}/ajustavel-desligada.png` });
    // desligar com a peça na mão solta a peça
    await st(() => { const x = window.__simolador.store.getState(); x.setAdjustable(true); x.arm("B3.5"); });
    assert((await st(() => window.__simolador.store.getState().tool.kind)) === "place", "ligada, a peça vai para a mão");
    await st(() => window.__simolador.store.getState().setAdjustable(false));
    assert((await st(() => window.__simolador.store.getState().tool.kind)) === "select", "desligar solta a peça");
    assert(!errors.length, errors.join("\n"));
  } finally {
    await browser.close();
  }
}
