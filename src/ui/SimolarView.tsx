// Ambiente de ensaios do Simolar (2.0.0-beta.27, plano §10.8, regras M4–M9). Tela própria, como as pranchas:
// isométrica no centro, planta superior e uma elevação travadas ao lado, e na barra de cima os ensaios (estaticidade, peso
// próprio, força numa esfera, força na barra, carga distribuída, vento, mesa da competição e mesa vibratória).
//
// O que já é conta de verdade: massas nos nós, forças de cada carga, vento (Cd·q·A), a bola na rampa, a batida e
// o movimento da mesa, a mesa vibratória. O que ainda é prévia: a estrutura anda junto com a mesa, sem deformar. A
// deformação, os esforços e o rompimento chegam com o cálculo da estrutura (3.1 estática e 3.4 dinâmica): a tela
// já tem o lugar deles (quadros `SimFrame` com `disp` e `failures`).
import { VERSION_SHORT } from "../version";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { catalog } from "../core/catalog";
import { lumpedMasses, loadForces, loadTotal, windForces } from "../core/sim/forces";
import { AXIS_DIRS, FLAT_DIRS, gfToN, isDist, loadExists, loadPeak, nToGf, SIDES, type DistLoad, type Load, type LoadPatch, type Side, type SimTool } from "../core/sim/setup";
import { ballRadiusMm } from "../core/sim/table";
import { barSymbols } from "../core/sim/symbols";
import { maxAmp, peakAccelG, shakeFreq } from "../core/sim/shake";
import { live, SimCanvas, useSimModel, useTableRun } from "../render/SimScene";
import { femLive } from "../render/SimDeformed";
import { femDynStop } from "./femClient";
import { runUntil, useDynamicLoop, useStaticAnalysis } from "./simRun";
import { analysisOn, openSim, setLook, useSim } from "./simStore";
import { DIR_LABEL, loadName, loadText, loadUnit } from "./simLoads";
import { AxialScale } from "./AxialScale";
import { SimolarPanel } from "./SimolarPanel";
import { flatOn, useApp } from "./store";
import { Icon } from "./Toolbar";

// exportar o ensaio (vídeo e PDF) carrega só quando pedido
const SimExport = lazy(() => import("./SimExport").then((m) => ({ default: m.SimExport })));

/* ---------- textos e números ---------- */

const n1 = (x: number, d = 1) => x.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
const gf = (g: number) => (g >= 1000 ? `${n1(g / 1000, 2)} kg` : `${n1(g, g < 10 ? 1 : 0)} g`);
export const SIDE_NAME: Record<Side, string> = { A: "A · frente", B: "B · esquerda", C: "C · fundos", D: "D · direita" };

const Ico = {
  back: <path d="M9.5 3.5 5 8l4.5 4.5" />,
  statics: <path d="M2 13h12L8 3.5zM5 13l3-4.5 3 4.5" />,
  weight: <path d="M5.2 6h5.6l2 7.2H3.2zM8 3.2a1.4 1.4 0 1 1 0 2.8 1.4 1.4 0 0 1 0-2.8" />,
  force: <path d="M8 1.8v6.6M5.6 6.2 8 8.6l2.4-2.4M8 10.3a2 2 0 1 1 0 4 2 2 0 0 1 0-4" />,
  bar: <path d="M2 12.5h12M8 3v6.6M5.8 7.4 8 9.6l2.2-2.2M2 11v3M14 11v3" />,
  surface: <path d="M2 12.5h12M4 3.5v5M8 3.5v5M12 3.5v5M2.8 7.2 4 8.6l1.2-1.4M6.8 7.2 8 8.6l1.2-1.4M10.8 7.2 12 8.6l1.2-1.4" />,
  even: <path d="M2.5 4.5h11v7h-11z" />,
  slope: <path d="M2.5 11.5h11v-7z" />,
  swap: <path d="M3 5.5h9.5L10 3M13 10.5H3.5L6 13" />,
  wind: <path d="M2 6h7.5a2 2 0 1 0-2-2M2 9.5h10a2 2 0 1 1-2 2M2 13h5" />,
  table: <path d="M1.5 11h9.5M2.5 11v2.5M10 11v2.5M11.5 3l3 3.4M14.5 6.4l-3 4.6" />,
  shake: <path d="M1 8h2l1.6-4.2 3 8.4 3-8.4L12.2 8H15" />,
  play: <path d="M5 3.2 12.6 8 5 12.8z" />,
  pause: <path d="M5.2 3.5v9M10.8 3.5v9" />,
  reset: <path d="M3.2 8a4.8 4.8 0 1 0 1.4-3.4M3.2 2.8v2.6h2.6" />,
  fit: <path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" />,
  trash: <path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.7 8.5h5.6l.7-8.5" />,
};

const TOOLS: { id: SimTool; label: string; title: string; icon: JSX.Element }[] = [
  { id: "estaticidade", label: "Estaticidade", title: "Iso, hiper ou hipostática; movimentos livres e o que falta travar", icon: Ico.statics },
  { id: "forca", label: "Força", title: "Força numa esfera (dedo virtual): clique na esfera, escolha a direção e o valor", icon: Ico.force },
  { id: "barra", label: "Força na barra", title: "Força num ponto de uma mola: clique na mola, no ponto", icon: Ico.bar },
  { id: "sobrecarga", label: "Carga distribuída", title: "Carga espalhada numa mola ou numa placa, uniforme ou variando do início ao fim (triângulo)", icon: Ico.surface },
  { id: "vento", label: "Vento", title: "Vento de uma direção, com a velocidade", icon: Ico.wind },
  { id: "mesa", label: "Mesa", title: "Ensaio da competição: a bola desce a rampa e bate na mesa", icon: Ico.table },
  { id: "vibracao", label: "Vibração", title: "Mesa vibratória: frequência e amplitude, mudando com o ensaio rodando", icon: Ico.shake },
];

const HINTS: Record<SimTool, string> = {
  estaticidade: "Estaticidade de cada parte. ▶ mostra o movimento livre; passe o mouse numa sugestão para ver onde ela entra.",
  forca: "Clique numa esfera para pôr uma força. Direito gira, roda aproxima.",
  barra: "Clique numa mola, no ponto onde a força entra.",
  sobrecarga: "Clique numa mola ou numa placa para pôr carga distribuída nela.",
  vento: "Escolha de onde o vento vem e a velocidade. As setas azuis são a força em cada peça.",
  mesa: "Escolha o lado da batida, a bola e a altura, e solte (Espaço).",
  vibracao: "Escolha a frequência e a amplitude e ligue (Espaço). Dá para mudar com a mesa vibrando.",
};

/** No modo 2D há uma vista só, de frente (T7). */
const HINTS_2D: Partial<Record<SimTool, string>> = {
  forca: "Clique numa esfera para pôr uma força. Direito arrasta a vista, roda aproxima.",
};

/* ---------- painéis ---------- */

export function Field({ label, children, note }: { label: string; children: React.ReactNode; note?: string }) {
  return (
    <div className="simv-field">
      <span className="simv-label">{label}</span>
      <div className="simv-control">{children}</div>
      {note && <span className="simv-note">{note}</span>}
    </div>
  );
}

/** Número com slider. Grava ao mexer no slider e ao sair do campo (ou Enter). */
function Num({ value, min, max, step, unit, onChange, label, slider = true }: { value: number; min: number; max: number; step: number; unit: string; onChange: (v: number) => void; label: string; slider?: boolean }) {
  const [txt, setTxt] = useState(String(value));
  useEffect(() => setTxt(n1(value, step < 1 ? (step < 0.1 ? 2 : 1) : 0)), [value, step]);
  const commit = () => {
    const v = Number(txt.replace(",", "."));
    if (Number.isFinite(v)) onChange(Math.min(max * 10, Math.max(min, v)));
    else setTxt(String(value));
  };
  return (
    <span className="simv-num">
      {slider && <input type="range" min={min} max={max} step={step} value={Math.min(max, value)} onChange={(e) => onChange(Number(e.target.value))} aria-label={label} />}
      <input className="simv-box" value={txt} onChange={(e) => setTxt(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && (commit(), (e.target as HTMLInputElement).blur())} aria-label={label} inputMode="decimal" />
      <span className="simv-unit">{unit}</span>
    </span>
  );
}

type LoadTool = "forca" | "barra" | "sobrecarga";
const LOAD_TITLE: Record<LoadTool, string> = { forca: "Força numa esfera", barra: "Força na barra", sobrecarga: "Carga distribuída" };
const LOAD_ASK: Record<LoadTool, [string, string]> = {
  forca: ["Clique numa esfera da isométrica.", "Clique numa esfera."],
  barra: ["Clique numa mola da isométrica, no ponto da força.", "Clique numa mola, no ponto da força."],
  sobrecarga: ["Clique numa mola ou numa placa da isométrica.", "Clique numa mola ou numa placa."],
};

function LoadsPanel({ tool }: { tool: LoadTool }) {
  const model = useSimModel();
  const l = useSim((s) => s.setup.loads.find((x) => x.id === s.picked));
  const busy = useSim((s) => s.busy);
  const { updateLoad, removeLoad } = useSim.getState();
  const flat = model.flat !== undefined;
  return (
    <>
      <p className="simv-title">{LOAD_TITLE[tool]}</p>
      {!l && <p className="simv-muted">{LOAD_ASK[tool][flat ? 1 : 0]}</p>}
      {l && (
        <div className="simv-load">
          <p className="simv-sub">{loadName(l)}</p>
          <Field label="Direção">
            <span className="simv-dirs">
              {(flat ? FLAT_DIRS : AXIS_DIRS).map((d) => (
                <button key={d} className={l.dir === d ? "on" : ""} onClick={() => updateLoad(l.id, { dir: d })} title={`Para ${DIR_LABEL[d]}`}>{DIR_LABEL[d]}</button>
              ))}
            </span>
          </Field>
          {isDist(l) ? <DistFields key={l.id} l={l} /> : (
            <Field label="Valor" note={`${n1(gfToN(l.g), 3)} N`}>
              <Num value={l.g} min={0} max={500} step={1} unit="g" label="Valor da carga (g)" onChange={(g) => updateLoad(l.id, { g })} />
            </Field>
          )}
          {l.kind === "barra" && (
            <Field label="Posição na mola">
              <Num value={Math.round(l.t * 100)} min={5} max={95} step={5} unit="%" label="Posição na mola (%)" onChange={(t) => updateLoad(l.id, { t: Math.min(0.95, Math.max(0.05, t / 100)) })} />
            </Field>
          )}
          <div className="simv-row">
            <button disabled={busy} onClick={() => void runUntil(l.id)} title="Aumenta esta carga sozinho (o resto fica) até a primeira peça soltar, e mostra onde">Até romper</button>
            <button className="simv-danger" onClick={() => removeLoad(l.id)} title="Tirar esta carga (Delete)"><Icon d={Ico.trash} /> Tirar</button>
          </div>
        </div>
      )}
    </>
  );
}

/**
 * Carga distribuída (M5, equipe 25/12): uniforme (um valor) ou variável, com o valor do início e o do fim (de 0 a um
 * valor, um triângulo). Na mola, em g/cm; na placa, em g/cm². O início muda de ponta (ou de lado) pelo botão.
 */
function DistFields({ l }: { l: DistLoad }) {
  const model = useSimModel();
  const [varies, setVaries] = useState(l.q0 !== l.q1);
  const up = (p: LoadPatch) => useSim.getState().updateLoad(l.id, p);
  const total = loadTotal(catalog, model, l);
  const unit = loadUnit(l);
  const num = (value: number, label: string, onChange: (v: number) => void) => (
    <Num value={value} min={0} max={l.kind === "linha" ? 50 : 5} step={l.kind === "linha" ? 0.5 : 0.1} unit={unit} label={label} onChange={onChange} />
  );
  const note = `total ${loadText({ id: "", kind: "no", node: "", dir: l.dir, g: total })} · ${n1(gfToN(total), 2)} N`;
  const shape = (on: boolean) => {
    if (on === varies) return;
    setVaries(on);
    // variável começa como triângulo; de volta à uniforme, fica o maior valor
    up(on ? { q0: 0 } : { q0: loadPeak(l), q1: loadPeak(l) });
  };
  return (
    <>
      <Field label="Forma">
        <span className="simv-shape">
          <button className={varies ? "" : "on"} aria-pressed={!varies} onClick={() => shape(false)}><Icon d={Ico.even} /> Uniforme</button>
          <button className={varies ? "on" : ""} aria-pressed={varies} onClick={() => shape(true)}><Icon d={Ico.slope} /> Variável</button>
        </span>
      </Field>
      {varies ? (
        <>
          <Field label="Início">{num(l.q0, "Valor inicial", (q0) => up({ q0 }))}</Field>
          <Field label="Fim" note={note}>{num(l.q1, "Valor final", (q1) => up({ q1 }))}</Field>
          <Field label="Começa em">
            <button
              onClick={() => up(l.kind === "linha" ? { q0: l.q1, q1: l.q0 } : { from: (l.from + 1) % model.plates[l.plate].corners.length })}
              title={l.kind === "linha" ? "Troca o início com o fim" : "Passa o início para o próximo lado da placa"}
            >
              <Icon d={l.kind === "linha" ? Ico.swap : Ico.reset} /> {l.kind === "linha" ? "Outra ponta" : "Outro lado"}
            </button>
          </Field>
        </>
      ) : (
        <Field label="Valor" note={note}>{num(l.q1, "Valor da carga", (q) => up({ q0: q, q1: q }))}</Field>
      )}
    </>
  );
}

/**
 * Cargas aplicadas (equipe 21/12): lista discreta no canto de baixo, à esquerda, que cresce para cima a cada carga e
 * fica enquanto houver carga, em qualquer ensaio. Clicar numa abre o painel de edição dela.
 */
function LoadsDock() {
  const loads = useSim((s) => s.setup.loads);
  const picked = useSim((s) => s.picked);
  if (!loads.length) return null;
  const open = (x: Load) => useSim.setState({ picked: x.id, tool: x.kind === "no" ? "forca" : x.kind === "barra" ? "barra" : "sobrecarga" });
  return (
    <div className="simv-loads" aria-label="Cargas">
      <p className="simv-loads-title">{`Cargas (${loads.length})`}</p>
      <ul>
        {loads.map((x) => (
          <li key={x.id} className={x.id === picked ? "on" : ""}>
            <button className="simv-loads-item" onClick={() => open(x)} title="Editar esta carga">
              <span>{loadName(x)}</span>
              <b>{`${loadText(x)} ${DIR_LABEL[x.dir]}`}</b>
            </button>
            <button className="simv-loads-x" onClick={() => useSim.getState().removeLoad(x.id)} title="Tirar esta carga" aria-label="Tirar esta carga">×</button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** De onde o vento vem, num quadro como a planta (C em cima, A embaixo, B à esquerda, D à direita). */
const WIND_GRID: [number, number][] = [[-1, 1], [0, 1], [1, 1], [-1, 0], [0, 0], [1, 0], [-1, -1], [0, -1], [1, -1]];
/** azimute (para onde sopra) de uma seta da planta: direita = +x, para cima na planta = −z */
const azOf = (dx: number, dy: number) => ((Math.atan2(-dy, dx) * 180) / Math.PI + 360) % 360;
export function fromName(az: number): string {
  // o vento vem do lado oposto ao que sopra
  const d = [Math.cos((az * Math.PI) / 180), Math.sin((az * Math.PI) / 180)];
  const parts: string[] = [];
  if (d[1] < -0.38) parts.push("A");
  if (d[1] > 0.38) parts.push("C");
  if (d[0] > 0.38) parts.push("B");
  if (d[0] < -0.38) parts.push("D");
  return parts.join(" e ");
}
function WindPanel() {
  const wind = useSim((s) => s.setup.wind);
  const flat = useApp(flatOn);
  const patch = (p: Partial<typeof wind>) => useSim.getState().patch({ wind: { ...wind, ...p } });
  return (
    <>
      <p className="simv-title">Vento</p>
      {flat ? (
        <Field label="Vem da">
          <span className="simv-seg">
            {([[0, "Esquerda"], [180, "Direita"]] as const).map(([azimuth, label]) => (
              <button key={azimuth} className={wind.azimuth === azimuth ? "on" : ""} onClick={() => patch({ azimuth })}>{label}</button>
            ))}
          </span>
        </Field>
      ) : <><Field label="Direção" note={`vem do lado ${fromName(wind.azimuth)} · ${Math.round(wind.azimuth)}°`}>
        <span className="simv-compass" title="Cada seta é o vento chegando na estrutura, do lado em que está, como na planta (frente A embaixo)">
          {WIND_GRID.map(([dx, dy], i) => {
            if (dx === 0 && dy === 0) return <span key={i} className="simv-compass-mid">◦</span>;
            // a seta aponta para o centro (o impacto na estrutura): o vento vem do lado do botão
            const az = azOf(-dx, -dy);
            return (
              <button key={i} className={Math.abs(((az - wind.azimuth + 540) % 360) - 180) < 1 ? "on" : ""} onClick={() => patch({ azimuth: az })}
                style={{ transform: `rotate(${-Math.atan2(-dy, -dx)}rad)` }} aria-label={`Vento vindo do lado ${fromName(az)}`}>→</button>
            );
          })}
        </span>
      </Field>
      <Field label="Direção fina">
        <Num value={Math.round(wind.azimuth)} min={0} max={359} step={1} unit="°" label="Direção do vento (graus)" onChange={(azimuth) => patch({ azimuth: ((azimuth % 360) + 360) % 360 })} />
      </Field></>}
      <Field label="Velocidade" note="ventilador de mesa: 2–5 m/s; forte: 8–12 m/s">
        <Num value={wind.speed} min={0} max={15} step={0.5} unit="m/s" label="Velocidade do vento (m/s)" onChange={(speed) => patch({ speed })} />
      </Field>
    </>
  );
}

function TablePanel() {
  const table = useSim((s) => s.setup.table);
  const flat = useApp(flatOn);
  const patch = (p: Partial<typeof table>) => (useSim.getState().patch({ table: { ...table, ...p } }), useSim.getState().reset());
  return (
    <>
      <p className="simv-title">Mesa da competição</p>
      <Field label="Lado da batida">
        <span className="simv-seg">
          {(flat ? (["B", "D"] as Side[]) : SIDES).map((s) => (
            <button key={s} className={table.side === s ? "on" : ""} onClick={() => patch({ side: s })} title={SIDE_NAME[s]}>
              {flat ? (s === "B" ? "Esquerda" : "Direita") : s}
            </button>
          ))}
        </span>
      </Field>
      <Field label="Bola" note={`Ø ${n1(2 * ballRadiusMm(table.ballG), 0)} mm, se for de aço`}>
        <Num value={table.ballG} min={10} max={500} step={5} unit="g" label="Massa da bola (g)" onChange={(ballG) => patch({ ballG: Math.max(1, ballG) })} />
      </Field>
      <Field label="Altura de soltura" note="acima da saída da rampa">
        <Num value={table.heightMm} min={20} max={600} step={10} unit="mm" label="Altura de soltura (mm)" onChange={(heightMm) => patch({ heightMm: Math.max(5, heightMm) })} />
      </Field>
    </>
  );
}

function ShakePanel() {
  const shake = useSim((s) => s.setup.shake);
  const t = useSim((s) => s.t);
  const playing = useSim((s) => s.playing);
  const flat = useApp(flatOn);
  const patch = (p: Partial<typeof shake>) => useSim.getState().patch({ shake: { ...shake, ...p } });
  const f = playing ? shakeFreq(shake, t) : shake.mode === "seno" ? shake.freq : shake.f0;
  const lim = maxAmp(f);
  return (
    <>
      <p className="simv-title">Mesa vibratória</p>
      {/* no 2D a mesa só vai e volta no plano */}
      {!flat && <><Field label="Direção">
        <span className="simv-seg">
          {([["X", 0], ["Y", 90]] as const).map(([a, angle]) => (
            <button key={a} className={shake.angle === angle ? "on" : ""} onClick={() => patch({ angle })}>{a}</button>
          ))}
        </span>
      </Field>
      <Field label="Ângulo">
        <Num value={shake.angle} min={0} max={90} step={5} unit="°" label="Ângulo da vibração (graus, de X para Y)" onChange={(a) => patch({ angle: Math.min(90, Math.max(0, a)) })} />
      </Field></>}
      <Field label="Tipo">
        <span className="simv-seg">
          <button className={shake.mode === "seno" ? "on" : ""} onClick={() => patch({ mode: "seno" })} title="Uma frequência só; mude no slider com a mesa vibrando">Senoidal</button>
          <button className={shake.mode === "varredura" ? "on" : ""} onClick={() => patch({ mode: "varredura" })} title="A frequência sobe sozinha: mostra onde a estrutura entra em ressonância">Varredura</button>
        </span>
      </Field>
      {shake.mode === "seno" ? (
        <Field label="Frequência" note={`período ${n1(1 / Math.max(0.01, shake.freq), 2)} s`}>
          <Num value={shake.freq} min={0.2} max={20} step={0.1} unit="Hz" label="Frequência (Hz)" onChange={(freq) => patch({ freq })} />
        </Field>
      ) : (
        <>
          <Field label="De">
            <Num value={shake.f0} min={0.2} max={20} step={0.1} unit="Hz" label="Frequência inicial (Hz)" onChange={(f0) => patch({ f0 })} />
          </Field>
          <Field label="Até">
            <Num value={shake.f1} min={0.2} max={20} step={0.1} unit="Hz" label="Frequência final (Hz)" onChange={(f1) => patch({ f1 })} />
          </Field>
          <Field label="Em">
            <Num value={shake.sweepS} min={5} max={120} step={5} unit="s" label="Duração da varredura (s)" onChange={(sweepS) => patch({ sweepS })} />
          </Field>
        </>
      )}
      <Field label="Amplitude" note={`pico ${n1(peakAccelG(f, Math.min(shake.ampMm, lim)), 2)} g${shake.ampMm > lim ? ` · limitada a ${n1(lim, 1)} mm nesta frequência (mesa: até 2 g)` : ""}`}>
        <Num value={shake.ampMm} min={0} max={25} step={0.5} unit="mm" label="Amplitude (mm)" onChange={(ampMm) => patch({ ampMm })} />
      </Field>
    </>
  );
}

/* ---------- resultados ---------- */

const pct = (r: number) => `${Math.round(r * 100)} %`;

/** Vista Barras (M19): o que cada símbolo quer dizer. O apoio móvel só entra quando uma GC escorrega. */
function SymbolLegend() {
  const geom = useSim((s) => s.geom);
  const kinds = useMemo(() => geom && barSymbols(geom), [geom]);
  const slides = useSim((s) => !!s.res?.failures.some((c) => c.kind === "gc" && /escorrega/.test(c.text)));
  const items: [boolean, string, JSX.Element][] = [
    [!!kinds?.supports.some((x) => x.kind === "fixo"), "apoio fixo (GC)", <path key="f" d="M8 2.5 3.8 9.5h8.4zM2 9.5h12M4.5 9.5l-2 2.5M8 9.5 6 12M11.5 9.5l-2 2.5" />],
    [!!kinds?.supports.some((x) => x.kind === "engaste"), "engaste (GC com RC, no plano dela)", <path key="e" d="M8 1.5v5.5M2 7h12M4.5 7l-2 3M7.3 7l-2 3M10.1 7l-2 3M13 7l-2 3" />],
    [slides, "apoio móvel (GC que escorrega)", <path key="m" d="M8 1.5 4.2 7.5h7.6zM5.8 7.7a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4M10.2 7.7a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4M2 10.5h12" />],
    [!!kinds?.hinges.length, "rótula", <path key="r" d="M1.5 8h4M10.5 8h4M8 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5" />],
  ];
  return (
    <ul className="simv-symbols">
      {items.filter(([on]) => on).map(([, label, icon]) => <li key={label}><Icon d={icon} /> {label}</li>)}
    </ul>
  );
}

function Results() {
  const model = useSimModel();
  const setup = useSim((s) => s.setup);
  const tool = useSim((s) => s.tool);
  const t = useSim((s) => s.t);
  const res = useSim((s) => s.res);
  const dynInfo = useSim((s) => s.dynInfo);
  const failure = useSim((s) => s.failure);
  const noStand = useSim((s) => s.noStand);
  const hasGeom = useSim((s) => !!s.geom);
  const look = useSim((s) => s.look);
  const on = useSim(analysisOn);
  const run = useTableRun();
  const mass = useMemo(() => lumpedMasses(catalog, model), [model]);
  const loads = useMemo(() => loadForces(catalog, model, setup.loads), [model, setup.loads]);
  const wind = useMemo(() => (tool === "vento" ? windForces(catalog, model, setup.wind.azimuth, setup.wind.speed) : null), [tool, model, setup.wind]);
  const R = loads.total;
  const lines: [string, string][] = [];
  lines.push(["Peso próprio", setup.selfWeight ? `${gf(mass.total)} · ${n1(gfToN(mass.total), 2)} N` : "desligado"]);
  if (setup.loads.length) lines.push(["Cargas: resultante", `${gf(nToGf(Math.hypot(R[0], R[1], R[2])))} (X ${n1(nToGf(R[0]), 0)}${model.flat === undefined ? ` · Y ${n1(nToGf(R[2]), 0)}` : ""} · Z ${n1(nToGf(R[1]), 0)} g)`]);
  if (wind) {
    const F = Math.hypot(wind.total[0], wind.total[2]);
    lines.push(["Pressão do vento", `${n1(wind.q, 1)} Pa (½·ρ·v²)`]);
    lines.push(["Força do vento", `${gf(nToGf(F))} · ${n1(F, 3)} N (${n1(wind.area / 100, 0)} cm² expostos)`]);
  }
  if (tool === "mesa") {
    lines.push(["Bola na batida", `${n1(run.v, 2)} m/s`]);
    if (dynInfo?.v0) lines.push(["Mesa logo depois", `${n1(dynInfo.v0, 0)} mm/s`]);
  }
  if (tool === "vibracao") {
    const f = shakeFreq(setup.shake, t);
    const A = Math.min(setup.shake.ampMm, maxAmp(f));
    lines.push(["Frequência agora", `${n1(f, 2)} Hz · pico ${n1(peakAccelG(f, A), 2)} g`]);
  }
  if (dynInfo) {
    lines.push(["1ª frequência da estrutura", `${n1(dynInfo.f1Fixed, 2)} Hz (base parada)`]);
    if (tool === "mesa") lines.push(["Mesa com a estrutura", `${n1(run.f, 2)} Hz (indo e voltando)`]);
  }
  const mech = !!res?.worst && res.worst.kind === "mecanismo";
  if (on && res) {
    if (!res.showsMode) lines.push(["Maior deslocamento", mech ? "não segura (vira mecanismo)" : `${n1(res.maxDisp, res.maxDisp < 1 ? 2 : 1)} mm`]);
    if (res.worst && !res.showsMode) lines.push(["Mais carregada", `${pct(res.worst.ratio)}: ${res.worst.text}`]);
    if (res.lambda !== null && res.lambda !== undefined && res.lambda >= 0.05) lines.push(["Flambagem do conjunto", res.lambda > 1000 ? "longe (mais de 1000× as cargas)" : `com ${n1(res.lambda, res.lambda < 10 ? 2 : 1)}× as cargas de agora`]);
    if (res.buckled) lines.push(["Molas flambadas", `${res.buckled} (curvas; o resto da carga vai para as outras peças)`]);
    if (res.slipped) lines.push(["Pontas que giram na esfera", `${res.slipped} (o atrito não segurou)`]);
  }
  // ressonância: a frequência do ensaio perto da 1ª da estrutura
  const near = (a: number, b: number) => a > 0 && b > 0 && Math.abs(a - b) / b < 0.2;
  const resonance = dynInfo && ((tool === "vibracao" && near(shakeFreq(setup.shake, t), dynInfo.f1Fixed)) || (tool === "mesa" && near(run.f, dynInfo.f1Fixed)));
  const broke = failure?.check ?? (on && res?.failures.length ? res.failures[0] : null);
  const dyn = tool === "mesa" || tool === "vibracao";
  return (
    <div className="simv-results" aria-label="Resultados">
      <div className="simv-results-head">
        <p className="simv-title">Resultados</p>
        {on && (dyn || tool === "vento" || setup.loads.length > 0) && (
          <button disabled={!hasGeom} onClick={() => (useSim.getState().play(false), useSim.setState({ exporting: true }))} title="Vídeo e resumo em PDF deste ensaio">
            Exportar ensaio
          </button>
        )}
      </div>
      {noStand !== null && dyn ? (
        <p className="simv-broke" role="alert">
          Não fica de pé parada: tomba com {n1(noStand, 2)}× o próprio peso. Trave antes do ensaio (Estaticidade).
        </p>
      ) : (
        broke && (
          <p className="simv-broke" role="alert">
            {failure ? `Rompeu aos ${n1(failure.t, 2)} s: ` : res?.showsMode ? "" : "Rompe: "}
            {res?.showsMode && !failure ? broke.text.charAt(0).toUpperCase() + broke.text.slice(1) : broke.text}
          </p>
        )
      )}
      {res?.showsMode && on && <p className="simv-warn">{model.flat === undefined ? "A isométrica mostra como ela tomba (a forma, sem escala)." : "A vista mostra como ela tomba (a forma, sem escala)."}</p>}
      {resonance && <p className="simv-warn">Perto da ressonância: a frequência do ensaio está a menos de 20 % da 1ª frequência da estrutura.</p>}
      <dl>
        {lines.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {on && look === "barras" && hasGeom && <SymbolLegend />}
    </div>
  );
}

/** Gráfico no tempo: a mesa (cinza) e o topo em relação a ela (tinta). `trace` = [t, base, topo, t, base, topo…]. */
function drawSpark(c: HTMLCanvasElement | null, trace: number[], span: number) {
  if (!c) return;
  const g = c.getContext("2d");
  if (!g) return;
  const W = c.width;
  const H = c.height;
  g.clearRect(0, 0, W, H);
  const style = getComputedStyle(c);
  const ink = style.getPropertyValue("--ink").trim() || "#1f2523";
  const muted = style.getPropertyValue("--muted").trim() || "#8a9390";
  const rule = style.getPropertyValue("--rule").trim() || "#d0d5d3";
  g.strokeStyle = rule;
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(0, H / 2);
  g.lineTo(W, H / 2);
  g.stroke();
  const n = Math.floor(trace.length / 3);
  if (n < 2) return;
  const t1 = trace[3 * (n - 1)];
  const t0 = Math.max(trace[0], t1 - span);
  let A = 0.2;
  for (let i = 0; i < n; i++) if (trace[3 * i] >= t0) A = Math.max(A, Math.abs(trace[3 * i + 1]), Math.abs(trace[3 * i + 2]));
  const X = (t: number) => ((t - t0) / Math.max(1e-6, Math.max(span, t1 - t0))) * W;
  const Y = (u: number) => H / 2 - (u / A) * (H / 2 - 10);
  for (const [k, color, w] of [[1, muted, 2], [2, ink, 2.5]] as const) {
    g.strokeStyle = color;
    g.lineWidth = w;
    g.beginPath();
    let first = true;
    for (let i = 0; i < n; i++) {
      const t = trace[3 * i];
      if (t < t0) continue;
      if (first) g.moveTo(X(t), Y(trace[3 * i + k]));
      else g.lineTo(X(t), Y(trace[3 * i + k]));
      first = false;
    }
    g.stroke();
  }
  g.fillStyle = ink;
  g.font = "20px system-ui, sans-serif";
  g.fillText(`±${n1(A, A < 1 ? 2 : 1)}`, 6, 22);
}

/* ---------- controles da vista ---------- */

/** Peças ou barras e a escala da deformada, no canto de cima à direita (equipe 23/12). */
function ViewControls() {
  const exag = useSim((s) => s.exag);
  const exagNow = useSim((s) => s.exagNow);
  const look = useSim((s) => s.look);
  const tool = useSim((s) => s.tool);
  return (
    <div className="sb-right">
      <div className="simv-seg" role="group" aria-label="Como desenhar a estrutura" title={tool === "estaticidade" ? "Na estaticidade, as peças mostram o movimento" : undefined}>
        <button className={look === "pecas" ? "on" : ""} aria-pressed={look === "pecas"} onClick={(e) => (setLook("pecas"), e.currentTarget.blur())} title="As peças do kit (esferas, molas, ligações e chapa)">
          Peças
        </button>
        <button className={look === "barras" ? "on" : ""} aria-pressed={look === "barras"} onClick={(e) => (setLook("barras"), e.currentTarget.blur())} title="Só as barras, como num programa de análise estrutural: linhas, nós, apoios e nós rígidos">
          Barras
        </button>
      </div>
      <div className="sb-field" title="Quanto a deformação e o movimento aparecem maiores na tela (1× = tamanho real; automática: o maior deslocamento com ~6 % do tamanho da estrutura)">
        <span>Escala</span>
        <select value={exag} onChange={(e) => (useSim.setState({ exag: Number(e.target.value) }), e.target.blur())} aria-label="Escala do movimento">
          <option value={0}>{`Auto ×${exagNow}`}</option>
          <option value={1}>1× real</option>
          <option value={5}>5×</option>
          <option value={20}>20×</option>
          <option value={100}>100×</option>
        </select>
      </div>
    </div>
  );
}

/* ---------- a tela ---------- */

export function SimolarView() {
  const tool = useSim((s) => s.tool);
  const side = useSim((s) => s.side);
  const playing = useSim((s) => s.playing);
  const speed = useSim((s) => s.speed);
  const exporting = useSim((s) => s.exporting);
  const t = useSim((s) => s.t);
  const selfWeight = useSim((s) => s.setup.selfWeight);
  const model = useSimModel();
  const run = useTableRun();
  const spark = useRef<HTMLCanvasElement>(null);
  const empty = Object.keys(model.nodes).length === 0;
  const dyn = tool === "mesa" || tool === "vibracao";

  useEffect(() => {
    openSim();
    return () => {
      live.base.set(0, 0, 0);
      live.ball = null;
      femLive.frame = null;
      void femDynStop().catch(() => undefined);
      useSim.setState({ playing: false, hover: null, geom: null, res: null, exporting: false });
    };
  }, []);
  // a montagem mudou (ex.: pôs uma diagonal sugerida): tira as cargas de peças que sumiram
  useEffect(() => {
    useSim.setState((s) => {
      const loads = s.setup.loads.filter((l) => loadExists(model, l));
      return loads.length === s.setup.loads.length ? {} : { setup: { ...s.setup, loads }, picked: loads.some((l) => l.id === s.picked) ? s.picked : null };
    });
  }, [model]);

  // o cálculo: estática sempre que as cargas mudam; mesa e vibração no tempo
  useStaticAnalysis();
  useDynamicLoop(run, (trace, span) => drawSpark(spark.current, trace, span));

  // teclas do ambiente (as da montagem ficam desligadas enquanto ele está aberto)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT";
      const st = useSim.getState();
      if (e.key === "Escape") {
        if (typing) return el.blur();
        if (st.playing) st.play(false);
        else if (st.picked) useSim.setState({ picked: null });
        else if (st.tool) st.setTool(null);
        // o Esc não sai do Simolar (equipe 21/12): volta-se à montagem pelo botão
        return;
      }
      if (typing) return;
      if (e.key === " " && (st.tool === "mesa" || st.tool === "vibracao")) {
        e.preventDefault();
        st.play(!st.playing);
      } else if ((e.key === "Delete" || e.key === "Backspace") && st.picked) {
        e.preventDefault();
        st.removeLoad(st.picked);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  const hint = useSim((s) => s.hint);
  useEffect(() => useSim.setState({ hint: "" }), [tool]);
  const flat = model.flat !== undefined;
  const shownHint = hint || (tool ? (flat && HINTS_2D[tool]) || HINTS[tool] : flat ? "Escolha um ensaio na barra de cima. Direito arrasta a vista, roda aproxima." : "Escolha um ensaio na barra de cima. Direito gira a isométrica; a planta e as elevações ficam travadas.");

  return (
    <div className="sheets sim-env" role="dialog" aria-label="Simolar">
      <header className="sheets-bar">
        <div className="sb-left">
          <button className="ghost" onClick={() => useApp.getState().setSimOpen(false)} title="Voltar à montagem">
            <Icon d={Ico.back} /> Montagem
          </button>
          <span className="tb-sep" />
          <span className="sb-title">Simolar</span>
        </div>
        <div className="sb-mid simv-tools" role="toolbar" aria-label="Ensaios">
          <button className={`simv-toggle${selfWeight ? " on" : ""}`} aria-pressed={selfWeight} onClick={() => useSim.getState().patch({ selfWeight: !selfWeight })}
            title="Peso próprio: as massas das peças (planilha) puxando para baixo, em todos os ensaios">
            <Icon d={Ico.weight} /> Peso próprio
          </button>
          <span className="tb-sep" />
          {TOOLS.map((x) => (
            <button key={x.id} className={tool === x.id ? "on" : ""} aria-pressed={tool === x.id} onClick={() => useSim.getState().setTool(tool === x.id ? null : x.id)} title={x.title}>
              <Icon d={x.icon} /> {x.label}
            </button>
          ))}
        </div>
        <ViewControls />
      </header>
      <div className="simv-body">
        <section className="simv-main" aria-label={flat ? "Elevação" : "Isométrica"}>
          {!empty && <SimCanvas view="iso" />}
          {empty && <p className="sheets-empty simv-empty">Monte a estrutura primeiro: os ensaios são feitos nela.</p>}
          {!empty && (
            <div className="simv-corner">
              <LoadsDock />
              <AxialScale />
            </div>
          )}
          {!empty && (
            <button className="simv-fit" onClick={() => useSim.setState((s) => ({ fitRev: s.fitRev + 1 }))} title={flat ? "Enquadrar" : "Enquadrar a isométrica"} aria-label="Enquadrar"><Icon d={Ico.fit} /></button>
          )}
          {tool && !empty && (
            <div className="simv-card">
              {tool === "estaticidade" && <SimolarPanel embedded onClose={() => useSim.getState().setTool(null)} />}
              {(tool === "forca" || tool === "barra" || tool === "sobrecarga") && <LoadsPanel tool={tool} />}
              {tool === "vento" && <WindPanel />}
              {tool === "mesa" && <TablePanel />}
              {tool === "vibracao" && <ShakePanel />}
            </div>
          )}
          {dyn && !empty && (
            <div className="simv-play" role="group" aria-label="Ensaio">
              <button className="primary" onClick={() => useSim.getState().play(!playing)} title={playing ? "Pausar (Espaço)" : tool === "mesa" ? "Soltar a bola (Espaço)" : "Ligar a mesa (Espaço)"}>
                <Icon d={playing ? Ico.pause : Ico.play} /> {playing ? "Pausar" : tool === "mesa" ? "Soltar a bola" : "Ligar"}
              </button>
              <button onClick={() => useSim.getState().reset()} title="Recomeçar" aria-label="Recomeçar"><Icon d={Ico.reset} /></button>
              <output className="simv-time" aria-label="Tempo do ensaio">{`${n1(t, 2)} s`}</output>
              <label className="simv-speed" title="Câmera lenta: a batida dura menos de um segundo">
                <span>Velocidade</span>
                <select value={speed} onChange={(e) => (useSim.setState({ speed: Number(e.target.value) }), e.target.blur())} aria-label="Velocidade do ensaio">
                  <option value={1}>1× real</option>
                  <option value={0.5}>½×</option>
                  <option value={0.25}>¼× lenta</option>
                  <option value={0.125}>⅛× lenta</option>
                </select>
              </label>
            </div>
          )}
          <p className="sheets-hint simv-hint" role="status">{shownHint}</p>
        </section>
        <aside className="simv-side" aria-label="Vistas e resultados">
          {/* no modo 2D a vista principal já é a elevação: ao lado, só o gráfico e os resultados (T7) */}
          {!flat && <><figure className="simv-view">
            <figcaption>Planta superior</figcaption>
            <div className="simv-canvas">{!empty && <SimCanvas view="plan" />}</div>
          </figure>
          <figure className="simv-view">
            <figcaption>
              Elevação
              <span className="simv-sides" role="group" aria-label="Lado da elevação">
                {SIDES.map((s) => (
                  <button key={s} className={side === s ? "on" : ""} aria-pressed={side === s} onClick={(e) => (useSim.setState({ side: s }), e.currentTarget.blur())} title={SIDE_NAME[s]}>{s}</button>
                ))}
              </span>
            </figcaption>
            <div className="simv-canvas">{!empty && <SimCanvas view={side} />}</div>
          </figure></>}
          {/* na mesa e na vibração, o gráfico vem antes dos resultados, junto das vistas (equipe 23/12) */}
          {dyn && !empty && (
            <section className="simv-graph">
              <p className="simv-title">Deslocamento no tempo (mm)</p>
              <canvas ref={spark} className="simv-spark" width={632} height={176} aria-label="Gráfico do deslocamento da mesa e do topo no tempo" />
              <p className="simv-legend"><span className="k base" /> mesa <span className="k top" /> topo, em relação à mesa</p>
            </section>
          )}
          {!empty && <Results />}
        </aside>
      </div>
      {exporting && !empty && tool !== "estaticidade" && (
        <Suspense fallback={null}>
          <SimExport onClose={() => useSim.setState({ exporting: false })} />
        </Suspense>
      )}
      {/* aviso fixo, junto com a versão (equipe, 23/12): os números físicos ainda são estimativas */}
      <span className="version-tag simv-version" title="Rigidez das ligações, ímãs e atrito são estimados pelos artigos (TFG 2026, Oliveira 2008): veja e troque em Configurações › Física quando a equipe medir.">
        v{VERSION_SHORT} · resultados estimados
      </span>
    </div>
  );
}
