import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { catalog } from "../core/catalog";
import { available, usage } from "../core/inventory";
import { ropePlan, ropeSpec, STIFF_TOOL } from "../core/rope";
import { withUserPieces } from "../core/userPieces";
import { LIGHT_BALL, lightBallCount, lightBallPacks } from "../core/lightBalls";
import { ADJ_BAR, ADJ_PLATE, ADJ_RC, ADJ_TIE, adjustableNeeds, isKitXTool } from "../core/adjustable";

/** peças que se colocam clicando na cena (sem arrastar da paleta) */
const TWO_CLICKS = new Set(["CABLE", STIFF_TOOL, LIGHT_BALL, ADJ_BAR, ADJ_TIE, ADJ_PLATE, ADJ_RC]);
import { useApp, useModel } from "./store";
import { pushRecentColor, readRecentColors } from "./prefs";
import { KIT_X_COLOR } from "../core/userPieces";

export const GROUPS: { title: string; codes: string[] }[] = [
  { title: "Apoio", codes: ["GC"] },
  { title: "Barras", codes: ["B4", "B6", "B12"] },
  { title: "Diagonais", codes: ["D4x6", "D6x6", "D6x12"] },
  { title: "Placas", codes: ["P6x6", "P6x12"] },
  { title: "Ligações", codes: ["RC90", "CC", "CC90"] },
  // Kit 3: o cabo (dois cliques: esfera e esfera) e o enrijecedor (clique na mola); ligações e clipes de cabo entram sozinhos
  // anéis (pontos no ar só para cabos) e o clip de múltiplos cabos (clique numa esfera com 2 ou mais cabos)
  { title: "Cabos", codes: ["CABLE", "RING-P", "RING-M", "MCLIP-C", STIFF_TOOL] },
];

/** códigos de estoque por trás de uma entrada da paleta (o enrijecedor junta BS6 e BS12) */
const stockCodes = (code: string) => (code === STIFF_TOOL ? ["BS6", "BS12"] : [code]);
/** nome para mostrar */
export const paletteName = (code: string) =>
  code === STIFF_TOOL ? "Enrijecedor (B6 ou B12)"
  : code === ADJ_BAR ? "Barra ajustável (qualquer comprimento entre duas esferas)"
  : code === ADJ_TIE ? "Tirante ajustável (qualquer comprimento entre duas esferas)"
  : code === ADJ_PLATE ? "Placa ajustável (de 3 ou mais lados, nas esferas do contorno)"
  : code === ADJ_RC ? "RC ajustável (no ângulo de duas molas de uma esfera)"
  : catalog.pieces[code]?.name ?? code;

export function Icon({ code }: { code: string }) {
  // 2.x: peças ajustáveis e ligação super leve, pretas
  if (code === LIGHT_BALL) {
    return (
      <svg viewBox="0 0 48 24" aria-hidden>
        <circle cx="24" cy="12" r="7" className="i-light" />
      </svg>
    );
  }
  if (code === ADJ_BAR || code === ADJ_TIE) {
    let d = "M7 12";
    if (code === ADJ_BAR) for (let i = 0; i < 12; i++) d += ` L${10 + i * 2.4} ${i % 2 ? 9 : 15}`;
    d += " L41 12";
    return (
      <svg viewBox="0 0 48 24" aria-hidden>
        <path d={code === ADJ_BAR ? d : "M8 17 L40 7"} className="i-adjust" />
        <path d="M5 19.5 H43" className="i-adjust-arrow" />
      </svg>
    );
  }
  if (code === ADJ_PLATE) {
    // pentágono preto
    const pts = Array.from({ length: 5 }, (_, i) => {
      const t = -Math.PI / 2 + (2 * Math.PI * i) / 5;
      return `${24 + 9.5 * Math.cos(t)},${12.6 + 9.5 * Math.sin(t)}`;
    }).join(" ");
    return (
      <svg viewBox="0 0 48 24" aria-hidden>
        <polygon points={pts} className="i-adjust-plate" />
      </svg>
    );
  }
  if (code === ADJ_RC) {
    // duas molas num ângulo qualquer com a cunha preta entre elas
    return (
      <svg viewBox="0 0 48 24" aria-hidden>
        <path d="M13 19 L41 19 M13 19 L33 4" className="i-adjust" />
        <path d="M17 19 L27 19 L23.2 11.6 Z" className="i-adjust-plate" />
        <circle cx="13" cy="19" r="3" className="i-steel" />
      </svg>
    );
  }
  if (code === STIFF_TOOL) {
    // mola dentro do tubo transparente
    let d = "M9 12";
    for (let i = 0; i < 12; i++) d += ` L${10.5 + i * 2.25} ${i % 2 ? 9.5 : 14.5}`;
    d += " L39 12";
    return (
      <svg viewBox="0 0 48 24" aria-hidden>
        <rect x="7" y="6.5" width="34" height="11" rx="2.5" className="i-tube" />
        <path d={d} className="i-spring" />
      </svg>
    );
  }
  const p = catalog.pieces[code];
  if (!p) return null;
  // peça criada com cor própria (S5): o símbolo na cor dela; preta (o padrão) segue a cor do tema
  const tint = p.origin === "user" && p.color && p.color !== KIT_X_COLOR ? p.color : undefined;
  if (p.origin === "user" && p.type === "connector") {
    // RC criada: as duas molas no ângulo dela, com a cunha entre elas
    const a = (Number(p.geometry.angleDeg ?? 90) * Math.PI) / 180;
    const L = Math.min(24, 16 / Math.max(0.3, Math.sin(a)));
    const vx = Math.cos(a) < 0 ? Math.min(30, 8 - L * Math.cos(a)) : 8;
    const [x2, y2] = [vx + L * Math.cos(a), 20 - L * Math.sin(a)];
    const r = 8;
    return (
      <svg viewBox="0 0 48 24" aria-hidden>
        <path d={`M${vx} 20 L${Math.max(vx + 14, 40)} 20 M${vx} 20 L${x2} ${y2}`} className="i-adjust" />
        <path d={`M${vx} 20 L${vx + r} 20 L${vx + r * Math.cos(a)} ${20 - r * Math.sin(a)} Z`} className="i-adjust-plate" style={tint ? { fill: tint, stroke: tint } : undefined} />
        <circle cx={vx} cy="20" r="2.6" className="i-steel" />
      </svg>
    );
  }
  if (code === "RING-P" || code === "RING-M") {
    // anel com cabos chegando de vários lados
    const r = code === "RING-M" ? 5 : 3.6;
    return (
      <svg viewBox="0 0 48 24" aria-hidden>
        {[[8, 4], [40, 5], [10, 21], [39, 20]].map(([x, y], i) => <path key={i} d={`M${x} ${y} L24 12`} className="i-cable" />)}
        <circle cx="24" cy="12" r={r} className="i-ring" />
      </svg>
    );
  }
  if (code === "MCLIP-C") {
    // vários cabos saindo de uma esfera por um clip só
    return (
      <svg viewBox="0 0 48 24" aria-hidden>
        {[-8, -3, 2, 7].map((dy, i) => <path key={i} d={`M17 12 L42 ${12 + dy * 1.1}`} className="i-cable" />)}
        <rect x="14" y="9.5" width="6" height="5" rx="1" className="i-cap" />
        <circle cx="9" cy="12" r="5" className="i-steel" />
      </svg>
    );
  }
  if (p.type === "rope") {
    // corrente de bolinhas, levemente caída, com as ligações de cabo nas pontas
    const pts = Array.from({ length: 9 }, (_, i) => {
      const t = i / 8;
      return [11 + t * 26, 12 + Math.sin(t * Math.PI) * 4];
    });
    return (
      <svg viewBox="0 0 48 24" aria-hidden>
        <path d={`M5 12 L9 12`} className="i-cable" />
        <path d={`M39 12 L43 12`} className="i-cable" />
        {pts.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="1.6" className="i-steel" />)}
        <circle cx="4" cy="12" r="2.6" className="i-steel" />
        <circle cx="44" cy="12" r="2.6" className="i-steel" />
      </svg>
    );
  }
  if (p.type === "support") {
    return (
      <svg viewBox="0 0 48 24" aria-hidden>
        <rect x="6" y="12" width="36" height="9" rx="2" className="i-plastic" />
        <circle cx="24" cy="11" r="6" className="i-steel" />
      </svg>
    );
  }
  if (p.type === "bar") {
    const span = p.spanM?.[0] ?? 6;
    const w = 8 + (span / 12) * 32;
    const x0 = 24 - w / 2;
    const coils = Math.round(span * 1.6);
    let d = `M${x0 + 3} 12`;
    for (let i = 0; i < coils; i++) {
      const x = x0 + 3 + ((w - 6) * (i + 0.5)) / coils;
      d += ` L${x} ${i % 2 ? 9 : 15}`;
    }
    d += ` L${x0 + w - 3} 12`;
    return (
      <svg viewBox="0 0 48 24" aria-hidden>
        <path d={d} className="i-spring" style={tint ? { stroke: tint } : undefined} />
        <circle cx={x0} cy="12" r="3" className="i-steel" />
        <circle cx={x0 + w} cy="12" r="3" className="i-steel" />
      </svg>
    );
  }
  if (p.type === "cable") {
    // comprimento proporcional à diagonal (D4x6 < D6x6 < D6x12), para diferenciar de longe
    const [a, b] = p.spanM ?? [6, 6];
    const diag = Math.hypot(a, b);
    const L = 12 + (diag / Math.hypot(6, 12)) * 26;
    // inclinação suave, sem passar da altura do símbolo (o D6x12 era cortado em cima e embaixo)
    const dy = Math.min((L / 2) * Math.sin(Math.atan2(b, a * 2.2)), 7);
    const dx = Math.sqrt((L / 2) ** 2 - dy * dy);
    const [x1, y1, x2, y2] = [24 - dx, 12 + dy, 24 + dx, 12 - dy];
    return (
      <svg viewBox="0 0 48 24" aria-hidden>
        <path d={`M${x1} ${y1} L${x2} ${y2}`} className="i-cable" style={tint ? { stroke: tint } : undefined} />
        <rect x={x1 - 2.5} y={y1 - 2.5} width="5" height="5" className="i-cap" transform={`rotate(45 ${x1} ${y1})`} />
        <rect x={x2 - 2.5} y={y2 - 2.5} width="5" height="5" className="i-cap" transform={`rotate(45 ${x2} ${y2})`} />
      </svg>
    );
  }
  if (p.type === "plate" && p.outline) {
    // placa criada (2.x): o contorno dela, cabendo no ícone, escura
    const xs = p.outline.map((q) => q[0]);
    const ys = p.outline.map((q) => q[1]);
    const w = Math.max(...xs) - Math.min(...xs) || 1;
    const h = Math.max(...ys) - Math.min(...ys) || 1;
    const k = Math.min(34 / w, 18 / h);
    const pts = p.outline.map(([x, y]) => `${24 + (x - (Math.min(...xs) + w / 2)) * k},${12 - (y - (Math.min(...ys) + h / 2)) * k}`).join(" ");
    return (
      <svg viewBox="0 0 48 24" aria-hidden>
        <polygon points={pts} className="i-user-plate" style={tint ? { fill: tint, stroke: tint } : undefined} />
      </svg>
    );
  }
  if (p.type === "plate") {
    const wide = (p.spanM?.[0] ?? 6) > 6;
    return (
      <svg viewBox="0 0 48 24" aria-hidden>
        <rect x={wide ? 6 : 14} y="5" width={wide ? 36 : 20} height="14" rx="1.5" className="i-plastic" />
      </svg>
    );
  }
  if (code === "RC90") {
    return (
      <svg viewBox="0 0 48 24" aria-hidden>
        <path d="M17 19 L17 9 L20 6 L31 19 Z" className="i-plastic" />
      </svg>
    );
  }
  const tall = code === "CC90";
  return (
    <svg viewBox="0 0 48 24" aria-hidden>
      <path d={tall ? "M6 18 L18 18 L21.5 14.5 L21.5 10.4 L26.5 10.4 L26.5 14.5 L30 18 L42 18 L31.7 7.7 L16.3 7.7 Z" : "M6 17 L17.8 17 L21.5 13.3 L26.5 13.3 L30.2 17 L42 17 L34 9 L14 9 Z"} className="i-plastic" />
    </svg>
  );
}

function KitDots({ code }: { code: string }) {
  const codes = stockCodes(code);
  return (
    <span className="kit-dots" aria-label="Kits que trazem esta peça">
      {Object.entries(catalog.kits).map(([id, k]) =>
        codes.some((c) => k.pieces[c]) ? (
          <i key={id} style={{ background: k.color ?? "#999" }} title={`${k.name}: ${codes.filter((c) => k.pieces[c]).map((c) => `${k.unlimited ? "sem limite" : k.pieces[c]}${codes.length > 1 ? ` ${c}` : ""}`).join(" + ")}${code === "CABLE" ? " rolo de 3,35 m" : ""}`} />
        ) : null,
      )}
    </span>
  );
}

/** Peças mostradas (as dos kits escolhidos ou já usadas), por grupo, com o que resta de cada. */
function usePalette() {
  const model = useModel();
  const inventory = useApp((s) => s.inventory);
  const tool = useApp((s) => s.tool);
  const adjustable = useApp((s) => s.adjustable);
  useApp((s) => s.colorRev); // símbolos na cor das peças criadas (S5)
  const used = usage(model);
  const avail = (code: string) => stockCodes(code).reduce((n, c) => n + available(catalog, inventory, c), 0);
  const usedOf = (code: string) => stockCodes(code).reduce((n, c) => n + (used[c] ?? 0), 0);
  const shown = (code: string) => {
    if (code === LIGHT_BALL || isKitXTool(code)) return true; // já filtradas abaixo
    // peça criada por uma ferramenta do Kit X: só a que está na montagem (as outras ficaram só no catálogo da sessão)
    const p = catalog.pieces[code];
    if (p?.origin === "user" && isKitXTool(p.parent ?? "")) return usedOf(code) > 0;
    return avail(code) > 0 || usedOf(code) > 0 || (code === "CABLE" && Object.values(model.members).some((m) => m.code === "CABLE"));
  };
  // 2.x (chave Ajustável): LC logo depois da GC, barra e tirante ajustáveis no fim dos grupos deles
  const base = GROUPS.map((g) => {
    const extra = (c: string, on: boolean) => (on ? [c] : []);
    if (g.title === "Apoio") return { ...g, codes: [...g.codes, ...extra(LIGHT_BALL, adjustable || (used[LIGHT_BALL] ?? 0) > 0)] };
    if (g.title === "Barras") return { ...g, codes: [...g.codes, ...extra(ADJ_BAR, adjustable)] };
    if (g.title === "Diagonais") return { ...g, codes: [...g.codes, ...extra(ADJ_TIE, adjustable)] };
    if (g.title === "Placas") return { ...g, codes: [...g.codes, ...extra(ADJ_PLATE, adjustable)] };
    if (g.title === "Ligações") return { ...g, codes: [...g.codes, ...extra(ADJ_RC, adjustable)] };
    return g;
  });
  // peças criadas (Kit X, 2.x) entram abaixo da peça que as gerou; sem elas, os grupos de sempre
  const all = withUserPieces(base, catalog, { bar: "Barras", cable: "Diagonais", plate: "Placas", connector: "Ligações" });
  const groups = all.map((g) => ({ ...g, codes: g.codes.filter(shown) })).filter((g) => g.codes.length);
  const rope = ropePlan(catalog, model);
  const info = (code: string) => {
    const armed = tool.kind === "place" && tool.code === code;
    if (code === LIGHT_BALL || isKitXTool(code)) return { total: Infinity, left: Infinity, armed, empty: false, unit: "" };
    if (code === "CABLE") {
      // cabo: em centímetros (rolos × 3,35 m menos os pedaços); a quantidade de cabos é limitada pelas ligações
      const rolls = available(catalog, inventory, code);
      const total = Number.isFinite(rolls) ? Math.round((rolls * ropeSpec(catalog).roll) / 10) : Infinity;
      const left = Number.isFinite(total) ? Math.max(0, Math.round(total - rope.mm / 10)) : Infinity;
      return { total, left, armed, empty: left <= 0, unit: "cm" };
    }
    const total = avail(code);
    const left = total - usedOf(code);
    return { total, left, armed, empty: left <= 0, unit: "" };
  };
  return { groups, info, tool };
}

/** S4: esferas (C) não se escolhem (entram com as barras), mas acabam: a linha mostra quantas restam. */
function Spheres() {
  const model = useModel();
  const inventory = useApp((s) => s.inventory);
  const total = available(catalog, inventory, "C");
  if (!Number.isFinite(total)) return null;
  const left = total - (usage(model).C ?? 0);
  return (
    <div className={`piece is-static${left <= 0 ? " empty" : ""}`} title={left <= 0 ? "Acabaram as esferas: as barras só ligam esferas que já existem" : "Esferas C: entram sozinhas com as barras"}>
      <svg viewBox="0 0 48 24" aria-hidden>
        <circle cx="24" cy="12" r="7" className="i-steel" />
      </svg>
      <span className="piece-name">
        <strong>C</strong>
        <KitDots code="C" />
      </span>
      <span className="piece-count">
        <b>{left}</b>/{total}
      </span>
    </div>
  );
}

/**
 * 2.x (chave Ajustável): ligação super leve (LC). Não se põe nova: clicar no botão e depois numa esfera do modelo
 * troca a esfera por LC (numa LC, volta para C). Sem limite; o número de pacotes de 12 aparece ao lado.
 */
function LightBalls() {
  const model = useModel();
  const adjustable = useApp((s) => s.adjustable);
  const tool = useApp((s) => s.tool);
  const n = lightBallCount(model);
  if (!adjustable && !n) return null;
  const armed = tool.kind === "place" && tool.code === LIGHT_BALL;
  const packs = lightBallPacks(catalog, model);
  return (
    <button
      className={`piece${armed ? " armed" : ""}`}
      aria-pressed={armed}
      title={`Ligação super leve (LC): mesmo tamanho e ímã da C, ≈ 4,7 g · clique aqui e depois nas esferas para trocar (numa LC, volta para C) · sem limite${n ? `; ${n} na montagem = ${packs} ${packs === 1 ? "pacote" : "pacotes"} de 12` : ""}`}
      {...pieceHandlers(LIGHT_BALL, armed, false, false)}
    >
      <svg viewBox="0 0 48 24" aria-hidden>
        <circle cx="24" cy="12" r="7" className="i-light" />
      </svg>
      <span className="piece-name">
        <strong>{LIGHT_BALL}</strong>
        <KitDots code={LIGHT_BALL} />
      </span>
      <span className="piece-count">
        <b>{n}</b>{n ? ` · ${packs} pct` : " · ∞"}
      </span>
    </button>
  );
}

/** Barra ajustável: quantas na montagem e quantos pacotes de reguláveis; tirante, placa e RC: quantos (fabricados). */
function AdjustCount({ code }: { code: string }) {
  const model = useModel();
  if (code === ADJ_PLATE || code === ADJ_RC) {
    const made = (c: string) => catalog.pieces[c]?.origin === "user" && catalog.pieces[c]?.parent === code;
    const k = code === ADJ_PLATE ? Object.values(model.plates).filter((p) => made(p.code)).length : Object.values(model.connectors).filter((c) => made(c.code)).length;
    return k ? <span className="piece-count" title={`${k} na montagem (fabricar)`}><b>{k}</b></span> : null;
  }
  const n = adjustableNeeds(catalog, model);
  const count = code === ADJ_BAR ? n.bars : n.ties;
  if (!count) return null;
  return (
    <span className="piece-count" title={code === ADJ_BAR ? `${n.bars} na montagem: ${n.packs} ${n.packs === 1 ? "pacote" : "pacotes"} de reguláveis${n.fabricate ? `; ${n.fabricate} a fabricar` : ""}` : `${n.ties} na montagem (fabricar)`}>
      <b>{count}</b>{code === ADJ_BAR && n.packs ? ` · ${n.packs} pct` : ""}
    </span>
  );
}

/** Clicar arma a peça (de novo, desarma); arrastar leva a peça para a cena. */
function pieceHandlers(code: string, armed: boolean, empty: boolean, viaDrag: boolean) {
  const { arm, disarm } = useApp.getState();
  return {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0 || empty) return;
      if (armed || TWO_CLICKS.has(code)) return; // segundo clique desarma (no pointerup); cabo e enrijecedor não se arrastam
      arm(code, true);
    },
    onPointerUp: () => {
      // LC com esferas selecionadas (área ou Ctrl+clique): troca todas de uma vez
      if (code === LIGHT_BALL && !armed && useApp.getState().toggleSelectedBalls()) return;
      if (TWO_CLICKS.has(code)) return armed ? disarm() : empty ? undefined : arm(code, false);
      if (armed && !viaDrag) return disarm();
      useApp.setState({ tool: { kind: "place", code, viaDrag: false } });
    },
  };
}

const hexOf = (rgb: number[]) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
const rgbOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/**
 * Cor da peça criada (2.x, S5): com a peça escolhida na paleta, a bolinha "Cor" abre uma mini-paleta com R, G e B,
 * o código (#rrggbb) e as cores usadas por último. A cor vale para todas as peças com esse código e vai no arquivo.
 */
function PieceColor({ code }: { code: string }) {
  useApp((s) => s.colorRev);
  const color = catalog.pieces[code]?.color ?? KIT_X_COLOR;
  const [open, setOpen] = useState(false);
  const [recent, setRecent] = useState<string[]>(readRecentColors);
  const [text, setText] = useState(color);
  const start = useRef(color);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => setText(color), [color]);
  const apply = (hex: string) => useApp.getState().setPieceColor(code, hex);
  const keep = (hex = catalog.pieces[code]?.color ?? KIT_X_COLOR) => setRecent(pushRecentColor(hex));
  const close = () => {
    setOpen(false);
    const now = catalog.pieces[code]?.color ?? KIT_X_COLOR;
    if (now !== start.current) {
      keep(now);
      useApp.setState({ hint: `${code}: cor ${now.toUpperCase()} (vale para todas as ${code} da montagem).` });
    }
  };
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => !box.current?.contains(e.target as Node) && close();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && (e.stopPropagation(), close());
    document.addEventListener("pointerdown", out, true);
    window.addEventListener("keydown", esc, true);
    return () => {
      document.removeEventListener("pointerdown", out, true);
      window.removeEventListener("keydown", esc, true);
    };
  });
  const rgb = rgbOf(color);
  return (
    <div className="piece-color" ref={box}>
      <button
        className="color-swatch"
        style={{ background: color }}
        aria-expanded={open}
        title="Cor desta peça criada (R, G, B e cores recentes)"
        onClick={() => (open ? close() : ((start.current = color), setRecent(readRecentColors()), setOpen(true)))}
      />
      <span className="piece-color-label">Cor</span>
      {open && (
        <div className="color-pop" role="dialog" aria-label={`Cor da ${code}`}>
          {(["R", "G", "B"] as const).map((ch, i) => (
            <label key={ch} className="color-chan">
              <span>{ch}</span>
              <input
                type="range" min={0} max={255} value={rgb[i]}
                style={{ accentColor: hexOf(rgb.map((_, j) => (j === i ? 255 : 0))) }}
                onChange={(e) => apply(hexOf(rgb.map((v, j) => (j === i ? Number(e.target.value) : v))))}
              />
              <b>{rgb[i]}</b>
            </label>
          ))}
          <div className="color-hex">
            <input
              value={text}
              maxLength={7}
              spellCheck={false}
              aria-label="Código da cor"
              onChange={(e) => {
                const v = e.target.value.trim();
                setText(v);
                const h = v.startsWith("#") ? v : `#${v}`;
                if (/^#[0-9a-fA-F]{6}$/.test(h)) apply(h);
              }}
            />
            <input type="color" value={color} title="Mais cores" aria-label="Mais cores" onChange={(e) => apply(e.target.value)} />
            <button className="color-reset" title="Volta ao preto do Kit X" onClick={() => apply(KIT_X_COLOR)}>Preto</button>
          </div>
          {recent.length > 0 && (
            <div className="color-recent">
              <span>Recentes</span>
              {recent.map((c) => (
                <button key={c} className={`color-swatch small${c === color ? " on" : ""}`} style={{ background: c }} title={c.toUpperCase()} aria-label={`Cor ${c.toUpperCase()}`} onClick={() => apply(c)} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export const Chevrons = ({ dir }: { dir: "left" | "right" }) => (
  <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {dir === "left" ? <path d="M8.5 4 4.5 8l4 4M12.5 4l-4 4 4 4" /> : <path d="M7.5 4l4 4-4 4M3.5 4l4 4-4 4" />}
  </svg>
);

export function Palette({ hidden = false }: { hidden?: boolean }) {
  const { groups, info, tool } = usePalette();
  return (
    <aside className={`palette${hidden ? " is-hidden" : ""}`} aria-label="Peças" aria-hidden={hidden}>
      <button className="palette-min" onClick={() => useApp.getState().setPaletteMini(true)} title="Recolher a paleta (fica um menu pequeno só com os símbolos)" aria-label="Recolher a paleta">
        <Chevrons dir="left" />
      </button>
      {!groups.length && <p className="palette-empty">Nenhum kit no estoque. Escolha as caixas em <strong>Estoque</strong>, no alto à direita.</p>}
      {groups.map((g) => (
        <section key={g.title}>
          <h2>{g.title}</h2>
          {g.title === "Apoio" && <Spheres />}
          {g.codes.map((code) => {
            if (code === LIGHT_BALL) return <LightBalls key={code} />;
            const { total, left, armed, empty, unit } = info(code);
            const row = (
              <button
                key={code}
                className={`piece${armed ? " armed" : ""}${empty ? " empty" : ""}`}
                aria-pressed={armed}
                disabled={empty}
                title={empty ? `Acabou: ${paletteName(code)}` : `${paletteName(code)} · ${code === ADJ_PLATE ? "clique nas esferas do contorno, em ordem, e feche na primeira" : code === ADJ_RC ? "clique numa mola e depois em outra da mesma esfera" : code === "CABLE" || isKitXTool(code) ? "clique numa esfera e depois em outra" : code === STIFF_TOOL ? "clique numa mola B6 ou B12" : "clique ou arraste para a cena"}`}
                {...pieceHandlers(code, armed, empty, tool.kind === "place" && tool.viaDrag)}
              >
                <Icon code={code} />
                <span className="piece-name">
                  <strong>{code}</strong>
                  <KitDots code={code} />
                </span>
                {isKitXTool(code) && <AdjustCount code={code} />}
                {/* sem limite: não mostra quantidade */}
                {Number.isFinite(total) && (
                  <span className="piece-count" title={unit ? `restam ${left} de ${total} ${unit}` : undefined}>
                    {unit ? (
                      <>
                        <b>{left}</b>
                        <small> {unit}</small>
                      </>
                    ) : (
                      <>
                        <b>{left}</b>/{total}
                      </>
                    )}
                  </span>
                )}
              </button>
            );
            return armed && catalog.pieces[code]?.origin === "user" ? (
              <div key={code}>
                {row}
                <PieceColor code={code} />
              </div>
            ) : (
              row
            );
          })}
        </section>
      ))}
    </aside>
  );
}

/** Paleta recolhida: menu pequeno sobre a cena, só com os símbolos (vira duas colunas se não couber). */
export function PaletteMini() {
  const { groups, info, tool } = usePalette();
  // colunas: a menor quantidade que cabe na altura livre (1, depois 2, ...)
  const wrap = useRef<HTMLDivElement>(null);
  const [avail, setAvail] = useState(9999);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setAvail(el.clientHeight - 34)); // menos o botão >>
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const sizes = groups.map((g) => g.codes.length);
  const heightFor = (c: number) => {
    const rows = sizes.reduce((n, k) => n + Math.ceil(k / c), 0);
    const seps = Math.max(0, sizes.length - 1);
    return 10 + rows * 30 + seps * 7 + (rows + seps - 1) * 2;
  };
  let cols = 1;
  while (cols < 4 && heightFor(cols) > avail) cols++;
  // com estoque limitado: "restam/total" bem clarinho ao lado de cada símbolo, fora do menu
  // (com duas colunas, os números ficam lado a lado, na ordem das colunas)
  const nav = useRef<HTMLElement>(null);
  const [marks, setMarks] = useState<{ code: string; top: number; left: number }[]>([]);
  useLayoutEffect(() => {
    const el = nav.current;
    if (!el) return;
    const btns = [...el.querySelectorAll<HTMLButtonElement>(".pm-piece")];
    if (!btns.length) return marks.length ? setMarks([]) : undefined;
    const x0 = Math.min(...btns.map((b) => b.offsetLeft));
    const base = el.offsetLeft + el.offsetWidth + 8;
    const next = btns.map((b) => ({ code: b.dataset.code!, top: b.offsetTop + b.offsetHeight / 2, left: base + Math.round((b.offsetLeft - x0) / 46) }));
    if (JSON.stringify(next) !== JSON.stringify(marks)) setMarks(next);
  });
  // os números começam logo depois do menu (left guarda base + coluna)
  const base = (row: { left: number }[]) => Math.floor(row[0].left);
  return (
    <div ref={wrap} className="palette-mini-wrap" onPointerDown={(e) => e.stopPropagation()}>
      <button className="palette-max" onClick={() => useApp.getState().setPaletteMini(false)} title="Abrir a paleta de peças" aria-label="Abrir a paleta">
        <Chevrons dir="right" />
      </button>
      <nav ref={nav} className="palette-mini" aria-label="Peças" data-cols={cols} style={{ ["--cols" as string]: cols }}>
        {groups.map((g, gi) => (
          <div key={g.title} className="pm-group" role="group" aria-label={g.title}>
            {gi > 0 && <span className="pm-sep" />}
            {g.codes.map((code) => {
              const { total, left, armed, empty, unit } = info(code);
              const name = paletteName(code);
              return (
                <button
                  key={code}
                  data-code={code}
                  className={`pm-piece${armed ? " on" : ""}`}
                  aria-pressed={armed}
                  disabled={empty}
                  title={`${code} · ${name}${Number.isFinite(total) ? ` · ${left}/${total}${unit ? ` ${unit}` : ""}` : ""}`}
                  {...pieceHandlers(code, armed, empty, tool.kind === "place" && tool.viaDrag)}
                >
                  <Icon code={code} />
                </button>
              );
            })}
          </div>
        ))}
      </nav>
      {/* uma linha de números por linha do menu: com duas colunas, "esquerda · direita", sem se sobrepor */}
      {[...new Set(marks.map((m) => m.top))].map((top) => {
        const row = marks.filter((m) => m.top === top).sort((a, b) => a.left - b.left);
        const items = row
          .map(({ code }) => ({ code, ...info(code) }))
          .filter((x) => Number.isFinite(x.total));
        if (!items.length) return null;
        return (
          <span key={top} className="pm-count" style={{ top, left: row[0] ? base(row) : 0 }} aria-hidden>
            {items.map((x, i) => (
              <span key={x.code} className={x.left <= 0 ? "out" : ""}>
                {i > 0 && <i className="pm-count-sep"> · </i>}
                <b>{x.left}</b>/{x.total}
                {x.unit ? ` ${x.unit}` : ""}
              </span>
            ))}
          </span>
        );
      })}
    </div>
  );
}
