// Placa criada para imprimir em 3D (2.0.0-beta.16, regra P8, plano §11.2): o sólido da placa pela mesma forma do
// desenho (`plateShape`: frente lisa, aba e miolo rebaixado atrás, nervuras, cantos chanfrados), com um furo no chanfro
// de cada canto para o superímã (diâmetro e altura nas Configurações). Sai em STL binário, em mm, com a frente lisa na
// mesa. As contas de sólido são da biblioteca Manifold (WASM), que garante um sólido fechado, bom para o fatiador.
// Carregado só quando se exporta (import dinâmico), para não pesar a abertura do programa.
import Module from "manifold-3d";
import wasmUrl from "manifold-3d/manifold.wasm?url";
import type { Manifold as Solid, ManifoldToplevel } from "manifold-3d";
import type { Catalog } from "../core/catalog";
import { plateShape, type P2 } from "../core/plateShape";
import { platePrintCheck, rcPrintShape } from "../core/printShape";

/** sobreposição entre as partes, para a união não depender de faces encostadas */
const LAP = 0.3;
/** parede de material em volta do fundo do furo do ímã */
const WALL = 1.2;
/** voltas do furo (lados do polígono do cilindro) */
const SEGS = 40;

let lib: Promise<ManifoldToplevel> | null = null;
function manifold(): Promise<ManifoldToplevel> {
  if (!lib) {
    lib = (async () => {
      // no navegador o .wasm vem do próprio site (sem internet também); nos testes (Node) ele é achado ao lado do .js
      const w = await Module(typeof window !== "undefined" ? { locateFile: () => wasmUrl } : undefined);
      w.setup();
      return w;
    })();
  }
  return lib;
}

const area2 = (p: P2[]) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0);
const ccw = (p: P2[]) => (area2(p) < 0 ? [...p].reverse() : p);

export interface PlatePrint {
  /** triângulos (x, y, z por canto, 9 números por triângulo), em mm */
  triangles: Float32Array;
  /** tamanho do sólido (mm): largura, profundidade e altura na mesa */
  size: [number, number, number];
  volume: number;
  warnings: string[];
  magnet: { d: number; h: number };
}

/** Sólido da placa criada `code` pronto para imprimir: frente lisa em z = 0, furos dos ímãs nos chanfros. */
export async function platePrintGeometry(cat: Catalog, code: string): Promise<PlatePrint> {
  const piece = cat.pieces[code];
  if (!piece?.outline) throw new Error(`${code} não é uma placa criada`);
  // o ímã precisa caber no chanfro mais estreito e na espessura; senão a peça não dá para fazer
  const check = platePrintCheck(cat, code);
  if (check.error) throw new Error(check.error);
  const { Manifold } = await manifold();
  const s = cat.settings as unknown as Record<string, number>;
  const M = s.modulo_mm;
  const sh = plateShape(cat, code, piece.outline.map(([x, y]) => [x * M, y * M] as P2));
  const t = sh.t;
  const back = t - sh.front;
  const z0 = -t / 2;
  const d = s.ima_impressao_diametro_mm ?? 3;
  const h = s.ima_impressao_altura_mm ?? 2;
  const warnings: string[] = [];
  const made: Solid[] = [];
  const keep = (m: Solid) => (made.push(m), m);
  const prism = (pts: P2[], zA: number, hh: number) => keep(keep(Manifold.extrude([ccw(pts)], hh)).translate(0, 0, zA));
  try {
    // placa cheia menos o miolo de trás: fica a frente lisa e a aba em volta
    let solid = keep(prism(sh.outline, z0, t).subtract(prism(sh.inner, z0 - 1, back + 1)));
    const parts: Solid[] = [];
    // nervuras e blocos de volta no miolo, entrando um pouco na aba e na frente
    for (const [a, b] of sh.ribs) {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]) + 2 * LAP;
      const box = keep(Manifold.cube([L, sh.rib, back + LAP], true));
      const ang = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
      parts.push(keep(keep(box.rotate([0, 0, ang])).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z0 + (back + LAP) / 2)));
    }
    for (const q of sh.blocks) parts.push(prism(q, z0, back + LAP));
    // em cada canto, um reforço maciço atrás do chanfro, onde cabe o furo
    const holes: Solid[] = [];
    sh.magnets.forEach(([x, y], i) => {
      const [dx, dy] = sh.magnetDirs[i];
      const a = sh.outline[2 * i];
      const b = sh.outline[2 * i + 1];
      const deep = h + WALL;
      const inA: P2 = [a[0] - dx * LAP, a[1] - dy * LAP];
      const inB: P2 = [b[0] - dx * LAP, b[1] - dy * LAP];
      parts.push(prism([inA, inB, [inB[0] - dx * deep, inB[1] - dy * deep], [inA[0] - dx * deep, inA[1] - dy * deep]], z0, back + LAP));
      // o furo do ímã: pelo chanfro, para dentro, no meio da espessura (começa um pouco fora, para cortar limpo)
      const out = 0.6;
      const cyl = keep(Manifold.cylinder(h + out, d / 2, d / 2, SEGS, true));
      const ang = (Math.atan2(dy, dx) * 180) / Math.PI;
      holes.push(keep(keep(cyl.rotate([0, 90, ang])).translate(x + (dx * (out - h)) / 2, y + (dy * (out - h)) / 2, 0)));
    });
    if (parts.length) solid = keep(Manifold.union([solid, ...parts]));
    solid = keep(solid.subtract(keep(Manifold.union(holes))));
    // na mesa: frente lisa para baixo (z = 0), centrada
    solid = keep(solid.rotate([180, 0, 0]));
    const bb = solid.boundingBox();
    solid = keep(solid.translate(-(bb.min[0] + bb.max[0]) / 2, -(bb.min[1] + bb.max[1]) / 2, -bb.min[2]));
    const mesh = solid.getMesh();
    const tri = new Float32Array(mesh.triVerts.length * 3);
    for (let k = 0; k < mesh.triVerts.length; k++) {
      const v = mesh.triVerts[k] * mesh.numProp;
      tri[3 * k] = mesh.vertProperties[v];
      tri[3 * k + 1] = mesh.vertProperties[v + 1];
      tri[3 * k + 2] = mesh.vertProperties[v + 2];
    }
    const b2 = solid.boundingBox();
    return {
      triangles: tri,
      size: [b2.max[0] - b2.min[0], b2.max[1] - b2.min[1], b2.max[2] - b2.min[2]],
      volume: solid.volume(),
      warnings,
      magnet: { d, h },
    };
  } finally {
    for (const m of made) m.delete();
  }
}

/** STL binário (mm) a partir dos triângulos. */
export function stlBinary(tri: Float32Array, name = "siMOLAdor"): ArrayBuffer {
  const n = tri.length / 9;
  const buf = new ArrayBuffer(84 + 50 * n);
  const dv = new DataView(buf);
  const head = `${name} - siMOLAdor (mm)`.slice(0, 80);
  for (let i = 0; i < head.length; i++) dv.setUint8(i, head.charCodeAt(i) & 0x7f);
  dv.setUint32(80, n, true);
  for (let f = 0; f < n; f++) {
    const o = 84 + 50 * f;
    const p = tri.subarray(9 * f, 9 * f + 9);
    const ux = p[3] - p[0], uy = p[4] - p[1], uz = p[5] - p[2];
    const vx = p[6] - p[0], vy = p[7] - p[1], vz = p[8] - p[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    dv.setFloat32(o, nx, true); dv.setFloat32(o + 4, ny, true); dv.setFloat32(o + 8, nz, true);
    for (let k = 0; k < 9; k++) dv.setFloat32(o + 12 + 4 * k, p[k], true);
    dv.setUint16(o + 48, 0, true);
  }
  return buf;
}

/**
 * RC criada para imprimir (2.0.0-beta.19, P8): a forma de `rcPrintShape` (lisa, espessura da RC90), deitada na mesa,
 * com o furo do ímã saindo do chanfro que encosta na esfera, no meio da espessura.
 */
export async function rcPrintGeometry(cat: Catalog, code: string): Promise<PlatePrint> {
  const r = rcPrintShape(cat, code);
  if (r.error || !r.shape) throw new Error(r.error ?? `Não deu para fazer a ${code}.`);
  const { outline, t, hole } = r.shape;
  const { Manifold } = await manifold();
  const made: Solid[] = [];
  const keep = (m: Solid) => (made.push(m), m);
  try {
    const body = keep(Manifold.extrude([ccw(outline)], t));
    const out = 0.6; // o furo começa um pouco fora da face, para cortar limpo
    const cyl = keep(Manifold.cylinder(hole.h + out, hole.d / 2, hole.d / 2, SEGS, true));
    const ang = (Math.atan2(hole.dir[1], hole.dir[0]) * 180) / Math.PI;
    const c: P2 = [hole.at[0] + (hole.dir[0] * (hole.h - out)) / 2, hole.at[1] + (hole.dir[1] * (hole.h - out)) / 2];
    const drill = keep(keep(cyl.rotate([0, 90, ang])).translate(c[0], c[1], t / 2));
    let solid = keep(body.subtract(drill));
    const bb = solid.boundingBox();
    solid = keep(solid.translate(-(bb.min[0] + bb.max[0]) / 2, -(bb.min[1] + bb.max[1]) / 2, -bb.min[2]));
    const mesh = solid.getMesh();
    const tri = new Float32Array(mesh.triVerts.length * 3);
    for (let k = 0; k < mesh.triVerts.length; k++) {
      const v = mesh.triVerts[k] * mesh.numProp;
      tri[3 * k] = mesh.vertProperties[v];
      tri[3 * k + 1] = mesh.vertProperties[v + 1];
      tri[3 * k + 2] = mesh.vertProperties[v + 2];
    }
    const b2 = solid.boundingBox();
    return { triangles: tri, size: [b2.max[0] - b2.min[0], b2.max[1] - b2.min[1], b2.max[2] - b2.min[2]], volume: solid.volume(), warnings: [], magnet: { d: hole.d, h: hole.h } };
  } finally {
    for (const m of made) m.delete();
  }
}

/** STL binário de uma peça criada que se imprime (placa ou RC), em mm. */
export async function pieceStl(cat: Catalog, code: string): Promise<{ data: ArrayBuffer; print: PlatePrint }> {
  const print = cat.pieces[code]?.type === "connector" ? await rcPrintGeometry(cat, code) : await platePrintGeometry(cat, code);
  return { data: stlBinary(print.triangles, code), print };
}

/** STL binário da placa criada (mm). */
export async function plateStl(cat: Catalog, code: string): Promise<{ data: ArrayBuffer; print: PlatePrint }> {
  return pieceStl(cat, code);
}
