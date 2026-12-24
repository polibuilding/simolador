// Pranchas: a capa (isométrica, dados da estrutura, lista de peças e esquema dos pavimentos; F17, F21).
import { ropePlan } from "../core/rope";
import { structureMass, usage } from "../core/inventory";
import { boardsOf } from "../core/model";
import { boardCorners, fromBoardLocal } from "../core/boards";
import { GRAY, PEN, type Prim, type Pt } from "./prims";
import { bounds, isVariablePiece, itemsFor, projector, world } from "./views";
import { AREA, Cell, fitSize, fmtScale, levelsOf, paint, PG, place, SheetInput, tagged, textW, txt } from "./base";
import { minKitLines } from "./titleBlock";

/** Andar a mais no esquema da capa (planta cortada a uma altura, F18). */
export interface ExtraFloor {
  y: number;
  name: string;
}

export function coverDrawing(input: SheetInput, n: number, extra: ExtraFloor[] = []): Prim[] {
  const { cat, model, inventory } = input;
  const out: Prim[] = [];
  const W = world(cat);
  // isométrica à esquerda
  // modo 2D (T8): no lugar da isométrica, a elevação de frente, sobre a linha da chapa
  const flat = model.flat !== undefined;
  const pr = projector(flat ? "A" : "iso");
  const items = itemsFor(cat, model, pr);
  // chapa
  const plates = boardsOf(model).map((bd) => {
    // grade da chapa nos eixos dela (chapa girada: a grade gira junto)
    const loc = (i: number, j: number) => {
      const [wx, wz] = fromBoardLocal(bd, i, j);
      return pr.p([wx * W.M, 0, wz * W.M]);
    };
    return { loc, pts: boardCorners(cat, bd).map(([cx, cz]) => pr.p([cx * W.M, 0, cz * W.M])).map(([h, v]) => [h, v] as Pt) };
  });
  const b = bounds(items, plates.flatMap((p) => p.pts));
  const fs = PG.w < 330 ? 0.8 : 1; // letras um pouco menores na A4
  const isoW = (AREA.x1 - AREA.x0) * 0.58;
  const cell = { x: AREA.x0 + 4, y: AREA.y0 + 26 * fs, w: isoW, h: AREA.y1 - AREA.y0 - 34 * fs };
  const iso: Prim[] = [];
  const img = input.isoImage;
  if (img) {
    // foto renderizada, centrada na área da isométrica
    const w = Math.min(cell.w, cell.h * img.aspect);
    const h = w / img.aspect;
    iso.push({ t: "image", x: cell.x + (cell.w - w) / 2, y: cell.y + (cell.h - h) / 2, w, h, href: img.url, layer: "MOLA-BASE" });
  }
  const fit = Math.max((b.x1 - b.x0) / cell.w, (b.y1 - b.y0) / cell.h);
  const P = place(b, cell, fit);
  if (flat && !img) for (const pl of plates) {
    const hs = pl.pts.map((q) => q[0]);
    iso.push({ t: "line", a: P.to([Math.min(...hs), 0]), b: P.to([Math.max(...hs), 0]), stroke: "#000", pen: PEN.ground, layer: "MOLA-BASE" });
  }
  for (const pl of img || flat ? [] : plates) {
    iso.push({ t: "poly", pts: pl.pts.map((q) => P.to(q)), closed: true, fill: "#2b2b2b", stroke: "#000", pen: PEN.part, layer: "MOLA-BASE" });
    const NX = cat.settings.chapa_modulos_x;
    const NZ = cat.settings.chapa_modulos_y;
    for (let i = 0; i <= NX; i += 1) {
      const a = pl.loc(i, 0);
      const c = pl.loc(i, NZ);
      iso.push({ t: "line", a: P.to([a[0], a[1]]), b: P.to([c[0], c[1]]), stroke: "#666", pen: PEN.thin, layer: "MOLA-BASE" });
    }
    for (let j = 0; j <= NZ; j += 1) {
      const a = pl.loc(0, j);
      const c = pl.loc(NX, j);
      iso.push({ t: "line", a: P.to([a[0], a[1]]), b: P.to([c[0], c[1]]), stroke: "#666", pen: PEN.thin, layer: "MOLA-BASE" });
    }
  }
  if (!img) iso.push(...paint(items, P));
  out.push(...tagged(iso, "capa:isometrica"));
  // título
  out.push(...tagged([
    txt([AREA.x0 + 4, AREA.y0 + 10 * fs], input.name.toUpperCase(), 9 * fs, { bold: true, edit: "title" }),
    // "MOLA STRUCTURAL MODEL  |  DESAFIO…": cada parte se edita clicando nela
    ...(() => {
      const parts = ([[input.meta.line1, "line1"], [input.meta.line2, "sub"]] as const).filter(([s]) => s.trim());
      let x = AREA.x0 + 4;
      return parts.map(([s, key], i) => {
        const shown = i < parts.length - 1 ? `${s}  |` : s;
        const at = x;
        x += textW(`${s}  | `, 3 * fs) * 0.9;
        return txt([at, AREA.y0 + 17 * fs], shown, 3 * fs, { edit: key });
      });
    })(),
  ], "capa:titulo"));

  // painel à direita: dados e lista de peças (tabela grande)
  const px = AREA.x0 + isoW + 14;
  const pr1 = AREA.x1;
  const dados: Prim[] = [];
  let y = AREA.y0 + 12 * fs;
  const H = (arr: Prim[], s: string) => {
    arr.push(txt([px, y], s, 3.4 * fs, { bold: true }));
    arr.push({ t: "line", a: [px, y + 1.8 * fs], b: [pr1, y + 1.8 * fs], stroke: "#000", pen: PEN.part, layer: "MOLA-TEXTO" });
    y += 7.5 * fs;
  };
  const row = (a: string, bTxt: string) => {
    dados.push(txt([px, y], a, 2.6 * fs));
    dados.push(txt([pr1, y], bTxt, 2.6 * fs, { anchor: "end", bold: true }));
    y += 5 * fs;
  };
  const nodes = Object.values(model.nodes).map((nd) => W.pos(nd.pos));
  const span = (k: 0 | 1 | 2) => (nodes.length ? Math.max(...nodes.map((p) => p[k])) - Math.min(...nodes.map((p) => p[k])) : 0);
  const f0 = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 0 });
  H(dados, "DADOS DA ESTRUTURA");
  // estrutura plana (ou uma linha só): só a medida que existe, sem "× 0"
  const planSpan = [span(0), span(2)].filter((v) => v >= 0.5);
  row(flat ? "Largura (entre centros)" : "Planta (entre centros)", planSpan.length ? `${planSpan.map(f0).join(" × ")} mm` : "—");
  row("Altura (entre centros)", `${f0(span(1))} mm`);
  row("Níveis", String(levelsOf(model, cat).length));
  row(flat ? "Escala dos desenhos" : "Escala das plantas e vistas", fmtScale(n));
  row("Módulo", `${cat.settings.modulo_mm.toLocaleString("pt-BR")} mm`);
  // massa estimada (pesagens da equipe); o que não tem massa fica dito ao lado
  const mass = structureMass(model, cat);
  row("Massa estimada", `≈ ${f0(mass.g)} g${mass.missing.length ? ` (sem ${mass.missing.join(", ")})` : ""}`);
  out.push(...tagged(dados, "capa:dados"));

  // tabela: faixa de cabeçalho, linhas zebradas, quantidades em destaque, total em faixa escura
  y += 5 * fs;
  const tab: Prim[] = [];
  H(tab, "LISTA DE PEÇAS");
  const used = usage(model, cat);
  const codes = Object.keys(used).sort();
  const plan = ropePlan(cat, model);
  const rowH = 7 * fs;
  const colCode = px + 2;
  const colName = px + 20 * fs;
  const colUsed = pr1 - 30 * fs;
  const colStock = pr1 - 2;
  const top = y - 2;
  const rect = (y0: number, h: number, fill: string): Prim => ({ t: "poly", pts: [[px, y0], [pr1, y0], [pr1, y0 + h], [px, y0 + h]], closed: true, fill, stroke: null, layer: "MOLA-TEXTO" });
  tab.push(rect(top, rowH, "#e3e3e3"));
  const mid = (y0: number) => y0 + rowH / 2 + 1.1 * fs;
  tab.push(txt([colCode, mid(top)], "CÓDIGO", 2.5 * fs, { bold: true }));
  tab.push(txt([colName, mid(top)], "PEÇA", 2.5 * fs, { bold: true }));
  tab.push(txt([colUsed, mid(top)], "USADAS", 2.5 * fs, { bold: true, anchor: "end" }));
  tab.push(txt([colStock, mid(top)], "NO ESTOQUE", 2.5 * fs, { bold: true, anchor: "end" }));
  let yy = top + rowH;
  let total = 0;
  codes.forEach((code, i) => {
    const p = cat.pieces[code];
    const stock = Object.entries(inventory.kits).reduce((s2, [k, cnt]) => s2 + (cat.kits[k]?.pieces[code] ?? 0) * cnt, 0);
    // cabo: conta os pedaços; o nome traz o total em cm e bolinhas
    const rope = code === "CABLE";
    const qty = rope ? plan.cuts.length : used[code];
    total += qty;
    if (i % 2) tab.push(rect(yy, rowH, "#f3f3f3"));
    tab.push(txt([colCode, mid(yy)], code, 3.2 * fs, { bold: true }));
    // peça variável da 2.x: quadradinho escuro, como no desenho
    if (isVariablePiece(cat, code)) {
      const sx = colCode + textW(code, 3.2 * fs, true) * 0.85 + 1;
      tab.push({ t: "poly", pts: [[sx, mid(yy) - 2.2 * fs], [sx + 1.8 * fs, mid(yy) - 2.2 * fs], [sx + 1.8 * fs, mid(yy) - 0.4 * fs], [sx, mid(yy) - 0.4 * fs]], closed: true, fill: GRAY.variable, stroke: null, layer: "MOLA-TEXTO" });
    }
    const cm = (mm: number) => (mm / 10).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
    tab.push(txt([colName, mid(yy)], rope ? `Cabo: ${cm(plan.mm)} cm | ${plan.balls} bolinhas` : p?.name.replace(` ${code}`, "") ?? code, 3 * fs));
    tab.push(txt([colUsed, mid(yy) + 0.3], String(qty), 4 * fs, { anchor: "end", bold: true }));
    tab.push(txt([colStock, mid(yy)], inventory.unlimited ? "∞" : rope ? `${stock} rolo${stock === 1 ? "" : "s"}` : String(stock), 3 * fs, { anchor: "end", fill: "#555" }));
    yy += rowH;
  });
  tab.push(rect(yy, rowH * 1.15, "#1d1d1d"));
  tab.push(txt([colCode, mid(yy) + 0.5], "TOTAL DE PEÇAS", 3.2 * fs, { bold: true, fill: "#fff" }));
  tab.push(txt([colUsed, mid(yy) + 0.8], String(total), 4.4 * fs, { anchor: "end", bold: true, fill: "#fff" }));
  yy += rowH * 1.15;
  tab.push({ t: "poly", pts: [[px, top], [pr1, top], [pr1, yy], [px, yy]], closed: true, fill: null, stroke: "#000", pen: PEN.part, layer: "MOLA-TEXTO" });
  for (const x of [colName - 2, colUsed - 16 * fs, colUsed + 3]) tab.push({ t: "line", a: [x, top], b: [x, yy - rowH * 1.15], stroke: "#bdbdbd", pen: PEN.thin, layer: "MOLA-TEXTO" });
  yy += 7 * fs;
  const kitTxt = Object.entries(inventory.kits).filter(([, c]) => c > 0).map(([k, c]) => `${c}× ${cat.kits[k]?.name ?? `Kit ${k}`}`).join("; ");
  // abaixo da tabela: os kits do estoque e o mínimo para montar (sem limite de peças, só o mínimo)
  const minTxt = `Kits mínimos para montar: ${minKitLines(input).join(" + ") || "—"}`;
  if (!inventory.unlimited) {
    tab.push(txt([px, yy], `Kits: ${kitTxt || "—"}`, 2.5 * fs));
    yy += 4.2 * fs;
  }
  tab.push(txt([px, yy], minTxt, fitSize(minTxt, pr1 - px, 2.5 * fs, false, 1.4)));
  if (codes.some((c) => isVariablePiece(cat, c))) {
    yy += 4.2 * fs;
    tab.push({ t: "poly", pts: [[px, yy - 2 * fs], [px + 2.2 * fs, yy - 2 * fs], [px + 2.2 * fs, yy + 0.2 * fs], [px, yy + 0.2 * fs]], closed: true, fill: GRAY.variable, stroke: null, layer: "MOLA-TEXTO" });
    tab.push(txt([px + 3.4 * fs, yy], "Peças variáveis (ajustáveis, criadas e ligações super leves): escuras nos desenhos", 2.5 * fs));
  }
  // cortes do cabo: o que tirar de cada rolo (maiores primeiro)
  if (plan.cuts.length) {
    const order = new Map(plan.cuts.map((c, i) => [c.id, i + 1]));
    plan.rolls.forEach((r, i) => {
      yy += 4.2 * fs;
      const list = r.map((c) => `${order.get(c.id)}) ${c.balls}`).join(" · ");
      tab.push(txt([px, yy], `Cortes do cabo, rolo ${i + 1} (bolinhas): ${list}`, 2.5 * fs));
    });
  }
  out.push(...tagged(tab, "capa:tabela"));
  // esquema dos pavimentos: a vista A só em linhas, com os níveis tracejados e o nome de cada um (e das plantas cortadas)
  const sy0 = yy + 8 * fs;
  const sy1 = AREA.y1 - 7 * fs;
  // no 2D a própria elevação já está na capa
  if (!flat && sy1 - sy0 > 30 * fs && nodes.length) {
    y = sy0;
    const sch: Prim[] = [];
    H(sch, "PAVIMENTOS");
    sch.push(...schematic(input, { x: px, y, w: pr1 - px, h: sy1 - y }, extra, fs));
    out.push(...tagged(sch, "capa:pavimentos"));
  }
  const d = input.date ?? new Date();
  out.push(txt([px, AREA.y1 - 2], `Gerado pelo siMOLAdor${input.author ? ` por ${input.author}` : ""} em ${d.toLocaleDateString("pt-BR")}`, 2 * fs, { fill: "#555" }));
  return out;
}

/** Vista A muito simplificada (eixos das peças em linhas) com os pavimentos tracejados e nomeados à direita. */
export function schematic(input: SheetInput, box: Cell, extra: ExtraFloor[], fs: number): Prim[] {
  const { cat, model } = input;
  const W = world(cat);
  const pr = projector("A");
  const P2 = (id: string): Pt => {
    const q = pr.p(W.pos(model.nodes[id].pos));
    return [q[0], q[1]];
  };
  const pts = Object.keys(model.nodes).map(P2);
  if (!pts.length) return [];
  const levels = levelsOf(model, cat);
  const floors = [
    ...levels.map((l) => ({ y: l.y, name: l.name, extra: false })),
    ...extra.filter((e) => !levels.some((l) => Math.abs(l.y - e.y) < 0.5)).map((e) => ({ ...e, extra: true })),
  ].sort((a, b) => a.y - b.y);
  const hs = pts.map((q) => q[0]);
  const h0 = Math.min(...hs);
  const h1 = Math.max(...hs);
  const yTop = Math.max(...pts.map((q) => q[1]), ...floors.map((f) => f.y));
  const labelW = Math.min(box.w * 0.45, Math.max(...floors.map((f) => textW(f.name, 2.2 * fs))) + 6);
  const dw = box.w - labelW - 6;
  const s = Math.min(dw / Math.max(1, h1 - h0), (box.h - 3) / Math.max(1, yTop));
  const x0 = box.x + 3 + (dw - (h1 - h0) * s) / 2;
  const to = (q: Pt): Pt => [x0 + (q[0] - h0) * s, box.y + box.h - q[1] * s];
  const out: Prim[] = [];
  const lx0 = box.x;
  const lx1 = box.x + dw + 6;
  // chapa (terreno)
  const gy = to([0, 0])[1];
  out.push({ t: "line", a: [lx0, gy], b: [lx1, gy], stroke: "#000", pen: PEN.ground, layer: "MOLA-BASE" });
  // peças: o eixo de cada uma
  for (const p of Object.values(model.plates)) {
    out.push({ t: "poly", pts: p.corners.map((c) => to(P2(c))), closed: true, fill: null, stroke: "#777", pen: PEN.thin, layer: "MOLA-PLACA" });
  }
  for (const m of Object.values(model.members)) {
    if (!model.nodes[m.a] || !model.nodes[m.b]) continue;
    const bar = cat.pieces[m.code]?.type === "bar";
    out.push({ t: "line", a: to(P2(m.a)), b: to(P2(m.b)), stroke: bar ? "#000" : "#888", pen: bar ? PEN.part : PEN.thin, layer: bar ? "MOLA-BARRA" : "MOLA-DIAGONAL" });
  }
  // pavimentos: linha tracejada atravessando a estrutura e o nome à direita (sem encavalar)
  const gap = 2.9 * fs;
  let last = Infinity;
  for (const f of floors) {
    const ly = to([0, f.y])[1];
    out.push({ t: "line", a: [lx0, ly], b: [lx1, ly], stroke: f.extra ? "#2b2b2b" : "#000", pen: PEN.thin, dash: f.extra ? "center" : "hidden", layer: "MOLA-EIXO" });
    const ty = Math.min(ly + 0.8 * fs, last - gap);
    if (Math.abs(ty - (ly + 0.8 * fs)) > 0.2) out.push({ t: "line", a: [lx1, ly], b: [lx1 + 1.6, ty - 0.8 * fs], stroke: "#000", pen: PEN.thin, layer: "MOLA-EIXO" });
    out.push(txt([lx1 + 2, ty], f.name, 2.2 * fs, { bold: !f.extra }));
    last = ty;
  }
  return out;
}

// ---------------- arranjo ----------------
