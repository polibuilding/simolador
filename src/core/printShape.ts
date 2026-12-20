// Peças criadas para imprimir em 3D (2.0.0-beta.19, regra P8): a forma plana de cada uma e a conferência de que o
// superímã cabe nela. Fica no núcleo (sem a biblioteca de sólidos) para a paleta já saber, antes de gerar o STL, se a
// peça dá para imprimir e, se não, por quê.
//
// RC criada (L11): lisa em todos os lados, com a espessura da RC90 (`rc90_espessura_mm`). No plano das duas molas:
// afastada o raio da mola de cada uma; a face de dentro é o chanfro que encosta na esfera, tangente a ela (na
// bissetriz do ângulo); cada perna vai `rc90_cateto_mm` além do chanfro, ao longo da mola. O furo do ímã sai do meio
// do chanfro, na direção oposta à esfera, no meio da espessura. Quanto mais fechado o ângulo, mais estreito o chanfro:
// abaixo de um certo ângulo o ímã não cabe e a peça não dá para fazer.
import type { Catalog } from "./catalog";
import { plateShape, type P2 } from "./plateShape";

/** parede mínima de cada lado do furo (mm) */
export const PRINT_SIDE = 0.4;
/** material atrás do fundo do furo (mm) */
export const PRINT_WALL = 1.2;

const DEG = Math.PI / 180;
const fmt = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 1 });

export interface Magnet {
  d: number;
  h: number;
}

export function magnetOf(cat: Catalog): Magnet {
  const s = cat.settings as unknown as Record<string, number>;
  return { d: s.ima_impressao_diametro_mm ?? 3, h: s.ima_impressao_altura_mm ?? 2 };
}

export interface RcPrint {
  /** contorno (mm, anti-horário) no plano das molas: chanfro de dentro, perna 1, ponta, perna 2 */
  outline: P2[];
  /** espessura (mm) */
  t: number;
  /** furo do ímã: centro (no chanfro), direção para dentro da peça, diâmetro e profundidade */
  hole: { at: P2; dir: P2; d: number; h: number };
  /** largura do chanfro e profundidade da peça atrás dele, na bissetriz (mm) */
  face: number;
  depth: number;
}

/** Forma da RC criada `code` para imprimir; `error` diz por que não dá (o ímã não cabe, ângulo aberto demais). */
export function rcPrintShape(cat: Catalog, code: string): { shape?: RcPrint; error?: string } {
  const p = cat.pieces[code];
  const deg = Number((p?.geometry as { angleDeg?: number } | undefined)?.angleDeg);
  if (p?.origin !== "user" || p.type !== "connector" || !Number.isFinite(deg)) return { error: `${code} não é uma RC criada.` };
  const s = cat.settings;
  const R = s.esfera_diametro_mm / 2;
  const a = s.barra_diametro_mm / 2;
  const leg = s.rc90_cateto_mm;
  const t = (s as unknown as Record<string, number>).rc90_espessura_mm ?? 6;
  const mag = magnetOf(cat);
  const h = (deg / 2) * DEG;
  if (deg >= 179) return { error: `A ${code} é quase reta: nesse ângulo vale a CC, não uma RC.` };
  // canto de dentro, sobre a reta afastada `a` da 1ª mola, onde ela cruza o chanfro (tangente à esfera na bissetriz)
  const xi = (R - a * Math.sin(h)) / Math.cos(h);
  const b: P2 = [Math.cos(h), Math.sin(h)];
  const in1: P2 = [xi, a];
  const refl = (q: P2): P2 => {
    const k = 2 * (q[0] * b[0] + q[1] * b[1]);
    return [k * b[0] - q[0], k * b[1] - q[1]];
  };
  const in2 = refl(in1);
  const out1: P2 = [in1[0] + leg, in1[1]];
  const out2: P2 = [in2[0] + leg * Math.cos(deg * DEG), in2[1] + leg * Math.sin(deg * DEG)];
  // largura do chanfro: positiva só se o canto 1 fica do lado da 1ª mola (senão as duas faces se cruzam)
  const half = xi * Math.sin(h) - a * Math.cos(h);
  const face = 2 * half;
  const at: P2 = [R * b[0], R * b[1]];
  // profundidade atrás do chanfro, na bissetriz, até a ponta (o lado entre as duas pernas)
  const ex = out2[0] - out1[0];
  const ey = out2[1] - out1[1];
  const den = b[0] * ey - b[1] * ex;
  const depth = Math.abs(den) < 1e-9 ? Infinity : ((out1[0] - at[0]) * ey - (out1[1] - at[1]) * ex) / den;
  const shape: RcPrint = { outline: [in1, out1, out2, in2], t, hole: { at, dir: b, d: mag.d, h: mag.h }, face: Math.max(0, face), depth };
  const need = mag.d + 2 * PRINT_SIDE;
  const ima = `ímã de ${fmt(mag.d)} × ${fmt(mag.h)} mm`;
  const tail = "Use um ímã menor (Configurações › Medidas gerais) ou outro ângulo.";
  if (face < need) return { shape, error: `A ${code} não dá para imprimir com o ${ima}: nesse ângulo, a face que encosta na esfera tem ${fmt(Math.max(0, face))} mm, e o furo precisa de ${fmt(need)} mm. ${tail}` };
  if (t < need) return { shape, error: `A ${code} não dá para imprimir com o ${ima}: a peça tem ${fmt(t)} mm de espessura, e o furo precisa de ${fmt(need)} mm. ${tail}` };
  if (depth < mag.h + PRINT_WALL) return { shape, error: `A ${code} não dá para imprimir com o ${ima}: atrás da face da esfera há ${fmt(depth)} mm, e o furo precisa de ${fmt(mag.h + PRINT_WALL)} mm. ${tail}` };
  return { shape };
}

/** A placa criada `code` dá para imprimir com o ímã das Configurações? (`error` diz por que não). */
export function platePrintCheck(cat: Catalog, code: string): { error?: string } {
  const p = cat.pieces[code];
  if (p?.origin !== "user" || p.type !== "plate" || !p.outline) return { error: `${code} não é uma placa criada.` };
  const M = cat.settings.modulo_mm;
  const sh = plateShape(cat, code, p.outline.map(([x, y]) => [x * M, y * M] as P2));
  const mag = magnetOf(cat);
  const need = mag.d + 2 * PRINT_SIDE;
  const ima = `ímã de ${fmt(mag.d)} × ${fmt(mag.h)} mm`;
  const tail = "Use um ímã menor (Configurações › Medidas gerais).";
  const n = sh.magnets.length;
  let worst = Infinity;
  for (let i = 0; i < n; i++) {
    const [q0, q1] = [sh.outline[2 * i], sh.outline[2 * i + 1]];
    worst = Math.min(worst, Math.hypot(q1[0] - q0[0], q1[1] - q0[1]));
  }
  if (worst < need) return { error: `A ${code} não dá para imprimir com o ${ima}: o chanfro mais estreito tem ${fmt(worst)} mm, e o furo precisa de ${fmt(need)} mm. ${tail}` };
  if (sh.t < need) return { error: `A ${code} não dá para imprimir com o ${ima}: a placa tem ${fmt(sh.t)} mm de espessura, e o furo precisa de ${fmt(need)} mm. ${tail}` };
  return {};
}

/** Qualquer peça criada que dá para imprimir: placa ou RC. `null` = a peça não tem impressão (barra, tirante). */
export function printCheck(cat: Catalog, code: string): { error?: string } | null {
  const p = cat.pieces[code];
  if (p?.origin !== "user") return null;
  if (p.type === "plate" && p.outline) return platePrintCheck(cat, code);
  if (p.type === "connector" && Number.isFinite(Number((p.geometry as { angleDeg?: number } | undefined)?.angleDeg))) return { error: rcPrintShape(cat, code).error };
  return null;
}
