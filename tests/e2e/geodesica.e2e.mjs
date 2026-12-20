// R4 (2.0.0-beta.23, B7): cúpula geodésica 2V de barras criadas montada só com cliques. Um anel de 10 GC (o equador);
// cada esfera nova: passar o mouse numa esfera já colocada (partida) e clicar no ponto amarelo/laranja da cúpula.
import { arm, assert, load, mola, openApp, OUT } from "./lib.mjs";

function geodesic2V() {
  const f = (1 + Math.sqrt(5)) / 2;
  let V = [];
  for (const a of [-1, 1]) for (const b of [-f, f]) V.push([0, a, b], [a, b, 0], [b, 0, a]);
  V = V.map((v) => v.map((x) => x / Math.hypot(...v)));
  const t = V[0];
  const k = [t[1] * 0 - t[2] * 1, t[2] * 0 - t[0] * 0, t[0] * 1 - t[1] * 0];
  const s = Math.hypot(...k);
  const c = t[1];
  const ku = k.map((x) => x / s);
  const rot = (v) => {
    const kv = ku[0] * v[0] + ku[1] * v[1] + ku[2] * v[2];
    const kx = [ku[1] * v[2] - ku[2] * v[1], ku[2] * v[0] - ku[0] * v[2], ku[0] * v[1] - ku[1] * v[0]];
    return [0, 1, 2].map((i) => v[i] * c + kx[i] * s + ku[i] * kv * (1 - c));
  };
  V = V.map(rot);
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const d0 = Math.min(...V.slice(1).map((v) => dist(v, V[0])));
  const E = [];
  for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) if (Math.abs(dist(V[i], V[j]) - d0) < 1e-6) E.push([i, j]);
  const pts = [...V];
  const mid = new Map();
  for (const [i, j] of E) {
    const m = V[i].map((x, q) => (x + V[j][q]) / 2);
    const n = Math.hypot(...m);
    mid.set(`${i},${j}`, pts.length);
    pts.push(m.map((x) => x / n));
  }
  const M = (a, b) => mid.get(`${Math.min(a, b)},${Math.max(a, b)}`);
  const edges = new Set();
  for (let a = 0; a < 12; a++) for (let b = a + 1; b < 12; b++) for (let cc = b + 1; cc < 12; cc++) {
    if (M(a, b) === undefined || M(b, cc) === undefined || M(a, cc) === undefined) continue;
    const [ab, bc, ca] = [M(a, b), M(b, cc), M(cc, a)];
    for (const [x, y] of [[a, ab], [ab, b], [b, bc], [bc, cc], [cc, ca], [ca, a], [ab, bc], [bc, ca], [ca, ab]]) edges.add(`${Math.min(x, y)},${Math.max(x, y)}`);
  }
  return { pts, edges: [...edges].map((e) => e.split(",").map(Number)), dist };
}

export default async function () {
  const { pts, edges, dist } = geodesic2V();
  const R = 6;
  const C = [9, 0, 6];
  const P = pts.map((p) => p.map((x, i) => +(C[i] + R * x).toFixed(6) + 0));
  const hemi = P.map((p, i) => i).filter((i) => P[i][1] > -1e-6);
  const eq = hemi.filter((i) => Math.abs(P[i][1]) < 1e-6);
  const lens = [...new Set(edges.map(([a, b]) => +dist(P[a], P[b]).toFixed(2)))].sort();
  const piece = (L) => ({
    code: `B${L}`, name: `Barra ajustável ${String(L).replace(".", ",")} M`, type: "bar", spanM: [L], geometry: {}, status: null,
    notes: "regulável A.B3-B4", origin: "user", parent: "BX", color: "#000000", weightG: 2.8,
  });
  const file = mola("Cúpula 2V", eq.map((i) => ({ id: `g${i}`, kind: "support", pos: [P[i][0], 0, P[i][2]] })), [], { pieces: lens.map(piece) });
  const codeOf = (a, b) => `B${lens[Math.abs(dist(P[a], P[b]) - lens[0]) < Math.abs(dist(P[a], P[b]) - lens[1]) ? 0 : 1]}`;

  const { browser, page, errors } = await openApp({ width: 1400, height: 900 });
  try {
    await load(page, file, { adjustable: true, camera: "iso" });
    // só os pontos roxos da cúpula: a tecla 3 desliga os amarelos e laranja (B7, desde 2.0.0-beta.25)
    await page.keyboard.press("3");
    const g0 = await page.evaluate(() => window.__simolador.store.getState().guides);
    assert(!g0.yellow && g0.dome, `3 desliga os amarelos e o roxo continua (${JSON.stringify(g0)})`);
    const hemiEdges = edges.filter(([a, b]) => hemi.includes(a) && hemi.includes(b) && !(eq.includes(a) && eq.includes(b)));
    const placed = new Set(eq);
    const todo = hemi.filter((i) => !placed.has(i)).sort((a, b) => P[a][1] - P[b][1]);
    const proj = (p) => page.evaluate((p) => window.__simolador.project(p), p);
    for (const v of todo) {
      const nb = hemiEdges.filter(([a, b]) => a === v || b === v).map(([a, b]) => (a === v ? b : a)).filter((u) => placed.has(u));
      const from = nb[0];
      await arm(page, codeOf(from, v));
      // partida: o mouse na esfera já colocada (salto direto, sem passar por outras)
      const a = await proj(P[from]);
      await page.mouse.move(a.x, a.y);
      await page.waitForTimeout(120);
      const t = await proj(P[v]);
      await page.mouse.move(t.x, t.y);
      await page.waitForTimeout(150);
      const hint = await page.evaluate(() => window.__simolador.store.getState().hint ?? "");
      assert(/^Roxo: cúpula/.test(hint), `esfera ${v}: ponto roxo da cúpula (veio "${hint}")`);
      if (placed.size === 20) await page.screenshot({ path: `${OUT}/geodesica-ponto.png` });
      await page.mouse.click(t.x, t.y);
      await page.waitForTimeout(150);
      const ok = await page.evaluate((p) => Object.values(window.__simolador.store.getState().history.present.nodes).some((n) => Math.hypot(n.pos[0] - p[0], n.pos[1] - p[1], n.pos[2] - p[2]) < 0.06), P[v]);
      assert(ok, `esfera ${v} colocada no lugar da geodésica`);
      placed.add(v);
    }
    // a tecla 4 liga e desliga os roxos; Eixos, 15° e Livre passaram para 5, 6 e 7
    await page.keyboard.press("4");
    assert(!(await page.evaluate(() => window.__simolador.store.getState().guides.dome)), "4 desliga os pontos roxos");
    await page.keyboard.press("4");
    await page.keyboard.press("3");
    for (const [k, mode] of [["7", "livre"], ["6", "passo"], ["5", "eixos"]]) {
      await page.keyboard.press(k);
      const bm = await page.evaluate(() => window.__simolador.store.getState().barMode);
      assert(bm === mode, `tecla ${k}: barras ${mode} (veio ${bm})`);
    }
    const members = await page.evaluate(() => Object.values(window.__simolador.store.getState().history.present.members).map((m) => m.code));
    assert(members.length === hemiEdges.length, `todas as ${hemiEdges.length} barras da cúpula (${members.length})`);
    await page.keyboard.press("Escape");
    await page.mouse.move(5, 450);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${OUT}/geodesica-2v.png` });
    assert(!errors.length, `erros na página: ${errors.join(" | ")}`);
  } finally {
    await browser.close();
  }
}
