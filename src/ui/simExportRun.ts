// Exportar o ensaio (3.1.1, plano §10.9, regra M17), a conta: o ensaio roda de novo, com o passo de tempo do vídeo e
// num motor próprio, e fica guardado quadro a quadro. É o mesmo cálculo da tela (`FemEngine`), não um segundo ensaio.
// - Mesa e vibração: no tempo, até romper, parar ou acabar o tempo pedido.
// - Força, carga distribuída e vento: a carga sobe de 0 até o valor escolhido (ou até romper).
import { catalog } from "../core/catalog";
import type { DynInfo, FemFrame, FemGeometry } from "../core/fem/engine";
import { caseOf } from "../core/fem/solve";
import type { Model } from "../core/model";
import { loadPeak, withPeak, type SimSetup, type SimTool } from "../core/sim/setup";
import { shakeFreq } from "../core/sim/shake";
import type { TableRun } from "../core/sim/table";
import type { Fem } from "./femClient";
import { axialEnds, modeFrame } from "./simRun";
import { autoScale, axialLimits, type AxialLim } from "./simScale";

export interface TakeOptions {
  fps: number;
  /** velocidade do vídeo (1 = real); só na mesa e na vibração */
  speed: number;
  /** escala da deformada (0 = automática) */
  exag: number;
  /** duração da vibração senoidal (s de ensaio) */
  seconds: number;
  /** pontas da barra de cores (N): null = a maior força do ensaio; `hidden` = sem a barra no vídeo e no PDF */
  axialLim: AxialLim;
  axialHidden: boolean;
  /** duas cores: só compressão ou tração, sem o valor */
  axialSign: boolean;
}
export interface Shot {
  /** x do gráfico: tempo do ensaio (s) ou fração da carga (0 a 1) */
  x: number;
  frame: FemFrame;
  /** escala só deste quadro (a forma de como tomba não é ampliada) */
  exag?: number;
}
export interface Take {
  tool: SimTool;
  dyn: boolean;
  setup: SimSetup;
  geometry: FemGeometry;
  shots: Shot[];
  exag: number;
  /** quadro mais crítico: o rompimento ou o maior deslocamento */
  critical: number;
  broke: { text: string; x: number } | null;
  /** gráfico: [x, a, b, x, a, b…]: mesa e topo (mm), ou maior deslocamento e 0 */
  curve: number[];
  /** começo do gráfico e dos tempos: a batida, na mesa (como na tela) */
  x0: number;
  info: DynInfo | null;
  run: TableRun;
  maxDisp: number;
  /** pontas da barra de cores (N), se alguma força passa delas, e se a barra aparece */
  axial: { lim: [number, number]; over: [boolean, boolean]; hidden: boolean; sign: boolean };
}

export class Cancelled extends Error {}
const HOLD_BROKE = 2;
const HOLD_END = 0.6;
const RAMP_S = 5;
const RAMP_KEYS = 40;
/** maior vídeo aceito (s): o ensaio inteiro fica na memória */
export const MAX_VIDEO_S = 120;

/** Duração prevista do vídeo (s), se nada romper. */
export function videoSeconds(tool: SimTool, setup: SimSetup, run: TableRun, o: TakeOptions): number {
  const test = testSeconds(tool, setup, run, o);
  return (test === null ? RAMP_S : test / o.speed) + HOLD_END;
}
function testSeconds(tool: SimTool, setup: SimSetup, run: TableRun, o: TakeOptions): number | null {
  if (tool === "mesa") return run.tEnd + 1;
  if (tool === "vibracao") return setup.shake.mode === "varredura" ? setup.shake.sweepS + 2 : o.seconds;
  return null;
}

const mixArr = (a: Float32Array, b: Float32Array, s: number) => Float32Array.from(b, (v, i) => a[i] + (v - a[i]) * s);
const still = (f: FemFrame): FemFrame => ({ ...f, node: new Float32Array(f.node.length), points: new Float32Array(f.points.length), maxDisp: 0 });

export async function computeTake(
  fem: Fem, model: Model, tool: SimTool, setup: SimSetup, run: TableRun, o: TakeOptions,
  progress: (done: number, total: number) => void, cancelled: () => boolean,
): Promise<Take> {
  const test = testSeconds(tool, setup, run, o);
  const shots: Shot[] = [];
  const curve: number[] = [];
  let info: DynInfo | null = null;
  let geometry: FemGeometry;
  let broke: Take["broke"] = null;
  let maxDisp = 0;
  let scaleBy = 0;
  let critical = 0;
  let x0 = 0;
  const check = () => {
    if (cancelled()) throw new Cancelled();
  };

  if (test !== null) {
    info = await fem.dynStart({ catalog, model, lc: caseOf(setup, false), mode: tool === "mesa" ? "mesa" : "vibracao", table: setup.table, angle: setup.shake.angle });
    check();
    if (info.stand !== null && info.stand < 1) throw new Error("Não fica de pé parada: trave antes do ensaio (Estaticidade).");
    geometry = info.geometry;
    const t0 = tool === "mesa" ? (info.tImpact ?? run.tImpact) : 0;
    const dt = o.speed / o.fps;
    const total = Math.floor(test / dt + 1e-9) + 1;
    x0 = t0;
    curve.push(t0, 0, 0);
    for (let k = 0; k < total; k++) {
      check();
      const t = k * dt;
      if (t <= t0 + 1e-9) shots.push({ x: t, frame: info.frame });
      else {
        const rep = await fem.dynAdvance({ t: t - t0, shake: tool === "vibracao" ? setup.shake : undefined });
        for (let i = 0; i < rep.trace.length; i += 3) curve.push(t0 + rep.trace[i], rep.trace[i + 1], rep.trace[i + 2]);
        const f = rep.frame;
        shots.push({ x: t0 + f.t, frame: f });
        if (f.maxDisp > maxDisp) (maxDisp = f.maxDisp), (critical = shots.length - 1);
        scaleBy = Math.max(scaleBy, f.maxDisp, Math.hypot(...f.base));
        if (rep.failed) {
          broke = { text: rep.failed.text, x: t0 + f.t };
          critical = shots.length - 1;
          break;
        }
      }
      if (k % 5 === 0) progress(k, total);
    }
  } else {
    const at = (s: number) => caseOf({ ...setup, loads: setup.loads.map((l) => withPeak(l, loadPeak(l) * s)), wind: { ...setup.wind, speed: setup.wind.speed * Math.sqrt(s) } }, tool === "vento");
    const keys: Shot[] = [];
    let fall: FemFrame | null = null;
    geometry = null as unknown as FemGeometry;
    for (let k = 0; k <= RAMP_KEYS; k++) {
      check();
      const s = k / RAMP_KEYS;
      const r = await fem.static({ catalog, model, lc: at(s) });
      geometry ??= r.geometry;
      const f = r.frame;
      const falls = f.lambda !== null && f.lambda < 1;
      // tombou ou virou mecanismo: o deslocamento da conta perdeu o sentido; fica o último quadro bom
      const lost = falls || f.worst?.kind === "mecanismo";
      keys.push({ x: s, frame: lost ? { ...(keys[k - 1]?.frame ?? still(f)), worst: f.worst, failures: f.failures, lambda: f.lambda } : f });
      if (!lost) (maxDisp = Math.max(maxDisp, f.maxDisp)), (scaleBy = maxDisp), curve.push(s, f.maxDisp, 0);
      if (f.failures.length || falls) {
        broke = { text: (f.failures[0] ?? f.worst)?.text ?? "", x: s };
        if (falls && f.mode) fall = modeFrame(f, r.geometry);
        break;
      }
      progress(k, RAMP_KEYS);
    }
    const per = (RAMP_S * o.fps) / RAMP_KEYS;
    const n = Math.max(1, Math.round((keys.length - 1) * per));
    for (let i = 0; i <= n; i++) {
      const p = Math.min(keys.length - 1, i / per);
      const a = keys[Math.floor(p)];
      const b = keys[Math.min(keys.length - 1, Math.floor(p) + 1)];
      const s = p - Math.floor(p);
      const from = s < 1e-6 ? a : b;
      // cores e textos do quadro calculado; só a posição é interpolada
      const near = i === n ? keys[keys.length - 1].frame : a.frame;
      shots.push({ x: i === n ? keys[keys.length - 1].x : a.x + (from.x - a.x) * s, frame: s < 1e-6 ? near : { ...near, node: mixArr(a.frame.node, b.frame.node, s), points: mixArr(a.frame.points, b.frame.points, s) } });
    }
    critical = shots.length - 1;
    if (fall) {
      // como ela tomba: a forma cresce em 1,2 s, sem escala, a partir da estrutura parada
      const zero = still(fall);
      const m = Math.round(1.2 * o.fps);
      for (let i = 1; i <= m; i++) {
        const s = (i / m) ** 2;
        shots.push({ x: broke!.x, exag: 1, frame: { ...fall, node: mixArr(zero.node, fall.node, s), points: mixArr(zero.points, fall.points, s) } });
      }
      critical = shots.length - 1;
    }
  }
  const last = shots[shots.length - 1];
  for (let i = Math.round((broke ? HOLD_BROKE : HOLD_END) * o.fps); i > 0; i--) shots.push(last);
  const ends = shots.reduce<[number, number]>((m, s) => axialEnds(s.frame).map((v, i) => Math.max(m[i], v)) as [number, number], [0, 0]);
  const lim = axialLimits(o.axialLim, Math.max(...ends));
  const axial = { lim, over: [ends[0] > lim[0] * 1.001, ends[1] > lim[1] * 1.001] as [boolean, boolean], hidden: o.axialHidden, sign: o.axialSign };
  return { tool, dyn: test !== null, setup, geometry, shots, exag: o.exag || autoScale(geometry.size, Math.max(scaleBy, 1e-4)), critical, broke, curve, x0, info, run, maxDisp, axial };
}

/** Frequência da mesa vibratória no quadro (Hz). */
export const shotFreq = (take: Take, s: Shot) => shakeFreq(take.setup.shake, s.x);
