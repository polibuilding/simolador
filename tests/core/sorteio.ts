import { emptyModel, type Model, type Vec3 } from "../../src/core/model";
import type { LoadCase } from "../../src/core/fem/loads";
export const rng = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
/** Estrutura sorteada: grade de pilares e vigas com RC, CC, diagonais, placas e cargas ao acaso. */
export function randomCase(seed: number, o: { plates?: boolean; loads?: boolean; amp?: number; ties?: boolean; big?: boolean } = {}): { m: Model; lc: LoadCase } {
  const r = rng(seed * 7919 + 13); for (let i = 0; i < 5; i++) r();
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const m = emptyModel();
  const nx = 2 + Math.floor(r() * (o.big ? 3 : 2)), nz = 1 + Math.floor(r() * 2), ny = 1 + Math.floor(r() * (o.big ? 4 : 3));
  const span = (n: number, set: number[]) => { const a = [0]; for (let i = 1; i < n; i++) a.push(a[i - 1] + pick(set)); return a; };
  const xs = span(nx, [6, 6, 12]), zs = span(nz, [6]), ys = span(ny + 1, [6, 6, 4]);
  const id = (i: number, j: number, k: number) => `n${i}_${j}_${k}`;
  for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) for (let j = 0; j <= ny; j++) m.nodes[id(i, j, k)] = { id: id(i, j, k), kind: j ? "sphere" : "support", pos: [xs[i], ys[j], zs[k]] } as never;
  let q = 0;
  const bar = (a: string, b: string, L: number) => { const c = `b${q++}`; m.members[c] = { id: c, code: `B${L}`, a, b, ...(r() < 0.05 && L >= 6 ? { stiff: true } : {}) } as never; };
  const tie = (a: string, b: string, u: number, v: number) => { const c = `d${q++}`; m.members[c] = { id: c, code: `D${Math.min(u, v)}x${Math.max(u, v)}`, a, b } as never; };
  const conn = (c: object) => { const d = `c${q++}`; m.connectors[d] = { id: d, ...c } as never; };
  const Y: Vec3 = [0, 1, 0];
  for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) bar(id(i, j, k), id(i, j + 1, k), ys[j + 1] - ys[j]);
    conn({ code: "RC90", node: id(i, 0, k), dirs: [Y, [r() < 0.5 ? 1 : -1, 0, 0]], base: true });
    if (r() < 0.85) conn({ code: "RC90", node: id(i, 0, k), dirs: [Y, [0, 0, r() < 0.5 ? 1 : -1]], base: true });
    for (let j = 1; j <= ny; j++) {
      const n = id(i, j, k);
      if (j < ny && r() < 0.8) conn({ code: "CC", node: n, dirs: [Y], side: [1, 0, 0] });
      const down: Vec3 = r() < 0.3 && j < ny ? [0, 1, 0] : [0, -1, 0];
      if (i + 1 < nx && r() < 0.8) conn({ code: "RC90", node: n, dirs: [down, [1, 0, 0]] });
      if (i > 0 && r() < 0.8) conn({ code: "RC90", node: n, dirs: [down, [-1, 0, 0]] });
      if (k + 1 < nz && r() < 0.8) conn({ code: "RC90", node: n, dirs: [down, [0, 0, 1]] });
      if (k > 0 && r() < 0.8) conn({ code: "RC90", node: n, dirs: [down, [0, 0, -1]] });
    }
  }
  for (let j = 1; j <= ny; j++) {
    for (let k = 0; k < nz; k++) for (let i = 0; i + 1 < nx; i++) { bar(id(i, j, k), id(i + 1, j, k), xs[i + 1] - xs[i]); if (o.ties !== false && r() < 0.25) tie(id(i, j - 1, k), id(i + 1, j, k), xs[i + 1] - xs[i], ys[j] - ys[j - 1]); }
    for (let i = 0; i < nx; i++) for (let k = 0; k + 1 < nz; k++) { bar(id(i, j, k), id(i, j, k + 1), 6); if (o.ties !== false && r() < 0.25) tie(id(i, j - 1, k + 1), id(i, j, k), 6, ys[j] - ys[j - 1]); }
    if (o.plates !== false) for (let i = 0; i + 1 < nx; i++) for (let k = 0; k + 1 < nz; k++) if (r() < 0.4) { const p = `p${q++}`; m.plates[p] = { id: p, code: xs[i + 1] - xs[i] === 12 ? "P6x12" : "P6x6", corners: [id(i, j, k), id(i + 1, j, k), id(i + 1, j, k + 1), id(i, j, k + 1)] } as never; }
  }
  const amp = o.amp ?? 1;
  const free = Object.keys(m.nodes).filter((n) => m.nodes[n].kind === "sphere");
  const bars = Object.keys(m.members).filter((b) => m.members[b].code.startsWith("B"));
  const loads: any[] = [];
  const nl = 1 + Math.floor(r() * 3);
  for (let i = 0; i < nl; i++) loads.push({ id: `L${i}`, kind: "no", node: pick(free), dir: pick(["-Z", "-Z", "+X", "-X", "+Y", "-Y"]), g: amp * (2 + 15 * r()) });
  if (r() < 0.7) loads.push({ id: "q", kind: "linha", member: pick(bars), dir: pick(["-Z", "-Z", "+X", "+Y"]), q0: amp * r() * 1.5, q1: amp * r() * 1.5 });
  if (r() < 0.3) loads.push({ id: "p", kind: "barra", member: pick(bars), dir: "-Z", g: amp * 10 * r(), t: 0.2 + 0.6 * r() });
  return { m, lc: { selfWeight: r() < 0.8, loads } };
}
