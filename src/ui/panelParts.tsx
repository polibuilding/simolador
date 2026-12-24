// Peças pequenas do painel lateral: linhas, seções, coordenadas (G8), distâncias, movimento da peça (E2d, E2i) e cor
// das peças criadas (S5). (Saiu de PropertiesPanel.tsx na 2.0.0-beta.24, R6.)
import { useEffect, useMemo, useState } from "react";
import { catalog } from "../core/catalog";
import { pieceMobility, type MoveRef } from "../core/globalMove";
import { DISP_AXIS, len, sub, toDisp, type Vec3 } from "../core/model";
import { PieceColor } from "./ColorPicker";
import { flatOn, useApp, useModel } from "./store";



export const M = catalog.settings.modulo_mm;

export const STATUS_TEXT: Record<string, string> = {
  desenho: "pranchas do Desafio 2022",
  calculado: "calculada pela regra",
  estimado: "estimativa",
  medido: "medida no kit",
  confirmado: "confirmada pela equipe",
  "a medir": "ainda a medir (formato provisório)",
};

export const fmt = (n: number, d = 1) => n.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });

// na tela, Z é a altura: (X, Y, Z) = (x, z, y) do modelo
export const posText = (p: Vec3) => `(${toDisp(p).map((v) => fmt(v, Number.isInteger(v) ? 0 : 2)).join("; ")})`;

export const SIDE_NAME = (d: Vec3) =>
  d[1] > 0.5 ? "de cima" : d[1] < -0.5 ? "de baixo" : d[0] > 0.5 ? "+X" : d[0] < -0.5 ? "−X" : d[2] > 0.5 ? "+Y" : "−Y";

export const AXIS_NAME = (d: Vec3) => (Math.abs(d[0]) > 0.99 ? "X" : Math.abs(d[1]) > 0.99 ? "vertical (Z)" : Math.abs(d[2]) > 0.99 ? "Y" : "inclinado");


export function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="row">
      <dt>{k}</dt>
      <dd>{v}</dd>
    </div>
  );
}


/** Ações da peça selecionada. Mover: arrastar a peça leva a estrutura; duplo clique move só a peça. */
export function Actions({ removeLabel, rotate = true }: { removeLabel: string; rotate?: boolean }) {
  const { rotate: doRotate, removeSelected } = useApp.getState();
  return (
    <div className="actions">
      {rotate && <button onClick={doRotate} title="R">Girar</button>}
      <button className="danger" onClick={removeSelected} title="Delete">{removeLabel}</button>
    </div>
  );
}


/** Bloco do painel com título pequeno. */
export function Section({ title, children, className = "" }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`psec ${className}`}>
      <h3>{title}</h3>
      {children}
    </section>
  );
}


/** Como mover a peça (no lugar dos antigos botões). */
/** "B6 ×3 · D6x6 ×1" */
export const countText = (codes: string[]) => {
  const c = new Map<string, number>();
  for (const k of codes) c.set(k, (c.get(k) ?? 0) + 1);
  return [...c].sort().map(([k, n]) => (n > 1 ? `${k} ×${n}` : k)).join(" · ") || "—";
};


/** Direção de uma barra, em palavras. */
export function directionText(a: Vec3, b: Vec3): string {
  const v = sub(b, a);
  const L = len(v) || 1;
  const elev = (Math.asin(Math.min(1, Math.abs(v[1]) / L)) * 180) / Math.PI;
  if (elev > 89.5) return "vertical (Z)";
  const az = ((Math.atan2(v[2], v[0]) * 180) / Math.PI + 360) % 180; // em planta, a partir de X
  const plan = az < 0.5 || az > 179.5 ? "em X" : Math.abs(az - 90) < 0.5 ? "em Y" : `${fmt(az, 0)}° em planta (a partir de X)`;
  return elev < 0.5 ? `horizontal, ${plan}` : `inclinada: ${fmt(elev, 0)}° com a horizontal, ${plan}`;
}


/** Texto do campo → módulos. Aceita "5,196" (módulos) ou "77,3 mm". */
export function parseCoord(t: string): number | null {
  const raw = t.trim().toLowerCase().replace(",", ".");
  const mm = raw.endsWith("mm");
  const body = raw.replace(/mm$/, "").trim();
  const v = Number(body);
  if (!body || !Number.isFinite(v)) return null;
  return mm ? v / M : v;
}

export const scaleV = (v: Vec3, k: number): Vec3 => [v[0] * k, v[1] * k, v[2] * k];

export const fieldText = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 4, useGrouping: false });


/**
 * Posição por coordenadas.
 * Na tela, Z é a altura (índices do modelo: 0 = X, 2 = Y, 1 = Z).
 * GC: X e Y levam junto a estrutura ligada (como Mover estrutura).
 * Esfera: X, Y e Z movem só o nó; as barras acompanham, e ele vai para o ponto possível mais perto.
 */
export function CoordEditor({ id, pos, support }: { id: string; pos: Vec3; support: boolean }) {
  // modo 2D: sem a profundidade (Y)
  const flat = useApp(flatOn);
  const axes = (support ? ([0, 2] as const) : ([0, 2, 1] as const)).filter((k) => !flat || k !== 2);
  const [vals, setVals] = useState<string[]>(pos.map(fieldText));
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    setVals(pos.map(fieldText));
    setErr(null);
  }, [id, pos[0], pos[1], pos[2]]);
  const apply = () => {
    const v = vals.map(parseCoord);
    if (axes.some((k) => v[k] === null)) return setErr("Use números em módulos (ex.: 5,196) ou em mm (ex.: 77,3 mm).");
    const target: Vec3 = [v[0] ?? pos[0], support ? pos[1] : (v[1] ?? pos[1]), v[2] ?? pos[2]];
    setNote(null);
    if (support) return setErr(useApp.getState().moveNodeTo(id, target));
    const r = useApp.getState().moveNodeExact(id, target);
    setErr(r.error ?? null);
    setNote(r.note ?? null);
  };
  const reset = () => (setVals(pos.map(fieldText)), setErr(null), setNote(null));
  const field = (k: 0 | 1 | 2) => (
    <label className="coord" key={k}>
      <span>{DISP_AXIS[k]}</span>
      <input
        value={vals[k]}
        inputMode="decimal"
        onChange={(e) => setVals((o) => o.map((x, i) => (i === k ? e.target.value : x)))}
        onKeyDown={(e) => {
          if (e.key === "Enter") apply();
          if (e.key === "Escape") (reset(), (e.target as HTMLInputElement).blur());
        }}
        aria-label={`Coordenada ${DISP_AXIS[k]} em módulos`}
      />
    </label>
  );
  return (
    <div className="coords">
      <div className={`coords-row${support ? "" : " four"}`}>
        {axes.map(field)}
        <button onClick={apply}>Aplicar</button>
      </div>
      <p className="coords-help">
        Em módulos (1 M = {fmt(M, 2)} mm) ou em mm (77,3 mm).
      </p>
      {note && <p className="coords-help"><strong>{note}</strong></p>}
      {err && <p className="coords-err" role="alert">{err}</p>}
    </div>
  );
}


/** Distâncias desta GC às outras, marcando as que batem com o vão de uma barra. */
export function Distances({ id }: { id: string }) {
  const model = useModel();
  const n = model.nodes[id];
  const tol = catalog.settings.tolerancia_encaixe_mm / M;
  const bars = Object.values(catalog.pieces).filter((p) => p.type === "bar" && p.spanM).map((p) => ({ code: p.code, span: p.spanM![0] }));
  const others = Object.values(model.nodes)
    .filter((o) => o.kind === "support" && o.id !== id)
    .map((o) => {
      const d = len(sub(o.pos, n.pos));
      return { o, d, bar: bars.find((b) => Math.abs(b.span - d) <= tol)?.code };
    })
    .sort((a, b) => a.d - b.d)
    .slice(0, 5);
  if (!others.length) return null;
  return (
    <table className="bom dist">
      <thead>
        <tr>
          <th>Até a GC</th>
          <th>Distância</th>
          <th>Barra</th>
        </tr>
      </thead>
      <tbody>
        {others.map(({ o, d, bar }) => (
          <tr key={o.id} className={bar ? "match" : ""}>
            <td>{posText(o.pos)}</td>
            <td>{fmt(d, 2)} M · {fmt(d * M, 1)} mm</td>
            <td>{bar ?? "—"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}


/** Cor das peças criadas da seleção (2.x, S5): a mesma mini-paleta da paleta, para todas de uma vez. */
export function UserColor({ codes }: { codes: string[] }) {
  const mine = [...new Set(codes)].filter((c) => catalog.pieces[c]?.origin === "user");
  return mine.length ? <PieceColor codes={mine} where="panel" /> : null;
}



/** "travada", "1 grau de liberdade (caminho)" ou "livre, N graus" para a peça selecionada. */
export function MobilityRow({ refx }: { refx: MoveRef }) {
  const model = useModel();
  const m = useMemo(() => {
    try {
      return pieceMobility(catalog, model, refx);
    } catch {
      return null;
    }
  }, [model, refx.kind, refx.id]);
  if (!m) return null;
  // E2i: as diagonais (só tração) podem segurar tudo, ou só um lado
  const text = m.free
    ? "solta (sem GC): arraste para mover"
    : m.hand === 0
      ? "travada pelas ligações"
      : m.tie === "nenhum"
        ? "travada pelas diagonais (só tração)"
        : `${m.hand === 1 ? "1 grau de liberdade: anda num caminho" : `livre: ${m.hand} graus de liberdade`}${m.tie === "um" ? " · as diagonais seguram um lado" : ""}`;
  return <Row k="Movimento (duplo clique)" v={text} />;
}
