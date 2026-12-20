// 2.0.0-beta.17/18: Estoque limpo (Reguláveis e Super leves como os kits, sem textos a mais), peças criadas que ficam
// na paleta (lixeira flutuante, bloqueio X5 com bolinhas pretas), arquivo .kit (salvar e abrir) e grupo "Outros".
import { readFileSync, writeFileSync } from "node:fs";
import { assert, clickAt, hover, load, mola, openApp, OUT } from "./lib.mjs";

const st = (page, fn, arg) => page.evaluate(fn, arg);
const R = 6 / (2 * Math.sin(Math.PI / 5));
const pent = Array.from({ length: 5 }, (_, i) => {
  const t = Math.PI / 2 + (2 * Math.PI * i) / 5;
  return { id: `a${i}`, kind: "sphere", pos: [5 + R * Math.cos(t), 8 + R * Math.sin(t), 3].map((v) => Math.round(v * 1e4) / 1e4) };
});
const ring = Array.from({ length: 5 }, (_, i) => ({ id: `m${i}`, code: "B6", a: `a${i}`, b: `a${(i + 1) % 5}` }));

export default async function () {
  const { browser, page, errors } = await openApp();
  try {
    await page.evaluate(() => localStorage.removeItem("simolador:catalogo"));
    const file = mola("Pentágono", pent, ring);
    file.inventory = { kits: { 1: 3, 2: 2 }, unlimited: false };
    await load(page, file, { adjustable: true, camera: "front" });

    // --- Estoque: os três kits e mais duas linhas iguais, sem "Trocar esferas" nem "Kits extras"
    await page.locator(".stock > button").click();
    await page.waitForTimeout(200);
    const rows = await page.locator(".stock-pop .stock-row").allInnerTexts();
    const names = rows.map((t) => t.split("\n")[0].trim());
    assert(JSON.stringify(names.slice(-2)) === JSON.stringify(["Reguláveis", "Super leves"]), `linhas do Estoque: ${names.join(" | ")}`);
    assert(await page.locator(".stock-pop .stepper").count() === rows.length, "todas as linhas com − n +");
    const pop = await page.locator(".stock-pop").innerText();
    assert(!/Trocar esferas|Kits extras|sem limite ·|pct/.test(pop), `sem textos a mais: ${pop}`);
    assert(await page.locator(".stock-pop .stock-unlimited input").count() === 1, "a caixa Sem limite de peças continua");
    await page.screenshot({ path: `${OUT}/estoque.png`, clip: await page.locator(".stock-pop").boundingBox().then((b) => ({ x: b.x - 10, y: b.y - 10, width: b.width + 20, height: b.height + 20 })) });
    // Super leves = 0: a troca por LC é recusada, pelo Estoque
    const lcRow = page.locator(".stock-pop .stock-row", { hasText: "Super leves" });
    while ((await lcRow.locator("output").innerText()) !== "0") await lcRow.locator("button").first().click();
    await page.keyboard.press("Escape");
    await st(page, () => window.__simolador.store.getState().toggleBall("a0"));
    const h0 = await st(page, () => window.__simolador.store.getState().hint);
    assert(/Super leves no Estoque/.test(h0), `sem pacote, não troca: ${h0}`);
    await st(page, () => { const s = window.__simolador.store.getState(); s.setInventory({ ...s.inventory, kits: { ...s.inventory.kits, LC: 1 } }); s.toggleBall("a0"); });
    assert(await st(page, () => window.__simolador.store.getState().history.present.nodes.a0.ball) === "LC", "com 1 pacote, troca");

    // --- placa criada: entra sozinha no catálogo (paleta e .kit)
    await st(page, () => window.__simolador.store.getState().arm("PX"));
    await hover(page, [5, 8, 3]);
    await clickAt(page, [5, 8, 3], { wait: 500 });
    assert(JSON.stringify(await st(page, () => window.__simolador.store.getState().savedPieces)) === '["P5"]', "P5 no catálogo sozinha");
    assert(/"P5"/.test(await st(page, () => localStorage.getItem("simolador:catalogo"))), "catálogo gravado no navegador");
    await st(page, () => window.__simolador.store.getState().arm("P5"));
    const trash = page.locator('.piece-acts button[data-act="delete"]');
    await trash.waitFor({ timeout: 3000 });
    assert(await page.locator('.piece-acts button[data-act="save"]').count() === 0, "não há mais botão de guardar");
    await page.screenshot({ path: `${OUT}/catalogo-acoes.png`, clip: { x: 0, y: 380, width: 420, height: 400 } });

    // --- lixeira com a P5 na montagem: não apaga, marca onde está (X5)
    await trash.click();
    const dots = await st(page, () => window.__simolador.store.getState().pieceDots);
    assert(dots?.length === 1 && (await st(page, () => window.__simolador.store.getState().savedPieces)).length === 1, "na montagem: não apaga e marca com bolinha preta");
    await page.screenshot({ path: `${OUT}/catalogo-x5.png` });

    // --- a placa sai da montagem: a P5 continua na paleta
    await st(page, () => { const s = window.__simolador.store.getState(); const m = s.history.present; s.applyModel({ ...m, plates: {} }, "sem placa"); });
    await page.waitForTimeout(200);
    const row = page.locator('.palette .piece[data-code="P5"]');
    assert(await row.count() === 1, "sem nenhuma P5 na montagem, ela continua na paleta");

    // --- .kit: salvar (baixa) e abrir noutro navegador (catálogo vazio)
    await page.evaluate(() => { delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
    const [dl] = await Promise.all([page.waitForEvent("download"), page.locator('button[aria-label="Salvar .kit"]').click()]);
    const kitPath = `${OUT}/${dl.suggestedFilename()}`;
    await dl.saveAs(kitPath);
    const kit = JSON.parse(readFileSync(kitPath, "utf8"));
    assert(kit.format === "simolador-kit" && kit.pieces.length === 1 && kit.pieces[0].code === "P5", "o .kit leva a P5");

    // agora a lixeira apaga (com confirmação)
    await st(page, () => window.__simolador.store.getState().arm("P5"));
    page.once("dialog", (d) => d.accept());
    await trash.click();
    await page.waitForTimeout(200);
    assert((await st(page, () => window.__simolador.store.getState().savedPieces)).length === 0, "apagada do catálogo");
    assert(await page.locator('.palette .piece[data-code="P5"]').count() === 0, "e sai da paleta");

    // abrir o .kit traz a P5 de volta para o catálogo e a paleta
    const kitFile = `${OUT}/teste.kit`;
    writeFileSync(kitFile, JSON.stringify(kit));
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.locator('button[aria-label="Abrir .kit"]').click()]);
    await chooser.setFiles(kitFile);
    await page.waitForFunction(() => window.__simolador.store.getState().savedPieces.includes("P5"), null, { timeout: 5000 });
    await page.locator('.palette .piece[data-code="P5"]').waitFor({ timeout: 3000 });
    const hint = await st(page, () => window.__simolador.store.getState().hint);
    assert(/teste\.kit: 1 peça criada na paleta/.test(hint), `rodapé ao abrir: ${hint}`);

    // --- grupo "Outros" (era "Cabos") e bolinhas dos kits só com limite
    assert(await page.locator(".palette .kit-dots").count() > 0, "com limite, as bolinhas dos kits aparecem");
    await st(page, () => { const s = window.__simolador.store.getState(); s.setInventory({ ...s.inventory, unlimited: true }); });
    await page.waitForTimeout(200);
    assert(await page.locator(".palette .kit-dots").count() === 0, "sem limite, as bolinhas dos kits somem");
    const pal = await page.locator(".palette").innerText();
    assert(/OUTROS|Outros/.test(pal) && !/CABOS|Cabos/.test(pal), "o grupo do cabo e do enrijecedor se chama Outros");
    assert(!errors.length, `erros na página: ${errors.join(" | ")}`);
  } finally {
    await browser.close();
  }
}
