// Geometria universal (Fase R, passo R4; regra B7): cúpula geodésica 2V de barras criadas montada só com os
// pontos de encaixe (cada esfera nova é um ponto amarelo/laranja a partir de uma esfera já colocada).
import { describe, expect, it } from "vitest";
import { buildCatalog, type Catalog } from "../../src/core/catalog";
import catalogJson from "../../data/catalog.json";
import kitsJson from "../../data/kits.json";
import { addSupport, emptyModel, findNodeAt, len, sub, type Model, type Vec3 } from "../../src/core/model";
import { ADJ_BAR, adjustablePiece, ensureAdjustable } from "../../src/core/adjustable";
import { barTriangleGuides, memberCandidates } from "../../src/core/snapping";
import { staticsReport } from "../../src/core/struct/statics";
import { circleOnSphere, refSpheres, supportRings } from "../../src/core/struct/spheres";

const inv = { kits: { 1: 3, 2: 2 }, unlimited: true };

/** Vértices e arestas da geodésica 2V (icosaedro com um vértice em cima), na esfera de raio 1. */
export function geodesic2V(): { pts: Vec3[]; edges: [number, number][] } {
  const f = (1 + Math.sqrt(5)) / 2;
  let V: Vec3[] = [];
  for (const a of [-1, 1]) for (const b of [-f, f]) V.push([0, a, b], [a, b, 0], [b, 0, a]);
  V = V.map((v) => v.map((x) => x / Math.hypot(...v)) as Vec3);
  // gira para o vértice 0 ficar em cima (+y)
  const t = V[0];
  const up: Vec3 = [0, 1, 0];
  const k = [t[1] * up[2] - t[2] * up[1], t[2] * up[0] - t[0] * up[2], t[0] * up[1] - t[1] * up[0]];
  const s = Math.hypot(...k);
  const c = t[0] * up[0] + t[1] * up[1] + t[2] * up[2];
  const ku = k.map((x) => x / s);
  const rot = (v: Vec3): Vec3 => {
    const kv = ku[0] * v[0] + ku[1] * v[1] + ku[2] * v[2];
    const kx = [ku[1] * v[2] - ku[2] * v[1], ku[2] * v[0] - ku[0] * v[2], ku[0] * v[1] - ku[1] * v[0]];
    return [0, 1, 2].map((i) => v[i] * c + kx[i] * s + ku[i] * kv * (1 - c)) as Vec3;
  };
  V = V.map(rot);
  const d0 = Math.min(...V.slice(1).map((v) => len(sub(v, V[0]))));
  const E: [number, number][] = [];
  for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) if (Math.abs(len(sub(V[i], V[j])) - d0) < 1e-6) E.push([i, j]);
  const pts = [...V];
  const mid = new Map<string, number>();
  for (const [i, j] of E) {
    const m = V[i].map((x, q) => (x + V[j][q]) / 2);
    const n = Math.hypot(...m);
    mid.set(`${i},${j}`, pts.length);
    pts.push(m.map((x) => x / n) as Vec3);
  }
  const M = (a: number, b: number) => mid.get(`${Math.min(a, b)},${Math.max(a, b)}`)!;
  const has = (a: number, b: number) => mid.has(`${Math.min(a, b)},${Math.max(a, b)}`);
  const edges = new Set<string>();
  for (let a = 0; a < 12; a++) for (let b = a + 1; b < 12; b++) for (let cc = b + 1; cc < 12; cc++) {
    if (!has(a, b) || !has(b, cc) || !has(a, cc)) continue;
    const [ab, bc, ca] = [M(a, b), M(b, cc), M(cc, a)];
    for (const [x, y] of [[a, ab], [ab, b], [b, bc], [bc, cc], [cc, ca], [ca, a], [ab, bc], [bc, ca], [ca, ab]]) edges.add(`${Math.min(x, y)},${Math.max(x, y)}`);
  }
  return { pts, edges: [...edges].map((e) => e.split(",").map(Number) as [number, number]) };
}

describe("cúpula geodésica 2V (R4, B7)", () => {
  it("montada ponto a ponto, só com os pontos amarelos e laranja", () => {
    const cat: Catalog = buildCatalog(catalogJson as never, kitsJson as never);
    const R = 6;
    const C: Vec3 = [9, 0, 6];
    const { pts, edges } = geodesic2V();
    const P = pts.map((p) => p.map((x, i) => C[i] + R * x) as Vec3);
    const hemi = P.map((p, i) => ({ p, i })).filter(({ p }) => p[1] > -1e-9).map(({ i }) => i);
    const eq = hemi.filter((i) => Math.abs(P[i][1]) < 1e-9);
    expect(hemi.length).toBe(26);
    expect(eq.length).toBe(10);
    // as duas barras criadas (comprimentos da 2V, 0,01 M)
    const lens = [...new Set(edges.map(([a, b]) => +(len(sub(P[a], P[b]))).toFixed(4)))].sort();
    expect(lens.length).toBe(2);
    const pieces = lens.map((L) => adjustablePiece(cat, ADJ_BAR, L));
    pieces.forEach((p) => ensureAdjustable(cat, p));
    const codeOf = (a: number, b: number) => pieces[Math.abs(len(sub(P[a], P[b])) - lens[0]) < 1e-3 ? 0 : 1].code;

    let m: Model = emptyModel();
    for (const i of eq) m = addSupport(m, P[i]).model;
    expect(supportRings(cat, m).length).toBe(1);
    const idAt = new Map<number, string>(eq.map((i) => [i, findNodeAt(m, P[i])!.id]));
    const hemiEdges = edges.filter(([a, b]) => hemi.includes(a) && hemi.includes(b) && !(eq.includes(a) && eq.includes(b)));
    // de baixo para cima: cada esfera nova a partir de uma vizinha já colocada
    const todo = hemi.filter((i) => !idAt.has(i)).sort((a, b) => P[a][1] - P[b][1]);
    for (const v of todo) {
      const nb = hemiEdges.filter(([a, b]) => a === v || b === v).map(([a, b]) => (a === v ? b : a)).filter((u) => idAt.has(u));
      expect(nb.length).toBeGreaterThanOrEqual(2);
      const from = nb[0];
      const guides = barTriangleGuides(cat, inv, m, codeOf(from, v), idAt.get(from)!);
      const g = guides.find((x) => len(sub(x.pos, P[v])) < 0.06);
      expect(g, `ponto da esfera ${v} (${P[v].map((x) => x.toFixed(2))}) a partir de ${from}`).toBeTruthy();
      // fecha com todas as vizinhas já colocadas
      expect(g!.closes.length).toBe(nb.length - 1);
      m = g!.model;
      idAt.set(v, findNodeAt(m, g!.pos)!.id);
    }
    // todas as barras da cúpula, só com as duas peças criadas
    expect(Object.keys(m.members).length).toBe(hemiEdges.length);
    expect(new Set(Object.values(m.members).map((x) => x.code))).toEqual(new Set(pieces.map((p) => p.code)));
    // e ela fica de pé: sem movimentos livres
    const st = staticsReport(cat, m)[0];
    expect(st.free).toBe(0);
    expect(st.kind).toMatch(/isostatica|hiperestatica/);
  });
});

describe("esferas de referência", () => {
  it("o círculo de duas distâncias encontra a esfera em dois pontos", () => {
    const s = { o: [0, 0, 0] as Vec3, r: 5 };
    const a: Vec3 = [5, 0, 0];
    const b: Vec3 = [0, 0, 5];
    const ps = circleOnSphere(a, 5, b, 5, s);
    expect(ps.length).toBe(2);
    for (const p of ps) {
      expect(len(sub(p, a))).toBeCloseTo(5, 9);
      expect(len(sub(p, b))).toBeCloseTo(5, 9);
      expect(len(p)).toBeCloseTo(5, 9);
    }
  });

  it("esfera pelas esferas já colocadas (cinco ou mais)", () => {
    const cat: Catalog = buildCatalog(catalogJson as never, kitsJson as never);
    const { pts } = geodesic2V();
    const P = pts.map((p) => p.map((x, i) => [9, 0, 6][i] + 6 * x) as Vec3);
    const model: Model = { ...emptyModel(), nodes: Object.fromEntries(P.slice(0, 8).map((p, i) => [`n${i}`, { id: `n${i}`, kind: "sphere" as const, pos: p }])) };
    const ns = Object.values(model.nodes);
    const S = refSpheres(cat, model, ns[0], ns.slice(1));
    expect(S.some((s) => s.from === "esferas" && Math.abs(s.r - 6) < 1e-6)).toBe(true);
  });

  it("encaixe por distâncias: barra criada fecha entre esferas que já existem, pela grade", () => {
    const cat: Catalog = buildCatalog(catalogJson as never, kitsJson as never);
    const p = adjustablePiece(cat, ADJ_BAR, 5);
    ensureAdjustable(cat, p);
    let m = emptyModel();
    m = addSupport(m, [3, 0, 3]).model;
    m = addSupport(m, [6, 0, 7]).model; // a 5 M
    const from = findNodeAt(m, [3, 0, 3])!.id;
    const c = memberCandidates(cat, inv, m, p.code, from, { inclined: false });
    expect(c.some((x) => x.kind === "member" && len(sub(x.toPos, [6, 0, 7])) < 1e-9)).toBe(true);
  });
});
