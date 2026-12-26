// Liga o cálculo (worker) à tela do Simolar (2.0.0-beta.29, regras M10–M12): a estática sempre que as cargas mudam,
// "até romper", e a mesa e a vibração passo a passo, parando no primeiro rompimento.
import { useEffect, useRef } from "react";
import * as THREE from "three";
import type { DynInfo, FemFrame, FemGeometry } from "../core/fem/engine";
import { caseOf } from "../core/fem/loads";
import { catalog } from "../core/catalog";
import { ballAt, type TableRun } from "../core/sim/table";
import { isDist, withPeak } from "../core/sim/setup";
import { shakeFreq } from "../core/sim/shake";
import { live, redrawAll } from "../render/SimScene";
import { femLive } from "../render/SimDeformed";
import { femDynAdvance, femDynStart, femDynStop, femStatic, femUntil } from "./femClient";
import { analysisOn, keepSign, useSim } from "./simStore";
import { autoScale, axialLimits, type AxialLim } from "./simScale";

export { autoScale };
import { loadText } from "./simLoads";
import { useApp, workingModel } from "./store";

let uiAt = 0;
let clockAt = 0;
/** Mostra um quadro do cálculo. Na dinâmica, a escala automática só diminui (não "pula" para cima no meio). */
export function applyFrame(frame: FemFrame, geometry: FemGeometry, dynamic: boolean) {
  const st = useSim.getState();
  // não fica de pé (flambagem do conjunto < 1): mostra como ela tomba (o modo), com um tamanho que se veja
  const showsMode = !dynamic && frame.lambda !== null && frame.lambda < 1 && !!frame.mode;
  if (showsMode) frame = modeFrame(frame, geometry);
  const auto = showsMode ? 1 : autoScale(geometry.size, frame.maxDisp);
  const exag = showsMode ? 1 : st.exag > 0 ? st.exag : dynamic && st.exagNow > 0 ? Math.min(st.exagNow, auto) : auto;
  femLive.frame = frame;
  femLive.exag = exag;
  const ends = axialEnds(frame);
  levelAxial(Math.max(...ends), dynamic && frame.t > 0);
  femLive.rev++;
  live.base.set(frame.base[0] * exag, frame.base[1] * exag, frame.base[2] * exag);
  const now = performance.now();
  if (!dynamic || now - uiAt > 120 || frame.failures.length) {
    uiAt = now;
    useSim.setState({
      geom: st.geom === geometry || (st.geom && sameGeometry(st.geom, geometry)) ? st.geom : geometry,
      exagNow: exag,
      res: { worst: frame.worst, failures: frame.failures, maxDisp: frame.maxDisp, maxNode: frame.maxNode, axialMax: femLive.axialMax, axialNow: ends, reaction: frame.reaction, lambda: frame.lambda, buckled: frame.buckled, slipped: frame.slipped, showsMode },
    });
  }
  redrawAll();
}

/** Maior compressão e maior tração do quadro (N). */
export const axialEnds = (f: FemFrame): [number, number] => f.axial.reduce<[number, number]>((m, v) => (v < 0 ? (m[0] = Math.max(m[0], -v)) : (m[1] = Math.max(m[1], v)), m), [0, 0]);

/** Maior força do último ensaio no tempo e com que escolhas ele rodou: repetir o mesmo ensaio já começa nivelado. */
const peak = { key: [] as unknown[], top: 0 };
/**
 * Ponta automática da barra de cores: a maior força do ensaio. No tempo, a maior até agora (a cor não fica piscando).
 */
function levelAxial(top: number, running: boolean) {
  const { tool, setup, axialLim, axialSign } = useSim.getState();
  femLive.sign = axialSign;
  const key = [workingModel(useApp.getState()), tool, setup.table, setup.shake, setup.loads, setup.selfWeight];
  if (running) {
    femLive.axialMax = Math.max(femLive.axialMax, top);
    peak.key = key;
    peak.top = femLive.axialMax;
  } else {
    const again = (tool === "mesa" || tool === "vibracao") && key.every((k, i) => k === peak.key[i]);
    femLive.axialMax = again ? Math.max(peak.top, top) : top;
  }
  femLive.lim = axialLimits(axialLim, femLive.axialMax);
}

/** Troca as pontas da barra de cores (N; null = automática) e pinta de novo o que está na tela. */
export function setAxialLim(axialLim: AxialLim) {
  useSim.setState({ axialLim });
  femLive.lim = axialLimits(axialLim, femLive.axialMax);
  femLive.rev++;
  redrawAll();
}

/** Liga ou desliga as duas cores (só compressão ou tração, sem o valor) e pinta de novo o que está na tela. */
export function setAxialSign(axialSign: boolean) {
  keepSign(axialSign);
  useSim.setState({ axialSign });
  femLive.sign = axialSign;
  femLive.rev++;
  redrawAll();
}

/** O quadro com o modo da flambagem no lugar dos deslocamentos: o que mais anda vai 8 % do tamanho da estrutura. */
export function modeFrame(frame: FemFrame, g: FemGeometry): FemFrame {
  const A = 0.08 * g.size;
  const m = frame.mode!;
  const node = Float32Array.from(m, (v) => v * A);
  const points = new Float32Array(g.rest.length);
  const S = g.bars.length ? (g.rest.length - 6 * g.ties.length) / (3 * g.bars.length) - 1 : 0;
  let o = 0;
  const lerp = (a: number, b: number, t: number) => {
    for (let k = 0; k < 3; k++) points[o++] = (1 - t) * node[3 * a + k] + t * node[3 * b + k];
  };
  for (const b of g.bars) for (let j = 0; j <= S; j++) lerp(b.a, b.b, j / S);
  for (const t of g.ties) (lerp(t.a, t.b, 0), lerp(t.a, t.b, 1));
  return { ...frame, node, points, maxDisp: A };
}

const sameGeometry = (a: FemGeometry, b: FemGeometry) =>
  a.nodes.length === b.nodes.length && a.rest.length === b.rest.length && a.nodes.every((n, i) => n === b.nodes[i]) && a.rest.every((v, i) => v === b.rest[i]);

/** Estática: roda de novo quando a montagem, as cargas, o peso próprio ou o vento mudam (com uma folga de 120 ms). */
export function useStaticAnalysis() {
  const model = useApp((s) => workingModel(s));
  const on = useSim(analysisOn);
  const tool = useSim((s) => s.tool);
  const loads = useSim((s) => s.setup.loads);
  const selfWeight = useSim((s) => s.setup.selfWeight);
  const wind = useSim((s) => (s.tool === "vento" ? s.setup.wind : null));
  const playing = useSim((s) => s.playing);
  const t = useSim((s) => s.t);
  const exag = useSim((s) => s.exag);
  const resetRev = useSim((s) => s.resetRev);
  const seq = useRef(0);
  const running = (tool === "mesa" || tool === "vibracao") && (playing || t > 0);
  useEffect(() => {
    if (!on) {
      femLive.frame = null;
      useSim.setState({ geom: null, res: null });
      redrawAll();
      return;
    }
    if (running) return;
    const id = ++seq.current;
    const timer = setTimeout(async () => {
      useSim.setState({ busy: true });
      try {
        const st = useSim.getState();
        const r = await femStatic({ catalog, model, lc: caseOf({ ...st.setup, wind: wind ?? st.setup.wind }, !!wind) });
        if (id !== seq.current) return;
        applyFrame(r.frame, r.geometry, false);
      } catch (err) {
        useSim.setState({ hint: `O cálculo falhou: ${(err as Error).message}` });
      } finally {
        if (id === seq.current) useSim.setState({ busy: false });
      }
    }, 120);
    return () => clearTimeout(timer);
  }, [on, model, loads, selfWeight, wind, running, exag, resetRev]);
}

/** "Até romper" de uma carga: acha a carga que rompe, põe esse valor nela e mostra onde rompe. */
export async function runUntil(loadId: string) {
  const st = useSim.getState();
  const model = workingModel(useApp.getState());
  useSim.setState({ busy: true, hint: "Procurando a carga que rompe…" });
  try {
    const r = await femUntil({ catalog, model, lc: caseOf(st.setup, st.tool === "vento"), loadId });
    if (r.kind === "nao") {
      useSim.setState({ hint: "Não rompe nem com 100 kg nesta carga.", until: null });
      return;
    }
    const load = st.setup.loads.find((l) => l.id === loadId)!;
    // a distribuída cresce inteira, com a mesma forma; `g` é o maior valor dela (g/cm ou g/cm²)
    const g = r.kind !== "rompe" ? 0 : isDist(load) ? Math.ceil(r.g * 100) / 100 : Math.round(r.g * 10) / 10;
    const broken = withPeak(load, g);
    if (r.kind === "rompe") st.updateLoad(loadId, isDist(broken) ? { q0: broken.q0, q1: broken.q1 } : { g });
    applyFrame(r.frame, r.geometry, false);
    const text = r.kind === "rompe" ? `Rompe com ${isDist(broken) ? loadText(broken) : `${g.toLocaleString("pt-BR")} g`}: ${r.check.text}.` : `Já rompe sem esta carga: ${r.check.text}.`;
    useSim.setState({ until: { loadId, g, text }, hint: text });
  } catch (err) {
    useSim.setState({ hint: `O cálculo falhou: ${(err as Error).message}`, until: null });
  } finally {
    useSim.setState({ busy: false });
  }
}

interface Session {
  info: DynInfo | null;
  starting: boolean;
  simT: number;
  computedT: number;
  inflight: boolean;
  trace: number[];
  ended: boolean;
}

/**
 * Mesa e vibração: o relógio da tela anda (com a velocidade escolhida); antes da batida, só a bola desce; depois, o
 * worker avança o cálculo até o tempo da tela (um pedido por vez; se ele atrasa, o relógio espera). Para no primeiro
 * rompimento (marca e rodapé) ou, na mesa, quando ela para.
 */
export function useDynamicLoop(run: TableRun, onTrace: (trace: number[], span: number) => void) {
  const tool = useSim((s) => s.tool);
  const playing = useSim((s) => s.playing);
  const resetRev = useSim((s) => s.resetRev);
  const setup = useSim((s) => s.setup);
  const model = useApp((s) => workingModel(s));
  const ses = useRef<Session | null>(null);
  const runRef = useRef(run);
  runRef.current = run;
  const dyn = tool === "mesa" || tool === "vibracao";

  // recomeça quando muda o ensaio, a montagem, as escolhas (menos a frequência/amplitude da vibração, que mudam ao vivo)
  const shakeKey = `${setup.shake.angle}`;
  useEffect(() => {
    ses.current = null;
    void femDynStop().catch(() => undefined);
    useSim.setState({ t: 0, failure: null, dynInfo: null, noStand: null });
    live.ball = null;
    if (tool === "mesa") live.ball = new THREE.Vector3(...run.top);
    redrawAll();
    onTrace([], 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool, resetRev, model, setup.table, setup.loads, setup.selfWeight, shakeKey]);

  useEffect(() => {
    if (!playing || !dyn) return;
    let raf = 0;
    let last = performance.now();
    let alive = true;
    const s: Session = ses.current ?? (ses.current = { info: null, starting: false, simT: 0, computedT: 0, inflight: false, trace: [], ended: false });
    if (s.ended) {
      // apertou ▶ depois do fim: recomeça
      useSim.getState().reset();
      useSim.setState({ playing: true });
      return;
    }
    const start = async () => {
      s.starting = true;
      const st = useSim.getState();
      try {
        const info = await femDynStart({
          catalog, model, lc: caseOf(st.setup, false),
          mode: st.tool === "mesa" ? "mesa" : "vibracao",
          table: st.setup.table,
          angle: st.setup.shake.angle,
        });
        if (!alive || ses.current !== s) return;
        if (info.stand !== null && info.stand < 1) {
          // não fica de pé parada: o ensaio não tem como começar
          s.ended = true;
          applyFrame(info.frame, info.geometry, true);
          useSim.setState({ playing: false, noStand: info.stand, hint: "Não fica de pé parada: trave antes do ensaio (Estaticidade)." });
          return;
        }
        s.info = info;
        useSim.setState({ dynInfo: { f1: info.f1, f1Fixed: info.f1Fixed, tImpact: info.tImpact, v0: info.v0 }, exagNow: useSim.getState().exag || autoScale(info.geometry.size, Math.max(info.frame.maxDisp, 0.5)) });
        applyFrame(info.frame, info.geometry, true);
      } catch (err) {
        useSim.setState({ playing: false, hint: `O cálculo falhou: ${(err as Error).message}` });
      } finally {
        s.starting = false;
      }
    };
    if (!s.info && !s.starting) void start();
    const stop = (hint: string) => {
      s.ended = true;
      useSim.setState({ playing: false, hint });
    };
    const tick = (now: number) => {
      if (!alive) return;
      const st = useSim.getState();
      const dt = Math.min(0.05, (now - last) / 1000) * st.speed;
      last = now;
      const info = s.info;
      if (info) {
        const r = runRef.current;
        const t0 = st.tool === "mesa" ? (info.tImpact ?? r.tImpact) : 0;
        // o relógio não passa muito do que já foi calculado
        if (s.simT < t0 || s.simT - t0 - s.computedT < 0.06) s.simT += dt;
        if (st.tool === "mesa") {
          const b = femLive.frame ? femLive.frame.base : [0, 0, 0];
          const along = (b[0] * r.push[0] + b[2] * r.push[2]) * femLive.exag;
          const p = ballAt(r, s.simT, along);
          live.ball = new THREE.Vector3(p[0], p[1], p[2]);
          if (s.simT < t0) redrawAll();
        }
        const target = s.simT - t0;
        if (target > 0 && !s.inflight) {
          s.inflight = true;
          femDynAdvance({ t: target, shake: st.tool === "vibracao" ? st.setup.shake : undefined })
            .then((rep) => {
              s.inflight = false;
              // mesmo pausado, guarda o que o worker já andou (a próxima volta continua dali)
              if (ses.current !== s || !s.info) return;
              s.computedT = rep.frame.t;
              s.trace.push(...rep.trace);
              if (s.trace.length > 3 * 3000) s.trace.splice(0, s.trace.length - 3 * 3000);
              applyFrame(rep.frame, s.info.geometry, true);
              onTrace(s.trace, st.tool === "mesa" ? Math.max(2, r.tEnd - r.tImpact + 1) : 6);
              if (rep.failed) {
                useSim.setState({ failure: { check: rep.failed, t: rep.frame.t } });
                stop(`Rompeu aos ${rep.frame.t.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} s: ${rep.failed.text}.`);
              } else if (st.tool === "mesa" && rep.frame.t >= r.tEnd - r.tImpact + 1) {
                stop("Fim do ensaio: a mesa parou e nada soltou. Aumente a bola ou a altura e solte de novo (⟲).");
              } else if (st.tool === "vibracao" && st.setup.shake.mode === "varredura" && rep.frame.t >= st.setup.shake.sweepS + 2) {
                stop(`Fim da varredura (até ${shakeFreq(st.setup.shake, rep.frame.t).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} Hz): nada soltou.`);
              }
            })
            .catch((err) => {
              s.inflight = false;
              stop(`O cálculo falhou: ${(err as Error).message}`);
            });
        }
        if (now - clockAt > 100) (clockAt = now), useSim.setState({ t: s.simT });
      }
      if (alive && useSim.getState().playing) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, dyn]);
}
