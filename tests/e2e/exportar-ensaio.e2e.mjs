// Exportar o ensaio (3.1.1, M17), painel da mesa sem descrição (M7) e ângulo da vibração (M8): a vibração a 30° e uma
// força até romper saem em vídeo (MP4) e em PDF; o ensaio na tela não muda.
import { readFileSync } from "node:fs";
import { assert, mola, openApp, OUT } from "./lib.mjs";

const P = [[3, 3], [9, 3], [9, 9], [3, 9]];
const caixa = mola(
  "Caixa",
  [...P.map(([x, z], i) => ({ id: `g${i}`, kind: "support", pos: [x, 0, z] })), ...P.map(([x, z], i) => ({ id: `t${i}`, kind: "sphere", pos: [x, 6, z] }))],
  [...P.map((_, i) => ({ id: `p${i}`, code: "B6", a: `g${i}`, b: `t${i}` })), ...P.map((_, i) => ({ id: `v${i}`, code: "B6", a: `t${i}`, b: `t${(i + 1) % 4}` }))],
  {
    plates: [{ id: "q", code: "P6x6", corners: ["t0", "t1", "t2", "t3"] }],
    connectors: P.flatMap((_, i) => [
      { id: `rx${i}`, code: "RC90", node: `g${i}`, dirs: [[0, 1, 0], [1, 0, 0]], base: true },
      { id: `rz${i}`, code: "RC90", node: `g${i}`, dirs: [[0, 1, 0], [0, 0, 1]], base: true },
    ]),
  },
);

export default async function () {
  const { browser, page, errors } = await openApp();
  const tool = (name) => page.locator(".simv-tools").getByRole("button", { name }).click();
  const box = page.getByRole("dialog", { name: "Exportar ensaio" });
  const exportAll = async (tag) => {
    const files = [];
    const got = (d) => files.push(d);
    page.on("download", got);
    await box.getByRole("button", { name: "Exportar" }).click();
    await box.getByText(/^Pronto/).waitFor({ timeout: 240000 });
    await page.waitForTimeout(500);
    page.off("download", got);
    const out = {};
    for (const d of files) {
      const ext = d.suggestedFilename().split(".").pop();
      await d.saveAs(`${OUT}/ensaio-${tag}.${ext}`);
      out[ext] = readFileSync(`${OUT}/ensaio-${tag}.${ext}`);
    }
    assert(out.mp4?.subarray(4, 8).toString() === "ftyp" && out.mp4.length > 20000, `${tag}: vídeo MP4 (${out.mp4?.length})`);
    assert(out.pdf?.subarray(0, 4).toString() === "%PDF", `${tag}: resumo em PDF`);
  };
  try {
    await page.evaluate((f) => window.__simolador.store.getState().load(f), caixa);
    await page.waitForTimeout(400);
    await page.getByRole("button", { name: /^Simolar/ }).click();
    await page.locator(".sim-env").waitFor({ timeout: 5000 });
    await page.waitForTimeout(500);
    await tool(/^Mesa/);
    const card = await page.locator(".simv-card").innerText();
    assert(!/bate no meio|menores/.test(card), `mesa sem a descrição (${card})`);

    await tool(/Vibração/);
    await page.getByRole("button", { name: "Y", exact: true }).click();
    assert((await page.evaluate(() => window.__simolador.sim.store.getState().setup.shake.angle)) === 90, "Y = 90°");
    const angle = page.locator(".simv-card input.simv-box").first();
    await angle.fill("30");
    await angle.press("Enter");
    assert((await page.evaluate(() => window.__simolador.sim.store.getState().setup.shake.angle)) === 30, "ângulo de 30°");
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${OUT}/vibracao-angulo.png` });
    await page.getByRole("button", { name: "Exportar ensaio" }).click();
    await box.waitFor({ timeout: 5000 });
    await box.getByLabel("Resolução").selectOption("720");
    await box.getByLabel("Duração do ensaio").selectOption("3");
    await box.getByLabel("Vista da esquerda").selectOption("iso");
    await box.getByLabel("Escala de cores").selectOption("fixa");
    await box.getByLabel("Tração no vídeo (g)").fill("2");
    await page.screenshot({ path: `${OUT}/exportar-janela.png` });
    await exportAll("vibracao");
    // Espaço não liga a mesa por trás da janela; Esc fecha só a janela
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    assert(!(await box.isVisible()) && (await page.locator(".sim-env").isVisible()), "Esc fecha a janela, e não o ensaio");
    assert((await page.evaluate(() => window.__simolador.sim.store.getState().tool)) === "vibracao", "o ensaio continua aberto");

    await tool(/^Força$/);
    await page.evaluate(() => window.__simolador.sim.store.getState().addLoad({ kind: "no", node: "t2", dir: "+X", g: 300 }));
    await page.locator(".simv-broke").waitFor({ timeout: 8000 });
    await page.getByRole("button", { name: "Exportar ensaio" }).click();
    await box.getByLabel("Resolução").selectOption("720");
    await box.getByLabel("Escala de cores").selectOption("sinal"); // duas cores (3.2.1)
    await exportAll("forca");
    assert(!errors.length, `erros na página: ${errors.join(" | ")}`);
  } finally {
    await browser.close();
  }
}
