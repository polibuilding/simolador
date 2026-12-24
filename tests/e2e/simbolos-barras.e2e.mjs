// Vista Barras do Simolar (M19): apoio fixo, engaste, rótula, nó rígido, viga contínua e apoio móvel (a GC que escorrega).
import { OUT, assert, load, mola, openApp } from "./lib.mjs";

const Z = 6;
const N = (id, x, y, kind = "sphere", z = Z) => ({ id, kind, pos: [x, y, z] });
const RC = (id, node, a, b, base) => ({ id, code: "RC90", node, dirs: [a, b], ...(base ? { base: true } : {}) });
// três pilares: o da esquerda engastado, com nó rígido; viga contínua (CC) sobre o do meio, articulado; o da direita rotulado
const plana = mola(
  "Símbolos",
  [N("g1", 3, 0, "support"), N("g2", 9, 0, "support"), N("g3", 15, 0, "support"), N("a", 3, 6), N("b", 9, 6), N("c", 15, 6)],
  [["g1", "a"], ["g2", "b"], ["g3", "c"], ["a", "b"], ["b", "c"]].map(([a, b], i) => ({ id: `m${i}`, code: "B6", a, b })),
  { flat: Z, connectors: [RC("r1", "g1", [0, 1, 0], [1, 0, 0], true), RC("r2", "a", [0, -1, 0], [1, 0, 0]), { id: "k", code: "CC", node: "b", dirs: [[1, 0, 0]], side: [0, 1, 0] }] },
);
const P = [[3, 3], [9, 3], [9, 9], [3, 9]];
const caixa = mola(
  "Caixa",
  [...P.map(([x, z], i) => N(`g${i}`, x, 0, "support", z)), ...P.map(([x, z], i) => N(`t${i}`, x, 6, "sphere", z))],
  [...P.map((_, i) => ({ id: `p${i}`, code: "B6", a: `g${i}`, b: `t${i}` })), ...P.map((_, i) => ({ id: `v${i}`, code: "B6", a: `t${i}`, b: `t${(i + 1) % 4}` }))],
  { connectors: P.flatMap((_, i) => [RC(`x${i}`, `g${i}`, [0, 1, 0], [1, 0, 0], true), ...(i < 2 ? [RC(`z${i}`, `g${i}`, [0, 1, 0], [0, 0, 1], true)] : [])]) },
);

export default async function run() {
  const { browser, page, errors } = await openApp();
  const legend = () => page.locator(".simv-symbols").innerText();
  const open = async (file, sphere, g) => {
    await load(page, file);
    await page.getByRole("button", { name: /^Simolar/ }).first().click();
    await page.locator(".sim-env").waitFor({ timeout: 5000 });
    await page.locator(".simv-seg").getByRole("button", { name: "Barras" }).click();
    await page.locator(".simv-tools").getByRole("button", { name: /^Força$/ }).click();
    await page.evaluate(([node, g]) => { const s = window.__simolador.sim.store; s.setState((x) => ({ setup: { ...x.setup, loads: [] } })); s.getState().addLoad({ kind: "no", node, dir: "+X", g }); }, [sphere, g]);
    await page.locator(".simv-results").getByText(/Maior deslocamento|Mais carregada/).first().waitFor({ timeout: 10000 });
    await page.waitForTimeout(700);
  };
  try {
    await open(plana, "a", 8);
    let t = await legend();
    assert(/apoio fixo/.test(t) && /engaste/.test(t) && /rótula/.test(t) && !/móvel/.test(t), `legenda: ${t}`);
    await page.screenshot({ path: `${OUT}/simbolos-2d.png` });
    // força grande de lado: a GC engastada escorrega e vira apoio móvel
    await page.evaluate(() => { const s = window.__simolador.sim.store.getState(); s.updateLoad(s.setup.loads[0].id, { g: 400 }); });
    await page.waitForTimeout(900);
    t = await legend();
    assert(/apoio móvel/.test(t), `a GC que escorrega vira apoio móvel: ${t}`);
    await page.screenshot({ path: `${OUT}/simbolos-movel.png` });
    await page.getByRole("button", { name: /Montagem/ }).click();
    await page.waitForTimeout(300);
    await open(caixa, "t0", 8);
    await page.screenshot({ path: `${OUT}/simbolos-3d.png` });
    assert(!errors.length, errors.join("\n"));
  } finally {
    await browser.close();
  }
}
