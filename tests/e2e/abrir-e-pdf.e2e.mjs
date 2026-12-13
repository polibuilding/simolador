// Abre o exemplo da Estrutura 01, abre as pranchas e baixa o PDF (biblioteca de PDF atualizada em 2.0.0-beta.7).
import { readFileSync } from "node:fs";
import { assert, load, openApp, OUT } from "./lib.mjs";

export default async function () {
  const { browser, page, errors } = await openApp();
  try {
    await load(page, JSON.parse(readFileSync("examples/estrutura-01-desafio-2022.mola", "utf8")));
    const n = await page.evaluate(() => Object.keys(window.__simolador.store.getState().history.present.nodes).length);
    assert(n === 20, `a Estrutura 01 tem 20 nós (veio ${n})`);
    await page.evaluate(() => window.__simolador.store.getState().setSheetsOpen(true));
    await page.waitForSelector(".sheet-paper svg", { timeout: 30000 });
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 60000 }),
      page.getByRole("button", { name: /PDF/ }).first().click(),
    ]);
    const path = `${OUT}/estrutura-01.pdf`;
    await download.saveAs(path);
    const pdf = readFileSync(path);
    assert(pdf.subarray(0, 5).toString() === "%PDF-", "o arquivo baixado não é um PDF");
    assert(pdf.length > 20000, `PDF pequeno demais (${pdf.length} bytes)`);
    const pages = (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;
    assert(pages >= 4, `o PDF tem ${pages} páginas (esperava 4 ou mais)`);
    assert(!errors.length, `erros na página: ${errors.join(" | ")}`);
  } finally {
    await browser.close();
  }
}
