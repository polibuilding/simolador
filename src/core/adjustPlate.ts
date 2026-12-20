// Placa ajustável da 2.x (plano §11.1, X3, X7): clicando as esferas do contorno, nasce uma placa plana de N lados.
// A peça criada guarda o contorno (em módulos, no plano dela). Outra placa com o mesmo formato (mesmos lados e
// ângulos, em qualquer posição, girada ou espelhada) usa a mesma peça; formato novo ganha código novo: P5, P5-2…
import { type Catalog, type PieceDef } from "./catalog";
import { isRectangle, polyTo2D } from "./geom";
import { remaining, type InventoryConfig } from "./inventory";
import { add, addPlate, dot, len, norm, scale, sub, type Model, type Vec3 } from "./model";
import { validatePolyPlate, type Check } from "./rules";
import { KIT_X_COLOR, plateCode, rectSides } from "./userPieces";
import { ADJ_PLATE, ensureAdjustable } from "./adjustable";

/** massa por área das placas do kit (P6x6: 19,6 g em 36 M²; P6x12: 41,2 g em 72 M²; pesagens de 13/11/2026) */
const G_PER_M2 = 0.56;

type P2 = [number, number];

/** Lados e ângulos de um contorno 2D, a partir de um canto. */
function sidesAngles(P: P2[]): { s: number[]; a: number[] } {
  const n = P.length;
  const s: number[] = [];
  const a: number[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = P[(i + n - 1) % n];
    const p1 = P[i];
    const p2 = P[(i + 1) % n];
    s.push(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]));
    const u = [p0[0] - p1[0], p0[1] - p1[1]];
    const v = [p2[0] - p1[0], p2[1] - p1[1]];
    a.push(Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(u[0], u[1]) * Math.hypot(v[0], v[1]) || 1)))));
  }
  return { s, a };
}

/** Os dois contornos são o mesmo formato (girado, espelhado ou começando em outro canto)? `tol` em módulos. */
export function sameShape(A: P2[], B: P2[], tol = 0.01): boolean {
  if (A.length !== B.length) return false;
  const a = sidesAngles(A);
  const n = A.length;
  for (const rev of [false, true]) {
    const Bo = rev ? [...B].reverse() : B;
    const b = sidesAngles(Bo);
    for (let k = 0; k < n; k++) {
      let ok = true;
      for (let i = 0; i < n && ok; i++) {
        ok = Math.abs(a.s[i] - b.s[(i + k) % n]) <= tol && Math.abs(a.a[i] - b.a[(i + k) % n]) <= tol / 6;
      }
      if (ok) return true;
    }
  }
  return false;
}

/** Área de um contorno 2D (módulos²). */
export function outlineArea(P: P2[]): number {
  let s = 0;
  for (let i = 0; i < P.length; i++) s += P[i][0] * P[(i + 1) % P.length][1] - P[(i + 1) % P.length][0] * P[i][1];
  return Math.abs(s) / 2;
}

/** A peça para o contorno `ps` (cantos em ordem): a mesma de outra placa criada com esse formato, ou uma nova. */
export function polyPlatePiece(cat: Catalog, ps: Vec3[]): PieceDef {
  const outline = polyTo2D(ps).pts.map(([x, y]) => [Math.round(x * 1e4) / 1e4, Math.round(y * 1e4) / 1e4] as P2);
  const same = Object.values(cat.pieces).find((p) => p.origin === "user" && p.type === "plate" && p.outline && sameShape(p.outline, outline));
  if (same) return same;
  const n = ps.length;
  const rect = rectSides(outline);
  const fmt = (v: number) => String(Math.round(v * 100) / 100).replace(".", ",");
  return {
    code: plateCode(cat, outline),
    name: rect ? `Placa ajustável ${fmt(rect[0])} × ${fmt(rect[1])}` : `Placa ajustável de ${n} lados`,
    type: "plate",
    spanM: null,
    geometry: {},
    status: null,
    notes: "fabricar",
    origin: "user",
    parent: ADJ_PLATE,
    color: KIT_X_COLOR,
    outline,
    weightG: Math.round(outlineArea(outline) * G_PER_M2 * 100) / 100,
  };
}

/**
 * Placa do kit com esse contorno (retângulo com os lados de uma P6x6 ou P6x12) e com estoque: a mesma ideia da RC a
 * 90° virar a RC90 do kit. Sem estoque, a placa vira peça criada (fabricar).
 */
export function kitPlateFor(cat: Catalog, inv: InventoryConfig | undefined, model: Model, ps: Vec3[]): PieceDef | null {
  if (ps.length !== 4 || !isRectangle(ps, 1e-2)) return null;
  const sides = [Math.hypot(...sub3(ps[1], ps[0])), Math.hypot(...sub3(ps[2], ps[1]))].sort((a, b) => a - b);
  for (const p of Object.values(cat.pieces)) {
    if (p.type !== "plate" || p.origin === "user" || !p.spanM || p.spanM.length < 2) continue;
    const sp = [...p.spanM].sort((a, b) => a - b);
    if (Math.abs(sp[0] - sides[0]) > 1e-3 || Math.abs(sp[1] - sides[1]) > 1e-3) continue;
    if (inv && !inv.unlimited && remaining(cat, inv, model, p.code) <= 0) continue;
    return p;
  }
  return null;
}
const sub3 = (a: Vec3, b: Vec3): [number, number, number] => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** Põe a placa ajustável nas esferas `ids` (em ordem ao redor). A peça entra no catálogo da sessão. */
export function addPolyPlate(cat: Catalog, model: Model, ids: string[], inv?: InventoryConfig): { model?: Model; piece?: PieceDef; check: Check } {
  const check = validatePolyPlate(cat, model, ids);
  if (!check.ok) return { check };
  const kit = kitPlateFor(cat, inv, model, ids.map((id) => model.nodes[id].pos));
  if (kit) return { model: addPlate(model, kit.code, ids).model, piece: kit, check };
  const piece = polyPlatePiece(cat, ids.map((id) => model.nodes[id].pos));
  ensureAdjustable(cat, piece);
  return { model: addPlate(model, piece.code, ids).model, piece, check };
}

/**
 * Vãos onde cabe uma placa ajustável (2.x, 2.0.0-beta.8): os contornos fechados de molas, planos e convexos, que ainda
 * não têm placa. Para cada mola, nos dois sentidos, e para cada plano que ela forma com uma vizinha, contorna o vão
 * sempre virando o mais à esquerda possível nesse plano (o menor vão desse lado). Cada contorno vale só se a placa
 * passa em todas as regras (validatePolyPlate). `max` limita o número de lados.
 */
export function plateFaces(cat: Catalog, model: Model, max = 12): string[][] {
  const isBar = (code: string) => cat.pieces[code]?.type === "bar";
  const nb = new Map<string, string[]>();
  for (const m of Object.values(model.members)) {
    if (!isBar(m.code)) continue;
    (nb.get(m.a) ?? nb.set(m.a, []).get(m.a)!).push(m.b);
    (nb.get(m.b) ?? nb.set(m.b, []).get(m.b)!).push(m.a);
  }
  const P = (id: string) => model.nodes[id].pos;
  const sub3 = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot3 = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross3 = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a: Vec3): Vec3 => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
  /** quanto vira à esquerda (em volta de n) de `din` para `dout`: −π..π */
  const turn = (din: Vec3, dout: Vec3, n: Vec3) => Math.atan2(dot3(cross3(din, dout), n), dot3(din, dout));
  /** a vizinha de `cur` (vindo de `prev`) no plano de normal n que vira mais à esquerda */
  const nextLeft = (prev: string, cur: string, n: Vec3, at: Vec3) => {
    const din = unit(sub3(P(cur), P(prev)));
    let best: { id: string; t: number } | null = null;
    for (const x of nb.get(cur) ?? []) {
      if (x === prev) continue;
      const d = unit(sub3(P(x), P(cur)));
      if (Math.abs(dot3(sub3(P(x), at), n)) > 0.02) continue; // fora do plano
      const t = turn(din, d, n);
      if (Math.abs(Math.abs(t) - Math.PI) < 1e-6) continue;
      if (!best || t > best.t) best = { id: x, t };
    }
    return best;
  };
  const seen = new Set<string>();
  const out: string[][] = [];
  for (const [u, list] of nb) {
    for (const v of list) {
      for (const w of nb.get(v) ?? []) {
        if (w === u) continue;
        const n = unit(cross3(sub3(P(v), P(u)), sub3(P(w), P(v))));
        if (Math.hypot(...n) < 0.5) continue; // alinhadas
        const first = nextLeft(u, v, n, P(u));
        if (!first || first.id !== w || first.t <= 0) continue; // só a volta mais à esquerda, e virando à esquerda
        const path = [u, v, w];
        let ok = false;
        while (path.length <= max) {
          const nx = nextLeft(path[path.length - 2], path[path.length - 1], n, P(u));
          if (!nx || nx.t <= 0) break; // vão aberto ou côncavo
          if (nx.id === u) {
            ok = true;
            break;
          }
          if (path.includes(nx.id)) break;
          path.push(nx.id);
        }
        if (!ok || path.length < 3) continue;
        const key = [...path].sort().join("|");
        if (seen.has(key)) continue;
        seen.add(key);
        if (validatePolyPlate(cat, model, path).ok) out.push(path);
      }
    }
  }
  return out;
}

/**
 * Onde uma placa de contorno `outline` (módulos, 2D) cabe: conjuntos de esferas (ou GCs) que formam exatamente esse
 * polígono, girado ou espelhado, em qualquer plano, com ou sem molas em volta (2.0.0-beta.19, P6). Devolve os nós de
 * cada lugar, na ordem do contorno, sem repetir o mesmo conjunto de esferas.
 *
 * Sem testar todas as combinações: as esferas vão para uma grade espacial; para cada par na distância do 1º lado,
 * procura perto da 2ª a esfera do 3º canto (as duas distâncias certas); os três cantos fixam o plano e o resto do
 * polígono, e cada canto que falta é só uma consulta à grade. O custo cresce com os pares no comprimento do 1º lado,
 * não com o número de lados nem com o tamanho da placa.
 */
export function congruentPlacements(cat: Catalog, model: Model, outline: P2[]): string[][] {
  const n = outline.length;
  if (n < 3) return [];
  const tol = cat.settings.tolerancia_encaixe_mm / cat.settings.modulo_mm;
  const nodes = Object.values(model.nodes).filter((x) => x.kind === "sphere" || x.kind === "support");
  const d2 = (a: P2, b: P2) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const s01 = d2(outline[0], outline[1]);
  const s12 = d2(outline[1], outline[2]);
  const s02 = d2(outline[0], outline[2]);
  const cell = Math.max(s01, s12, 1);
  const key = (p: Vec3) => `${Math.floor(p[0] / cell)},${Math.floor(p[1] / cell)},${Math.floor(p[2] / cell)}`;
  const grid = new Map<string, typeof nodes>();
  for (const x of nodes) (grid.get(key(x.pos)) ?? grid.set(key(x.pos), []).get(key(x.pos))!).push(x);
  /** esferas a até `r` (≤ uma célula) de `p` */
  const near = (p: Vec3) => {
    const [cx, cy, cz] = [0, 1, 2].map((k) => Math.floor(p[k] / cell));
    const out: typeof nodes = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) out.push(...(grid.get(`${cx + i},${cy + j},${cz + k}`) ?? []));
    return out;
  };
  const dist = (a: Vec3, b: Vec3) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const at = (p: Vec3) => near(p).find((x) => dist(x.pos, p) <= tol);
  // o contorno no referencial do 1º lado: cada canto como (ao longo do lado, de lado)
  const f1: P2 = [(outline[1][0] - outline[0][0]) / s01, (outline[1][1] - outline[0][1]) / s01];
  const local = outline.map((v): P2 => {
    const q: P2 = [v[0] - outline[0][0], v[1] - outline[0][1]];
    return [q[0] * f1[0] + q[1] * f1[1], -q[0] * f1[1] + q[1] * f1[0]];
  });
  if (Math.abs(local[2][1]) < 1e-9) return []; // três primeiros cantos numa reta: não acontece numa placa convexa
  const sign = Math.sign(local[2][1]);
  const seen = new Set<string>();
  const found: string[][] = [];
  for (const A of nodes) {
    for (const B of near(A.pos)) {
      if (B === A || Math.abs(dist(A.pos, B.pos) - s01) > tol) continue;
      for (const C of near(B.pos)) {
        if (C === A || C === B || Math.abs(dist(B.pos, C.pos) - s12) > tol || Math.abs(dist(A.pos, C.pos) - s02) > tol) continue;
        const e1 = norm(sub(B.pos, A.pos));
        const ac = sub(C.pos, A.pos);
        const perp = sub(ac, scale(e1, dot(ac, e1)));
        if (len(perp) < 1e-6) continue;
        const e2 = scale(norm(perp), sign); // o 3º canto do lado certo (assim também vale espelhada)
        const ids: string[] = [A.id, B.id, C.id];
        for (let m = 3; m < n && ids.length === m; m++) {
          const p = add(A.pos, add(scale(e1, local[m][0]), scale(e2, local[m][1])));
          const hit = at(p);
          if (hit && !ids.includes(hit.id)) ids.push(hit.id);
        }
        if (ids.length !== n) continue;
        const k = [...ids].sort().join("|");
        if (seen.has(k)) continue;
        seen.add(k);
        found.push(ids);
      }
    }
  }
  return found;
}
