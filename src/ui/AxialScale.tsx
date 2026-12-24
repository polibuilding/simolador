// Barra de cores da força nas molas e nos tirantes (3.1.3, regra M18): discreta, no canto de baixo à esquerda da
// isométrica. As pontas nivelam pela maior força do ensaio; cada uma pode ser trocada (número, setas ou roda do mouse)
// para destacar as forças pequenas. O que passa da ponta fica na cor cheia. O botão do meio troca para duas cores: toda
// compressão vermelha e toda tração azul, sem o valor.
import { useEffect, useRef, useState } from "react";
import { gfToN, nToGf } from "../core/sim/setup";
import { axialLimits, type AxialLim } from "./simScale";
import { setAxialLim, setAxialSign } from "./simRun";
import { analysisOn, useSim } from "./simStore";

const show = (g: number) => g.toLocaleString("pt-BR", { maximumFractionDigits: g < 10 ? 1 : 0, useGrouping: false });
const STEP = 1.25;
const tidy = (g: number) => Math.max(0.1, g < 10 ? Math.round(g * 10) / 10 : Math.round(g));
/** Próximo valor para cima ou para baixo (sempre muda, mesmo nos pequenos). */
const nudge = (g: number, up: boolean) => {
  const v = tidy(up ? g * STEP : g / STEP);
  return v === tidy(g) ? tidy(g + (up ? 1 : -1) * (g < 10 ? 0.1 : 1)) : v;
};

/** Valor de uma ponta (g). Vazio volta ao automático. */
export function AxialInput({ g, manual, label, onChange }: { g: number; manual: boolean; label: string; onChange: (g: number | null) => void }) {
  const [txt, setTxt] = useState<string | null>(null);
  const drop = useRef(false);
  const commit = () => {
    const t = txt;
    setTxt(null);
    if (drop.current) return void (drop.current = false);
    if (t === null || t === show(g)) return;
    if (!t.trim()) return onChange(null);
    const v = Number(t.replace(",", "."));
    if (Number.isFinite(v) && v > 0) onChange(tidy(v));
  };
  return (
    <input
      className={manual ? "on" : ""} inputMode="decimal" aria-label={label} title="Mude a ponta da escala: digite, use ↑ ↓ ou a roda do mouse. Vazio volta ao automático."
      value={txt ?? show(g)} size={Math.max(2, (txt ?? show(g)).length)}
      onFocus={(e) => (setTxt(show(g)), e.target.select())} onChange={(e) => setTxt(e.target.value)} onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        else if (e.key === "Escape") (drop.current = true), e.currentTarget.blur(), e.stopPropagation();
        else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          e.preventDefault();
          const v = nudge(g, e.key === "ArrowUp");
          setTxt(show(v));
          onChange(v);
        }
      }}
    />
  );
}

export function AxialScale() {
  const on = useSim(analysisOn);
  const res = useSim((s) => s.res);
  const lim = useSim((s) => s.axialLim);
  const sign = useSim((s) => s.axialSign);
  const bar = useRef<HTMLDivElement>(null);
  const top = res?.axialMax ?? 0;
  const [c, t] = axialLimits(lim, top);
  const set = (side: 0 | 1, g: number | null) => {
    const next: AxialLim = [...useSim.getState().axialLim];
    next[side] = g === null ? null : gfToN(g);
    setAxialLim(next);
  };
  const latest = useRef({ c, t, set });
  latest.current = { c, t, set };
  const shown = on && !!res && top > 0;
  const scaled = shown && !sign; // nas duas cores não há pontas para mudar
  // a roda do mouse na metade da compressão ou da tração muda aquela ponta
  useEffect(() => {
    const el = bar.current;
    if (!el || !scaled) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const side = e.clientX < r.left + r.width / 2 ? 0 : 1;
      const k = latest.current;
      k.set(side, nudge(nToGf(side ? k.t : k.c), e.deltaY < 0));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [scaled]);
  if (!shown) return null;
  const [nowC, nowT] = res.axialNow;
  const mark = (n: number, max: number) => Math.min(1, n / max) * 50;
  const manual = lim[0] !== null || lim[1] !== null;
  return (
    <div className={`simv-axial${sign ? " sign" : ""}`} ref={bar} role="group" aria-label="Escala de cores">
      <div className="simv-axial-row">
        <span>Compressão</span>
        <button className="simv-axial-sign" aria-pressed={sign} aria-label="Só compressão ou tração" onClick={(e) => (setAxialSign(!sign), e.currentTarget.blur())}
          title={sign ? "Voltar às cores pelo valor da força" : "Só duas cores: toda compressão vermelha e toda tração azul"}>
          <i /><i />
        </button>
        <span>Tração</span>
      </div>
      <div className="simv-axial-bar" title={sign ? "Vermelho: comprimida. Azul: tracionada. Cinza: sem força ao longo dela." : "Força ao longo de cada mola e tirante. Os riscos são a maior compressão e a maior tração de agora."}>
        {!sign && nowC > 0 && <i style={{ left: `${50 - mark(nowC, c)}%` }} />}
        {!sign && nowT > 0 && <i style={{ left: `${50 + mark(nowT, t)}%` }} />}
      </div>
      <div className="simv-axial-row ends">
        <span>{nowC > c * 1.001 && "≥ "}<AxialInput g={nToGf(c)} manual={lim[0] !== null} label="Ponta da compressão (g)" onChange={(g) => set(0, g)} /> g</span>
        {manual ? <button onClick={() => setAxialLim([null, null])} title="Nivelar as duas pontas pela maior força do ensaio">Auto</button> : <span>0</span>}
        <span>{nowT > t * 1.001 && "≥ "}<AxialInput g={nToGf(t)} manual={lim[1] !== null} label="Ponta da tração (g)" onChange={(g) => set(1, g)} /> g</span>
      </div>
    </div>
  );
}
