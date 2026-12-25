// Exportar o ensaio (M17), o desenho: a faixa de informações do vídeo (nome, valores, o que rompeu e o gráfico) e o
// resumo de uma página em PDF. O mesmo gráfico serve aos dois.
import { baseCatalog, catalog } from "../core/catalog";
import { PHYSICS_FIELDS } from "../core/config";
import { loadForces, lumpedMasses, windForces } from "../core/sim/forces";
import type { Model } from "../core/model";
import { nToGf, shakeDir } from "../core/sim/setup";
import { maxAmp, peakAccelG } from "../core/sim/shake";
import { VERSION_SHORT } from "../version";
import { tr } from "./i18n";
import { profileLine, readProfile } from "./prefs";
import { shotFreq, type Shot, type Take } from "./simExportRun";
import { fromName } from "./SimolarView";
import { loadText } from "./simLoads";

const n1 = (x: number, d = 1) => x.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
const mm = (x: number) => `${n1(x, Math.abs(x) < 1 ? 2 : 1)} mm`;

export const testName = (t: Take) =>
  ({ mesa: "Mesa da competição", vibracao: "Mesa vibratória", vento: "Vento", forca: "Força", barra: "Força", sobrecarga: "Carga distribuída", estaticidade: "" })[t.tool];

/** Uma linha com o que foi escolhido no ensaio. */
export function testLine(t: Take): string {
  const s = t.setup;
  if (t.tool === "mesa") return `${tr("Lado")} ${s.table.side} · ${tr("bola")} ${n1(s.table.ballG, 0)} g · ${tr("altura")} ${n1(s.table.heightMm, 0)} mm`;
  if (t.tool === "vibracao") return `${tr("direção")} ${n1(s.shake.angle, 0)}° · ${s.shake.mode === "seno" ? `${n1(s.shake.freq, 1)} Hz` : `${n1(s.shake.f0, 1)}–${n1(s.shake.f1, 1)} Hz`} · ±${n1(s.shake.ampMm, 1)} mm`;
  if (t.tool === "vento") return `${n1(s.wind.speed, 1)} m/s · ${tr("vem do lado")} ${fromName(s.wind.azimuth)} · ${n1(s.wind.azimuth, 0)}°`;
  const l = s.loads[0];
  return s.loads.length === 1 ? `${loadText(l)} ${l.dir}` : `${s.loads.length} ${tr("cargas")}`;
}

/** Valores do quadro (na faixa do vídeo) ou do resumo do ensaio (`all`: o PDF). */
export function values(t: Take, shot: Shot, model: Model, all = false): [string, string][] {
  const s = t.setup;
  const f = shot.frame;
  const out: [string, string][] = [];
  const add = (k: string, v: string) => out.push([tr(k), v]);
  if (t.dyn) {
    add(t.tool === "mesa" ? "Depois da batida" : "Tempo", `${n1(Math.max(0, shot.x - t.x0), 2)} s`);
    if (t.tool === "mesa") {
      add("Bola na batida", `${n1(t.run.v, 2)} m/s`);
      if (t.info?.v0) add("Mesa logo depois", `${n1(t.info.v0, 0)} mm/s`);
    } else {
      const hz = shotFreq(t, shot);
      add("Frequência", `${n1(hz, 2)} Hz`);
      add("Aceleração de pico", `${n1(peakAccelG(hz, Math.min(s.shake.ampMm, maxAmp(hz))), 2)} g`);
    }
    // na direção do ensaio: a da batida, ou a da vibração
    const d = t.tool === "mesa" ? t.run.push : shakeDir(s.shake.angle);
    add("Mesa", mm(f.base[0] * d[0] + f.base[2] * d[2]));
    if (t.info) add("1ª frequência", `${n1(t.info.f1Fixed, 2)} Hz`);
  } else {
    if (t.tool === "vento") {
      const w = windForces(catalog, model, s.wind.azimuth, s.wind.speed * Math.sqrt(shot.x));
      add("Vento", `${n1(s.wind.speed * Math.sqrt(shot.x), 1)} m/s`);
      add("Força do vento", `${n1(nToGf(Math.hypot(...w.total)), 0)} g`);
    } else {
      const R = loadForces(catalog, model, s.loads).total;
      add("Carga", `${n1(shot.x * 100, 0)} %`);
      add("Resultante", `${n1(nToGf(Math.hypot(...R)) * shot.x, 1)} g`);
    }
    if (f.lambda !== null && f.lambda < 1000) add("Flambagem do conjunto", `${n1(f.lambda, 2)}×`);
  }
  if (shot.exag === undefined) add(all ? "Maior deslocamento" : "Deslocamento", mm(all ? t.maxDisp : f.maxDisp));
  if (f.worst) add("Mais carregada", `${Math.round(f.worst.ratio * 100)} %`);
  if (f.buckled) add("Molas flambadas", String(f.buckled));
  if (all) {
    add("Peso da estrutura", s.selfWeight ? `${n1(lumpedMasses(catalog, model).total, 0)} g` : tr("desligado"));
    add("Escala da deformada", `×${t.exag}`);
  }
  return out;
}

export const brokeText = (t: Take): string | null =>
  !t.broke ? null
  : t.dyn ? `${tr(`Rompeu aos ${n1(t.broke.x - t.x0, 2)} s:`)} ${tr(t.broke.text)}`
  // nem o peso próprio ela aguenta: não é a carga que rompe
  : t.broke.x === 0 ? tr(t.broke.text.charAt(0).toUpperCase() + t.broke.text.slice(1))
  : `${tr("Rompeu com")} ${n1(t.broke.x * 100, 0)} %: ${tr(t.broke.text)}`;

export interface Colors { panel: string; ink: string; soft: string; muted: string; rule: string; bad: string }
export function themeColors(): Colors {
  const c = getComputedStyle(document.documentElement);
  const v = (k: string, d: string) => c.getPropertyValue(k).trim() || d;
  return { panel: v("--panel", "#fff"), ink: v("--ink", "#1d2022"), soft: v("--graphite", "#5c6663"), muted: v("--muted", "#8a928f"), rule: v("--rule", "#dfe3e1"), bad: v("--c-b4373b", "#b4373b") };
}
export const PAPER: Colors = { panel: "#ffffff", ink: "#1d2022", soft: "#5c6663", muted: "#8a928f", rule: "#d5dad8", bad: "#b4373b" };
/** Barra de cores (compressão, tração e as pontas), como no canto da isométrica: `x`, `y` = canto de baixo à esquerda. */
function drawAxial(g: CanvasRenderingContext2D, t: Take, x: number, y: number, u: number, C: Colors) {
  const w = 300 * u;
  const num = (i: 0 | 1) => {
    const v = nToGf(t.axial.lim[i]);
    return `${t.axial.over[i] ? "≥ " : ""}${n1(v, v < 10 ? 1 : 0)} g`;
  };
  g.save();
  g.font = `${16 * u}px ${FONT}`;
  g.fillStyle = C.soft;
  const row = (a: string, m: string, b: string, yy: number) => {
    g.textAlign = "left";
    g.fillText(a, x, yy);
    g.textAlign = "center";
    g.fillText(m, x + w / 2, yy);
    g.textAlign = "right";
    g.fillText(b, x + w, yy);
  };
  // duas cores: sem as pontas, então a barra desce para a borda
  const y1 = t.axial.sign ? y + 20 * u : y;
  row(tr("Compressão"), "", tr("Tração"), y1 - 34 * u);
  if (!t.axial.sign) row(num(0), "0", num(1), y);
  const bar = g.createLinearGradient(x, 0, x + w, 0);
  const [comp, none, tens] = axialStops();
  if (t.axial.sign) ([[0, comp], [0.5, comp], [0.5, tens], [1, tens]] as const).forEach(([at, k]) => bar.addColorStop(at, k));
  else [comp, none, tens].forEach((k, i) => bar.addColorStop(i / 2, k));
  g.fillStyle = bar;
  g.fillRect(x, y1 - 27 * u, w, 9 * u);
  g.restore();
}
/** As três cores da barra (compressão, nada, tração), as mesmas da tela. */
function axialStops(): string[] {
  const c = getComputedStyle(document.documentElement).getPropertyValue("--sim-axial").match(/#[0-9a-f]{6}/gi);
  return c?.length === 3 ? c : ["#d6352b", "#7d8a94", "#1f63cf"];
}
const FONT = '"Archivo Variable", system-ui, sans-serif';

/** Gráfico até `upTo` (o eixo já tem o ensaio inteiro). `u` = tamanho de 1 px na tela de 1080 linhas. */
export function drawCurve(g: CanvasRenderingContext2D, t: Take, x0: number, y0: number, w: number, h: number, upTo: number, u: number, C: Colors) {
  const n = t.curve.length / 3;
  const X1 = t.dyn ? Math.max(1e-6, t.shots[t.shots.length - 1].x - t.x0) : 1;
  let A = 1e-3;
  for (let i = 0; i < n; i++) A = Math.max(A, Math.abs(t.curve[3 * i + 1]), Math.abs(t.curve[3 * i + 2]));
  const X = (x: number) => x0 + ((Math.max(x, t.x0) - t.x0) / X1) * w;
  const Y = t.dyn ? (v: number) => y0 + h / 2 - (v / A) * (h / 2 - 6 * u) : (v: number) => y0 + h - (v / A) * (h - 8 * u);
  g.lineWidth = u;
  g.strokeStyle = C.rule;
  g.strokeRect(x0, y0, w, h);
  g.beginPath();
  g.moveTo(x0, Y(0));
  g.lineTo(x0 + w, Y(0));
  g.stroke();
  g.save();
  g.beginPath();
  g.rect(x0, y0, w, h);
  g.clip();
  for (const [k, color, lw] of t.dyn ? ([[1, C.muted, 2], [2, C.ink, 2.6]] as const) : ([[1, C.ink, 2.6]] as const)) {
    g.strokeStyle = color;
    g.lineWidth = lw * u;
    g.lineJoin = "round";
    g.beginPath();
    let on = false;
    for (let i = 0; i < n; i++) {
      const x = t.curve[3 * i];
      if (x > upTo + 1e-9) break;
      if (on) g.lineTo(X(x), Y(t.curve[3 * i + k]));
      else g.moveTo(X(x), Y(t.curve[3 * i + k])), (on = true);
    }
    g.stroke();
  }
  const broken = t.broke && upTo >= t.broke.x - 1e-9;
  g.strokeStyle = broken ? C.bad : C.muted;
  g.lineWidth = (broken ? 2 : 1) * u;
  g.beginPath();
  g.moveTo(X(upTo), y0);
  g.lineTo(X(upTo), y0 + h);
  g.stroke();
  g.restore();
  g.font = `${15 * u}px ${FONT}`;
  g.fillStyle = C.soft;
  g.textAlign = "left";
  g.fillText(`${t.dyn ? "±" : ""}${mm(A)}`, x0 + 8 * u, y0 + 20 * u);
  g.fillText("0", x0, y0 + h + 19 * u);
  g.textAlign = "right";
  g.fillText(t.dyn ? `${n1(X1, X1 < 1 ? 2 : 1)} s` : "100 %", x0 + w, y0 + h + 19 * u);
  g.textAlign = "left";
}

function wrap(g: CanvasRenderingContext2D, text: string, w: number, max: number): string[] {
  const lines: string[] = [];
  let cur = "";
  for (const word of text.split(" ")) {
    const next = cur ? `${cur} ${word}` : word;
    if (cur && g.measureText(next).width > w) (lines.push(cur), (cur = word));
    else cur = next;
  }
  lines.push(cur);
  if (lines.length > max) lines[max - 1] += "…";
  return lines.slice(0, max);
}

/** Um quadro do vídeo: as duas vistas em cima e a faixa embaixo. */
export function drawVideoFrame(g: CanvasRenderingContext2D, W: number, H: number, viewH: number, views: { canvas: HTMLCanvasElement; name: string }[], t: Take, shot: Shot, model: Model, title: string, speed: number, C: Colors) {
  const u = H / 1080;
  g.fillStyle = C.panel;
  g.fillRect(0, 0, W, H);
  g.textAlign = "left";
  views.forEach((v, i) => {
    g.drawImage(v.canvas, (i * W) / views.length, 0, W / views.length, viewH);
    g.font = `600 ${20 * u}px ${FONT}`;
    g.fillStyle = C.soft;
    g.fillText(v.name, (i * W) / views.length + 24 * u, 38 * u);
  });
  if (!t.axial.hidden) drawAxial(g, t, 24 * u, viewH - 20 * u, u, C);
  g.strokeStyle = C.rule;
  g.lineWidth = 2 * u;
  g.beginPath();
  if (views.length > 1) (g.moveTo(W / 2, 0), g.lineTo(W / 2, viewH));
  g.moveTo(0, viewH);
  g.lineTo(W, viewH);
  g.stroke();
  const x0 = 36 * u;
  g.fillStyle = C.ink;
  g.font = `700 ${30 * u}px ${FONT}`;
  g.fillText(title, x0, viewH + 46 * u, 860 * u);
  g.fillStyle = C.soft;
  g.font = `${20 * u}px ${FONT}`;
  g.fillText(`${tr(testName(t))} · ${testLine(t)}`, x0, viewH + 78 * u, 860 * u);
  values(t, shot, model).slice(0, 8).forEach(([k, v], i) => {
    const x = x0 + (i % 2) * 440 * u;
    const y = viewH + (122 + Math.floor(i / 2) * 34) * u;
    g.font = `${18 * u}px ${FONT}`;
    g.fillStyle = C.soft;
    g.fillText(k, x, y, 210 * u);
    g.font = `600 ${20 * u}px ${FONT}`;
    g.fillStyle = C.ink;
    g.fillText(v, x + 222 * u, y, 200 * u);
  });
  const b = t.broke && shot.x >= t.broke.x - 1e-9 ? brokeText(t) : null;
  if (b) {
    g.font = `600 ${19 * u}px ${FONT}`;
    g.fillStyle = C.bad;
    wrap(g, b, 860 * u, 2).forEach((l, i) => g.fillText(l, x0, viewH + (270 + i * 25) * u));
  }
  const gx = 984 * u;
  const gw = W - gx - 36 * u;
  g.font = `${18 * u}px ${FONT}`;
  g.fillStyle = C.soft;
  g.fillText(tr(t.dyn ? "Deslocamento no tempo (mm)" : "Maior deslocamento com a carga (mm)"), gx, viewH + 38 * u);
  if (t.dyn) {
    g.textAlign = "right";
    g.fillStyle = C.ink;
    const top = `— ${tr("topo, em relação à mesa")}`;
    g.fillText(top, gx + gw, viewH + 38 * u);
    const w = g.measureText(top).width;
    g.fillStyle = C.muted;
    g.fillText(`— ${tr("mesa")}`, gx + gw - w - 20 * u, viewH + 38 * u);
    g.textAlign = "left";
  }
  drawCurve(g, t, gx, viewH + 52 * u, gw, 190 * u, shot.x, u, C);
  g.font = `${15 * u}px ${FONT}`;
  g.fillStyle = C.muted;
  g.textAlign = "right";
  const team = profileLine(readProfile());
  g.fillText([team, t.dyn && speed < 1 ? `${tr("câmera lenta")} ${n1(speed, speed < 0.2 ? 3 : 2)}×` : "", `${tr("deformada")} ×${shot.exag ?? t.exag}`, `siMOLAdor ${VERSION_SHORT} · ${tr("resultados estimados")}`].filter(Boolean).join(" · "), gx + gw, viewH + 302 * u, gw);
  g.textAlign = "left";
}

/** As letras do PDF (Helvetica) não têm alguns sinais. */
const plain = (s: string) => s.replace(/≈/g, "~").replace(/[−]/g, "-").replace(/→/g, "->").replace(/⅛/g, "1/8").replace(/λ/g, "lambda").replace(/[\u00a0\u202f]/g, " ");

/** Resumo de uma página (A4): vistas no instante mais crítico, gráfico, valores, o que rompeu e os parâmetros físicos. */
export async function summaryPdf(t: Take, model: Model, title: string, views: { url: string; name: string; ratio: number }[]): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
  const L = 15;
  const W = 180;
  const text = (s: string, x: number, y: number, size: number, color = PAPER.ink, bold = false, align: "left" | "right" = "left") => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size);
    doc.setTextColor(color);
    doc.text(plain(s), x, y, { align });
  };
  text(title, L, 20, 16, PAPER.ink, true);
  text(`${tr(testName(t))} · ${testLine(t)}`, L, 26.5, 10, PAPER.soft);
  text(new Date().toLocaleDateString("pt-BR"), L + W, 20, 9, PAPER.soft, false, "right");
  text(profileLine(readProfile()) ?? "", L + W, 26.5, 9, PAPER.soft, false, "right");
  const shot = t.shots[t.critical];
  let y = 32;
  const vw = (W - 4) / 2;
  // uma vista (modo 2D) ocupa a largura toda
  const iw = views.length > 1 ? vw : W;
  const vh = iw / views[0].ratio;
  views.forEach((v, i) => {
    const x = L + i * (vw + 4);
    doc.addImage(v.url, "JPEG", x, y, iw, vh);
    doc.setDrawColor(PAPER.rule);
    doc.rect(x, y, iw, vh);
    text(v.name, x, y + vh + 4, 8, PAPER.soft);
  });
  const when = t.dyn ? `${n1(shot.x - t.x0, 2)} s` : `${n1(shot.x * 100, 0)} %`;
  text(`${tr(t.broke ? "No rompimento" : "No maior deslocamento")}: ${when}`, L + W, y + vh + 4, 8, PAPER.soft, false, "right");
  if (!t.axial.hidden) {
    const k = document.createElement("canvas");
    k.width = 640;
    k.height = 120;
    drawAxial(k.getContext("2d")!, t, 20, 100, 2, PAPER);
    doc.addImage(k.toDataURL("image/png"), "PNG", L - 1.4, y + vh + 5, 45, (45 * 120) / 640);
    y += 9;
  }
  y += vh + 11;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  const result = doc.splitTextToSize(plain(brokeText(t) ?? tr("Nada soltou neste ensaio.")), W) as string[];
  doc.setTextColor(t.broke ? PAPER.bad : PAPER.ink);
  doc.text(result, L, y);
  y += result.length * 4.6 + 3;
  // gráfico
  const c = document.createElement("canvas");
  c.width = 1800;
  c.height = 460;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, c.width, c.height);
  drawCurve(g, t, 4, 4, c.width - 8, c.height - 46, t.broke?.x ?? (t.dyn ? t.shots[t.shots.length - 1].x : 1), 1.9, PAPER);
  text(tr(t.dyn ? "Deslocamento no tempo (mm)" : "Maior deslocamento com a carga (mm)"), L, y, 8, PAPER.soft);
  if (t.dyn) text(tr("cinza: mesa · preto: topo, em relação à mesa"), L + W, y, 8, PAPER.soft, false, "right");
  doc.addImage(c.toDataURL("image/png"), "PNG", L, y + 2, W, (W * c.height) / c.width);
  y += 2 + (W * c.height) / c.width + 6;
  // valores, em duas colunas
  const rows = values(t, shot, model, true);
  rows.forEach(([k, v], i) => {
    const x = L + (i % 2) * (vw + 4);
    const yy = y + Math.floor(i / 2) * 5;
    text(k, x, yy, 9, PAPER.soft);
    text(v, x + vw, yy, 9, PAPER.ink, true, "right");
  });
  y += Math.ceil(rows.length / 2) * 5 + 4;
  // parâmetros físicos usados, com o status: quem lê sabe o quanto confiar
  text(tr("Parâmetros físicos usados"), L, y, 9, PAPER.ink, true);
  y += 4;
  const status = new Map((baseCatalog.physics ?? []).map((p) => [p.key, p.status]));
  const half = Math.ceil(PHYSICS_FIELDS.length / 2);
  const step = Math.min(3.3, (284 - y) / half);
  PHYSICS_FIELDS.forEach((p, i) => {
    const x = L + (i >= half ? vw + 4 : 0);
    const yy = y + (i % half) * step;
    const v = catalog.settings[p.key] as number;
    const mine = v !== baseCatalog.settings[p.key];
    text(tr(p.label), x, yy, 6.3, PAPER.soft);
    text(`${v?.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} ${p.unit} · ${tr(mine ? "seu valor" : (status.get(p.key) ?? ""))}`, x + vw, yy, 6.3, PAPER.ink, false, "right");
  });
  text(`siMOLAdor ${VERSION_SHORT} · ${tr("resultados estimados")}`, L, 290, 7.5, PAPER.muted);
  return doc.output("blob");
}
