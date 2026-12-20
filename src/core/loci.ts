// Caminhos do "mover só o nó": pontos nos círculos e esferas, circunferências do Tab (E2g), trechos azul/vermelho
// (locusStatus) e paradas na horizontal/vertical (alignStops). (Saiu de edit.ts na 2.0.0-beta.24, R6.)
import type { Catalog } from "./catalog";
import { type Vec3, add, samePos, dot, cross, scale, sub, norm } from "./model";
import type { NodeLocus, NodeMove, NodeMoveSet } from "./nodeMove";


/* ---------- caminho da esfera: trechos possíveis (azul) e bloqueados (vermelho) ---------- */
/** ponto do círculo do caminho no ângulo t */

export function locusCirclePoint(loc: Extract<NodeLocus, { kind: "circle"; }>, t: number): Vec3 {
  return add(loc.p, add(scale(loc.e1, loc.h * Math.cos(t)), scale(loc.e2, loc.h * Math.sin(t))));
}
export type LocusCircle = Extract<NodeLocus, { kind: "circle"; }>;
/**
 * Circunferências de referência na esfera de uma mola (o Tab passa por elas; a esfera desliza só nelas):
 * a da mesma altura (a mola mantém a inclinação), a vertical no mesmo rumo (mantém a direção em planta), a horizontal
 * (mola deitada) e as verticais nos planos X–Z e Y–Z. As repetidas ficam de fora.
 */

export function sphereRings(loc: Extract<NodeLocus, { kind: "sphere"; }>, start: Vec3): { label: string; ring: LocusCircle; }[] {
  const { c, r } = loc;
  const out: { label: string; ring: LocusCircle; }[] = [];
  const addRing = (label: string, p: Vec3, h: number, e1: Vec3, e2: Vec3) => {
    if (h < 1e-3) return;
    const nrm = cross(e1, e2);
    const same = out.some((o) => samePos(o.ring.p, p, 1e-4) && Math.abs(o.ring.h - h) < 1e-4 && Math.abs(Math.abs(dot(cross(o.ring.e1, o.ring.e2), nrm)) - 1) < 1e-4);
    if (!same) out.push({ label, ring: { kind: "circle", p, h, e1, e2 } });
  };
  const d = sub(start, c);
  addRing("Circunferência na mesma altura (a mola mantém a inclinação)", [c[0], start[1], c[2]], Math.sqrt(Math.max(0, r * r - d[1] * d[1])), [1, 0, 0], [0, 0, 1]);
  const hz = Math.hypot(d[0], d[2]);
  if (hz > 1e-6) addRing("Circunferência vertical no mesmo rumo (a mola mantém a direção em planta)", c, r, [d[0] / hz, 0, d[2] / hz], [0, 1, 0]);
  addRing("Circunferência horizontal (mola deitada)", c, r, [1, 0, 0], [0, 0, 1]);
  addRing("Circunferência vertical no plano X–Z", c, r, [1, 0, 0], [0, 1, 0]);
  addRing("Circunferência vertical no plano Y–Z", c, r, [0, 0, 1], [0, 1, 0]);
  return out;
}
/** Ponto da circunferência mais perto de `q`. */

export function nearestOnRing(ring: LocusCircle, q: Vec3): Vec3 {
  const w = sub(q, ring.p);
  return locusCirclePoint(ring, Math.atan2(dot(w, ring.e2), dot(w, ring.e1)));
}
/** ponto da esfera do caminho: θ a partir de cima (0 = em cima, π = embaixo), φ em volta (no plano da chapa) */

export function locusSpherePoint(loc: Extract<NodeLocus, { kind: "sphere"; }>, theta: number, phi: number): Vec3 {
  const s = Math.sin(theta);
  return add(loc.c, scale([s * Math.cos(phi), Math.cos(theta), s * Math.sin(phi)], loc.r));
}
export interface LocusArc { t0: number; t1: number; ok: boolean; }
export interface LocusLimit { pos: Vec3; t: number; }
/**
 * Percorre um parâmetro t em [a, b] (fechado em volta, se `closed`) e acha os trechos em que a esfera pode ficar.
 * Os limites (trocas azul ↔ vermelho) são refinados por bisseção e ficam do lado possível.
 */

export function scanPath(okAt: (t: number) => boolean, at: (t: number) => Vec3, a: number, b: number, n: number, closed: boolean): { arcs: LocusArc[]; limits: LocusLimit[]; } {
  const ts = Array.from({ length: n + 1 }, (_, k) => a + ((b - a) * k) / n);
  const ok = ts.map((t, k) => (closed && k === n ? undefined : okAt(t)));
  if (closed) ok[n] = ok[0];
  const cuts: { t: number; okT: number; before: boolean; }[] = [];
  for (let k = 0; k < n; k++) {
    if (ok[k] === ok[k + 1]) continue;
    let [lo, hi] = [ts[k], ts[k + 1]];
    const before = ok[k]!;
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2;
      if (okAt(mid) === before) lo = mid;
      else hi = mid;
    }
    cuts.push({ t: (lo + hi) / 2, okT: before ? lo : hi, before });
  }
  const limits = cuts.map((c) => ({ pos: at(c.okT), t: c.okT }));
  if (!cuts.length) return { arcs: [{ t0: a, t1: b, ok: !!ok[0] }], limits };
  const arcs: LocusArc[] = [];
  if (closed) {
    for (let i = 0; i < cuts.length; i++) {
      const c = cuts[i];
      const nx = cuts[(i + 1) % cuts.length];
      arcs.push({ t0: c.t, t1: nx.t > c.t ? nx.t : nx.t + (b - a), ok: !c.before });
    }
  } else {
    let t0 = a;
    for (const c of cuts) (arcs.push({ t0, t1: c.t, ok: c.before }), (t0 = c.t));
    arcs.push({ t0, t1: b, ok: !cuts[cuts.length - 1].before });
  }
  return { arcs, limits };
}
export interface LocusStatus {
  /** círculo: trechos azuis e vermelhos (ângulo t) */
  arcs?: LocusArc[];
  /** esfera: se cada vértice da grade (θ em linhas, φ em colunas) é possível */
  grid?: { rows: number; cols: number; ok: boolean[]; };
  /** pontos: quais são possíveis */
  pointsOk?: boolean[];
  /** caminho do conjunto: quais amostras são possíveis */
  pathOk?: boolean[];
  /** posições-limite (do lado possível), para o Tab */
  limits: Vec3[];
}
/** Onde, no caminho, a esfera pode ficar (regras: ângulos, cruzamentos, chapa...). */

export function locusStatus(set: NodeMoveSet, opts: { circleSteps?: number; rows?: number; cols?: number; } = {}): LocusStatus {
  const loc = set.locus;
  const ev = set.evalAt;
  if (!loc || !ev || set.locked) return { limits: [] };
  const okAt = (p: Vec3) => !!ev(p)?.check.ok;
  if (loc.kind === "points") {
    const ok = loc.pts.map(okAt);
    return { pointsOk: ok, limits: loc.pts.filter((_, i) => ok[i]) };
  }
  if (loc.kind === "path") {
    const ok = loc.pts.map(okAt);
    const n = ok.length;
    const limits: Vec3[] = [];
    for (let i = 0; i < n - (loc.closed ? 0 : 1); i++) {
      const j = (i + 1) % n;
      if (ok[i] !== ok[j]) limits.push(ok[i] ? loc.pts[i] : loc.pts[j]);
    }
    return { pathOk: ok, limits };
  }
  if (loc.kind === "circle") {
    const at = (t: number) => locusCirclePoint(loc, t);
    const { arcs, limits } = scanPath((t) => okAt(at(t)), at, 0, 2 * Math.PI, opts.circleSteps ?? 144, true);
    return { arcs, limits: limits.map((l) => l.pos) };
  }
  const rows = opts.rows ?? 16;
  const cols = opts.cols ?? 32;
  const ok: boolean[] = [];
  for (let i = 0; i <= rows; i++) {
    const theta = (i * Math.PI) / rows;
    for (let j = 0; j <= cols; j++) ok.push(okAt(locusSpherePoint(loc, theta, (j * 2 * Math.PI) / cols)));
  }
  return { grid: { rows, cols, ok }, limits: [] };
}
/** Esfera: limites ao longo do meridiano (de cima para baixo) que passa por `toward`. */

export function sphereMeridianLimits(set: NodeMoveSet, toward: Vec3, steps = 90): Vec3[] {
  const loc = set.locus;
  if (loc?.kind !== "sphere" || !set.evalAt) return [];
  const d = sub(toward, loc.c);
  const phi = Math.hypot(d[0], d[2]) < 1e-6 ? 0 : Math.atan2(d[2], d[0]);
  const at = (t: number) => locusSpherePoint(loc, t, phi);
  return scanPath((t) => !!set.evalAt!(at(t))?.check.ok, at, 0, Math.PI, steps, false).limits.map((l) => l.pos);
}
/* ---------- paradas do Tab: peças na horizontal ou na vertical ---------- */


export interface AlignStop {
  t: number;
  label: string;
}
/**
 * Ao longo de um caminho t ∈ [t0, t1] (configuração por `at`), os pontos em que alguma das peças acompanhadas fica
 * na horizontal (componente vertical troca de sinal) ou na vertical (|componente vertical| chega a 1).
 */


export function alignStops(cat: Catalog, at: (t: number) => NodeMove | null, t0: number, t1: number, n: number, tracked: string[], closed = false): AlignStop[] {
  if (!tracked.length) return [];
  const ts = Array.from({ length: n + 1 }, (_, k) => t0 + ((t1 - t0) * k) / n);
  const dirAt = (mv: NodeMove | null, id: string): Vec3 | null => {
    const m = mv?.model.members[id];
    if (!m) return null;
    return norm(sub(mv!.model.nodes[m.b].pos, mv!.model.nodes[m.a].pos));
  };
  const out: AlignStop[] = [];
  const samples = ts.map(at);
  for (const id of tracked) {
    const code = samples[0]?.model.members[id]?.code ?? "";
    const label = (what: string) => `${cat.pieces[code]?.type === "bar" ? code : code} ${what}`;
    const ys = samples.map((s) => dirAt(s, id)?.[1] ?? NaN);
    // peça que não muda de inclinação no caminho (ex.: viga que gira em torno do próprio eixo): não é parada
    const fin = ys.filter(Number.isFinite);
    if (!fin.length || Math.max(...fin) - Math.min(...fin) < 1e-4) continue;
    for (let k = 0; k < n; k++) {
      const [a, b] = [ys[k], ys[k + 1]];
      if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
      // horizontal: a componente vertical troca de sinal
      if ((a > 1e-6 && b < -1e-6) || (a < -1e-6 && b > 1e-6)) {
        let [lo, hi] = [ts[k], ts[k + 1]];
        for (let i = 0; i < 24; i++) {
          const mid = (lo + hi) / 2;
          const ym = dirAt(at(mid), id)?.[1] ?? 0;
          if (Math.sign(ym) === Math.sign(a)) lo = mid;
          else hi = mid;
        }
        out.push({ t: (lo + hi) / 2, label: label("na horizontal") });
      } else if (Math.abs(a) < 1e-6 && Math.abs(ys[k - 1] ?? a) > 1e-6) out.push({ t: ts[k], label: label("na horizontal") });
    }
    for (let k = closed ? 0 : 1; k < n; k++) {
      // vertical: máximo de |y| perto de 1 (no caminho fechado, a volta emenda no começo)
      const km = k === 0 ? n - 1 : k - 1;
      const [a, b, c] = [Math.abs(ys[km]), Math.abs(ys[k]), Math.abs(ys[k + 1])];
      if (!(b >= a && b >= c && b > 0.98)) continue;
      let [lo, hi] = [k === 0 ? ts[0] - (ts[1] - ts[0]) : ts[k - 1], ts[k + 1]];
      for (let i = 0; i < 40; i++) {
        const m1 = lo + (hi - lo) / 3;
        const m2 = hi - (hi - lo) / 3;
        const f1 = Math.abs(dirAt(at(m1), id)?.[1] ?? 0);
        const f2 = Math.abs(dirAt(at(m2), id)?.[1] ?? 0);
        if (f1 < f2) lo = m1;
        else hi = m2;
      }
      let t = (lo + hi) / 2;
      if (closed && t < t0) t += t1 - t0;
      if (Math.abs(dirAt(at(t), id)?.[1] ?? 0) > 1 - 1e-5) out.push({ t, label: label("na vertical") });
    }
  }
  // tira repetidos (duas peças alinhadas no mesmo ponto)
  out.sort((a, b) => a.t - b.t);
  return out.filter((s, i) => i === 0 || Math.abs(s.t - out[i - 1].t) > (t1 - t0) * 1e-4 || s.label !== out[i - 1].label);
}
