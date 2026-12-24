// Modo 2D (3.2.0, T5–T8): estaticidade, ensaios do Simolar e pranchas com a estrutura só no plano da frente.
import { OUT, assert, load, mola, openApp } from "./lib.mjs";

const Z = 6;
// pórtico biengastado de dois andares, com CC nos pilares e nas vigas
const N = (id, x, y, kind = "sphere") => ({ id, kind, pos: [x, y, Z] });
const rc = (id, node, a, b, base) => ({ id, code: "RC90", node, dirs: [a, b], ...(base ? { base: true } : {}) });
const file = mola(
  "Pórtico 2D",
  [N("g1", 3, 0, "support"), N("g2", 9, 0, "support"), N("g3", 15, 0, "support"), N("a1", 3, 6), N("a2", 9, 6), N("a3", 15, 6), N("b1", 3, 12), N("b2", 9, 12)],
  [["g1", "a1"], ["g2", "a2"], ["g3", "a3"], ["a1", "a2"], ["a2", "a3"], ["a1", "b1"], ["a2", "b2"], ["b1", "b2"]].map(([a, b], i) => ({ id: `m${i}`, code: "B6", a, b })),
  {
    flat: Z,
    connectors: [
      rc("r1", "g1", [0, 1, 0], [1, 0, 0], true), rc("r2", "g2", [0, 1, 0], [1, 0, 0], true), rc("r3", "g3", [0, 1, 0], [-1, 0, 0], true),
      rc("r4", "a1", [0, -1, 0], [1, 0, 0]), rc("r5", "a3", [0, -1, 0], [-1, 0, 0]), rc("r6", "b1", [0, -1, 0], [1, 0, 0]), rc("r7", "b2", [0, -1, 0], [-1, 0, 0]),
      rc("r8", "a2", [0, -1, 0], [1, 0, 0]), rc("r9", "a2", [0, 1, 0], [-1, 0, 0]), rc("r10", "a1", [0, 1, 0], [1, 0, 0]),
    ],
  },
);

export default async function run() {
  const { browser, page, errors } = await openApp();
  const sim = (fn, a) => page.evaluate(fn, a);
  try {
    await load(page, file);
    // estaticidade na montagem
    await page.getByRole("button", { name: "Estaticidade" }).first().click();
    await page.waitForTimeout(1200);
    const txt = await page.locator(".simolar-pop, .simolar, [aria-label='Estaticidade']").first().innerText().catch(() => page.locator("body").innerText());
    assert(/hiperest/i.test(txt), `estaticidade no plano: ${txt.slice(0, 200)}`);
    await page.screenshot({ path: `${OUT}/2d-estaticidade.png` });
    await page.keyboard.press("Escape");

    // Simolar: uma elevação só
    await page.getByRole("button", { name: "Simolar" }).first().click();
    await page.waitForFunction(() => window.__simolador.sim);
    await page.waitForTimeout(800);
    assert((await page.locator(".simv-canvas").count()) === 0 && (await page.locator(".simv-main canvas").count()) === 1, "uma vista só, de frente");
    const [p, q] = await sim(() => [window.__simolador.sim.project([3, 6, 6]), window.__simolador.sim.project([3, 6, 0])]);
    assert(Math.hypot(p.x - q.x, p.y - q.y) < 0.5, "de frente e paralela");
    // força: clique na esfera; só direções do plano
    await page.getByRole("button", { name: "Força", exact: true }).click();
    const b2 = await sim(() => window.__simolador.sim.project([9, 12, 6]));
    await page.mouse.move(b2.x - 3, b2.y);
    await page.mouse.move(b2.x, b2.y, { steps: 3 });
    await page.mouse.click(b2.x, b2.y);
    await page.waitForTimeout(300);
    const dirs = await page.locator(".simv-dirs button").allInnerTexts();
    assert(dirs.length === 4 && !dirs.some((d) => /Y/.test(d)), `direções no plano: ${dirs}`);
    await page.getByRole("button", { name: "+X", exact: true }).click();
    await page.waitForFunction(() => window.__simolador.sim.store.getState().res?.maxDisp > 0, null, { timeout: 20000 });
    await page.waitForTimeout(500);
    let r = await sim(() => window.__simolador.sim.store.getState().res);
    assert(r.maxDisp > 0.1 && !r.failures.length && r.lambda > 1, `deforma e fica de pé: ${JSON.stringify({ d: r.maxDisp, l: r.lambda, f: r.failures })}`);
    await page.screenshot({ path: `${OUT}/2d-forca.png` });
    // vento: só dos dois lados
    await page.getByRole("button", { name: "Vento", exact: true }).click();
    await page.getByRole("button", { name: "Direita", exact: true }).click();
    await page.waitForTimeout(700);
    assert((await sim(() => window.__simolador.sim.store.getState().setup.wind.azimuth)) === 180, "vento da direita");
    await page.screenshot({ path: `${OUT}/2d-vento.png` });
    // mesa: a bola bate da esquerda ou da direita
    await page.getByRole("button", { name: "Mesa", exact: true }).click();
    await page.getByRole("button", { name: "Esquerda", exact: true }).click();
    await sim(() => window.__simolador.sim.store.setState({ speed: 1 }));
    await page.keyboard.press(" ");
    await page.waitForFunction(() => window.__simolador.sim.store.getState().t > 1.1, null, { timeout: 60000 });
    await page.screenshot({ path: `${OUT}/2d-mesa.png` });
    r = await sim(() => window.__simolador.sim.store.getState());
    assert(r.dynInfo?.v0 > 0 && r.noStand === null, "a mesa anda com a batida");
    await sim(() => window.__simolador.sim.store.getState().play(false));
    // vibração: sem direção nem ângulo
    await page.getByRole("button", { name: "Vibração", exact: true }).click();
    await page.waitForTimeout(300);
    assert((await page.getByLabel("Ângulo da vibração (graus, de X para Y)").count()) === 0, "a vibração vai e volta no plano");

    // exportar: uma vista só
    await page.getByRole("button", { name: "Força", exact: true }).click();
    await page.waitForTimeout(600);
    await page.getByRole("button", { name: "Exportar ensaio" }).click();
    await page.waitForTimeout(800);
    assert((await page.getByLabel("Vista da esquerda").count()) === 0 && (await page.locator(".simx-stage canvas").count()) === 1, "exporta a elevação");
    await page.locator(".simx input[type=checkbox]").first().uncheck().catch(() => undefined);
    const dl = page.waitForEvent("download", { timeout: 90000 });
    await page.getByRole("button", { name: "Exportar", exact: true }).click();
    await (await dl).saveAs(`${OUT}/2d-ensaio.pdf`);
    await page.getByRole("button", { name: "Fechar" }).click();
    await page.getByRole("button", { name: "Montagem" }).click();

    // pranchas: capa com a elevação e uma prancha de desenho
    await page.getByRole("button", { name: "Pranchas" }).first().click();
    await page.waitForSelector(".sheet-paper svg");
    await page.waitForTimeout(1200);
    assert((await page.locator(".sheet").count()) === 2, "capa e uma prancha");
    const text = await page.locator(".sheets-list").innerText();
    void text;
    const svg = await page.evaluate(() => [...document.querySelectorAll(".sheet-paper svg")].map((s) => s.textContent).join("|"));
    assert(/ELEVAÇÃO/.test(svg) && !/ISOMÉTRICA/.test(svg) && !/PLANTA/.test(svg), "nada de isométrica nem de planta");
    assert((await page.locator(".sheet-tools .st-btn").count()) === 1, "só a elevação para inserir");
    for (const i of [0, 1]) await page.locator(".sheet-paper").nth(i).screenshot({ path: `${OUT}/2d-prancha-${i + 1}.png` });
    assert(!errors.length, errors.join("\n"));
  } finally {
    await browser.close();
  }
}
