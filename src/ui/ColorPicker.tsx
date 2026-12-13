// Cor das peças criadas (2.x, regra S5): a bolinha "Cor" abre a mini-paleta (roda de cores, R, G, B, código, preto,
// conta-gotas e cores recentes). Vale na paleta (peça escolhida) e no painel da peça selecionada.
import { useEffect, useRef, useState } from "react";
import { catalog } from "../core/catalog";
import { KIT_X_COLOR } from "../core/userPieces";
import { pushRecentColor, readRecentColors } from "./prefs";
import { useApp } from "./store";

type HSV = [number, number, number];

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const hexOf = (rgb: number[]) => `#${rgb.map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0")).join("")}`;
export const rgbOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

export function hsvOf(hex: string): HSV {
  const [r, g, b] = rgbOf(hex).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [((h * 60) + 360) % 360, max ? d / max : 0, max];
}
export function hexOfHsv([h, s, v]: HSV): string {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return hexOf([f(5), f(3), f(1)].map((x) => x * 255));
}

const colorOf = (code: string) => catalog.pieces[code]?.color ?? KIT_X_COLOR;

/** Arrastar dentro de um retângulo (quadrado de saturação e brilho, barra de matiz): devolve x, y de 0 a 1. */
function useDrag(onPos: (x: number, y: number, done: boolean) => void) {
  const ref = useRef<HTMLDivElement>(null);
  const at = (e: React.PointerEvent, done = false) => {
    const r = ref.current!.getBoundingClientRect();
    onPos(clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height), done);
  };
  return {
    ref,
    onPointerDown: (e: React.PointerEvent) => (ref.current!.setPointerCapture(e.pointerId), at(e)),
    onPointerMove: (e: React.PointerEvent) => e.buttons & 1 && at(e),
    onPointerUp: (e: React.PointerEvent) => at(e, true),
  };
}

/** A mini-paleta: roda de cores (quadrado S/B + matiz), R, G, B, código, Preto, conta-gotas e recentes. */
function ColorPanel({ codes, onClose }: { codes: string[]; onClose: () => void }) {
  useApp((s) => s.colorRev);
  const color = colorOf(codes[0]);
  const [hsv, setHsv] = useState<HSV>(() => hsvOf(color));
  const [text, setText] = useState(color);
  const [recent] = useState<string[]>(readRecentColors);
  const mine = useRef(color);
  // cor trocada por fora (recentes, conta-gotas, outra tela): a roda acompanha; a que veio da própria roda, não (o
  // matiz de um cinza ou do preto se perderia)
  useEffect(() => {
    if (color !== mine.current) setHsv(hsvOf(color));
    mine.current = color;
    setText(color);
  }, [color]);
  const apply = (hex: string) => {
    mine.current = hex.toLowerCase();
    for (const c of codes) useApp.getState().setPieceColor(c, hex);
  };
  const fromHsv = (v: HSV) => (setHsv(v), apply(hexOfHsv(v)));
  const sv = useDrag((x, y) => fromHsv([hsv[0], x, 1 - y]));
  const hue = useDrag((x) => fromHsv([x * 359.9, hsv[1], hsv[2]]));
  const rgb = rgbOf(color);
  return (
    <div className="color-pop" role="dialog" aria-label={`Cor da ${codes.join(", ")}`}>
      <div className="color-sv" style={{ background: `hsl(${hsv[0]}, 100%, 50%)` }} {...sv}>
        <i style={{ left: `${hsv[1] * 100}%`, top: `${(1 - hsv[2]) * 100}%`, background: color }} />
      </div>
      <div className="color-hue" {...hue}>
        <i style={{ left: `${(hsv[0] / 360) * 100}%` }} />
      </div>
      <div className="color-rgb">
        {(["R", "G", "B"] as const).map((ch, i) => (
          <label key={ch}>
            <span>{ch}</span>
            <input
              type="number" min={0} max={255} value={rgb[i]}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v)) apply(hexOf(rgb.map((x, j) => (j === i ? v : x))));
              }}
            />
          </label>
        ))}
      </div>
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
        <button className="color-drop" title="Conta-gotas: clique numa peça da cena para copiar a cor dela" aria-label="Conta-gotas" onClick={() => (onClose(), useApp.getState().setDropper(codes))}>
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M10.2 2.6a1.9 1.9 0 0 1 2.7 2.7l-1.4 1.4-2.7-2.7z" />
            <path d="M9.2 5.6 3.4 11.4 2.6 13.4l2-.8 5.8-5.8" />
          </svg>
        </button>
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
  );
}

/**
 * Bolinha "Cor" de uma ou mais peças criadas: abre a mini-paleta. A cor vale para todas as peças com esses códigos e
 * vai no arquivo. Ao fechar, a cor escolhida entra nas recentes.
 */
export function PieceColor({ codes, where }: { codes: string[]; where: "palette" | "panel" }) {
  useApp((s) => s.colorRev);
  const color = colorOf(codes[0]);
  const [open, setOpen] = useState(false);
  const start = useRef(color);
  const box = useRef<HTMLDivElement>(null);
  const close = () => {
    setOpen(false);
    const now = colorOf(codes[0]);
    if (now !== start.current) {
      pushRecentColor(now);
      useApp.setState({ hint: `${codes.join(", ")}: cor ${now.toUpperCase()} (vale para todas as ${codes.join(", ")} da montagem).` });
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
  const mixed = codes.some((c) => colorOf(c) !== color);
  return (
    <div className={`piece-color ${where}`} ref={box}>
      <button
        className={`color-swatch${mixed ? " mixed" : ""}`}
        style={{ background: color }}
        aria-expanded={open}
        title="Cor desta peça criada (roda de cores, R, G, B, conta-gotas e cores recentes)"
        onClick={() => (open ? close() : ((start.current = color), setOpen(true)))}
      />
      <span className="piece-color-label">{where === "panel" && codes.length > 1 ? `Cor (${codes.join(", ")})` : "Cor"}</span>
      {open && <ColorPanel codes={codes} onClose={() => setOpen(false)} />}
    </div>
  );
}
