// Conjunto de pranchas no padrão do Desafio Poli-USP 2022 (docs/plano-simolador.md, seção 6b):
// capa (isométrica + lista de peças) · plantas por pavimento · vistas A–D · cortes.
// O arranjo nasce automático (plantas 2×2 por folha, vistas 2 por folha) e o usuário pode mexer nele: inserir, tirar
// e mudar desenhos de prancha. O arranjo mexido fica no carimbo do projeto (SheetMeta.layouts), por tamanho de folha.
import type { Catalog } from "../core/catalog";
import { currentLang, tr } from "../ui/i18n";
import { ballsPerRoll, ropePlan, ropeSpec } from "../core/rope";
import { boardsOf, type Model, type Vec3 } from "../core/model";
import { boardCorners } from "../core/boards";
import type { IsoCorner, SheetCut, SheetLayout, SheetMeta, SheetShow, SheetView } from "../core/serialization";
import { GRAY, PEN, movePrim, type PaperName, type Prim, type Pt, type Sheet } from "./prims";
import { bounds, cutProjector, isoProjector, itemsFor, projector, world, type Item, type Projector, type ViewId } from "./views";
import { AREA, axesOf, axisLine, boardFrames, bubble, callouts, Cell, dimChainH, dimChainV, ELEV_LABELS, Level, levelsOf, mmText, paint, PAPER_NAME, PG, place, Placed, PLAN_LABELS, RENDER_PX_MM, RenderRequest, SCALES, setPaper, SheetInput, SHOW_ALL, tagged, txt, viewMarker, viewTitle } from "./base";
import { scaleBars, titleBlock } from "./titleBlock";
import { coverDrawing } from "./cover";
export { SHOW_ALL, fmtScale, levelsOf, paperSize, type Level, type RenderRequest, type SheetInput } from "./base";

function grid() {
  return { cols: AREA.x1 - AREA.x0 >= 300 ? 2 : 1, rows: AREA.y1 - AREA.y0 >= 200 ? 2 : 1 };
}
function planCells(): Cell[] {
  // folhas grandes: quatro plantas (2×2); A4: uma por folha (para manter a escala)
  const { cols, rows } = grid();
  const w = (AREA.x1 - AREA.x0) / cols;
  const h = (AREA.y1 - AREA.y0) / rows;
  return Array.from({ length: cols * rows }, (_, i) => ({ x: AREA.x0 + (i % cols) * w, y: AREA.y0 + Math.floor(i / cols) * h, w, h }));
}
function elevCells(): Cell[] {
  // folhas grandes: duas vistas lado a lado; A4: uma por folha
  const { cols } = grid();
  const w = (AREA.x1 - AREA.x0) / cols;
  return Array.from({ length: cols }, (_, i) => ({ x: AREA.x0 + i * w, y: AREA.y0, w, h: AREA.y1 - AREA.y0 }));
}

/** A folha inteira (menos o carimbo). */
const pageCell = (): Cell => ({ x: AREA.x0, y: AREA.y0, w: AREA.x1 - AREA.x0, h: AREA.y1 - AREA.y0 });

// espaço reservado dentro de cada quadro (mm de papel)
const PLAN_PAD = { left: 14, right: 44, top: 14, bottom: 22 };
const ELEV_PAD = { left: 34, right: 52, top: 22, bottom: 34 };

function inner(cell: Cell, pad: typeof PLAN_PAD) {
  return { x: cell.x + pad.left, y: cell.y + pad.top, w: cell.w - pad.left - pad.right, h: cell.h - pad.top - pad.bottom };
}

function planItems(cat: Catalog, model: Model, levelY: number, isGround: boolean, levels: number[] = []): Item[] {
  const all = itemsFor(cat, model, projector("plan"));
  const near = (y?: number) => y !== undefined && Math.abs(y - levelY) < 0.5;
  // peça inclinada: aparece na planta do primeiro nível em que ela chega (o da ponta de cima ou o seguinte)
  const arrival = (top?: number) => {
    if (top === undefined) return false;
    const lv = levels.find((y) => y >= top - 0.5);
    return lv !== undefined ? Math.abs(lv - levelY) < 0.5 : near(top);
  };
  return all.filter((it) => {
    if (it.kind === "base") return isGround;
    if (it.kind === "node") return near(it.level);
    if (it.kind === "plate-h" || it.kind === "bar-h") return near(it.level);
    if (it.kind === "bar-v" || it.kind === "cable" || it.kind === "rope") return it.top !== undefined && Math.abs((it.top ?? 0) - (it.level ?? 0)) > 0.5 ? arrival(it.top) : near(it.level);
    if (it.kind === "plate-v") return near(it.level);
    if (it.kind === "rc90" || it.kind === "cc") return near(it.level);
    return false;
  });
}

/** Inclui o topo da chapa (v = 0) nos limites de uma vista. */
const withGround = (b: ReturnType<typeof bounds>) => ({ ...b, y0: Math.min(b.y0, 0) });

function computeScale(input: SheetInput): number {
  const fixed = input.meta.scale ?? input.cat.settings.prancha_escala;
  if (typeof fixed === "number" && fixed > 0) return fixed;
  const { cat, model } = input;
  if (model.flat !== undefined) {
    // modo 2D (T8): só a elevação, na folha inteira
    const b = withGround(bounds(itemsFor(cat, model, projector("A"))));
    const c = inner(pageCell(), ELEV_PAD);
    return SCALES.find((n) => (b.x1 - b.x0) / n <= c.w && (b.y1 - b.y0) / n <= c.h) ?? SCALES[SCALES.length - 1];
  }
  const plan = bounds(itemsFor(cat, model, projector("plan")), boardFrames(model, cat).flat());
  const pc = planCells()[0];
  const ec = elevCells()[0];
  const elev = (["A", "B"] as ViewId[]).map((v) => withGround(bounds(itemsFor(cat, model, projector(v)))));
  for (const n of SCALES) {
    const s = 1 / n;
    const planOk = (plan.x1 - plan.x0) * s <= pc.w - PLAN_PAD.left - PLAN_PAD.right && (plan.y1 - plan.y0) * s <= pc.h - PLAN_PAD.top - PLAN_PAD.bottom;
    const elevOk = elev.every((b) => (b.x1 - b.x0) * s <= ec.w - ELEV_PAD.left - ELEV_PAD.right && (b.y1 - b.y0) * s <= ec.h - ELEV_PAD.top - ELEV_PAD.bottom);
    if (planOk && elevOk) return n;
  }
  return SCALES[SCALES.length - 1];
}

// ---------------- desenhos ----------------

interface Ctx {
  input: SheetInput;
  levels: Level[];
  cuts: SheetCut[];
  /** fotos pedidas pelos desenhos renderizados */
  requests: RenderRequest[];
}

/**
 * Desenho renderizado: pede a foto da cena 3D vista por `pr` no quadro `rb` (mm reais) e, se ela já existe, devolve a
 * imagem no lugar das peças em linhas (cotas, eixos e indicações continuam por cima).
 */
function rendered(ctx: Ctx, pr: Projector, rb: ReturnType<typeof bounds>, P: Placed, clip?: RenderRequest["clip"]): Prim | null {
  // a projeção é linear: as linhas de p() dão os eixos da tela no mundo
  const col = (i: 0 | 1): Vec3 => [pr.p([1, 0, 0])[i], pr.p([0, 1, 0])[i], pr.p([0, 0, 1])[i]];
  const right = col(0);
  const up = col(1);
  const r2 = (x: number) => Math.round(x * 100) / 100 + 0; // + 0: sem −0
  const a = P.to([rb.x0, rb.y1]);
  const c = P.to([rb.x1, rb.y0]);
  const px = Math.min(3200, Math.max(200, Math.round((c[0] - a[0]) * RENDER_PX_MM)));
  const req: Omit<RenderRequest, "key"> = { right: right.map(r2) as Vec3, up: up.map(r2) as Vec3, h0: r2(rb.x0), h1: r2(rb.x1), v0: r2(rb.y0), v1: r2(rb.y1), px, ...(clip ? { clip: { normal: clip.normal.map(r2) as Vec3, max: r2(clip.max) } } : {}) };
  const key = JSON.stringify(req);
  ctx.requests.push({ key, ...req });
  const url = ctx.input.renders?.[key];
  return url ? { t: "image", x: a[0], y: a[1], w: c[0] - a[0], h: c[1] - a[1], href: url, layer: "MOLA-BASE" } : null;
}

/** Chave das etiquetas arrastadas de um desenho (a mesma das versões anteriores para plantas e vistas). */
const labelKey = (v: SheetView) => (v.kind === "plan" ? `planta ${v.id}` : v.id);

/** Linha de corte na planta: traço e ponto, pontas grossas e setas para o lado que se vê, com o número do corte. */
function cutLine(cut: SheetCut, P: Placed): Prim[] {
  const A = P.to([cut.a[0], -cut.a[1]]);
  const B = P.to([cut.b[0], -cut.b[1]]);
  const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
  if (L < 0.5) return [];
  const u: Pt = [(B[0] - A[0]) / L, (B[1] - A[1]) / L]; // ao longo da linha, no papel
  const w: Pt = [u[1], -u[0]]; // para onde se olha (no papel, z do mundo cresce para baixo)
  const at = (p: Pt, k: number, dir: Pt): Pt => [p[0] + dir[0] * k, p[1] + dir[1] * k];
  const a0 = at(A, -4, u);
  const b0 = at(B, 4, u);
  const label = /\d+/.exec(cut.name)?.[0] ?? cut.name;
  const out: Prim[] = [
    { t: "line", a: a0, b: b0, stroke: "#000", pen: PEN.thin, dash: "center", layer: "MOLA-EIXO" },
    { t: "line", a: a0, b: at(a0, 5, u), stroke: "#000", pen: PEN.ground, layer: "MOLA-TEXTO" },
    { t: "line", a: b0, b: at(b0, -5, u), stroke: "#000", pen: PEN.ground, layer: "MOLA-TEXTO" },
  ];
  for (const e of [a0, b0]) {
    const tip = at(e, 5, w);
    const side = (k: number): Pt => at(at(tip, -1.8, w), k, u);
    out.push({ t: "line", a: e, b: tip, stroke: "#000", pen: PEN.part, layer: "MOLA-TEXTO" });
    out.push({ t: "poly", pts: [tip, side(0.9), side(-0.9)], closed: true, fill: "#000", stroke: "#000", pen: PEN.thin, layer: "MOLA-TEXTO" });
    const t = at(at(e, 2.4, w), e === a0 ? -2.6 : 2.6, u);
    out.push(txt([t[0], t[1] + 1], label, 2.8, { bold: true, anchor: "middle" }));
  }
  return out;
}

/**
 * Corte numa vista que olha ao longo da linha dele (vista transversal): o plano do corte aparece de lado, como uma
 * linha vertical, com as pontas grossas, as setas para o lado que se vê e o número.
 */
function cutLineSide(cut: SheetCut, P: Placed, pr: Projector): Prim[] {
  const L = Math.hypot(cut.b[0] - cut.a[0], cut.b[1] - cut.a[1]);
  if (L < 1e-6) return [];
  const u: Vec3 = [(cut.b[0] - cut.a[0]) / L, 0, (cut.b[1] - cut.a[1]) / L];
  if (Math.abs(pr.p(u)[0]) > 1e-3) return []; // a vista não olha ao longo da linha
  const x = P.to([pr.p([cut.a[0], 0, cut.a[1]])[0], 0])[0];
  const look = Math.sign(pr.p([u[2], 0, -u[0]])[0]) || 1; // para onde o corte olha, no papel
  const top = P.box.y0 - 6;
  const bottom = P.to([0, 0])[1] + 5;
  const label = /\d+/.exec(cut.name)?.[0] ?? cut.name;
  const out: Prim[] = [
    { t: "line", a: [x, top], b: [x, bottom], stroke: "#000", pen: PEN.thin, dash: "center", layer: "MOLA-EIXO" },
    { t: "line", a: [x, top], b: [x, top + 5], stroke: "#000", pen: PEN.ground, layer: "MOLA-TEXTO" },
    { t: "line", a: [x, bottom], b: [x, bottom - 5], stroke: "#000", pen: PEN.ground, layer: "MOLA-TEXTO" },
  ];
  for (const y of [top, bottom]) {
    const tip: Pt = [x + 5 * look, y];
    out.push({ t: "line", a: [x, y], b: tip, stroke: "#000", pen: PEN.part, layer: "MOLA-TEXTO" });
    out.push({ t: "poly", pts: [tip, [tip[0] - 1.8 * look, y - 0.9], [tip[0] - 1.8 * look, y + 0.9]], closed: true, fill: "#000", stroke: "#000", pen: PEN.thin, layer: "MOLA-TEXTO" });
    out.push(txt([x + 2.6 * look, y === top ? y - 1.6 : y + 3.8], label, 2.8, { bold: true, anchor: "middle" }));
  }
  return out;
}

function planDrawing(ctx: Ctx, v: SheetView, n: number, sh: SheetShow): { prims: Prim[]; P: Placed } {
  const { cat, model } = ctx.input;
  const W = world(cat);
  const cell = v.cell;
  const levelY = v.level ?? 0;
  // planta cortada: o que fica entre o pavimento de baixo e o plano de corte, mais as seções cortadas
  const sec = v.section ? sectionModel(cat, model, levelY, ctx.levels.map((l) => l.y)) : null;
  const isGround = sec ? sec.ground : ctx.levels.length > 0 && Math.abs(ctx.levels[0].y - levelY) < 0.5;
  const items = sec
    ? [...itemsFor(cat, sec.model, projector("plan")).filter((it) => it.kind !== "base" || sec.ground), ...sec.sections]
    : planItems(cat, model, levelY, isGround, ctx.levels.map((l) => l.y));
  const frames = boardFrames(model, cat);
  const b = bounds([], frames.flat());
  const P = place(b, inner(cell, PLAN_PAD), n);
  const out: Prim[] = [];
  // contorno de cada chapa: grosso no térreo, fino nas outras plantas
  for (const frame of frames) {
    out.push({ t: "poly", pts: frame.map((q) => P.to(q)), closed: true, fill: null, stroke: isGround ? "#000" : GRAY.faint, pen: isGround ? PEN.ground : PEN.thin, layer: "MOLA-BASE" });
  }
  // ligações de base apagadas nas plantas de cima
  if (!isGround) {
    for (const nd of Object.values(model.nodes)) {
      if (nd.kind !== "support") continue;
      const w = W.pos(nd.pos);
      out.push({ t: "circle", c: P.to([w[0], -w[2]]), r: (cat.settings.gc_diametro_mm / 2) * P.s, fill: null, stroke: GRAY.faint, pen: PEN.thin, layer: "MOLA-BASE" });
    }
  }
  // eixos
  const { xs, zs } = axesOf(model, cat);
  if (sh.axes) {
    const top = P.box.y0 - 7;
    const bottom = P.box.y1 + 3;
    const left = P.box.x0 - 7;
    const right = P.box.x1 + 3;
    for (const a of xs) {
      const x = P.to([a.x, 0])[0];
      out.push(axisLine([x, top + 2.4], [x, bottom]), ...bubble([x, top], a.label));
    }
    for (const a of zs) {
      const y = P.to([0, -a.z])[1];
      out.push(axisLine([left + 2.4, y], [right, y]), ...bubble([left, y], a.label));
    }
  }
  // renderizada: a foto de cima, só do pavimento para baixo
  const plan = projector("plan");
  const img = sh.render ? rendered(ctx, plan, bounds(itemsFor(cat, model, plan), frames.flat()), P, { normal: [0, 1, 0], max: levelY + W.R + 3 }) : null;
  out.push(...(img ? [img] : paint(items, P)));
  // cotas entre eixos (em cima e à esquerda, junto das bolinhas) e totais (embaixo e à direita)
  if (sh.dims && xs.length > 1) {
    const px = xs.map((a) => P.to([a.x, 0]));
    const vals = xs.slice(1).map((a, i) => a.x - xs[i].x);
    out.push(...dimChainH(px, P.box.y0 - 3.2, vals));
    // total só quando há mais de um vão (com um só, repetiria o número); texto acima da linha, longe do marcador A
    if (vals.length > 1) out.push(...dimChainH([px[0], px[px.length - 1]], P.box.y1 + 5.5, [xs[xs.length - 1].x - xs[0].x]));
  }
  if (sh.dims && zs.length > 1) {
    const py = zs.map((a) => P.to([0, -a.z])[1]);
    const vals = zs.slice(1).map((a, i) => a.z - zs[i].z);
    out.push(...dimChainV(py, P.box.x0 - 3.2, vals));
    if (vals.length > 1) out.push(...dimChainV([py[0], py[py.length - 1]], P.box.x1 + 4, [zs[zs.length - 1].z - zs[0].z], true));
  }
  // marcadores de vista e linhas de corte
  if (sh.markers) {
    const mx = (P.box.x0 + P.box.x1) / 2;
    const my = (P.box.y0 + P.box.y1) / 2;
    // cada marcador se arrasta para perto ou para longe do desenho (só no eixo dele); o deslocamento fica em `labels`
    const moved = ctx.input.meta.labels ?? {};
    const marker = (at: Pt, dir: "up" | "down" | "left" | "right", L: string) => {
      const tag = `${labelKey(v)}|vista ${L}`;
      const axis = dir === "up" || dir === "down" ? "y" : "x";
      const o = moved[tag] ?? [0, 0];
      const c: Pt = axis === "y" ? [at[0], at[1] + o[1]] : [at[0] + o[0], at[1]];
      return viewMarker(c, dir, L).map((p) => ({ ...p, handle: tag, handleAxis: axis }) as Prim);
    };
    out.push(...marker([mx, P.box.y1 + 11], "up", "A"));
    out.push(...marker([mx, P.box.y0 - 13], "down", "C"));
    out.push(...marker([P.box.x0 - 13, my], "right", "B"));
    out.push(...marker([cell.x + cell.w - 4, my], "left", "D"));
    for (const c of ctx.cuts) out.push(...cutLine(c, P));
  }
  if (sh.labels) out.push(...callouts(items, PLAN_LABELS, P, P.box.x1 + 12, P.box.y0, P.box.y1, labelKey(v), ctx.input.meta.labels));
  return { prims: out, P };
}

/** Vista (A–D) ou corte: projeção de lado com níveis, eixos, cotas de altura e terreno. */
function elevationDrawing(
  ctx: Ctx, v: SheetView, n: number, sh: SheetShow, pr: Projector, model: Model, axes: { h: number; label: string }[], extra: Item[] = [],
  clip?: RenderRequest["clip"],
): { prims: Prim[]; P: Placed } {
  const { cat } = ctx.input;
  const cell = v.cell;
  const items = [...itemsFor(cat, model, pr), ...extra];
  const b = withGround(bounds(items));
  const P = place(b, inner(cell, ELEV_PAD), n);
  const out: Prim[] = [];
  const x0 = P.box.x0 - 10;
  const x1 = P.box.x1 + 6;
  // níveis
  for (const lv of ctx.levels) {
    const y = P.to([0, lv.y])[1];
    if (sh.axes) {
      out.push(axisLine([x0 - 2, y], [x1, y]));
      out.push(txt([cell.x + 3, y + 0.8], lv.name, 2.3));
    }
    if (sh.dims) out.push(txt([cell.x + 3, y + (sh.axes ? 3.6 : 0.8)], `+${mmText(lv.y)}`, 1.9, { layer: "MOLA-COTA" }));
  }
  // cotas de altura: do topo da chapa a cada nível (à direita da estrutura)
  if (sh.dims) {
    const hs = [0, ...ctx.levels.map((l) => l.y)].filter((h, i, a) => i === 0 || h > a[i - 1] + 0.01);
    const ys = hs.map((h) => P.to([0, h])[1]).reverse();
    const vals = hs.slice(1).map((h, i) => h - hs[i]).reverse();
    out.push(...dimChainV(ys, P.box.x1 + 8, vals, true));
  }
  // eixos
  if (sh.axes) {
    const top = P.box.y0 - 12;
    for (const a of axes) {
      const x = P.to([a.h, 0])[0];
      out.push(axisLine([x, top + 2.4], [x, P.box.y1 + 8]), ...bubble([x, top], a.label));
    }
  }
  // cotas entre eixos (entre as bolinhas e a estrutura) e total (abaixo da chapa)
  const sorted = [...axes].sort((p, q) => p.h - q.h);
  if (sh.dims && sorted.length > 1) {
    const px = sorted.map((a) => P.to([a.h, 0]));
    const vals = sorted.slice(1).map((a, i) => Math.abs(a.h - sorted[i].h));
    out.push(...dimChainH(px, P.box.y0 - 7, vals));
    if (vals.length > 1) out.push(...dimChainH([px[0], px[px.length - 1]], P.to([0, 0])[1] + 6, [Math.abs(sorted[sorted.length - 1].h - sorted[0].h)], true));
  }
  const img = sh.render ? rendered(ctx, pr, b, P, clip) : null;
  out.push(...(img ? [img] : paint(items, P)));
  // terreno (topo da chapa)
  const gy = P.to([0, 0])[1];
  out.push({ t: "line", a: [x0, gy], b: [x1 + 4, gy], stroke: "#000", pen: PEN.ground, layer: "MOLA-BASE" });
  // cortes vistos de lado (esta vista olha ao longo da linha deles)
  if (sh.markers) for (const c of ctx.cuts) if (c.id !== v.cut) out.push(...cutLineSide(c, P, pr));
  if (sh.labels) out.push(...callouts(items, ELEV_LABELS, P, P.box.x1 + 20, P.box.y0, P.box.y1, labelKey(v), ctx.input.meta.labels));
  return { prims: out, P };
}

function sideAxes(ctx: Ctx, pr: Projector, h: Vec3) {
  const { xs, zs } = axesOf(ctx.input.model, ctx.input.cat);
  if (Math.abs(h[0]) > 0.999) return xs.map((a) => ({ h: pr.p([a.x, 0, 0])[0], label: a.label }));
  if (Math.abs(h[2]) > 0.999) return zs.map((a) => ({ h: pr.p([0, 0, a.z])[0], label: a.label }));
  return [];
}

const SIDE_H: Record<"A" | "B" | "C" | "D", Vec3> = { A: [1, 0, 0], B: [0, 0, 1], C: [-1, 0, 0], D: [0, 0, -1] };

/** Isométrica de cada canto: de que lado de x e de z fica quem olha (A = frente, +z; D = direita, +x). */
const ISO_SIDE: Record<IsoCorner, [number, number]> = { AD: [1, 1], DC: [1, -1], CB: [-1, -1], BA: [-1, 1] };
const isoProj = (c: IsoCorner = "AD") => isoProjector(...ISO_SIDE[c]);

/** Itens e contorno das chapas de uma isométrica (mm reais na projeção). */
function isoParts(cat: Catalog, model: Model, corner?: IsoCorner) {
  const W = world(cat);
  const pr = isoProj(corner);
  const items = itemsFor(cat, model, pr);
  const boards = boardsOf(model).map((bd) => boardCorners(cat, bd).map(([x, z]) => pr.p([x * W.M, 0, z * W.M])).map(([h, v]) => [h, v] as Pt));
  return { pr, items, boards, b: bounds(items, boards.flat()) };
}

const ISO_PAD = { left: 10, right: 44, top: 10, bottom: 22 };

/** Isométrica (sem escala): chapas, peças e as indicações de peças. */
function isoDrawing(ctx: Ctx, v: SheetView, n: number, sh: SheetShow): Prim[] {
  const { cat, model } = ctx.input;
  const { pr, items, boards, b } = isoParts(cat, model, v.iso);
  const P = place(b, inner(v.cell, ISO_PAD), n);
  const img = sh.render ? rendered(ctx, pr, b, P) : null;
  const out: Prim[] = img
    ? [img]
    : [
        ...boards.map((pts) => ({ t: "poly", pts: pts.map((q) => P.to(q)), closed: true, fill: "#f2f2f2", stroke: "#000", pen: PEN.base, layer: "MOLA-BASE" }) as Prim),
        ...paint(items, P),
      ];
  if (sh.labels) out.push(...callouts(items, ELEV_LABELS, P, P.box.x1 + 14, P.box.y0, P.box.y1, labelKey(v), ctx.input.meta.labels));
  return out;
}

/** Título e subtítulo padrão de um desenho. */
function defaultTitle(ctx: Ctx, v: SheetView): [string, string] {
  const name = ctx.input.name.toUpperCase();
  if (v.kind === "plan" && v.section) return ["PLANTA BAIXA", heightText(v.level ?? 0, v.unit, ctx.input.cat.settings.modulo_mm)];
  if (v.kind === "plan") {
    const lv = ctx.levels.find((l) => Math.abs(l.y - (v.level ?? 0)) < 0.5);
    return lv ? [...lv.planTitle] : ["PLANTA BAIXA", `NÍVEL +${mmText(v.level ?? 0)}`];
  }
  if (v.kind === "cut") return [(ctx.cuts.find((c) => c.id === v.cut)?.name ?? "CORTE").toUpperCase(), name];
  if (v.kind === "iso") return [`ISOMÉTRICA ${(v.iso ?? "AD").split("").join("-")}`, name];
  if (ctx.input.model.flat !== undefined) return ["ELEVAÇÃO", name];
  return [`VISTA - ${v.kind}`, name];
}

/** Título e subtítulo de um desenho, com o que o usuário escreveu por cima do padrão. */
function titlesOf(ctx: Ctx, v: SheetView): [string, string] {
  const [t, s] = defaultTitle(ctx, v);
  const o = ctx.input.meta.views?.[v.id];
  return [o?.title?.trim() ? o.title : t, o?.sub?.trim() ? o.sub : s];
}

/** Nome curto para o carimbo: "PB 1º PAVIMENTO", "VISTA-A", "CORTE 1". */
function entryOf(v: SheetView, title: string, sub: string) {
  const t = title.toUpperCase().trim();
  if (v.kind === "plan" && v.section && /^ALTURA/i.test(sub)) return `${t.replace(/^PLANTA( BAIXA| DE)?(?=\s|$)/, "PB")} ${sub.replace(/^ALTURA\s*=\s*/i, "+")}`.trim();
  if (v.kind === "plan") return `${t.replace(/^PLANTA( BAIXA| DE)?(?=\s|$)/, "PB")} ${sub.toUpperCase()}`.trim();
  if (v.kind === "cut") return t;
  if (v.kind === "iso") return t.replace(/^ISOMÉTRICA/, "ISO");
  return t.replace(/\s*-\s*/, "-");
}

/** O que um desenho mostra: o da barra de cima ou, sem "global", o dele. */
const showOf = (meta: SheetMeta, id: string): SheetShow => meta.views?.[id]?.show ?? { ...SHOW_ALL, ...meta.show };

/** Desenho completo de uma vista: o bloco do desenho e o do título (arrastáveis). */
function viewDrawing(ctx: Ctx, v: SheetView, nGlobal: number): { prims: Prim[]; entry: string; n: number; scaled: boolean; P?: Placed; side?: Placed } | null {
  const n = v.n ?? nGlobal;
  const sh = showOf(ctx.input.meta, v.id);
  const [title, sub] = titlesOf(ctx, v);
  const { cat, model } = ctx.input;
  let body: Prim[];
  let titleAt: Pt;
  let placed: Placed | undefined;
  let side: Placed | undefined;
  if (v.kind === "plan") {
    const d = planDrawing(ctx, v, n, sh);
    body = d.prims;
    placed = d.P;
    titleAt = [v.cell.x + 2, v.cell.y + v.cell.h - 13];
  } else if (v.kind === "cut") {
    const cut = ctx.cuts.find((c) => c.id === v.cut);
    if (!cut) return null;
    const cm = cutModel(cat, model, cut);
    // renderizado: some o que fica entre a linha de corte e quem olha
    const d = cm.pr.depthAxis;
    const clip = { normal: d, max: cut.a[0] * d[0] + cut.a[1] * d[2] + 0.01 };
    const d2 = elevationDrawing(ctx, v, n, sh, cm.pr, cm.model, sideAxes(ctx, cm.pr, cm.h), cm.sections, clip);
    body = d2.prims;
    side = d2.P;
    titleAt = [v.cell.x + ELEV_PAD.left, v.cell.y + v.cell.h - 24];
  } else if (v.kind === "iso") {
    body = isoDrawing(ctx, v, n, sh);
    titleAt = [v.cell.x + 2, v.cell.y + v.cell.h - 13];
  } else {
    const pr = projector(v.kind);
    const d2 = elevationDrawing(ctx, v, n, sh, pr, model, sideAxes(ctx, pr, SIDE_H[v.kind]));
    body = d2.prims;
    side = d2.P;
    titleAt = [v.cell.x + ELEV_PAD.left, v.cell.y + v.cell.h - 24];
  }
  return {
    // a isométrica não fica em escala verdadeira (os três eixos encurtam): "SEM ESCALA"
    prims: [...tagged(body, `desenho:${v.id}`), ...tagged(viewTitle(titleAt, title, sub, v.kind === "iso" ? null : n, v.id), `titulo:${v.id}`)],
    entry: entryOf(v, title, sub),
    n,
    scaled: v.kind !== "iso",
    P: placed,
    side,
  };
}

// ---------------- cortes ----------------

/**
 * Modelo visto num corte: fica o que está na linha de corte ou atrás dela (do lado para onde se olha).
 * Barras atravessadas pela linha aparecem como a seção cortada (círculo preto).
 */
function cutModel(cat: Catalog, model: Model, cut: SheetCut) {
  const W = world(cat);
  const h: Vec3 = [cut.b[0] - cut.a[0], 0, cut.b[1] - cut.a[1]];
  const pr = cutProjector(h);
  const d = pr.depthAxis;
  const d0 = cut.a[0] * d[0] + cut.a[1] * d[2];
  const off = (w: Vec3) => w[0] * d[0] + w[2] * d[2] - d0; // > 0: entre a linha e quem olha (sai do corte)
  const keepN = new Set(Object.values(model.nodes).filter((nd) => off(W.pos(nd.pos)) <= W.R + 0.5).map((nd) => nd.id));
  const out: Model = { ...model, nodes: {}, members: {}, plates: {}, connectors: {} };
  for (const id of keepN) out.nodes[id] = model.nodes[id];
  const sections: Item[] = [];
  const barD = cat.settings.barra_diametro_mm;
  for (const m of Object.values(model.members)) {
    if (keepN.has(m.a) && keepN.has(m.b)) {
      out.members[m.id] = m;
      continue;
    }
    if (cat.pieces[m.code]?.type !== "bar") continue;
    const a = W.pos(model.nodes[m.a].pos);
    const b = W.pos(model.nodes[m.b].pos);
    const oa = off(a);
    const ob = off(b);
    if (oa * ob >= 0) continue;
    const t = oa / (oa - ob);
    const q: Vec3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    const [qh, qv, qd] = pr.p(q);
    sections.push({
      depth: qd + 1, order: 6, kind: "bar-h", anchor: [qh, qv],
      draw: (to, k) => [{ t: "circle", c: to([qh, qv]), r: (barD / 2) * k, fill: "#000", stroke: "#000", pen: PEN.part, layer: "MOLA-BARRA" }],
    });
  }
  for (const p of Object.values(model.plates)) if (p.corners.every((c) => keepN.has(c))) out.plates[p.id] = p;
  for (const c of Object.values(model.connectors)) if (keepN.has(c.node)) out.connectors[c.id] = c;
  return { model: out, pr, h, sections };
}

// ---------------- planta cortada a uma altura ----------------

/** Altura de uma planta cortada como aparece no subtítulo: "ALTURA = 12,5 cm" ou "ALTURA = 8,4 M". */
export function heightText(mm: number, unit: "cm" | "M" = "cm", M = 14.87): string {
  const v = unit === "M" ? mm / M : mm / 10;
  return `ALTURA = ${v.toLocaleString("pt-BR", { maximumFractionDigits: unit === "M" ? 2 : 1 })} ${unit}`;
}

/**
 * Lê a altura que o usuário escreveu: "12,5", "12,5 cm", "125 mm", "0,2 m" ou "8 M" (M maiúsculo = módulos;
 * "ALTURA =" na frente é aceito). Sem unidade: centímetros. Devolve mm e a unidade em que mostrar, ou null.
 */
export function parseHeight(text: string, M = 14.87): { mm: number; unit: "cm" | "M" } | null {
  const t = text.replace(/^\s*altura\s*[=:]?\s*/i, "").trim();
  const m = /^(-?\d+(?:[.,]\d+)?)\s*(mm|cm|m|M|mód(?:ulos?)?|mod(?:ulos?)?)?\.?$/.exec(t);
  if (!m) return null;
  const v = Number(m[1].replace(",", "."));
  if (!Number.isFinite(v)) return null;
  const u = m[2] ?? "cm";
  if (u === "mm") return { mm: v, unit: "cm" };
  if (u === "cm") return { mm: v * 10, unit: "cm" };
  if (u === "m") return { mm: v * 1000, unit: "cm" };
  return { mm: v * M, unit: "M" };
}

/**
 * Planta cortada à altura `h` (mm acima da chapa): o que fica entre o pavimento logo abaixo e o plano de corte, visto
 * de cima. Barras atravessadas pelo plano aparecem como a seção (círculo preto); placas atravessadas, como um traço grosso.
 */
function sectionModel(cat: Catalog, model: Model, h: number, levels: number[]) {
  const W = world(cat);
  const below = levels.filter((y) => y <= h + 0.5);
  const floor = below.length ? below[below.length - 1] : -Infinity;
  const keepN = new Set(Object.values(model.nodes).filter((nd) => {
    const y = W.pos(nd.pos)[1];
    return y >= floor - 0.5 && y <= h + 0.5;
  }).map((nd) => nd.id));
  const out: Model = { ...model, nodes: {}, members: {}, plates: {}, connectors: {} };
  for (const id of keepN) out.nodes[id] = model.nodes[id];
  const sections: Item[] = [];
  const barD = cat.settings.barra_diametro_mm;
  const plan = projector("plan");
  for (const m of Object.values(model.members)) {
    if (keepN.has(m.a) && keepN.has(m.b)) {
      out.members[m.id] = m;
      continue;
    }
    if (cat.pieces[m.code]?.type !== "bar") continue;
    const a = W.pos(model.nodes[m.a].pos);
    const b = W.pos(model.nodes[m.b].pos);
    const oa = a[1] - h;
    const ob = b[1] - h;
    if (oa * ob >= 0) continue;
    const t = oa / (oa - ob);
    const q: Vec3 = [a[0] + (b[0] - a[0]) * t, h, a[2] + (b[2] - a[2]) * t];
    const [qh, qv, qd] = plan.p(q);
    sections.push({
      depth: qd + 1, order: 6, kind: "bar-v", anchor: [qh, qv], level: h,
      draw: (to, k) => [{ t: "circle", c: to([qh, qv]), r: (barD / 2) * k, fill: "#000", stroke: "#000", pen: PEN.part, layer: "MOLA-BARRA" }],
    });
  }
  for (const p of Object.values(model.plates)) {
    if (p.corners.every((c) => keepN.has(c))) {
      out.plates[p.id] = p;
      continue;
    }
    // placa em pé atravessada pelo plano: o traço onde ela é cortada
    const cs = p.corners.map((c) => W.pos(model.nodes[c].pos));
    const hits: Pt[] = [];
    cs.forEach((a, i) => {
      const b = cs[(i + 1) % cs.length];
      const oa = a[1] - h;
      const ob = b[1] - h;
      if (oa * ob >= 0) return;
      const t = oa / (oa - ob);
      hits.push([a[0] + (b[0] - a[0]) * t, -(a[2] + (b[2] - a[2]) * t)]);
    });
    if (hits.length < 2) continue;
    const [u, w] = hits;
    sections.push({
      depth: h + 1, order: 1, kind: "plate-v", anchor: [(u[0] + w[0]) / 2, (u[1] + w[1]) / 2], level: h,
      draw: (to) => [{ t: "line", a: to(u), b: to(w), stroke: "#000", pen: PEN.ground * 1.6, layer: "MOLA-PLACA" }],
    });
  }
  for (const c of Object.values(model.connectors)) if (keepN.has(c.node)) out.connectors[c.id] = c;
  return { model: out, sections, floor, ground: levels.length > 0 && Math.abs(floor - levels[0]) < 0.5 };
}

// ---------------- capa ----------------

/** Andar a mais no esquema da capa (plantas cortadas a uma altura). */
/** Arranjo automático: plantas por pavimento (2×2 por folha) e vistas A–D (2 por folha), como no Desafio 2022. */
function autoLayout(ctx: Ctx): SheetLayout {
  // modo 2D (T8): uma prancha com a elevação
  if (ctx.input.model.flat !== undefined) return { pages: 1, flat: true, views: [{ id: "elevacao", kind: "A", page: 0, cell: pageCell() }] };
  const views: SheetView[] = [];
  let page = 0;
  const pc = planCells();
  ctx.levels.forEach((lv, i) => {
    views.push({ id: lv.planTitle.join(" "), kind: "plan", level: lv.y, page: page + Math.floor(i / pc.length), cell: pc[i % pc.length] });
  });
  page += Math.ceil(ctx.levels.length / pc.length);
  const ec = elevCells();
  (["A", "B", "C", "D"] as const).forEach((k, i) => {
    views.push({ id: `vista ${k}`, kind: k, page: page + Math.floor(i / ec.length), cell: ec[i % ec.length] });
  });
  page += Math.ceil(4 / ec.length);
  return { pages: page, views };
}

/** Desenho na tela: o que o painel lateral precisa saber dele. */
export interface ViewInfo {
  view: SheetView;
  /** folha (0 = capa) */
  sheet: number;
  title: string;
  sub: string;
  entry: string;
  n: number;
  /** segue a barra de cima (global) */
  global: boolean;
  show: SheetShow;
  /** planta: ponto da folha (mm de papel) → ponto do mundo [x, z] (mm), já com o desenho arrastado */
  toWorld?: (p: Pt) => [number, number];
  /** vista ou corte: ponto da folha → altura (mm acima da chapa), já com o desenho arrastado */
  toHeight?: (p: Pt) => number;
}

export interface BuiltSheets {
  sheets: Sheet[];
  /** escala geral (n de 1:n) */
  scale: number;
  /** arranjo em uso (o mexido pelo usuário ou o automático) */
  layout: SheetLayout;
  /** o arranjo foi mexido pelo usuário */
  manual: boolean;
  views: ViewInfo[];
  paper: PaperName;
  size: { w: number; h: number };
  /** fotos que os desenhos renderizados pediram (a tela renderiza e chama buildSheets de novo com `renders`) */
  renderRequests: RenderRequest[];
}

/** Monta todas as folhas. */
/**
 * Plano de corte do cabo com a **régua de bolinhas em tamanho real (1:1)**: para cada pedaço, uma régua do comprimento
 * dele, com uma marca por bolinha e o número a cada 10, quebrando em linhas na largura da folha. Impresso sem
 * ajustar à página, dá para cortar o cabo encostando a corrente na folha. Uma folha a mais quando a régua não cabe.
 */
function ropeRulerPages(input: SheetInput): { title: string; prims: Prim[]; entries: string[]; scales: number[] }[] {
  const { model, cat } = input;
  const plan = ropePlan(cat, model);
  if (!plan.cuts.length) return [];
  const pitch = ropeSpec(cat).pitch;
  const order = new Map(plan.cuts.map((c, i) => [c.id, i + 1]));
  const pages: { title: string; prims: Prim[]; entries: string[]; scales: number[] }[] = [];
  const W = AREA.x1 - AREA.x0 - 4;
  const perRow = Math.max(10, Math.floor(W / pitch));
  let page: Prim[] = [];
  let y = AREA.y0 + 6;
  const newPage = () => {
    if (page.length) pages.push({ title: "PLANO DE CORTE DO CABO · RÉGUA 1:1", prims: page, entries: ["PLANO DE CORTE DO CABO", "RÉGUA 1:1"], scales: [1] });
    page = [txt([AREA.x0, AREA.y0 + 2], "PLANO DE CORTE DO CABO · RÉGUA DE BOLINHAS EM TAMANHO REAL (imprima em 100%, sem ajustar à página)", 3, { bold: true })];
    y = AREA.y0 + 10;
  };
  newPage();
  plan.rolls.forEach((roll, ri) => {
    if (y + 12 > AREA.y1) newPage();
    const left = ballsPerRoll(ropeSpec(cat)) - roll.reduce((n, c) => n + c.balls, 0);
    page.push(txt([AREA.x0, y], `Rolo ${ri + 1}: ${roll.some((c) => c.uncut) ? "sem cortar" : `${roll.length} ${roll.length === 1 ? "pedaço" : "pedaços"} · sobram ${left} bolinhas`}`, 2.8, { bold: true }));
    y += 5;
    for (const c of roll) {
      const rows = Math.ceil(c.balls / perRow);
      if (y + 6 + rows * 8 > AREA.y1) newPage();
      const name = `Pedaço ${order.get(c.id)}${c.part ? ` · parte ${c.part} de ${c.of} (emenda)` : ""}${c.uncut ? " · sem cortar" : ""}: ${c.balls} bolinhas · ${(c.cutMm / 10).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} cm`;
      page.push(txt([AREA.x0 + 2, y], name, 2.4));
      y += 3.5;
      for (let r = 0; r < rows; r++) {
        const n0 = r * perRow;
        const n = Math.min(perRow, c.balls - n0);
        const x0 = AREA.x0 + 2;
        const x1 = x0 + (n - 1) * pitch;
        const yl = y + 2;
        page.push({ t: "line", a: [x0, yl], b: [Math.max(x0 + 0.01, x1), yl], stroke: "#000", pen: PEN.thin, layer: "MOLA-TEXTO" });
        for (let k = 0; k < n; k++) {
          const ball = n0 + k + 1;
          const x = x0 + k * pitch;
          const ten = ball % 10 === 0 || ball === 1 || ball === c.balls;
          page.push({ t: "line", a: [x, yl - (ten ? 2 : 1)], b: [x, yl + (ten ? 2 : 1)], stroke: "#000", pen: ten ? PEN.part : PEN.thin, layer: "MOLA-TEXTO" });
          if (ten) page.push(txt([x, yl + 4.6], String(ball), 1.8, { anchor: "middle" }));
        }
        y += 8;
      }
      y += 2;
    }
    y += 2;
  });
  if (y + 8 < AREA.y1) {
    // conferência da escala: 100 mm impressos têm de medir 100 mm
    const x0 = AREA.x0 + 2;
    page.push({ t: "line", a: [x0, y + 2], b: [x0 + 100, y + 2], stroke: "#000", pen: PEN.part, layer: "MOLA-TEXTO" });
    for (const x of [x0, x0 + 100]) page.push({ t: "line", a: [x, y], b: [x, y + 4], stroke: "#000", pen: PEN.part, layer: "MOLA-TEXTO" });
    page.push(txt([x0 + 103, y + 3], "100 mm: confira com uma régua antes de cortar", 2.2));
  }
  newPage();
  return pages;
}

export function buildSheets(input: SheetInput): BuiltSheets {
  setPaper(input.meta);
  const n = computeScale(input);
  const ctx: Ctx = { input, levels: levelsOf(input.model, input.cat), cuts: input.meta.cuts ?? [], requests: [] };
  // o arranjo mexido vale no modo em que foi feito (T8)
  const flat = input.model.flat !== undefined;
  const kept = input.meta.layouts?.[PAPER_NAME];
  const saved = !!kept?.flat === flat ? kept : undefined;
  const layout = saved ?? autoLayout(ctx);
  const pages: { title: string; prims: Prim[]; entries: string[]; scales: number[] }[] = [];
  // plantas cortadas a uma altura: entram como andares a mais no esquema da capa
  const extra = layout.views
    .filter((v) => v.kind === "plan" && v.section)
    .map((v) => ({ y: v.level ?? 0, name: entryOf(v, ...titlesOf(ctx, v)) }));
  pages.push({ title: "Capa", prims: coverDrawing(input, n, extra), entries: [flat ? "ELEVAÇÃO" : "ISOMÉTRICA", "LISTA DE PEÇAS"], scales: [] });
  const ruler = ropeRulerPages(input);
  const views: ViewInfo[] = [];
  for (let p = 0; p < layout.pages; p++) {
    const page = { title: "", prims: [] as Prim[], entries: [] as string[], scales: [] as number[] };
    for (const v of layout.views) {
      if (Math.min(v.page, layout.pages - 1) !== p) continue;
      const d = viewDrawing(ctx, v, n);
      if (!d) continue;
      page.prims.push(...d.prims);
      page.entries.push(d.entry);
      if (d.scaled) page.scales.push(d.n);
      const [title, sub] = titlesOf(ctx, v);
      const o = input.meta.views?.[v.id];
      const P = d.P;
      const off = input.meta.blocks?.[`${PAPER_NAME}|desenho:${v.id}`] ?? [0, 0];
      // inverso de place(): papel → planta (h = x, v = −z)
      const toWorld = P
        ? (q: Pt): [number, number] => {
            const c = P.to([0, 0]);
            return [(q[0] - off[0] - c[0]) / P.s, (q[1] - off[1] - c[1]) / P.s];
          }
        : undefined;
      const S = d.side;
      const toHeight = S ? (q: Pt) => (S.to([0, 0])[1] - (q[1] - off[1])) / S.s : undefined;
      views.push({ view: v, sheet: p + 1, title, sub, entry: d.entry, n: d.n, global: !o?.show, show: showOf(input.meta, v.id), toWorld, toHeight });
    }
    page.title = page.entries.join(" · ") || "Prancha vazia";
    pages.push(page);
  }
  // plano de corte do cabo com a régua 1:1 (no fim, depois dos desenhos)
  pages.push(...ruler);
  const total = pages.length;
  // blocos arrastados na tela (por tamanho de folha)
  const moved = input.meta.blocks ?? {};
  const sheets = pages.map((p, i) => ({
    number: i + 1,
    total,
    title: p.title,
    paper: PAPER_NAME,
    size: { ...PG },
    prims: [
      ...p.prims.map((q) => {
        const off = q.group ? moved[`${PAPER_NAME}|${q.group}`] : undefined;
        return off ? movePrim(q, off[0], off[1]) : q;
      }),
      ...(p.scales.length ? scaleBars(p.scales) : []),
      ...titleBlock(input, { number: i + 1, total, entries: p.entries, scales: p.scales }),
    ],
  }));
  // idioma (1.10.5): os textos da folha saem no idioma da interface (português sem tradução = como sempre)
  const lang = currentLang();
  const shown = lang === "pt" ? sheets : sheets.map((sh) => ({ ...sh, prims: sh.prims.map((p) => (p.t === "text" ? { ...p, s: tr(p.s) } : p)) }));
  return { sheets: shown, scale: n, layout, manual: !!saved, views, paper: PAPER_NAME, size: { ...PG }, renderRequests: ctx.requests };
}

/** O que inserir: planta de um pavimento, vista A–D ou corte. */
export type ViewSpec =
  | { kind: "plan"; level: number; section?: true; unit?: "cm" | "M" }
  | { kind: "A" | "B" | "C" | "D" }
  | { kind: "cut"; cut: string }
  | { kind: "iso"; iso: IsoCorner };

/** Quadro de um desenho novo com o centro em `at` (mm de papel), na escala 1:n. */
export function newViewCell(input: SheetInput, spec: ViewSpec, n: number, at: Pt): Cell {
  return newViewFrame(input, spec, n, at).cell;
}

/** Quadro de um desenho novo e a área que o desenho em si ocupa (sem as margens de cotas, eixos e título). */
export function newViewFrame(input: SheetInput, spec: ViewSpec, n: number, at: Pt): { cell: Cell; body: Cell } {
  const { cat, model } = input;
  let b: ReturnType<typeof bounds>;
  if (spec.kind === "plan") b = bounds([], boardFrames(model, cat).flat());
  else if (spec.kind === "cut") {
    const cut = (input.meta.cuts ?? []).find((c) => c.id === spec.cut);
    const cm = cut ? cutModel(cat, model, cut) : null;
    b = withGround(bounds(cm ? [...itemsFor(cat, cm.model, cm.pr), ...cm.sections] : []));
  } else if (spec.kind === "iso") b = isoParts(cat, model, spec.iso).b;
  else b = withGround(bounds(itemsFor(cat, model, projector(spec.kind))));
  const pad = spec.kind === "plan" ? PLAN_PAD : spec.kind === "iso" ? ISO_PAD : ELEV_PAD;
  const w = (b.x1 - b.x0) / n;
  const h = (b.y1 - b.y0) / n;
  const m = 4; // folga em volta
  return {
    cell: { x: at[0] - w / 2 - pad.left - m, y: at[1] - h / 2 - pad.top - m, w: w + pad.left + pad.right + 2 * m, h: h + pad.top + pad.bottom + 2 * m },
    body: { x: at[0] - w / 2, y: at[1] - h / 2, w, h },
  };
}
