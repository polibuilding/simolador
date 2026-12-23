// Estaticidade (Fase R, passo R3; 3.0 do plano §10.3; regras M1–M3; botão na montagem desde a 3.1.0): estaticidade de
// cada parte da estrutura, o movimento livre animado na cena e "o que falta travar". Desde a 3.1.0, também a
// estrutura com o peso próprio (o cálculo do Simolar): se fica de pé, a deformada; se não, como ela tomba e as
// diagonais que seguram esse movimento. As contas são pesadas: só rodam quando pedidas (ao abrir, em Recalcular ou
// depois de pôr uma peça sugerida), cada uma no seu Web Worker.
import { useEffect, useRef, useState } from "react";
import { catalog } from "../core/catalog";
import type { FemFrame, FemGeometry } from "../core/fem/engine";
import { modelAt } from "../core/mechanism";
import type { Model, Vec3 } from "../core/model";
import { modeFrames, modeLocks, type LockSuggestion } from "../core/struct/statics";
import type { SimolarPart } from "../core/struct/simolarRun";
import { femStatic } from "./femClient";
import { autoScale } from "./simScale";
import { runSimolar } from "./simolarClient";
import { useApp, workingModel } from "./store";

type Part = SimolarPart;
/** O peso próprio no cálculo (M10–M15): o quadro, a geometria e o que segura o modo, se ela não fica de pé. */
interface Weight { frame: FemFrame; geometry: FemGeometry; locks: LockSuggestion[] }
interface Report { model: Model; parts: Part[]; weight: Weight | null }
/** o que anima na cena: um movimento livre de uma parte, a deformada do peso próprio ou como ela tomba */
type Play = { part: number; mode: number } | { shape: "deformada" | "tomba" };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function classOf(p: Part): { title: string; detail: string[] } {
  const detail: string[] = [];
  if (p.kind === "solta") return { title: "Solta: sem GC, cai inteira", detail };
  if (p.kind === "hipostatica") {
    detail.push(p.free === 1 ? "1 movimento livre" : `${p.free} movimentos livres`);
    if (p.oneSide) detail.push(`+ ${p.oneSide} só para um lado`);
  }
  if (p.kind === "um-lado") detail.push("as diagonais seguram só quando esticam");
  if (p.firstOrder && p.kind !== "hipostatica") detail.push(p.firstOrder === 1 ? "1 movimento só na conta linear (forma plana)" : `${p.firstOrder} movimentos só na conta linear (forma plana)`);
  if (p.degree > 0 && p.kind !== "hiperestatica") detail.push(p.degree === 1 ? "1 vínculo a mais" : `${p.degree} vínculos a mais`);
  const title = { hipostatica: "Hipostática", "um-lado": "Estável só para um lado", isostatica: "Isostática", hiperestatica: `Hiperestática · grau ${p.degree}` }[p.kind];
  return { title, detail };
}

function lockLabel(s: LockSuggestion): string {
  if (s.what === "diagonal") return s.cross ? `Diagonal ${s.code} · fecha o X` : s.oneSide ? `Diagonal ${s.code} · segura um lado` : `Diagonal ${s.code}`;
  if (s.what === "base") return "RC90 na base";
  if (s.what === "rc") return "RC90 no canto";
  return `${s.code} (mola contínua)`;
}

const n2 = (x: number, d = 2) => x.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });

/** As contas pesadas vão para os Web Workers (R6); o modelo de origem fica aqui, para saber se a estrutura mudou. */
async function compute(): Promise<Report> {
  const st = useApp.getState();
  const model = workingModel(st);
  const [parts, weight] = await Promise.all([runSimolar(catalog, model, st.inventory), selfWeight(model, st.inventory)]);
  return { model, parts, weight };
}

/** A estrutura com o peso próprio (o cálculo do Simolar). Não fica de pé: as diagonais que seguram como ela tomba. */
async function selfWeight(model: Model, inventory: ReturnType<typeof useApp.getState>["inventory"]): Promise<Weight | null> {
  if (!Object.values(model.nodes).some((n) => n.kind === "support") || !Object.keys(model.members).length) return null;
  try {
    const r = await femStatic({ catalog, model, lc: { selfWeight: true, loads: [] } });
    let locks: LockSuggestion[] = [];
    if (r.frame.mode && r.frame.lambda !== null && r.frame.lambda < 1) {
      const motion = new Map<string, Vec3>();
      r.geometry.nodes.forEach((id, i) => motion.set(id, [r.frame.mode![3 * i], r.frame.mode![3 * i + 1], r.frame.mode![3 * i + 2]]));
      locks = modeLocks(catalog, inventory, model, motion, 4);
    }
    return { frame: r.frame, geometry: r.geometry, locks };
  } catch {
    return null;
  }
}

/** Deslocamento de cada esfera (módulos) para animar: a deformada (na escala automática) ou o modo (1 módulo). */
function shapeOf(w: Weight, kind: "deformada" | "tomba"): Map<string, Vec3> {
  const M = catalog.settings.modulo_mm as number;
  const out = new Map<string, Vec3>();
  const f = kind === "tomba" ? 1 : autoScale(w.geometry.size, Math.max(w.frame.maxDisp, 1e-3)) / M;
  const v = kind === "tomba" ? w.frame.mode : w.frame.node;
  if (!v) return out;
  w.geometry.nodes.forEach((id, i) => {
    if (w.geometry.support[i]) return;
    const d: Vec3 = [v[3 * i] * f, v[3 * i + 1] * f, v[3 * i + 2] * f];
    if (Math.hypot(...d) > 1e-6) out.set(id, d);
  });
  return out;
}

/** Anima o que foi escolhido: um movimento livre (vai e volta, ou só para o lado que as diagonais deixam), a deformada
 * do peso próprio (vai e volta de parada até a escala) ou como ela tomba (o modo, nos dois sentidos). */
function useModeAnimation(report: Report | null, play: Play | null) {
  useEffect(() => {
    if (!report || !play) return;
    let models: Model[] = [];
    let ids = new Set<string>();
    let T = 3200;
    let pick: (ph: number, n: number) => number;
    if ("shape" in play) {
      if (!report.weight) return;
      const d = shapeOf(report.weight, play.shape);
      if (!d.size) return;
      ids = new Set(d.keys());
      const n = 24;
      models = Array.from({ length: n + 1 }, (_, k) => {
        const f = play.shape === "tomba" ? (2 * k) / n - 1 : k / n;
        const nodes = { ...report.model.nodes };
        for (const [id, v] of d) {
          const p = nodes[id].pos;
          nodes[id] = { ...nodes[id], pos: [p[0] + f * v[0], p[1] + f * v[1], p[2] + f * v[2]] };
        }
        return { ...report.model, nodes };
      });
      T = play.shape === "tomba" ? 2800 : 2000;
      pick = (ph, n) => Math.round(((1 - Math.cos(ph)) / 2) * n);
    } else {
      const part = report.parts[play.part];
      const mode = part?.modes[play.mode];
      if (!mode) return;
      const { frames, start } = modeFrames(part, mode);
      if (frames.length < 2) return;
      models = frames.map((x) => modelAt(report.model, part.mech, x).model);
      ids = new Set(part.mech.ids.filter((_, i) => !part.mech.fixed[i]));
      T = mode.oneSide ? 2400 : 3200;
      pick = mode.oneSide
        ? (ph, n) => Math.round(((1 - Math.cos(ph)) / 2) * n)
        : (ph, n) => Math.round(Math.sin(ph) >= 0 ? start + Math.sin(ph) * (n - start) : start + Math.sin(ph) * start);
    }
    const n = models.length - 1;
    let raf = 0;
    let last = -1;
    const t0 = performance.now();
    const tick = (now: number) => {
      const idx = pick((2 * Math.PI * (now - t0)) / T, n);
      if (idx !== last) {
        last = idx;
        useApp.setState({ simShow: { model: models[idx], ids } });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      useApp.setState({ simShow: null });
    };
  }, [report, play]);
}

export function SimolarPanel({ onClose, embedded }: { onClose: () => void; embedded?: boolean }) {
  const [report, setReport] = useState<Report | null>(null);
  const [busy, setBusy] = useState(true);
  const [play, setPlay] = useState<Play | null>(null);
  const current = useApp((s) => workingModel(s));
  const stale = !!report && report.model !== current;
  const timer = useRef(0);
  // só vale a resposta do último pedido (Recalcular duas vezes seguidas, ou pôr uma peça durante a conta)
  const asked = useRef(0);

  const run = () => {
    setPlay(null);
    setBusy(true);
    // deixa a tela mostrar "Calculando…" antes da conta
    window.clearTimeout(timer.current);
    const ticket = ++asked.current;
    timer.current = window.setTimeout(() => {
      compute()
        .then((r) => ticket === asked.current && setReport(r))
        .finally(() => ticket === asked.current && setBusy(false));
    }, 30);
  };
  useEffect(() => {
    run();
    return () => window.clearTimeout(timer.current);
  }, []);
  // a estrutura mudou: o movimento mostrado não vale mais
  useEffect(() => {
    if (stale) setPlay(null);
  }, [stale]);
  useModeAnimation(stale ? null : report, play);

  // Esc: primeiro para o movimento; depois fecha (um comando em andamento continua tendo a vez, E18)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || useApp.getState().tool.kind !== "select") return;
      // a vez é deste painel: o ambiente do Simolar (que também ouve o Esc) não fecha junto
      e.stopImmediatePropagation();
      if (play) setPlay(null);
      else onClose();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [play, onClose]);

  const preview = (s: LockSuggestion | null) => {
    const st = useApp.getState();
    if (st.tool.kind !== "select") return;
    if (s) {
      setPlay(null);
      st.setGhost({ kind: "cand", cand: s.cand });
    } else if (st.ghost?.kind === "cand") st.setGhost(null);
  };
  const put = (s: LockSuggestion) => {
    preview(null);
    if (useApp.getState().applyLock(s.cand)) run();
  };

  return (
    <div className={embedded ? "popover sim-panel sim-embedded" : "popover right sim-panel"} role="dialog" aria-label="Simolar">
      <div className="sim-head">
        <p className="popover-title">Estaticidade</p>
        <button className="icon ghost" onClick={onClose} title="Fechar (Esc)" aria-label="Fechar">×</button>
      </div>
      {busy && <p className="sim-muted">Calculando…</p>}
      {!busy && stale && (
        <p className="sim-stale">
          <span>A estrutura mudou.</span>
          <button onClick={run}>Recalcular</button>
        </p>
      )}
      {!busy && report && !report.parts.length && <p className="sim-muted">Monte uma estrutura para ver a estaticidade.</p>}
      {!busy &&
        report?.parts.map((p, i) => {
          const c = classOf(p);
          const on = play && "part" in play && play.part === i ? play.mode : -1;
          return (
            <section key={i} className={`sim-part sim-${p.kind}`}>
              {report.parts.length > 1 && (
                <p className="sim-muted">{`Parte ${i + 1} · ${plural(p.ids.length, "esfera", "esferas")} · ${p.supports} GC`}</p>
              )}
              <p className="sim-class">
                <b>{c.title}</b>
                {p.modes.length > 0 && !stale && (
                  <button
                    className={`sim-play${on >= 0 ? " on" : ""}`}
                    onClick={() => setPlay(on < 0 ? { part: i, mode: 0 } : on + 1 < p.modes.length ? { part: i, mode: on + 1 } : null)}
                    title={on < 0 ? "Ver o movimento na cena" : on + 1 < p.modes.length ? "Próximo movimento" : "Parar"}
                  >
                    {on < 0 ? "▶" : on + 1 < p.modes.length ? `${on + 1}/${p.modes.length} ▸` : "■"}
                  </button>
                )}
              </p>
              {c.detail.map((d) => (
                <p key={d} className="sim-detail">{d}</p>
              ))}
              {p.locks.length > 0 && !stale && (
                <>
                  <p className="sim-sub">O que falta travar</p>
                  <ul className="sim-locks">
                    {p.locks.map((s, k) => (
                      <li key={k}>
                        <button onMouseEnter={() => preview(s)} onMouseLeave={() => preview(null)} onFocus={() => preview(s)} onBlur={() => preview(null)} onClick={() => put(s)} title="Clique para pôr (o fantasma mostra onde)">
                          + {lockLabel(s)}
                        </button>
                      </li>
                    ))}
                  </ul>
                  {p.left > 0 && p.kind === "hipostatica" && <p className="sim-detail">{p.left === 1 ? "depois destas, ainda 1 movimento livre" : `depois destas, ainda ${p.left} movimentos livres`}</p>}
                </>
              )}
            </section>
          );
        })}
      {!busy && report?.weight && !stale && <WeightSection w={report.weight} play={play} setPlay={setPlay} preview={preview} put={put} />}
      {!embedded && !busy && report && report.parts.length > 0 && (
        <button className="sim-go" onClick={() => (onClose(), useApp.getState().setSimOpen(true))} title="Abrir o ambiente de ensaios com esta estrutura">
          Ensaiar no Simolar →
        </button>
      )}
    </div>
  );
}

/** O peso próprio no cálculo: fica de pé (deformada) ou não (como tomba e o que segura). */
function WeightSection({ w, play, setPlay, preview, put }: {
  w: Weight;
  play: Play | null;
  setPlay: (p: Play | null) => void;
  preview: (s: LockSuggestion | null) => void;
  put: (s: LockSuggestion) => void;
}) {
  const f = w.frame;
  const lam = f.lambda;
  const falls = lam !== null && lam < 1;
  const mech = f.worst?.kind === "mecanismo";
  const shape = falls ? "tomba" : "deformada";
  const on = !!play && "shape" in play && play.shape === shape;
  const broke = f.failures.find((c) => c.kind !== "flambagem") ?? null;
  return (
    <section className={`sim-part sim-weight${falls || mech ? " sim-hipostatica" : ""}`}>
      <p className="sim-sub">Com o peso próprio</p>
      <p className="sim-class">
        <b>{falls || mech ? "Não fica de pé" : broke ? "Rompe parada" : "Fica de pé"}</b>
        {(falls ? !!f.mode : f.maxDisp > 1e-4 && !mech) && (
          <button className={`sim-play${on ? " on" : ""}`} onClick={() => setPlay(on ? null : { shape })} title={falls ? "Ver como ela tomba" : "Ver a deformada (escala automática)"}>
            {on ? "■" : "▶"}
          </button>
        )}
      </p>
      {falls && lam !== null && <p className="sim-detail">{lam < 0.05 ? "tomba de lado" : `tomba com ${n2(lam)}× o próprio peso`}</p>}
      {!falls && !mech && <p className="sim-detail">{`desce ${n2(f.maxDisp, f.maxDisp < 1 ? 2 : 1)} mm${lam !== null && lam < 1000 ? ` · flamba com ${n2(lam, lam < 10 ? 2 : 1)}× o peso` : ""}`}</p>}
      {broke && !falls && <p className="sim-detail">{broke.text}</p>}
      {f.buckled > 0 && <p className="sim-detail">{f.buckled === 1 ? "1 mola flambada (curva): a carga passa para as outras peças" : `${f.buckled} molas flambadas (curvas): a carga passa para as outras peças`}</p>}
      {falls && w.locks.length > 0 && (
        <>
          <p className="sim-sub">O que segura</p>
          <ul className="sim-locks">
            {w.locks.map((s, k) => (
              <li key={k}>
                <button onMouseEnter={() => preview(s)} onMouseLeave={() => preview(null)} onFocus={() => preview(s)} onBlur={() => preview(null)} onClick={() => put(s)} title="Clique para pôr (o fantasma mostra onde)">
                  + {lockLabel(s)}{s.cand.check.ok ? "" : " · falta no estoque"}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
