// Ambiente de ensaios do Simolar (2.0.0-beta.27, regras M4–M9): tela própria com três vistas; força numa esfera,
// força na barra e sobrecarga pelo clique; vento; mesa da competição (bola, batida, fim); mesa vibratória mudando
// de frequência com o ensaio rodando; Esc em ordem (pausa, solta a carga, fecha o ensaio; não sai do Simolar).
import { assert, mola, openApp, OUT } from "./lib.mjs";

// mesa de 4 pilares B6 com placa no topo
const P = [[3, 3], [9, 3], [9, 9], [3, 9]];
const caixa = mola(
  "Caixa",
  [
    ...P.map(([x, z], i) => ({ id: `g${i}`, kind: "support", pos: [x, 0, z] })),
    ...P.map(([x, z], i) => ({ id: `t${i}`, kind: "sphere", pos: [x, 6, z] })),
  ],
  [
    ...P.map((_, i) => ({ id: `p${i}`, code: "B6", a: `g${i}`, b: `t${i}` })),
    ...P.map((_, i) => ({ id: `v${i}`, code: "B6", a: `t${i}`, b: `t${(i + 1) % 4}` })),
  ],
  {
    plates: [{ id: "q", code: "P6x6", corners: ["t0", "t1", "t2", "t3"] }],
    // RC90 na base, nos dois lados: os pilares engastam (a caixa fica de pé de lado)
    connectors: P.flatMap((_, i) => [
      { id: `rx${i}`, code: "RC90", node: `g${i}`, dirs: [[0, 1, 0], [1, 0, 0]], base: true },
      { id: `rz${i}`, code: "RC90", node: `g${i}`, dirs: [[0, 1, 0], [0, 0, 1]], base: true },
    ]),
  },
);

const nToG = (n) => n / 0.00980665;

export default async function () {
  const { browser, page, errors } = await openApp();
  const sim = (fn) => page.evaluate(fn);
  const loads = () => sim(() => window.__simolador.sim.store.getState().setup.loads);
  const tool = (name) => page.locator(".simv-tools").getByRole("button", { name }).click();
  const clickModel = async (p) => {
    const q = await page.evaluate((p) => window.__simolador.sim.project(p), p);
    await page.mouse.move(q.x - 4, q.y - 4);
    await page.mouse.move(q.x, q.y, { steps: 3 });
    await page.waitForTimeout(200);
    await page.mouse.click(q.x, q.y);
    await page.waitForTimeout(300);
  };
  try {
    await page.evaluate((f) => window.__simolador.store.getState().load(f), caixa);
    await page.waitForTimeout(400);
    await page.getByRole("button", { name: /Simolar/ }).click();
    await page.locator(".sim-env").waitFor({ timeout: 5000 });
    await page.waitForTimeout(800);
    assert((await page.locator(".sim-env canvas").count()) === 3, "três vistas: isométrica, planta e lateral");
    assert(/Peso próprio/.test(await page.locator(".simv-results").innerText()), "o peso próprio aparece nos resultados");

    // força numa esfera
    await tool(/^Força$/);
    await clickModel([9, 6, 9]);
    let L = await loads();
    assert(L.length === 1 && L[0].kind === "no" && L[0].node === "t2", `força na esfera de cima (${JSON.stringify(L)})`);
    await page.locator(".simv-dirs button", { hasText: "+X" }).click();
    const box = page.locator(".simv-card .simv-box").first();
    await box.fill("50");
    await box.press("Enter");
    await page.waitForTimeout(200);
    L = await loads();
    assert(L[0].dir === "+X" && L[0].g === 50, `direção e valor (${JSON.stringify(L[0])})`);
    assert(/50 g \(X 50/.test(await page.locator(".simv-results").innerText()), "a resultante mostra 50 g em X");
    // o cálculo: deformada e o mais carregado
    await page.locator(".simv-results").getByText("Maior deslocamento").waitFor({ timeout: 10000 });
    assert(await sim(() => !!window.__simolador.sim.store.getState().geom), "a cena mostra a estrutura calculada");
    // barra de cores (M18) no canto da isométrica: nivela pela maior força; a ponta muda por número, roda e Auto
    const axial = page.locator(".simv-axial");
    const lim = () => sim(() => window.__simolador.sim.store.getState().axialLim);
    const tens = page.getByLabel("Ponta da tração (g)");
    assert(/Compressão/.test(await axial.innerText()) && (await tens.inputValue()) === (await page.getByLabel("Ponta da compressão (g)").inputValue()), "as duas pontas niveladas pela maior força");
    const auto = Number(await tens.inputValue());
    await tens.fill("5");
    await tens.press("Enter");
    assert(Math.abs((await lim())[1] - 5 * 0.00980665) < 1e-9 && (await lim())[0] === null, "ponta da tração em 5 g; a da compressão segue automática");
    assert(/≥/.test(await axial.innerText()), "avisa que há força maior que a ponta");
    const bb = await page.locator(".simv-axial-bar").boundingBox();
    await page.mouse.move(bb.x + 20, bb.y + 3);
    await page.mouse.wheel(0, 100);
    await page.waitForTimeout(100);
    assert(nToG((await lim())[0]) < auto, "a roda na metade da compressão baixa a ponta dela");
    await page.screenshot({ path: `${OUT}/simolar-escala-cores.png` });
    await axial.getByRole("button", { name: "Auto" }).click();
    assert((await lim()).every((v) => v === null) && Number(await tens.inputValue()) === auto, "Auto volta à maior força");
    // duas cores (3.2.1): toda compressão vermelha, toda tração azul; as pontas somem e o botão fica no lugar
    const two = axial.getByRole("button", { name: "Só compressão ou tração" });
    const at0 = await two.boundingBox();
    const tb = await page.locator(".simv-axial-bar").boundingBox();
    assert(Math.abs(at0.x + at0.width / 2 - (tb.x + tb.width / 2)) < 12 && at0.y < tb.y, "o botão fica no meio, acima da barra");
    await two.click();
    await page.waitForTimeout(300);
    assert((await two.getAttribute("aria-pressed")) === "true" && !(await tens.isVisible()) && Math.abs((await two.boundingBox()).x - at0.x) < 1, "duas cores: sem as pontas, com o botão no lugar");
    assert((await sim(() => localStorage.getItem("simolador:simolar-duas-cores"))) === "1", "o modo fica lembrado");
    await page.screenshot({ path: `${OUT}/simolar-duas-cores.png` });
    await two.click();
    assert(await tens.isVisible() && Number(await tens.inputValue()) === auto, "de volta às cores pelo valor");
    // elevação: quadradinhos A B C D
    await page.locator(".simv-sides button", { hasText: "D" }).click();
    assert((await sim(() => window.__simolador.sim.store.getState().side)) === "D", "a elevação passa para o lado D");
    await page.screenshot({ path: `${OUT}/simolar-forca.png` });
    // até romper: acha a carga que rompe, põe o valor e diz o que solta
    await page.getByRole("button", { name: "Até romper" }).click();
    await page.locator(".simv-hint").getByText(/^Rompe com/).waitFor({ timeout: 20000 });
    const g = (await loads())[0].g;
    assert(g > 50, `rompe com mais que 50 g (${g})`);
    assert(await page.locator(".simv-broke").isVisible(), "os resultados mostram o rompimento");
    await page.screenshot({ path: `${OUT}/simolar-ate-romper.png` });
    const fb = page.locator(".simv-card .simv-box").first();
    await fb.fill("50");
    await fb.press("Enter");

    // força na barra: no meio da viga da frente (t0–t1, em z = 3)
    await tool(/Força na barra/);
    await clickModel([6, 6, 3]);
    L = await loads();
    const bar = L.find((l) => l.kind === "barra");
    assert(bar && bar.member === "v0" && Math.abs(bar.t - 0.5) <= 0.1, `força no meio da mola (${JSON.stringify(bar)})`);

    // carga distribuída na viga (3.2.3, M5): uniforme de saída; variável começa em zero (triângulo) e troca de ponta
    await tool(/Carga distribuída/);
    await clickModel([6, 6, 3]);
    const dist = async () => (await loads()).at(-1);
    let D = await dist();
    assert(D.kind === "linha" && D.member === "v0" && D.q0 === 5 && D.q1 === 5 && D.dir === "-Z", `distribuída na viga (${JSON.stringify(D)})`);
    await page.getByRole("button", { name: "Variável" }).click();
    D = await dist();
    assert(D.q0 === 0 && D.q1 === 5, `triângulo (${JSON.stringify(D)})`);
    const end = page.getByLabel("Valor final").last();
    await end.fill("8,5");
    await end.press("Enter");
    assert((await dist()).q1 === 8.5, "valor final digitado");
    assert(/total 38 g/.test(await page.locator(".simv-card").innerText()), "o painel mostra o total");
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/simolar-distribuida-mola.png` });
    await page.getByRole("button", { name: "Outra ponta" }).click();
    D = await dist();
    assert(D.q0 === 8.5 && D.q1 === 0, "o início troca de ponta");
    // até romper mantém a forma
    await page.getByRole("button", { name: "Até romper" }).click();
    await page.locator(".simv-hint").getByText(/^Rompe com .* g\/cm/).waitFor({ timeout: 40000 }).catch(async (e) => {
      throw new Error(`até romper da distribuída: o rodapé diz "${await page.locator(".simv-hint").innerText()}" (${JSON.stringify(await loads())}) ${e.message}`);
    });
    D = await dist();
    assert(D.q0 > 8.5 && D.q1 === 0, `até romper mantém o triângulo (${JSON.stringify(D)})`);
    // coluna: a carga sai de lado
    await clickModel([9, 3, 9]);
    D = await dist();
    assert(D.kind === "linha" && D.dir === "+X", `na coluna, de lado (${JSON.stringify(D)})`);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${OUT}/simolar-distribuida-coluna.png` });
    await page.keyboard.press("Delete");
    await page.locator(".simv-loads li").last().locator(".simv-loads-item").click();
    await page.keyboard.press("Delete");
    await page.waitForTimeout(150);

    // distribuída na placa (clique no meio da placa, um pouco para dentro)
    await clickModel([6.5, 6, 6.5]);
    L = await loads();
    assert(L.length === 3 && L.some((l) => l.kind === "placa" && l.plate === "q" && l.q0 === 0.5 && l.q1 === 0.5), `distribuída na placa (${JSON.stringify(L)})`);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${OUT}/simolar-distribuida-placa.png` });
    await page.getByRole("button", { name: "Variável" }).click();
    await page.getByRole("button", { name: "Outro lado" }).click();
    D = await dist();
    assert(D.q0 === 0 && D.q1 === 0.5 && D.from === 1, `triângulo na placa, de outro lado (${JSON.stringify(D)})`);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/simolar-distribuida-placa-triangulo.png` });
    // numa tela de 1280 px, os ensaios continuam numa linha só
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.waitForTimeout(200);
    const tops = await page.locator(".simv-tools button").evaluateAll((b) => b.map((x) => Math.round(x.getBoundingClientRect().top)));
    assert(new Set(tops).size === 1, `barra de ensaios numa linha (${tops})`);
    await page.screenshot({ path: `${OUT}/simolar-1280.png` });
    await page.setViewportSize(await page.evaluate(() => ({ width: 1400, height: 900 })));
    await page.waitForTimeout(200);
    // Delete tira a carga escolhida
    await page.keyboard.press("Delete");
    await page.waitForTimeout(150);
    assert((await loads()).length === 2, "Delete tirou a carga da placa");
    // lista discreta das cargas no canto de baixo; clicar numa abre a edição dela
    const dock = page.locator(".simv-loads li");
    assert((await dock.count()) === 2, "a lista de cargas mostra as duas");
    await dock.first().locator(".simv-loads-item").click();
    await page.waitForTimeout(150);
    const pick = await sim(() => window.__simolador.sim.store.getState());
    assert(pick.tool === "forca" && pick.picked === pick.setup.loads[0].id, "clicar na carga abre a edição da força");
    assert(/Força numa esfera/.test(await page.locator(".simv-card").innerText()), "o painel da força aparece");

    // vento: pressão e força nos resultados
    await tool(/^Vento/);
    await page.waitForTimeout(200);
    // a seta do lado direito (D) aponta para o centro: vento vindo da direita, soprando para −X (180°)
    await page.locator(".simv-compass button").nth(4).click();
    await page.waitForTimeout(150);
    const az = await sim(() => window.__simolador.sim.store.getState().setup.wind.azimuth);
    assert(Math.abs(az - 180) < 1e-6, `vento vindo de D sopra para −X (${az})`);
    assert((await page.locator(".simv-loads li").count()) === 2, "a lista de cargas fica nos outros ensaios");
    const res = await page.locator(".simv-results").innerText();
    assert(/Pressão do vento/.test(res) && /Força do vento/.test(res), `vento nos resultados (${res})`);
    await page.screenshot({ path: `${OUT}/simolar-vento.png` });

    // mesa: tempo real e escala 20×; a bola desce, bate, a mesa anda e para. Sem as cargas paradas: com elas a RC90 já
    // está perto do limite e solta logo depois da batida (3.1.0)
    const kept = await loads();
    await page.evaluate(() => window.__simolador.sim.store.setState((s) => ({ setup: { ...s.setup, loads: [] }, picked: null })));
    await tool(/^Mesa/);
    await page.locator(".simv-speed select").selectOption("1");
    await page.locator(".sb-field select").selectOption("20");
    const before = await page.evaluate(() => window.__simolador.sim.project([3, 6, 3]));
    // a escolha numa lista não pode ficar com o foco (o Espaço é do ensaio)
    assert(await page.evaluate(() => document.activeElement?.tagName !== "SELECT"), "a lista solta o foco depois da escolha");
    await page.keyboard.press(" ");
    // a batida é em ≈ 0,64 s de ensaio (rampa de 250 mm a 30°); depois dela, a mesa leva a estrutura junto.
    // Espera pelo tempo do ensaio (não pela tela: em máquina lenta o quadro anda aos saltos) e só então confere o movimento.
    await page.waitForFunction(
      () => {
        const s = window.__simolador.sim.store.getState();
        return !!s.dynInfo?.tImpact && s.t > s.dynInfo.tImpact + 0.15;
      },
      null,
      { timeout: 30000 },
    );
    const tImpact = await sim(() => window.__simolador.sim.store.getState().dynInfo.tImpact);
    assert(tImpact > 0.44 && tImpact < 0.9, `a bola bate na mesa no tempo da rampa (t = ${tImpact})`);
    // a mesa vai e volta (≈ 3,5 Hz): num instante só, ela pode estar passando pelo centro. Vale o maior afastamento num trecho.
    const moved = await page.evaluate(
      (b) =>
        new Promise((done) => {
          let max = 0;
          const end = performance.now() + 1500;
          const look = () => {
            const q = window.__simolador.sim.project([3, 6, 3]);
            max = Math.max(max, Math.hypot(q.x - b.x, q.y - b.y));
            if (max > 2 || performance.now() > end) done(max);
            else requestAnimationFrame(look);
          };
          look();
        }),
      before,
    );
    assert(moved > 2, `depois da batida, a estrutura anda com a mesa (${moved.toFixed(1)} px)`);
    await page.screenshot({ path: `${OUT}/simolar-mesa.png` });
    // para sozinho: no fim (a mesa parou) ou no primeiro rompimento
    await page.locator(".simv-hint").getByText(/Fim do ensaio|Rompeu aos/).waitFor({ timeout: 40000 });
    assert(!(await sim(() => window.__simolador.sim.store.getState().playing)), "o ensaio para sozinho");
    assert(/1ª frequência da estrutura/.test(await page.locator(".simv-results").innerText()), "os resultados mostram a 1ª frequência");

    // o gráfico fica entre as vistas e os resultados
    const [gy, ry] = await Promise.all([".simv-graph", ".simv-results"].map(async (q) => (await page.locator(q).boundingBox()).y));
    assert(gy < ry, "o gráfico vem antes dos resultados");
    // repetir o mesmo ensaio já começa com as cores niveladas pela maior força dele
    const peak = await sim(() => window.__simolador.sim.store.getState().res.axialMax);
    await page.getByRole("button", { name: "Recomeçar" }).click();
    await page.waitForTimeout(1200);
    assert((await sim(() => window.__simolador.sim.store.getState().res.axialMax)) >= peak - 1e-9, "recomeçar guarda a ponta da escala");

    // vibração: sem as cargas paradas (com elas a RC90 já está a 3/4 e solta logo), liga, muda a frequência com a mesa
    // andando, Esc pausa
    await tool(/Vibração/);
    await page.keyboard.press(" ");
    await page.waitForFunction(() => window.__simolador.sim.store.getState().t > 0.2, null, { timeout: 15000 });
    const freq = page.locator('.simv-card .simv-box[aria-label="Frequência (Hz)"]');
    await freq.fill("6");
    await freq.press("Enter");
    await page.waitForTimeout(600);
    const st = await sim(() => window.__simolador.sim.store.getState());
    assert(st.playing && st.t > 0.2 && st.setup.shake.freq === 6, `vibrando a 6 Hz (${st.t}, ${st.setup.shake.freq})`);
    assert(/Frequência agora\s+6,00 Hz/.test(await page.locator(".simv-results").innerText()), "os resultados mostram a frequência nova");
    await page.screenshot({ path: `${OUT}/simolar-vibracao.png` });

    // Esc em ordem: pausa → fecha o ensaio; não sai do Simolar (equipe 21/12): volta-se pelo botão Montagem
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
    assert(!(await sim(() => window.__simolador.sim.store.getState().playing)), "Esc pausou");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
    assert((await sim(() => window.__simolador.sim.store.getState().tool)) === null, "Esc fechou o ensaio");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    assert(await page.locator(".sim-env").isVisible(), "Esc não sai do Simolar");
    await page.getByRole("button", { name: /Montagem/ }).click();
    await page.waitForTimeout(300);
    assert(!(await page.locator(".sim-env").isVisible()), "o botão Montagem volta à montagem");
    assert(kept.length === 2, "as duas cargas estavam lá antes da vibração");
    assert(!errors.length, `erros na página: ${errors.join(" | ")}`);
  } finally {
    await browser.close();
  }
}
