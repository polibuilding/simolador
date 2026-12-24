// Modo 2D (3.2.0, regras T1–T8): a chave, a câmera de frente, montar um pórtico só no plano e voltar ao 3D.
import { OUT, arm, assert, clickAt, hover, load, mola, openApp } from "./lib.mjs";

export default async function run() {
  const { browser, page, errors } = await openApp();
  const S = () => window.__simolador.store.getState();
  const model = () => page.evaluate(() => window.__simolador.store.getState().history.present);
  const hint = () => page.evaluate(() => window.__simolador.store.getState().hint);
  try {
    void S;
    // abre em 3D, com o cubo; a chave leva ao 2D
    assert((await model()).flat === undefined, "o programa abre em 3D");
    await page.click(".flat-btn");
    await page.waitForTimeout(500);
    assert((await model()).flat === 6, "chapa vazia: o plano é o meio da chapa");
    // de frente e paralela: pontos com o mesmo x e y e z diferente caem no mesmo lugar da tela
    const [a, b] = await page.evaluate(() => [window.__simolador.project([3, 6, 6]), window.__simolador.project([3, 6, 0])]);
    assert(Math.hypot(a.x - b.x, a.y - b.y) < 0.5, "a vista é exatamente de frente e paralela");

    // GC: o clique em qualquer altura cai na linha da chapa
    await arm(page, "GC");
    await clickAt(page, [3, 0, 6]);
    await clickAt(page, [9, 5, 6]);
    let m = await model();
    assert(Object.values(m.nodes).length === 2 && Object.values(m.nodes).every((n) => n.kind === "support" && n.pos[1] === 0 && n.pos[2] === 6), "duas GCs na linha do plano");
    assert(Object.values(m.nodes).some((n) => n.pos[0] === 9), "a GC segue o cursor só para os lados");
    // molas: dois pilares e a viga
    await arm(page, "B6");
    await clickAt(page, [3, 6, 6]);
    await clickAt(page, [9, 6, 6]);
    await hover(page, [6, 6, 6]);
    await clickAt(page, [3, 6, 6]); // liga as duas esferas
    await clickAt(page, [9, 6, 6]);
    m = await model();
    assert(Object.keys(m.members).length === 3, `pórtico com 3 molas (há ${Object.keys(m.members).length}): ${await hint()}`);
    // RC90 e diagonal
    await arm(page, "RC90");
    await clickAt(page, [3, 6, 6]);
    await arm(page, "D6x6");
    await clickAt(page, [3, 0, 6]);
    await clickAt(page, [9, 6, 6]);
    m = await model();
    assert(Object.keys(m.connectors).length === 1 && Object.keys(m.members).length === 4, "RC90 no canto e diagonal");
    assert(Object.values(m.nodes).every((n) => n.pos[2] === 6), "tudo no plano");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${OUT}/2d-montagem.png` });

    // pontos verdes e R: na mão, uma B4 sobre a viga
    await arm(page, "B4");
    await hover(page, [9.4, 6.5, 6]);
    const dirs = [];
    for (let i = 0; i < 6; i++) {
      dirs.push(await page.evaluate(() => { const g = window.__simolador.store.getState().ghost; return g?.kind === "cand" && g.cand.kind === "member" ? g.cand.toPos : null; }));
      await page.keyboard.press("r");
      await page.waitForTimeout(120);
    }
    assert(dirs.filter(Boolean).length > 0 && dirs.filter(Boolean).every((p) => Math.abs(p[2] - 6) < 1e-6), `R só passa por direções do plano: ${JSON.stringify(dirs)} ${await hint()}`);
    assert(new Set(dirs.filter(Boolean).map((p) => p.join())).size >= 2, "R muda a direção");
    // barra livre: na direção do cursor, no plano
    await page.keyboard.press("7");
    await hover(page, [9, 6, 6]);
    await hover(page, [11, 9.1, 6]);
    const free = await page.evaluate(() => window.__simolador.store.getState().ghost?.cand?.toPos);
    assert(free && Math.abs(free[2] - 6) < 1e-6 && free[0] > 9.5 && free[1] > 7, `barra livre no plano: ${free}`);
    await page.screenshot({ path: `${OUT}/2d-livre.png` });
    await page.keyboard.press("5");
    await page.keyboard.press("Escape");

    // girar com o botão direito não tira a vista da frente
    await page.mouse.move(700, 300);
    await page.mouse.down({ button: "right" });
    await page.mouse.move(820, 360, { steps: 5 });
    await page.mouse.up({ button: "right" });
    const [c, d] = await page.evaluate(() => [window.__simolador.project([3, 6, 6]), window.__simolador.project([3, 6, 0])]);
    assert(Math.hypot(c.x - d.x, c.y - d.y) < 0.5 && Math.hypot(c.x - a.x, c.y - a.y) > 20, `o botão direito arrasta a vista, sem girar: ${JSON.stringify([a, c, d])}`);
    await page.keyboard.press("f");

    // mover só o nó: solta a mola pendurada na circunferência do plano
    await load(page, mola("balanço", [{ id: "n1", kind: "support", pos: [9, 0, 6] }, { id: "n2", kind: "sphere", pos: [9, 6, 6] }], [{ id: "m3", code: "B6", a: "n1", b: "n2" }], { flat: 6 }));
    assert((await model()).flat === 6, "o arquivo salvo em 2D abre em 2D");
    await page.evaluate(() => { const s = window.__simolador.store.getState(); s.select({ kind: "node", id: "n2" }); s.startMoveBody(); });
    await page.waitForTimeout(300);
    await hover(page, [12, 5.2, 6]);
    await page.screenshot({ path: `${OUT}/2d-mover.png` });
    await clickAt(page, [12, 5.2, 6]);
    m = await model();
    assert(Math.abs(m.nodes.n2.pos[0] - 12) < 0.3 && m.nodes.n2.pos[2] === 6 && Math.abs(Math.hypot(m.nodes.n2.pos[0] - 9, m.nodes.n2.pos[1]) - 6) < 1e-3, `a esfera anda na circunferência: ${m.nodes.n2.pos}`);

    // GC perto da estrutura: o ponto onde uma mola nova alcança a esfera
    // copiar e colar, e girar 180°
    await page.keyboard.press("Escape");
    await page.evaluate(() => { const s = window.__simolador.store.getState(); s.selectAll(); s.copySelection(); s.startPaste(); });
    await clickAt(page, [4, 3, 6]);
    await page.keyboard.press("Escape");
    m = await model();
    assert(Object.keys(m.members).length === 2 && Object.values(m.nodes).every((n) => n.pos[2] === 6), `cópia no plano: ${await hint()}`);
    await page.evaluate(() => { const s = window.__simolador.store.getState(); s.select({ kind: "node", id: "n1" }); s.rotate(); });
    m = await model();
    assert(m.flat === 6 && m.nodes.n2.pos[2] === 6 && m.nodes.n2.pos[0] < m.nodes.n1.pos[0], `girar vira 180°: ${m.nodes.n2.pos}`);

    // desfazer volta também o modo; e a chave de volta ao 3D
    await page.click(".flat-btn");
    await page.waitForTimeout(400);
    assert((await model()).flat === undefined, "de volta ao 3D");
    await page.keyboard.press("Control+z");
    await page.waitForTimeout(400);
    assert((await model()).flat === 6, "Ctrl+Z volta ao 2D");
    await page.keyboard.press("Control+y");
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/2d-volta-3d.png` });

    // estrutura com profundidade: não passa, e nada muda
    await load(page, mola("3D", [{ id: "n1", kind: "support", pos: [3, 0, 3] }, { id: "n2", kind: "support", pos: [9, 0, 9] }]));
    const before = JSON.stringify(await model());
    await page.click(".flat-btn");
    assert(JSON.stringify(await model()) === before && /profundidade/.test(await hint()), "estrutura com profundidade fica como está, com o motivo");
    // recarregar a página abre em 3D, com a estrutura
    await load(page, mola("p", [{ id: "n1", kind: "support", pos: [3, 0, 6] }], [], { flat: 6 }));
    await page.waitForTimeout(300);
    await page.reload();
    await page.waitForFunction(() => window.__simolador);
    m = await model();
    assert(m.flat === undefined && Object.keys(m.nodes).length === 1, "ao abrir, sempre 3D");
    assert(!errors.length, errors.join("\n"));
  } finally {
    await browser.close();
  }
}
