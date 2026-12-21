// Simolar, primeira parte (Fase R, passo R3; 3.0 do plano §10.3; regras M1–M3): estaticidade de cada parte da
// estrutura, o movimento livre animado na cena e "o que falta travar". A conta é pesada: só roda quando pedida
// (ao abrir, em Recalcular ou depois de pôr uma peça sugerida).
import { useEffect, useRef, useState } from "react";
import { catalog } from "../core/catalog";
import { modelAt } from "../core/mechanism";
import type { Model } from "../core/model";
import { modeFrames, type LockSuggestion } from "../core/struct/statics";
import type { SimolarPart } from "../core/struct/simolarRun";
import { runSimolar } from "./simolarClient";
import { useApp, workingModel } from "./store";

type Part = SimolarPart;
interface Report { model: Model; parts: Part[] }
interface Play { part: number; mode: number }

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

/** A conta pesada vai para o Web Worker (R6); o modelo de origem fica aqui, para saber se a estrutura mudou. */
async function compute(): Promise<Report> {
  const st = useApp.getState();
  const model = workingModel(st);
  const parts = await runSimolar(catalog, model, st.inventory);
  return { model, parts };
}

/** Anima o movimento escolhido: a estrutura vai e volta (ou só para o lado que as diagonais deixam). */
function useModeAnimation(report: Report | null, play: Play | null) {
  useEffect(() => {
    if (!report || !play) return;
    const part = report.parts[play.part];
    const mode = part?.modes[play.mode];
    if (!mode) return;
    const { frames, start } = modeFrames(part, mode);
    if (frames.length < 2) return;
    const models = frames.map((x) => modelAt(report.model, part.mech, x).model);
    const ids = new Set(part.mech.ids.filter((_, i) => !part.mech.fixed[i]));
    const n = frames.length - 1;
    const T = mode.oneSide ? 2400 : 3200;
    let raf = 0;
    let last = -1;
    const t0 = performance.now();
    const tick = (now: number) => {
      const ph = (2 * Math.PI * (now - t0)) / T;
      const idx = mode.oneSide
        ? Math.round(((1 - Math.cos(ph)) / 2) * n)
        : Math.round(Math.sin(ph) >= 0 ? start + Math.sin(ph) * (n - start) : start + Math.sin(ph) * start);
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
        <p className="popover-title">Simolar · estaticidade</p>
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
          const on = play?.part === i ? play.mode : -1;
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
      {!busy && report && report.parts.some((p) => p.kind === "isostatica" || p.kind === "hiperestatica") && (
        <p className="sim-note">Travada nos vínculos não quer dizer que não deforma: a deformação vem no Simolar 3.1.</p>
      )}
    </div>
  );
}
