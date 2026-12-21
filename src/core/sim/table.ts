// Ensaio da mesa da competição (plano §10.0 e §10.8, regra M7): a bola desce a rampa, bate no meio de um lado do
// tampo, e o tampo (sobre molas, só para o lado e de volta) leva as chapas e a estrutura.
//
// Física (tudo em SI dentro das contas; posições devolvidas em mm no mundo da cena):
// 1. Rampa: a bola maciça rola sem escorregar. Parte da energia vai para o giro: v² = 2·g·h / (1 + k), com
//    k = 2/5·(r/r_e)² (0,4 num plano; 0,8 numa cantoneira em V de 90°: `rampa_fator_giro`). Na descida,
//    a = g·sen θ / (1 + k). A rampa termina num trecho reto (curva suave), e a bola bate na horizontal.
// 2. Batida: dura milésimos, muito menos que um período da mesa (≈ 0,3 s): impulso. Choque em linha com
//    restituição e: V_mesa = (1 + e)·m·v / (m + M); V_bola = (m − e·M)·v / (m + M) (negativa = volta).
// 3. Mesa: um grau, massa M (tampo + estrutura), mola k_m e amortecimento ζ. Depois da batida, vibração livre:
//    u(t) = V0/ω_d · e^(−ζ·ω·t) · sen(ω_d·t).
// Prévia (2.0.0-beta.27): a estrutura anda junto com a mesa, como um bloco. No cálculo da 3.4 ela entra acoplada
// (massa e rigidez da torre sobre o grau da mesa) e os ímãs são conferidos a cada instante.
import type { Catalog } from "../catalog";
import { boardCorners } from "../boards";
import { boardsOf, type Model, type Vec3 } from "../model";
import { G, SIDE_OUT, type Side, type TableSetup } from "./setup";

/** Espessura do tampo desenhado (mm): só para o esquema; a batida é no meio da altura dele. */
export const TABLE_THICK_MM = 15;
/** Trecho reto na saída da rampa (mm), antes da batida. */
export const RAMP_EXIT_MM = 60;
/** Densidade do aço da bola (g/cm³): dá o tamanho da bola pela massa. */
const STEEL = 7.85;

/** Retângulo do tampo (mm, mundo): as chapas e uma margem em volta. Não é o tamanho real da mesa (só o "tabuleiro"). */
export interface TableRect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

export function tableRect(cat: Catalog, model: Model, marginMm = 40): TableRect {
  const M = cat.settings.modulo_mm as number;
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (const b of boardsOf(model))
    for (const [x, z] of boardCorners(cat, b)) {
      x0 = Math.min(x0, x * M);
      x1 = Math.max(x1, x * M);
      z0 = Math.min(z0, z * M);
      z1 = Math.max(z1, z * M);
    }
  return { x0: x0 - marginMm, x1: x1 + marginMm, z0: z0 - marginMm, z1: z1 + marginMm };
}

/** Um lado menor do tampo (onde a bola bate na competição): D (direita) se o tampo é mais largo em X, senão A. */
export function smallSide(r: TableRect): Side {
  return r.x1 - r.x0 >= r.z1 - r.z0 ? "D" : "A";
}

/** Lados menores do tampo (para marcar na escolha). */
export function isSmallSide(r: TableRect, side: Side): boolean {
  const wide = r.x1 - r.x0 >= r.z1 - r.z0;
  return wide ? side === "B" || side === "D" : side === "A" || side === "C";
}

/** Ponto do meio do lado, na altura da batida. */
export function sideMid(r: TableRect, side: Side, chapaMm = 3): Vec3 {
  const y = -chapaMm - TABLE_THICK_MM / 2;
  const cx = (r.x0 + r.x1) / 2;
  const cz = (r.z0 + r.z1) / 2;
  return side === "A" ? [cx, y, r.z1] : side === "B" ? [r.x0, y, cz] : side === "C" ? [cx, y, r.z0] : [r.x1, y, cz];
}

/** Raio da bola de aço maciço (mm) pela massa (g). */
export function ballRadiusMm(g: number): number {
  return Math.cbrt((3 * g) / (4 * Math.PI * STEEL)) * 10;
}

/** Velocidade da bola ao sair da rampa (m/s): v = √(2·g·h / (1 + k)). */
export function exitSpeed(heightMm: number, k: number): number {
  return Math.sqrt((2 * G * (heightMm / 1000)) / (1 + k));
}

export interface TableRun {
  side: Side;
  /** direção para onde a mesa é empurrada (mundo, unitária): para dentro, do lado da bola para o outro */
  push: Vec3;
  /** saída da rampa (centro da bola ao bater) e topo (centro da bola ao soltar), mm */
  contact: Vec3;
  bend: Vec3;
  top: Vec3;
  ballR: number;
  angleDeg: number;
  /** tempo da batida (s, contado da soltura) */
  tImpact: number;
  /** velocidade da bola na batida (m/s) e depois dela (negativa = volta) */
  v: number;
  vBall: number;
  /** massa que anda (kg): tampo + estrutura (prévia: bloco único) */
  mass: number;
  /** impulso da batida (N·s) e velocidade da mesa logo depois (m/s) */
  J: number;
  V0: number;
  /** frequência da mesa com esta estrutura (Hz) e amortecimento */
  f: number;
  zeta: number;
  /** maior deslocamento (mm) e maior aceleração (m/s²) da mesa */
  amp: number;
  accMax: number;
  /** fim do ensaio (s): quando a mesa praticamente parou */
  tEnd: number;
}

/**
 * Prepara o ensaio da mesa. `structureG` = massa da estrutura (o resumo; inclui as GC, que andam com a chapa).
 * Os parâmetros da mesa, da bola e da rampa vêm da aba Física (`mesa_*`, `bola_restituicao`, `rampa_*`).
 */
export function tableRun(cat: Catalog, model: Model, t: TableSetup, structureG: number): TableRun {
  const s = cat.settings;
  const k = (s.rampa_fator_giro as number) ?? 0.8;
  const e = (s.bola_restituicao as number) ?? 0.5;
  const angleDeg = (s.rampa_angulo_graus as number) ?? 30;
  const th = (angleDeg * Math.PI) / 180;
  const km = (s.mesa_rigidez_N_m as number) ?? 1209;
  const zeta = Math.min(0.95, Math.max(0, (s.mesa_amortecimento_fracao as number) ?? 0.1));
  const M = (((s.mesa_massa_g as number) ?? 2100) + Math.max(0, structureG)) / 1000;
  const m = Math.max(1e-3, t.ballG / 1000);
  const r = tableRect(cat, model);
  const out = SIDE_OUT[t.side];
  const push: Vec3 = [-out[0], 0, -out[2]];
  const ballR = ballRadiusMm(t.ballG);
  const mid = sideMid(r, t.side, (s.chapa_espessura_mm as number) ?? 3);
  const contact: Vec3 = [mid[0] + out[0] * ballR, mid[1], mid[2] + out[2] * ballR];
  const bend: Vec3 = [contact[0] + out[0] * RAMP_EXIT_MM, contact[1], contact[2] + out[2] * RAMP_EXIT_MM];
  const h = Math.max(1, t.heightMm);
  const run = h / Math.tan(th);
  const top: Vec3 = [bend[0] + out[0] * run, bend[1] + h, bend[2] + out[2] * run];

  const v = exitSpeed(h, k);
  const a = (G * Math.sin(th)) / (1 + k);
  const slope = h / 1000 / Math.sin(th);
  const t1 = Math.sqrt((2 * slope) / a);
  const tImpact = t1 + RAMP_EXIT_MM / 1000 / v;
  const V0 = ((1 + e) * m * v) / (m + M);
  const vBall = ((m - e * M) * v) / (m + M);
  const J = M * V0;
  const w = Math.sqrt(km / M);
  const f = w / (2 * Math.PI);
  const wd = w * Math.sqrt(1 - zeta * zeta);
  // maior deslocamento e aceleração: amostra o primeiro período (a envoltória só cai depois)
  let amp = 0;
  let accMax = 0;
  const T = (2 * Math.PI) / wd;
  for (let i = 0; i <= 400; i++) {
    const tt = (i / 400) * T;
    const u = (V0 / wd) * Math.exp(-zeta * w * tt) * Math.sin(wd * tt);
    const du = V0 * Math.exp(-zeta * w * tt) * (Math.cos(wd * tt) - ((zeta * w) / wd) * Math.sin(wd * tt));
    amp = Math.max(amp, Math.abs(u) * 1000);
    // a = −(2ζω·u̇ + ω²·u) (equação do movimento livre)
    accMax = Math.max(accMax, Math.abs(2 * zeta * w * du + w * w * u));
  }
  // fim: envoltória abaixo de 0,02 mm, até 6 s depois da batida
  const env = (V0 / wd) * 1000;
  const tail = zeta > 0 && env > 0.02 ? Math.log(env / 0.02) / (zeta * w) : 3;
  const tEnd = tImpact + Math.min(6, Math.max(1.5, tail));
  return { side: t.side, push, contact, bend, top, ballR, angleDeg, tImpact, v, vBall, mass: M, J, V0, f, zeta, amp, accMax, tEnd };
}

/** Deslocamento da mesa (mm) no instante t do ensaio, na direção `push`. */
export function tableAt(run: TableRun, t: number): number {
  const dt = t - run.tImpact;
  if (dt <= 0) return 0;
  const w = 2 * Math.PI * run.f;
  const wd = w * Math.sqrt(1 - run.zeta * run.zeta);
  return (run.V0 / wd) * Math.exp(-run.zeta * w * dt) * Math.sin(wd * dt) * 1000;
}

/** Centro da bola (mm, mundo) no instante t: desce a rampa, corre o trecho reto, bate e volta um pouco. */
export function ballAt(run: TableRun, t: number, base: number): Vec3 {
  const lerp = (p: Vec3, q: Vec3, x: number): Vec3 => [p[0] + (q[0] - p[0]) * x, p[1] + (q[1] - p[1]) * x, p[2] + (q[2] - p[2]) * x];
  const slope = Math.hypot(run.top[0] - run.bend[0], run.top[1] - run.bend[1], run.top[2] - run.bend[2]);
  const flat = RAMP_EXIT_MM;
  const t1 = run.tImpact - flat / 1000 / run.v;
  if (t <= 0) return run.top;
  if (t < t1) {
    // s = ½·a·t² (mm), com a do fim: v = a·t1
    const s = 0.5 * (run.v / t1) * t * t * 1000;
    return lerp(run.top, run.bend, Math.min(1, s / slope));
  }
  if (t < run.tImpact) return lerp(run.bend, run.contact, (t - t1) / (run.tImpact - t1));
  const dt = t - run.tImpact;
  if (run.vBall >= 0) {
    // bola pesada demais para quicar: segue encostada no tampo
    const p = run.contact;
    return [p[0] + run.push[0] * base, p[1], p[2] + run.push[2] * base];
  }
  // volta pelo trecho reto, freando até parar em 0,5 s (atrito e subida no começo da curva)
  const T = 0.5;
  const x = Math.min(dt, T);
  const back = Math.min(flat, Math.abs(run.vBall) * 1000 * (x - (x * x) / (2 * T)));
  return lerp(run.contact, run.bend, back / flat);
}
