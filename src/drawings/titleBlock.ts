// Pranchas: carimbo (rodapé de toda folha), kits usados e escala gráfica (regras F1–F4).
import { minKits, usage } from "../core/inventory";
import { LIGHT_BALL, lightBallPacks } from "../core/lightBalls";
import { adjustableNeeds } from "../core/adjustable";
import { REG_KIT } from "../core/catalog";
import { PAPER, PEN, type Prim, type Pt } from "./prims";
import { AREA, fitBlock, fitSize, fmtScale, MARGIN, PageInfo, PAPER_NAME, PG, SheetInput, TB_H, txt } from "./base";

/** O menor conjunto de kits que monta a estrutura (com os pacotes de LC e de reguláveis), seja qual for o estoque. */
export function minKitLines(input: SheetInput): string[] {
  return kitText(input, minKits(input.cat, usage(input.model, input.cat)).kits);
}

/** Kits usados: os do estoque; no modo sem limite, o menor conjunto que cobre as peças. */
export function kitLines(input: SheetInput): string[] {
  const { cat, inventory, model } = input;
  if (inventory.unlimited) return minKitLines(input);
  const kits = { ...inventory.kits };
  // kits extras da 2.x (pacotes de Super leves e de Reguláveis): os do estoque, só se a montagem usa
  const need: Record<string, number> = { [LIGHT_BALL]: lightBallPacks(cat, model), [REG_KIT]: adjustableNeeds(cat, model).packs };
  for (const [id, k] of Object.entries(cat.kits)) if (k.packs) need[id] ? (kits[id] = Math.max(kits[id] ?? 0, need[id])) : delete kits[id];
  return kitText(input, kits);
}

export function kitText(input: SheetInput, kits: Record<string, number>): string[] {
  const { cat, model } = input;
  kits = { ...kits };
  // Kit X: as peças criadas são do siMOLAdor (fabricar ou reguláveis), não um kit à venda
  delete kits.X;
  const reg = adjustableNeeds(cat, model).packs;
  const short = (k: string) => (cat.kits[k]?.name ?? `Kit ${k}`).replace(/^mola structural\s*/i, "").toUpperCase();
  const lines = Object.entries(kits).filter(([, c]) => c > 0).map(([k, c]) => `${c > 1 ? `${c}× ` : ""}${short(k)}`);
  if (reg && !(kits[REG_KIT] > 0)) lines.push(`${reg > 1 ? `${reg}× ` : ""}BARRAS REGULÁVEIS`);
  return lines;
}

export function titleBlock(input: SheetInput, pg: PageInfo): Prim[] {
  const y0 = PG.h - MARGIN - TB_H;
  const y1 = PG.h - MARGIN;
  const ym = (y0 + y1) / 2;
  const kc = (PG.w - 2 * MARGIN) / (PAPER.A3.w - 2 * MARGIN);
  // quadros (medidas da A3, proporcionais nas outras folhas): logos · título · desenhos · kits · escala · folha
  const cols = [MARGIN, ...[46, 160, 268, 318, 362].map((x) => MARGIN + (x - MARGIN) * kc), PG.w - MARGIN];
  const out: Prim[] = [
    { t: "poly", pts: [[MARGIN, y0], [PG.w - MARGIN, y0], [PG.w - MARGIN, y1], [MARGIN, y1]], closed: true, fill: null, stroke: "#000", pen: PEN.base, layer: "MOLA-CARIMBO" },
  ];
  for (const x of cols.slice(1, -1)) out.push({ t: "line", a: [x, y0], b: [x, y1], stroke: "#000", pen: PEN.thin, layer: "MOLA-CARIMBO" });
  // logos (public/logos: Mola e equipe, lado a lado); sem arquivos, a marca provisória (hexágono)
  const logos = (input.logos ?? []).slice(0, 2);
  if (logos.length) {
    const pad = 1.6;
    const slotW = (cols[1] - cols[0] - pad * (logos.length + 1)) / logos.length;
    const slotH = TB_H - 2 * pad;
    logos.forEach((lg, i) => {
      const w = Math.min(slotW, slotH * lg.aspect);
      const h = w / lg.aspect;
      const x = cols[0] + pad + i * (slotW + pad) + (slotW - w) / 2;
      out.push({ t: "image", x, y: ym - h / 2, w, h, href: lg.url, layer: "MOLA-CARIMBO" });
    });
  } else {
    const c: Pt = [(cols[0] + cols[1]) / 2, ym];
    const hex: Pt[] = Array.from({ length: 6 }, (_, i) => [c[0] + 5 * Math.sin((i * Math.PI) / 3), c[1] - 5 * Math.cos((i * Math.PI) / 3)]);
    out.push({ t: "poly", pts: hex, closed: true, fill: null, stroke: "#000", pen: PEN.base, layer: "MOLA-CARIMBO" });
    out.push({ t: "line", a: hex[0], b: hex[3], stroke: "#000", pen: PEN.part, layer: "MOLA-CARIMBO" });
    out.push({ t: "line", a: hex[1], b: hex[4], stroke: "#000", pen: PEN.part, layer: "MOLA-CARIMBO" });
    out.push({ t: "line", a: hex[2], b: hex[5], stroke: "#000", pen: PEN.part, layer: "MOLA-CARIMBO" });
  }
  const T = (p: Pt, s: string, size: number, o: Partial<Extract<Prim, { t: "text" }>> = {}) => txt(p, s, size, { layer: "MOLA-CARIMBO", ...o });
  const field = (i: number, s: string) => T([cols[i] + 1.6, y0 + 2.6], s, 1.5, { fill: "#6b6b6b" });
  const inner = (i: number) => cols[i + 1] - cols[i] - 3.2;
  // título (maior, em negrito) e subtítulo: os mesmos em todas as pranchas; editam-se clicando neles
  // o título é o nome da estrutura na montagem (editá-lo aqui renomeia a estrutura)
  const line1 = input.name.toUpperCase();
  const { line2 } = input.meta;
  out.push(T([cols[1] + 3, ym + 0.4], line1, fitSize(line1, inner(1) - 1.6, 4.2, true), { bold: true, edit: "title" }));
  out.push(T([cols[1] + 3, ym + 5], line2, fitSize(line2, inner(1) - 1.6, 2.4), { edit: "sub" }));
  // desenhos da prancha, agrupados para caber no quadro
  out.push(field(2, "DESENHOS"));
  const dw = fitBlock(pg.entries.length ? pg.entries : ["—"], inner(2), TB_H - 5.2, 2.2);
  dw.lines.forEach((l, i) => out.push(T([cols[2] + 1.6, y0 + 5.6 + dw.size * (0.75 + 1.35 * i)], l, dw.size, { bold: true })));
  // kits usados
  out.push(field(3, "KITS"));
  const kits = kitLines(input);
  const kw = fitBlock(kits.length ? kits : ["—"], inner(3), TB_H - 5.2, 2.2);
  kw.lines.forEach((l, i) => out.push(T([cols[3] + 1.6, y0 + 5.6 + kw.size * (0.75 + 1.35 * i)], l, kw.size, { bold: true })));
  // escala numérica: uma só, ou "INDICADA" quando a prancha tem mais de uma
  const sc = [...new Set(pg.scales)];
  const scTxt = sc.length === 0 ? "SEM ESCALA" : sc.length > 1 ? "ESCALA: INDICADA" : `ESCALA: ${fmtScale(sc[0])}`;
  out.push(T([cols[4] + 1.6, ym + 1], scTxt, fitSize(scTxt, inner(4), 2.6, true), { bold: true }));
  out.push(T([cols[4] + 1.6, y1 - 2], "MEDIDAS EM MILÍMETRO (mm)", fitSize("MEDIDAS EM MILÍMETRO (mm)", inner(4), 1.5), { fill: "#6b6b6b" }));
  // número da folha
  out.push(field(5, `FOLHA ${PAPER_NAME === "custom" ? `${PG.w} × ${PG.h}` : PAPER_NAME}`));
  const num = `${String(pg.number).padStart(2, "0")}/${String(pg.total).padStart(2, "0")}`;
  out.push(T([cols[6] - 2.4, ym + 4.2], num, fitSize(num, inner(5), 6.5, true), { bold: true, anchor: "end" }));
  return out;
}

export function niceLength(target: number) {
  const steps = [20, 40, 50, 100, 200, 250, 400, 500, 1000, 2000, 5000];
  return steps.reduce((best, s) => (Math.abs(s - target) < Math.abs(best - target) ? s : best), steps[0]);
}

/** Escala gráfica vertical na direita da folha, uma por escala da prancha, sem moldura. */
export function scaleBars(scales: number[]): Prim[] {
  const out: Prim[] = [];
  let x = PG.w - MARGIN - 1.2;
  for (const n of [...new Set(scales)].sort((a, b) => a - b)) {
    const real = niceLength(50 * n);
    const len = real / n;
    const yb = AREA.y1;
    const yt = yb - len;
    for (let i = 0; i < 4; i++) {
      const a = yb - (len * (i + 1)) / 4;
      out.push({
        t: "poly", pts: [[x, a], [x + 1.2, a], [x + 1.2, a + len / 4], [x, a + len / 4]], closed: true,
        fill: i % 2 ? "#fff" : "#000", stroke: "#000", pen: PEN.thin, layer: "MOLA-CARIMBO",
      });
    }
    for (const i of [0, 2, 4]) out.push(txt([x - 0.9, yb - (len * i) / 4 + 0.6], String((real * i) / 4).replace(".", ","), 1.7, { anchor: "end", layer: "MOLA-CARIMBO" }));
    out.push(txt([x + 1.2, yt - 3.6], fmtScale(n), 1.8, { bold: true, anchor: "end", layer: "MOLA-CARIMBO" }));
    out.push(txt([x + 1.2, yt - 1.5], "mm", 1.6, { anchor: "end", fill: "#6b6b6b", layer: "MOLA-CARIMBO" }));
    x -= 11;
  }
  return out;
}

// ---------------- quadros do arranjo automático ----------------
