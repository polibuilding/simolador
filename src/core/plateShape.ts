// Forma da placa (2.0.0-beta.14, pelas fotos da equipe de 13/12/2026): a frente é lisa; atrás, uma aba em volta, os
// cantos chanfrados (onde a placa encosta nas esferas) e nervuras (em X na P6x12). O ímã de cada canto fica na face do
// chanfro, na lateral da placa, virado para a esfera (equipe 15/12, 2.0.0-beta.15).
// A mesma conta serve ao desenho 3D e, depois, ao arquivo de impressão das placas criadas (plano §11.2).
// Tudo em mm, no plano da placa (x, y), com a frente para +z.
import type { Catalog } from "./catalog";
import { insetPolygon2 } from "./geom";

export type P2 = [number, number];

export interface PlateShape {
  /** contorno de fora, com os cantos chanfrados */
  outline: P2[];
  /** borda de dentro da aba (atrás) */
  inner: P2[];
  /** nervuras atrás (segmentos, pela linha do meio) */
  ribs: [P2, P2][];
  /** centros dos ímãs, um por canto: no meio da face do chanfro, na lateral da placa, a meia espessura */
  magnets: P2[];
  /** para onde cada ímã olha (para fora do canto, na direção da esfera) */
  magnetDirs: P2[];
  /** blocos atrás, no meio dos lados de 12M (P6x12) */
  blocks: P2[][];
  /** espessura total, da chapa lisa da frente, largura das nervuras e diâmetro dos ímãs */
  t: number;
  front: number;
  rib: number;
  magnetD: number;
}

const sub2 = (a: P2, b: P2): P2 => [a[0] - b[0], a[1] - b[1]];
const len2 = (a: P2) => Math.hypot(a[0], a[1]);
const unit2 = (a: P2): P2 => {
  const l = len2(a) || 1;
  return [a[0] / l, a[1] / l];
};
const along = (p: P2, d: P2, k: number): P2 => [p[0] + d[0] * k, p[1] + d[1] * k];

/**
 * Forma da placa `code` cujos cantos (centros das esferas, em mm, na ordem ao redor e no plano da placa) são `pts`.
 * A placa fica recuada `placa_desconto_mm / 2` dos centros (como sempre); o resto sai dos parâmetros "Placas: forma".
 */
export function plateShape(cat: Catalog, code: string, pts: P2[]): PlateShape {
  const s = cat.settings as Record<string, number>;
  const piece = cat.pieces[code];
  const n = pts.length;
  const t = Number(piece?.geometry.thicknessMm ?? s.placa_espessura_mm ?? 4);
  const base = insetPolygon2(pts, (s.placa_desconto_mm ?? 7.3) / 2);
  // sentido anti-horário (a frente para +z)
  let area = 0;
  for (let i = 0; i < n; i++) area += base[i][0] * base[(i + 1) % n][1] - base[(i + 1) % n][0] * base[i][1];
  const ccw = area >= 0;
  const P = ccw ? base : [...base].reverse();
  const sides = P.map((a, i) => len2(sub2(P[(i + 1) % n], a)));
  const minSide = Math.min(...sides);
  const c = Math.min(s.placa_chanfro_mm ?? 4, minSide / 5);
  // chanfro: dois pontos por canto, a `c` dele em cada lado
  const outline: P2[] = [];
  const bis: P2[] = [];
  P.forEach((v, i) => {
    const toPrev = unit2(sub2(P[(i + n - 1) % n], v));
    const toNext = unit2(sub2(P[(i + 1) % n], v));
    outline.push(along(v, toPrev, c), along(v, toNext, c));
    bis.push(unit2([toPrev[0] + toNext[0], toPrev[1] + toNext[1]]));
  });
  const aba = Math.min(s.placa_aba_mm ?? 3, minSide / 8);
  const inner = insetPolygon2(outline, aba);
  // centro (média dos cantos): as nervuras das placas criadas vão até ele
  const mid: P2 = [P.reduce((a, q) => a + q[0], 0) / n, P.reduce((a, q) => a + q[1], 0) / n];
  // ímã: no meio da face do chanfro de cada canto, olhando para a esfera (para fora, pela diagonal)
  const magnets = P.map((_, i): P2 => [(outline[2 * i][0] + outline[2 * i + 1][0]) / 2, (outline[2 * i][1] + outline[2 * i + 1][1]) / 2]);
  const magnetDirs = bis.map((b): P2 => [-b[0], -b[1]]);
  // nervuras: em X na placa de 4 lados longa (como a P6x12); nas criadas grandes, das pontas ao centro
  const cornerIn = (i: number): P2 => {
    const a = inner[2 * i];
    const b = inner[2 * i + 1];
    return a && b ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : P[i];
  };
  const longSide = Math.max(...sides);
  const M = s.modulo_mm ?? 14.87;
  const ribs: [P2, P2][] = [];
  if (longSide > 9 * M) {
    if (n === 4) ribs.push([cornerIn(0), cornerIn(2)], [cornerIn(1), cornerIn(3)]);
    else for (let i = 0; i < n; i++) ribs.push([cornerIn(i), mid]);
  }
  // blocos no meio dos lados de 12M (só nas placas do kit: onde fica a esfera do meio do lado)
  const blocks: P2[][] = [];
  if (piece?.origin !== "user") {
    const w = s.placa_encaixe_mm ?? 10;
    const depth = aba + w * 0.55;
    P.forEach((a, i) => {
      const b = P[(i + 1) % n];
      if (sides[i] < 10 * M) return;
      const d = unit2(sub2(b, a));
      const inward: P2 = [-d[1], d[0]]; // anti-horário: para dentro é a esquerda
      const m: P2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const p0 = along(m, d, -w / 2);
      const p1 = along(m, d, w / 2);
      blocks.push([p0, p1, along(p1, inward, depth), along(p0, inward, depth)]);
    });
  }
  const front = Math.min(s.placa_fundo_mm ?? 1.5, t * 0.6);
  // o ímã cabe na face do chanfro (largura c·√2, altura = espessura)
  const magnetD = Math.min(s.placa_ima_diametro_mm ?? 3, c * Math.SQRT2 * 0.8, t * 0.8);
  const out = { outline, inner, ribs, magnets, magnetDirs, blocks, t, front, rib: s.placa_nervura_mm ?? 1.6, magnetD };
  if (ccw) return out;
  // volta ao sentido dos cantos recebidos (o desenho usa a mesma base)
  return { ...out, outline: [...outline].reverse(), inner: [...inner].reverse(), magnets: [...magnets].reverse(), magnetDirs: [...magnetDirs].reverse() };
}
