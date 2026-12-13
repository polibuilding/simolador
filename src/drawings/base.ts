// Pranchas: o que todas as folhas usam (tamanho do papel, textos, cotas, eixos, títulos e marcadores dos desenhos).
import type { Catalog } from "../core/catalog";
import type { InventoryConfig } from "../core/inventory";
import { boardsOf, type Model, type Vec3 } from "../core/model";
import { boardCorners } from "../core/boards";
import type { SheetMeta, SheetShow, SheetView } from "../core/serialization";
import { CUSTOM_MAX, CUSTOM_MIN, PAPER, PEN, type PaperName, type Prim, type Pt } from "./prims";
import { bounds, world, type Item } from "./views";

export interface SheetInput {
  cat: Catalog;
  model: Model;
  inventory: InventoryConfig;
  name: string;
  /** carimbo: título, folha, escala, o que mostrar, arranjo e cortes */
  meta: SheetMeta;
  date?: Date;
  /** quem gerou (aba Perfil das configurações): sai no rodapé da capa */
  author?: string;
  /** foto isométrica renderizada para a capa; sem ela, a capa usa o desenho em linhas */
  isoImage?: { url: string; aspect: number } | null;
  /** logos do carimbo (Mola e equipe), lado a lado no canto inferior esquerdo; sem elas, o hexágono */
  logos?: { url: string; aspect: number }[];
  /** fotos dos desenhos renderizados, por RenderRequest.key (null: não deu para renderizar; fica em linhas) */
  renders?: Record<string, string | null>;
}

/** Tudo ligado: o padrão da barra de cima. */
export const SHOW_ALL: SheetShow = { markers: true, labels: true, axes: true, dims: true, render: false };

/**
 * Pedido de foto da cena 3D para um desenho renderizado: câmera paralela olhando no sentido de −(right × up), com o
 * quadro [h0, h1] × [v0, v1] (mm reais, nas coordenadas do desenho). `clip`: some o que tiver normal·p > max
 * (planta: o que fica acima do pavimento; corte: o que fica entre a linha e quem olha).
 */
export interface RenderRequest {
  key: string;
  right: Vec3;
  up: Vec3;
  h0: number;
  h1: number;
  v0: number;
  v1: number;
  /** largura da imagem (px) */
  px: number;
  clip?: { normal: Vec3; max: number };
}

/** px por mm de papel nas fotos dos desenhos renderizados (≈ 200 dpi) */
export const RENDER_PX_MM = 8;

export const SCALES = [1, 2, 2.5, 5, 10, 20];
export const MARGIN = 10;
export const TB_H = 16; // altura do carimbo
export const BAR_W = 12; // faixa da escala gráfica, na direita da folha
// folha atual (definida no começo de buildSheets)
export let PAPER_NAME: PaperName = "A3";
export let PG = { ...PAPER.A3 };
export let AREA = { x0: MARGIN, y0: MARGIN, x1: PG.w - MARGIN - BAR_W, y1: PG.h - MARGIN - TB_H - 4 };

/** Tamanho da folha escolhida (a personalizada fica entre CUSTOM_MIN e CUSTOM_MAX). */
export function paperSize(meta: Pick<SheetMeta, "paper" | "custom">): { name: PaperName; w: number; h: number } {
  const name = meta.paper ?? "A3";
  if (name !== "custom") return { name, ...PAPER[name] };
  const clamp = (v: number) => Math.min(CUSTOM_MAX, Math.max(CUSTOM_MIN, Math.round(v)));
  return { name, w: clamp(meta.custom?.w ?? 420), h: clamp(meta.custom?.h ?? 297) };
}
export function setPaper(meta: SheetMeta) {
  const p = paperSize(meta);
  PAPER_NAME = p.name;
  PG = { w: p.w, h: p.h };
  AREA = { x0: MARGIN, y0: MARGIN, x1: PG.w - MARGIN - BAR_W, y1: PG.h - MARGIN - TB_H - 4 };
}
/** marca as primitivas como um bloco arrastável */
export const tagged = (prims: Prim[], group: string): Prim[] => prims.map((p) => (p.group ? p : { ...p, group }));

export const LABEL: Partial<Record<Item["kind"], string>> = {
  "bar-v": "PILAR",
  node: "LIGAÇÃO",
  base: "LIGAÇÃO DE BASE",
  rc90: "LIGAÇÃO RÍGIDA",
  cc: "LIGAÇÃO CONTÍNUA",
  cable: "CONTRAVENTAMENTO",
  rope: "CABO",
  "plate-v": "PAREDE",
  "plate-h": "LAJE",
};
export const PLAN_LABELS: Item["kind"][] = ["base", "rc90", "cable", "rope", "plate-h", "plate-v", "cc"];
export const ELEV_LABELS: Item["kind"][] = ["cable", "rope", "bar-v", "node", "rc90", "cc", "base", "plate-v"];

export const fmtScale = (n: number) => `1/${String(n).replace(".", ",")}`;
export const letters = (i: number) => (i < 26 ? String.fromCharCode(65 + i) : `A${String.fromCharCode(65 + i - 26)}`);

// ---------------- níveis e eixos ----------------

export interface Level {
  y: number;
  name: string;
  planTitle: [string, string];
}

export function levelsOf(model: Model, cat: Catalog): Level[] {
  const W = world(cat);
  const r = (y: number) => Math.round(y * 100) / 100;
  const Y = (id: string) => r(W.pos(model.nodes[id].pos)[1]);
  // pavimento = nível com viga ou laje (nós soltos de barras inclinadas não viram planta); mais o térreo e o topo
  const set = new Set<number>();
  for (const m of Object.values(model.members)) if (cat.pieces[m.code]?.type === "bar" && Y(m.a) === Y(m.b)) set.add(Y(m.a));
  for (const p of Object.values(model.plates)) {
    const ys = p.corners.map(Y);
    if (ys.every((y) => y === ys[0])) set.add(ys[0]);
  }
  const all = Object.values(model.nodes).map((n) => r(W.pos(n.pos)[1]));
  if (all.length) (set.add(Math.min(...all)), set.add(Math.max(...all)));
  const ys = [...set].sort((a, b) => a - b);
  return ys.map((y, i) => ({
    y,
    name: i === 0 ? "PAV. TÉRREO" : i === ys.length - 1 && ys.length > 1 ? "COBERTURA" : `${i}º PAVIMENTO`,
    planTitle: i === ys.length - 1 && ys.length > 1 ? ["PLANTA DE", "COBERTURA"] : ["PLANTA BAIXA", i === 0 ? "PAV. TÉRREO" : `${i}º PAVIMENTO`],
  }));
}

/** Contorno de cada chapa em planta (mm, h = x, v = −z). */
export function boardFrames(model: Model, cat: Catalog): Pt[][] {
  const W = world(cat);
  return boardsOf(model).map((b) => boardCorners(cat, b).map(([x, z]) => [x * W.M, -z * W.M] as Pt));
}

export function axesOf(model: Model, cat: Catalog) {
  const W = world(cat);
  const uniq = (arr: number[]) => [...new Set(arr.map((v) => Math.round(v * 100) / 100))].sort((a, b) => a - b);
  const xs = uniq(Object.values(model.nodes).map((n) => W.pos(n.pos)[0]));
  const zs = uniq(Object.values(model.nodes).map((n) => W.pos(n.pos)[2]));
  return { xs: xs.map((x, i) => ({ x, label: letters(i) })), zs: zs.map((z, i) => ({ z, label: String(i + 1) })) };
}

// ---------------- encaixe de uma vista num quadro ----------------

export type Cell = SheetView["cell"];

export interface Placed {
  to: (q: [number, number]) => Pt;
  s: number; // escala (papel/real)
  box: { x0: number; x1: number; y0: number; y1: number }; // limites em papel
}

/** Centraliza os limites (mm reais) dentro do quadro (mm papel). */
export function place(b: ReturnType<typeof bounds>, cell: Cell, n: number): Placed {
  const s = 1 / n;
  const cx = cell.x + cell.w / 2;
  const cy = cell.y + cell.h / 2;
  const bx = (b.x0 + b.x1) / 2;
  const by = (b.y0 + b.y1) / 2;
  const to = (q: [number, number]): Pt => [cx + (q[0] - bx) * s, cy - (q[1] - by) * s];
  const p0 = to([b.x0, b.y1]);
  const p1 = to([b.x1, b.y0]);
  return { to, s, box: { x0: p0[0], y0: p0[1], x1: p1[0], y1: p1[1] } };
}

export const paint = (items: Item[], P: Placed): Prim[] =>
  [...items].sort((a, b) => a.depth - b.depth || a.order - b.order).flatMap((it) => it.draw(P.to, P.s));

// ---------------- anotações ----------------

export const txt = (p: Pt, s: string, size: number, o: Partial<Extract<Prim, { t: "text" }>> = {}): Prim => ({
  t: "text", p, s, size, layer: "MOLA-TEXTO", fill: "#000", ...o,
});

export function bubble(c: Pt, label: string): Prim[] {
  return [
    { t: "circle", c, r: 2.4, fill: "#fff", stroke: "#000", pen: PEN.part, layer: "MOLA-EIXO" },
    txt([c[0], c[1] + 0.95], label, 2.6, { bold: true, anchor: "middle", layer: "MOLA-EIXO" }),
  ];
}

export const axisLine = (a: Pt, b: Pt): Prim => ({ t: "line", a, b, stroke: "#8a8a8a", pen: PEN.thin, dash: "center", layer: "MOLA-EIXO" });

// ---------------- cotas ----------------
export const mmText = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const tick = (c: Pt): Prim => ({ t: "line", a: [c[0] - 0.9, c[1] + 0.9], b: [c[0] + 0.9, c[1] - 0.9], stroke: "#000", pen: PEN.part, layer: "MOLA-COTA" });
/** Corrente de cotas horizontal na altura y (papel): pontos em x (papel) e valores reais entre eles (mm). */
export function dimChainH(xs: Pt[], y: number, values: number[], below = false): Prim[] {
  if (xs.length < 2) return [];
  const out: Prim[] = [{ t: "line", a: [xs[0][0] - 1.2, y], b: [xs[xs.length - 1][0] + 1.2, y], stroke: "#000", pen: PEN.thin, layer: "MOLA-COTA" }];
  xs.forEach((p) => {
    out.push(tick([p[0], y]));
    out.push({ t: "line", a: [p[0], y - 1.4], b: [p[0], y + 1.4], stroke: "#000", pen: PEN.thin, layer: "MOLA-COTA" });
  });
  for (let i = 0; i < xs.length - 1; i++) {
    const w = xs[i + 1][0] - xs[i][0];
    if (w < 7.5) continue; // vão estreito demais para o número
    out.push(txt([(xs[i][0] + xs[i + 1][0]) / 2, below ? y + 2.8 : y - 0.8], mmText(values[i]), 2, { anchor: "middle", layer: "MOLA-COTA" }));
  }
  return out;
}
/** Corrente de cotas vertical em x (papel). `ys` em ordem de cima para baixo na folha. */
export function dimChainV(ys: number[], x: number, values: number[], right = false): Prim[] {
  if (ys.length < 2) return [];
  const out: Prim[] = [{ t: "line", a: [x, ys[0] - 1.2], b: [x, ys[ys.length - 1] + 1.2], stroke: "#000", pen: PEN.thin, layer: "MOLA-COTA" }];
  ys.forEach((y) => {
    out.push(tick([x, y]));
    out.push({ t: "line", a: [x - 1.4, y], b: [x + 1.4, y], stroke: "#000", pen: PEN.thin, layer: "MOLA-COTA" });
  });
  for (let i = 0; i < ys.length - 1; i++) {
    const h = ys[i + 1] - ys[i];
    if (h < 7.5) continue;
    const ty = (ys[i] + ys[i + 1]) / 2;
    const tx = right ? x + 2.6 : x - 0.8;
    out.push(txt([tx, ty], mmText(values[i]), 2, { anchor: "middle", rot: right ? 90 : -90, layer: "MOLA-COTA" }));
  }
  return out;
}

/** Chamadas: uma por tipo de peça, com linha até a coluna de textos à direita. */
export function callouts(
  items: Item[], kinds: Item["kind"][], P: Placed, colX: number, yMin: number, yMax: number,
  key = "", moved: Record<string, [number, number]> = {},
): Prim[] {
  const picks: { label: string; at: Pt }[] = [];
  for (const k of kinds) {
    const cand = items.filter((i) => i.kind === k);
    if (!cand.length || !LABEL[k]) continue;
    cand.sort((a, b) => b.depth - a.depth || b.anchor[0] - a.anchor[0]);
    picks.push({ label: LABEL[k]!, at: P.to(cand[0].anchor) });
  }
  picks.sort((a, b) => a.at[1] - b.at[1]);
  // posições dos textos: na altura da peça, com 6 mm de folga entre eles e dentro de [yMin, yMax]
  const GAP = 6;
  const ys = picks.map((p) => Math.min(yMax, Math.max(yMin, p.at[1])));
  for (let i = 1; i < ys.length; i++) ys[i] = Math.max(ys[i], ys[i - 1] + GAP);
  const over = ys.length ? ys[ys.length - 1] - yMax : 0;
  if (over > 0) for (let i = ys.length - 1; i >= 0; i--) ys[i] = Math.min(ys[i] - (i === ys.length - 1 ? over : 0), i < ys.length - 1 ? ys[i + 1] - GAP : Infinity);
  const out: Prim[] = [];
  picks.forEach((p, i) => {
    // etiqueta arrastada na tela: desloca o texto e o cotovelo; a ponta continua na peça
    const tag = `${key}|${p.label}`;
    const [dx, dy] = moved[tag] ?? [0, 0];
    const y = ys[i] + dy;
    const cx = colX + dx;
    const elbow: Pt = [cx - 8, y];
    out.push({ t: "line", a: p.at, b: elbow, stroke: "#000", pen: PEN.thin, layer: "MOLA-TEXTO" });
    out.push({ t: "line", a: elbow, b: [cx, y], stroke: "#000", pen: PEN.thin, layer: "MOLA-TEXTO" });
    out.push({ t: "circle", c: p.at, r: 0.45, fill: "#000", stroke: null, layer: "MOLA-TEXTO" });
    out.push(txt([cx + 1.5, y + 0.8], p.label, 2.2, { bold: true, tag }));
  });
  return out;
}

/** Título do desenho: nome, subtítulo (os dois se editam clicando na tela) e escala. */
export function viewTitle(at: Pt, title: string, sub: string, n: number | null, id: string): Prim[] {
  return [
    txt(at, title, 4.4, { bold: true, edit: `vt:${id}` }),
    txt([at[0], at[1] + 5.2], sub, 3.3, { edit: `vs:${id}` }),
    txt([at[0], at[1] + 9.4], n === null ? "SEM ESCALA" : `ESCALA: ${fmtScale(n)}`, 2.3),
  ];
}

/** Marcador de vista: triângulo apontando para a planta com "VISTA" e a letra. */
export function viewMarker(c: Pt, dir: "up" | "down" | "left" | "right", letter: string): Prim[] {
  const k = 4.2;
  const tri: Record<string, Pt[]> = {
    up: [[c[0] - k * 1.6, c[1] + k * 0.6], [c[0] + k * 1.6, c[1] + k * 0.6], [c[0], c[1] - k * 0.8]],
    down: [[c[0] - k * 1.6, c[1] - k * 0.6], [c[0] + k * 1.6, c[1] - k * 0.6], [c[0], c[1] + k * 0.8]],
    left: [[c[0] + k * 0.6, c[1] - k * 1.6], [c[0] + k * 0.6, c[1] + k * 1.6], [c[0] - k * 0.8, c[1]]],
    right: [[c[0] - k * 0.6, c[1] - k * 1.6], [c[0] - k * 0.6, c[1] + k * 1.6], [c[0] + k * 0.8, c[1]]],
  };
  const vertical = dir === "up" || dir === "down";
  const lt: Pt = vertical ? [c[0], c[1] + (dir === "up" ? 0.4 : -0.4)] : [c[0] + (dir === "left" ? 0.3 : -0.3), c[1] + 0.9];
  const vt: Pt = vertical ? [c[0], c[1] + (dir === "up" ? 5.6 : -3.6)] : [c[0] + (dir === "left" ? 4.8 : -4.8), c[1] + 0.9];
  return [
    { t: "poly", pts: tri[dir], closed: true, fill: "#fff", stroke: "#000", pen: PEN.part, layer: "MOLA-TEXTO" },
    txt(lt, letter, 2.4, { bold: true, anchor: "middle" }),
    txt(vt, "VISTA", 1.6, { anchor: "middle", ...(vertical ? {} : { rot: dir === "left" ? -90 : 90 }) }),
  ];
}

// ---------------- textos que precisam caber num quadro ----------------

/** Largura aproximada (mm) de um texto em Arial, em maiúsculas. */
export const textW = (s: string, size: number, bold = false) => s.length * size * (bold ? 0.66 : 0.6);

/** Quebra os itens em linhas de no máximo `maxW` mm, separados por " · ". */
export function wrap(entries: string[], maxW: number, size: number, sep = "  ·  "): string[] {
  const lines: string[] = [];
  let cur = "";
  for (const e of entries) {
    const cand = cur ? cur + sep + e : e;
    if (!cur || textW(cand, size) <= maxW) cur = cand;
    else (lines.push(cur), (cur = e));
  }
  if (cur) lines.push(cur);
  return lines;
}

/** Linhas e tamanho de letra para os itens caberem em `maxW` × `maxH` (diminui a letra até `min`). */
export function fitBlock(entries: string[], maxW: number, maxH: number, size0: number, min = 1.5) {
  let size = size0;
  for (;;) {
    const lines = wrap(entries, maxW, size);
    if ((lines.length * size * 1.35 <= maxH && lines.every((l) => textW(l, size) <= maxW)) || size * 0.9 < min) {
      const max = Math.max(1, Math.floor(maxH / (size * 1.35)));
      return { size, lines: lines.length > max ? [...lines.slice(0, max - 1), `${lines[max - 1]} …`] : lines };
    }
    size *= 0.9;
  }
}

/** Texto numa linha: diminui a letra até caber em `maxW`. */
export const fitSize = (s: string, maxW: number, size: number, bold = false, min = 1.6) =>
  Math.max(min, Math.min(size, (maxW / Math.max(1, textW(s, size, bold))) * size));

// ---------------- carimbo ----------------

export interface PageInfo {
  number: number;
  total: number;
  /** nomes curtos dos desenhos da prancha ("PB 1º PAVIMENTO", "VISTA-A"…) */
  entries: string[];
  /** escalas dos desenhos da prancha (vazio: sem escala, como a capa) */
  scales: number[];
}
