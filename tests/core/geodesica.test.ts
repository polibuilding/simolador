// Geometria das cúpulas (Fase R, passo R4; regra B7): esferas de referência. Desde a 3.2.2 a montagem não as usa (os
// pontos roxos saíram): a conta fica para a nova montagem de cúpulas.
import { describe, expect, it } from "vitest";
import { buildCatalog, type Catalog } from "../../src/core/catalog";
import catalogJson from "../../data/catalog.json";
import kitsJson from "../../data/kits.json";
import { addSupport, emptyModel, findNodeAt, len, sub, type Model, type Vec3 } from "../../src/core/model";
import { ADJ_BAR, adjustablePiece, ensureAdjustable } from "../../src/core/adjustable";
import { barTriangleGuides, memberCandidates } from "../../src/core/snapping";
import { circleOnSphere, refSpheres } from "../../src/core/struct/spheres";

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

describe("sem pontos de cúpula (3.2.2, B7)", () => {
  it("num anel de 10 GC, as barras do kit não ganham pontos na meia esfera do anel", () => {
    const cat: Catalog = buildCatalog(catalogJson as never, kitsJson as never);
    const R = 6;
    let m = emptyModel();
    for (let i = 0; i < 10; i++) m = addSupport(m, [9 + R * Math.cos((i * Math.PI) / 5), 0, 6 + R * Math.sin((i * Math.PI) / 5)]).model;
    let n = 0;
    for (const a of Object.keys(m.nodes)) for (const code of ["B4", "B6", "B12"]) {
      for (const g of barTriangleGuides(cat, inv, m, code, a)) {
        n++;
        expect(Math.abs(len(sub(g.pos, [9, 0, 6])) - R)).toBeGreaterThan(1e-3);
      }
    }
    expect(n).toBeGreaterThan(0); // os triângulos comuns continuam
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
