// Mover só o nó (E2b) e ligar duas esferas (E2c, E17): onde a esfera pode ir com as peças presas a ela.
// (Saiu de edit.ts na 2.0.0-beta.24, R6.)
import { frameRadAt } from "./boards";
import type { Catalog } from "./catalog";
import { isFlat } from "./flat";
import type { InventoryConfig } from "./inventory";
import { type Vec3, type Model, type Connector, sub, scale, RC90_BASE_ENGASTA, len, add, norm, membersAt, dot, transformNodes, toDisp, samePos, rotDir, memberAlong, isRigidConn, directionFrom, cross, boardsOf, type Member, AXES, addMember } from "./model";
import { ropeSpec, ropeEndAt, ropeMinMm } from "./rope";
import { validateMember, validateMovedModel, type Check } from "./rules";
import { segmentHitsPlate } from "./rulesGeom";
import { inclineStep as inclineStepOf } from "./rulesGeom";
import { inclinedDirs } from "./snapping";


// ---------------- Mover só o nó: as barras acompanham, girando em torno das pontas fixas ----------------

export interface NodeMove {
  pos: Vec3;
  model: Model;
  /** nós que se movem (o nó e as partes soltas presas só a ele) */
  ids: Set<string>;
  check: Check;
}
/**
 * Posições possíveis para um nó sem mexer o resto da estrutura.
 * - As partes presas só a esse nó (sem ligação de base) vão junto, sem girar.
 * - Cada barra/diagonal que liga o nó a uma parte fixa mantém o comprimento: gira em torno da ponta fixa.
 *   1 barra → esfera (direções dos eixos e passos de 15°); 2 → círculo (passos de 15°); 3 ou mais → até 2 pontos.
 * - Ligação de base fica na chapa (y = 0).
 * - Rigidez: RC90/CC/CC90 numa barra que giraria travam o ângulo; placa presa a partes fixas trava o nó.
 */

export interface NodeMoveSet {
  options: NodeMove[];
  locked?: string;
  /** avalia o nó numa posição qualquer (null se as barras não deixam) */
  evalAt?: (p: Vec3) => NodeMove | null;
  /** ponto possível mais perto de um alvo */
  nearest?: (p: Vec3) => Vec3 | null;
  /** onde o nó pode ficar (para desenhar): superfície de esfera, círculo ou alguns pontos */
  locus?: NodeLocus;
  /** como `nearest`, com mais um vínculo: o nó a `L` módulos de `c` (para ligar uma mola nova até ele) */
  nearestWith?: (extra: { c: Vec3; L: number; }, target: Vec3) => Vec3 | null;
  /** peças acompanhadas nas paradas do Tab (posições na horizontal e na vertical) */
  tracked?: string[];
  /** caminho: a configuração num ponto qualquer entre amostras (t fracionário) */
  evalParam?: (t: number) => NodeMove | null;
}
export type NodeLocus = { kind: "sphere"; c: Vec3; r: number; } |
{ kind: "circle"; p: Vec3; h: number; e1: Vec3; e2: Vec3; } |
{ kind: "points"; pts: Vec3[]; }
  /** caminho do conjunto (1 grau de liberdade), em amostras da mão */
  |

{ kind: "path"; pts: Vec3[]; closed: boolean; };
/**
 * RC90 na base (entre a GC e o pilar) quando o nó anda: o pilar fica a 90° do lado da GC (`dirs[1]`), ou seja,
 * no plano vertical perpendicular a esse lado; no outro plano ele ainda tomba (L10). Devolve o vínculo de distância
 * equivalente (`con` é o vínculo da própria mola), ou "locked" se a RC90 da base engasta.
 */
export function rc90BaseLock(model: Model, c: Connector, nodeId: string, con: { c: Vec3; L: number; }): { c: Vec3; L: number; } | "locked" | null {
  if (RC90_BASE_ENGASTA) return "locked";
  const side = c.dirs[1];
  if (!side) return null;
  // a ponta fixa da mola (centro de `con`) e o nó ficam no mesmo plano perpendicular ao lado: dot(nó − ponta, lado) = 0
  const q = add(con.c, scale(side, con.L));
  const pos = model.nodes[nodeId].pos;
  return { c: q, L: len(sub(pos, q)) };
}
/**
 * K9: ponto de cabo andando. Ele desliza na linha do pendural (a prumo, se não há pendural), bolinha a bolinha do
 * pendural; os trechos do cabo principal acompanham, sempre esticados (a forma da ponte pênsil é escolhida assim:
 * cada ponto desce ou sobe e o programa reconta as bolinhas).
 */
export function clipMoveOptions(cat: Catalog, model: Model, nodeId: string): NodeMoveSet {
  const node = model.nodes[nodeId];
  const sp = ropeSpec(cat);
  const M = cat.settings.modulo_mm;
  const tap = membersAt(model, nodeId).find((m) => ropeEndAt(model, m, nodeId) === "tap");
  const far = tap ? model.nodes[tap.a === nodeId ? tap.b : tap.a] : null;
  const u: Vec3 = far ? norm(sub(node.pos, far.pos)) : [0, 1, 0];
  const step = sp.pitch / M;
  // de onde a onde: o pendural com o mínimo de bolinhas até 12 módulos acima (sem pendural: da chapa até 12 acima)
  const lo = far ? -(len(sub(node.pos, far.pos)) - ropeMinMm(cat, ["tap", ropeEndAt(model, tap!, far.id)]) / M) : -node.pos[1];
  const kLo = Math.ceil(lo / step - 1e-9);
  const kHi = Math.floor(12 / step);
  if (kLo > kHi) return { options: [], locked: "O pendural já está no mínimo de bolinhas." };
  const at = (k: number) => add(node.pos, scale(u, k * step));
  const pts = Array.from({ length: kHi - kLo + 1 }, (_, i) => at(kLo + i));
  const pass = membersAt(model, nodeId).filter((m) => m.id !== tap?.id).map((m) => m.id);
  const evalAt = (raw: Vec3): NodeMove | null => {
    const s = dot(sub(raw, node.pos), u);
    if (len(sub(raw, at(s / step))) > 1e-3 || s < lo - 1e-6) return null;
    const pos = raw.map((v) => Math.round(v * 1e4) / 1e4 + 0) as Vec3;
    const next = { ...model, nodes: { ...model.nodes, [nodeId]: { ...node, pos } } };
    const errors: string[] = [];
    if (pos[1] < -1e-6) errors.push("O ponto iria para baixo da chapa.");
    errors.push(...validateMovedModel(cat, next, new Set([nodeId])).errors);
    return { pos, model: next, ids: new Set([nodeId]), check: { ok: !errors.length, errors: [...new Set(errors)], warnings: [] } };
  };
  const nearest = (p: Vec3): Vec3 => at(Math.max(kLo, Math.min(kHi, Math.round(dot(sub(p, node.pos), u) / step))));
  const evalParam = (t: number) => evalAt(at(kLo + Math.round(t)));
  return { options: [], evalAt, nearest, evalParam, locus: { kind: "path", pts, closed: false }, tracked: pass };
}
/**
 * Modo 2D (T4): onde o nó pode ficar no plano z = `z`. Cada barra até uma ponta fixa dá uma circunferência no plano:
 * uma só → a circunferência; duas ou mais → os pontos em que se cruzam. A GC só anda na linha da chapa.
 */
export function planeNode(cons: { c: Vec3; L: number; }[], support: boolean, z: number, step: number, tol: number): { pts: Vec3[]; locus?: NodeLocus; nearest: (q: Vec3) => Vec3 | null; } {
  const cs: { x: number; y: number; r2: number }[] = [];
  for (const { c, L } of cons) {
    const k = { x: c[0], y: c[1], r2: L * L - (c[2] - z) ** 2 };
    if (!cs.some((o) => Math.hypot(o.x - k.x, o.y - k.y) < 1e-6 && Math.abs(o.r2 - k.r2) < 1e-6)) cs.push(k);
  }
  const none = { pts: [], nearest: () => null };
  if (!cs.length || cs.some((k) => k.r2 < 1e-9)) return none;
  const onAll = (p: Vec3) => cs.every((k) => Math.abs(Math.hypot(p[0] - k.x, p[1] - k.y) - Math.sqrt(k.r2)) <= tol);
  let pts: Vec3[] = [];
  if (support) {
    const { x, y, r2 } = cs[0];
    const d = Math.sqrt(Math.max(0, r2 - y * y));
    if (r2 >= y * y - 1e-9) pts = d < 1e-6 ? [[x, 0, z]] : [[x - d, 0, z], [x + d, 0, z]];
  } else if (cs.length === 1) {
    const { x, y, r2 } = cs[0];
    const h = Math.sqrt(r2);
    const n = Math.max(1, Math.round((2 * Math.PI) / step));
    return {
      pts: Array.from({ length: n }, (_, k) => [x + h * Math.cos(k * step), y + h * Math.sin(k * step), z] as Vec3),
      locus: { kind: "circle", p: [x, y, z], h, e1: [1, 0, 0], e2: [0, 1, 0] },
      nearest: (q) => {
        const t = Math.atan2(q[1] - y, q[0] - x);
        return [x + h * Math.cos(t), y + h * Math.sin(t), z];
      },
    };
  } else {
    const [a, b] = cs;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.hypot(dx, dy);
    if (d < 1e-9) return none;
    const u = (a.r2 - b.r2 + d * d) / (2 * d);
    const h2 = a.r2 - u * u;
    if (h2 < -1e-6) return none;
    const h = Math.sqrt(Math.max(0, h2));
    const px = a.x + (dx * u) / d;
    const py = a.y + (dy * u) / d;
    pts = h < 1e-6 ? [[px, py, z]] : [[px - (dy * h) / d, py + (dx * h) / d, z], [px + (dy * h) / d, py - (dx * h) / d, z]];
  }
  pts = pts.filter(onAll);
  return { pts, locus: { kind: "points", pts }, nearest: (q) => (pts.length ? pts.reduce((a, b) => (len(sub(a, q)) <= len(sub(b, q)) ? a : b)) : null) };
}
export function nodeMoveOptions(cat: Catalog, model: Model, nodeId: string): NodeMoveSet {
  const node = model.nodes[nodeId];
  if (!node) return { options: [], locked: "Nó não encontrado." };
  if (node.kind === "clip") return clipMoveOptions(cat, model, nodeId);
  const s = cat.settings;
  const fmtP = (p: Vec3) => `(${toDisp(p).map((v) => +v.toFixed(2)).join("; ")})`;

  // componentes do resto da estrutura sem o nó: as sem GC vão junto com ele
  const adj = new Map<string, Set<string>>();
  const link = (a: string, b: string) => {
    if (a === nodeId || b === nodeId) return;
    (adj.get(a) ?? adj.set(a, new Set()).get(a)!).add(b);
    (adj.get(b) ?? adj.set(b, new Set()).get(b)!).add(a);
  };
  // cabos (Kit 3) não seguram a forma: esticam ou encolhem com o nó (o pedaço é recortado)
  const rigid = Object.values(model.members).filter((m) => cat.pieces[m.code]?.type !== "rope");
  for (const m of rigid) link(m.a, m.b);
  for (const p of Object.values(model.plates)) for (let i = 0; i < p.corners.length; i++) link(p.corners[i], p.corners[(i + 1) % p.corners.length]);
  const moving = new Set<string>([nodeId]);
  const seen = new Set<string>([nodeId]);
  for (const start of Object.keys(model.nodes)) {
    if (seen.has(start)) continue;
    const comp: string[] = [];
    const stack = [start];
    seen.add(start);
    while (stack.length) {
      const k = stack.pop()!;
      comp.push(k);
      for (const nb of adj.get(k) ?? []) if (!seen.has(nb)) (seen.add(nb), stack.push(nb));
    }
    // só conta como "pendurada no nó" se encosta nele
    const touches = rigid.some((m) => (m.a === nodeId && comp.includes(m.b)) || (m.b === nodeId && comp.includes(m.a)));
    const grounded = comp.some((k) => model.nodes[k].kind === "support");
    if (touches && !grounded) comp.forEach((k) => moving.add(k));
  }

  // vínculos: peças entre o nó e as partes fixas
  const ties = rigid.filter((m) => (m.a === nodeId && !moving.has(m.b)) || (m.b === nodeId && !moving.has(m.a)));
  if (!ties.length) return { options: [], locked: "Esse nó não está preso a nenhuma parte fixa: use Mover estrutura." };
  for (const p of Object.values(model.plates)) {
    const inside = p.corners.filter((c) => moving.has(c)).length;
    if (inside && inside < 4) return { options: [], locked: `A placa ${p.code} prende esse nó às partes fixas: tire a placa para mover só o nó.` };
  }
  // posições possíveis: cada barra até uma parte fixa deixa o nó numa esfera em volta da ponta fixa
  const cons = ties.map((m) => {
    const c = model.nodes[m.a === nodeId ? m.b : m.a].pos;
    return { c, L: len(sub(node.pos, c)) };
  });
  // rigidez das ligações: CC/CC90 numa barra que giraria travam o nó. A RC90 trava só o ângulo no plano dela (L10):
  // a mola ainda gira no plano perpendicular. Vira mais um vínculo de distância (como no modelo cinemático).
  const tieDir = (m: Member, at: string) => directionFrom(model, m, at);
  const touchesDir = (c: { code: string; dirs: Vec3[]; }, d: Vec3) => isRigidConn(c.code) ? c.dirs.some((x) => samePos(x, d, 1e-3)) : c.dirs.some((x) => Math.abs(Math.abs(dot(x, d)) - 1) < 1e-3);
  const isBarM = (m: Member) => cat.pieces[m.code]?.type === "bar";
  for (const m of ties) {
    const other = m.a === nodeId ? m.b : m.a;
    for (const c of Object.values(model.connectors)) {
      const here = c.node === nodeId && touchesDir(c, tieDir(m, nodeId));
      const there = c.node === other && touchesDir(c, tieDir(m, other));
      if (!here && !there) continue;
      const lockedBy = { options: [], locked: `A ${c.code} em ${fmtP(model.nodes[c.node].pos)} trava esse ângulo: tire a ligação para mover só o nó.` };
      if (!isRigidConn(c.code)) return lockedBy;
      const at = here ? nodeId : other;
      const d = tieDir(m, at);
      const od = c.dirs.find((x) => !samePos(x, d, 1e-3));
      if (!od) continue;
      if (c.base) {
        // RC90 na base: o outro lado do canto é a chapa (direção fixa)
        const lock = rc90BaseLock(model, c, nodeId, cons[ties.indexOf(m)]);
        if (lock === "locked") return lockedBy;
        if (lock) cons.push(lock);
        continue;
      }
      const m2 = memberAlong(model, at, od, isBarM);
      if (!m2) continue;
      const far2 = m2.a === at ? m2.b : m2.a;
      if (here && !moving.has(far2)) continue; // as duas molas giram em torno de pontas fixas: o ângulo não muda
      if (there) {
        // canto na ponta fixa: o nó fica à mesma distância da ponta da outra mola do canto
        cons.push({ c: model.nodes[far2].pos, L: len(sub(node.pos, model.nodes[far2].pos)) });
      } else {
        // canto no nó, com a outra mola indo junto (sem girar): a mola que gira continua no mesmo ângulo com ela
        const c1 = model.nodes[other].pos;
        const L1 = len(sub(node.pos, c1));
        const q = add(c1, scale(directionFrom(model, m2, at), L1));
        cons.push({ c: q, L: len(sub(node.pos, q)) });
      }
    }
  }
  // vínculos repetidos (a mesma esfera em volta do mesmo ponto) não contam duas vezes
  for (let i = cons.length - 1; i > 0; i--) {
    if (cons.slice(0, i).some((k) => samePos(k.c, cons[i].c, 1e-6) && Math.abs(k.L - cons[i].L) < 1e-6)) cons.splice(i, 1);
  }
  // nem os que o círculo dos dois primeiros já cumpre (ex.: duas RC90 no mesmo plano)
  if (cons.length >= 3) {
    const v = sub(cons[1].c, cons[0].c);
    const d = len(v);
    if (d > 1e-9) {
      const u = scale(v, 1 / d);
      const x = (cons[0].L ** 2 - cons[1].L ** 2 + d * d) / (2 * d);
      const h = Math.sqrt(Math.max(0, cons[0].L ** 2 - x * x));
      const p = add(cons[0].c, scale(u, x));
      const e1 = norm(Math.abs(u[1]) < 0.9 ? cross(u, [0, 1, 0]) : cross(u, [1, 0, 0]));
      const e2 = cross(u, e1);
      const ring = Array.from({ length: 8 }, (_, k) => add(p, add(scale(e1, h * Math.cos(k)), scale(e2, h * Math.sin(k)))));
      for (let i = cons.length - 1; i >= 2; i--) if (ring.every((q) => Math.abs(len(sub(q, cons[i].c)) - cons[i].L) < 1e-6)) cons.splice(i, 1);
    }
  }
  const support = node.kind === "support";
  const step = (inclineStepOf(cat) || 15) * (Math.PI / 180);
  const pts: Vec3[] = [];
  const perpBasis = (u: Vec3, ref: Vec3): [Vec3, Vec3] => {
    let e1 = sub(ref, scale(u, dot(ref, u)));
    if (len(e1) < 1e-6) e1 = Math.abs(u[1]) < 0.9 ? cross(u, [0, 1, 0]) : cross(u, [1, 0, 0]);
    e1 = norm(e1);
    return [e1, norm(cross(u, e1))];
  };
  // A·cosθ + B·sinθ = C
  const solve = (A: number, B: number, C: number) => {
    const R = Math.hypot(A, B);
    if (R < 1e-9 || Math.abs(C) > R + 1e-9) return [] as number[];
    const base = Math.atan2(B, A);
    const d = Math.acos(Math.max(-1, Math.min(1, C / R)));
    return d < 1e-9 ? [base] : [base + d, base - d];
  };
  const onCircle = (p: Vec3, h: number, e1: Vec3, e2: Vec3, t: number): Vec3 => add(p, add(scale(e1, h * Math.cos(t)), scale(e2, h * Math.sin(t))));
  const circleOf = (a: { c: Vec3; L: number; }, b: { c: Vec3; L: number; }) => {
    const v = sub(b.c, a.c);
    const d = len(v);
    if (d < 1e-9) return null;
    const u = scale(v, 1 / d);
    const x = (a.L * a.L - b.L * b.L + d * d) / (2 * d);
    const h2 = a.L * a.L - x * x;
    if (h2 < -1e-9) return null;
    const p = add(a.c, scale(u, x));
    const [e1, e2] = perpBasis(u, sub(node.pos, p));
    return { p, h: Math.sqrt(Math.max(0, h2)), e1, e2 };
  };
  const planeTol = s.tolerancia_encaixe_mm / s.modulo_mm;
  const plane = isFlat(model) ? planeNode(cons, support, model.flat, step, planeTol) : null;
  if (plane) pts.push(...plane.pts);
  else if (cons.length === 1) {
    const { c, L } = cons[0];
    if (support) {
      if (c[1] >= L) return { options: [], locked: "A barra é vertical e do tamanho da altura: a ligação de base não tem para onde ir sozinha." };
      const r = Math.sqrt(L * L - c[1] * c[1]);
      for (let k = 0; k < 24; k++) pts.push([c[0] + r * Math.cos(k * step), 0, c[2] + r * Math.sin(k * step)]);
    } else {
      const fr = frameRadAt(cat, boardsOf(model), c[0], c[2]);
      for (const d of [...AXES, ...inclinedDirs(inclineStepOf(cat) || 15)]) pts.push(add(c, scale(rotDir(d, fr), L)));
    }
  } else {
    const circ = circleOf(cons[0], cons[1]);
    if (!circ) return { options: [], locked: "As barras não deixam esse nó sair do lugar." };
    const { p, h, e1, e2 } = circ;
    let ts: number[];
    if (support) ts = solve(h * e1[1], h * e2[1], -p[1]);
    else if (cons.length === 2) ts = Array.from({ length: Math.round((2 * Math.PI) / step) }, (_, k) => k * step);
    else {
      const w = sub(p, cons[2].c);
      ts = solve(2 * h * dot(w, e1), 2 * h * dot(w, e2), cons[2].L * cons[2].L - dot(w, w) - h * h);
    }
    for (const t of ts) pts.push(onCircle(p, h, e1, e2, t));
  }

  const tol = s.tolerancia_encaixe_mm / s.modulo_mm;
  const minA = s.angulo_minimo_membros_graus;
  /** Avalia o nó numa posição: o modelo resultante e as regras. */
  const evalAt = (raw: Vec3): NodeMove | null => {
    const pos = raw.map((v) => Math.round(v * 1e4) / 1e4 + 0) as Vec3;
    if (support) pos[1] = 0;
    if (!cons.every(({ c, L }) => Math.abs(len(sub(pos, c)) - L) <= tol)) return null;
    const delta = sub(pos, node.pos);
    const next = transformNodes(model, moving, [0, 0, 0], 0, delta);
    next.nodes[nodeId] = { ...next.nodes[nodeId], pos };
    const errors: string[] = [];
    if ([...moving].some((k) => next.nodes[k].pos[1] < -1e-6)) errors.push("O nó iria para baixo da chapa.");
    errors.push(...validateMovedModel(cat, next, moving).errors);
    // N3 no nó e nas pontas fixas das barras que giraram
    for (const at of [nodeId, ...ties.map((m) => (m.a === nodeId ? m.b : m.a))]) {
      const bars = membersAt(next, at).filter((m) => cat.pieces[m.code]?.type === "bar").map((m) => directionFrom(next, m, at));
      for (let i = 0; i < bars.length && !errors.length; i++) {
        for (let j = i + 1; j < bars.length; j++) {
          const ang = (Math.acos(Math.max(-1, Math.min(1, dot(bars[i], bars[j])))) * 180) / Math.PI;
          if (ang < minA - 0.5) {
            errors.push(`Ângulo de ${ang.toFixed(0)}° entre barras em ${fmtP(next.nodes[at].pos)} (mínimo ${minA}°).`);
            break;
          }
        }
      }
    }
    // barras que giraram não furam placas
    for (const m of ties) {
      const a = next.nodes[m.a].pos;
      const b = next.nodes[m.b].pos;
      if (Object.values(next.plates).some((p) => !p.corners.includes(m.a) && !p.corners.includes(m.b) && segmentHitsPlate(a, b, p.corners.map((id) => next.nodes[id].pos)))) {
        errors.push("Uma barra atravessaria uma placa.");
      }
    }
    return { pos, model: next, ids: moving, check: { ok: !errors.length, errors: [...new Set(errors)], warnings: [] } };
  };
  /** Ponto possível mais perto de `target` (contínuo: esfera ou círculo; com 3 ou mais vínculos, os pontos que fecham). */
  const nearest = (target: Vec3): Vec3 | null => {
    if (plane) return plane.nearest(target);
    if (cons.length === 1) {
      const { c, L } = cons[0];
      if (support) {
        if (c[1] >= L) return null;
        const r = Math.sqrt(L * L - c[1] * c[1]);
        const d = norm([target[0] - c[0], 0, target[2] - c[2]]);
        return [c[0] + r * d[0], 0, c[2] + r * d[2]];
      }
      return add(c, scale(norm(sub(target, c)), L));
    }
    const circ = circleOf(cons[0], cons[1]);
    if (!circ) return null;
    const { p, h, e1, e2 } = circ;
    let ts: number[];
    if (support) ts = solve(h * e1[1], h * e2[1], -p[1]);
    else if (cons.length === 2) {
      const w = sub(target, p);
      ts = [Math.atan2(dot(w, e2), dot(w, e1))];
    } else {
      const w = sub(p, cons[2].c);
      ts = solve(2 * h * dot(w, e1), 2 * h * dot(w, e2), cons[2].L * cons[2].L - dot(w, w) - h * h);
    }
    const pts = ts.map((t) => onCircle(p, h, e1, e2, t));
    return pts.length ? pts.reduce((a, b) => (len(sub(a, target)) <= len(sub(b, target)) ? a : b)) : null;
  };
  /** Pontos que atendem a todos os vínculos mais `extra`; o mais perto de `target`. */
  const nearestWith = (extra: { c: Vec3; L: number; }, target: Vec3): Vec3 | null => {
    const all = [...cons, extra];
    if (isFlat(model)) return planeNode(all, support, model.flat, step, planeTol).nearest(target);
    const okAll = (q: Vec3) => all.every(({ c, L }) => Math.abs(len(sub(q, c)) - L) <= tol);
    const circ = circleOf(all[0], all[1]);
    if (!circ) return null;
    const { p, h, e1, e2 } = circ;
    let cands: Vec3[];
    if (support) {
      cands = solve(h * e1[1], h * e2[1], -p[1]).map((t) => onCircle(p, h, e1, e2, t));
    } else if (all.length === 2) {
      // círculo de posições: vale o ponto dele mais perto do alvo
      const w = sub(target, p);
      cands = [onCircle(p, h, e1, e2, Math.atan2(dot(w, e2), dot(w, e1)))];
    } else {
      const w = sub(p, all[2].c);
      cands = solve(2 * h * dot(w, e1), 2 * h * dot(w, e2), all[2].L * all[2].L - dot(w, w) - h * h).map((t) => onCircle(p, h, e1, e2, t));
    }
    const ok = cands.filter(okAll);
    return ok.length ? ok.reduce((a, b) => (len(sub(a, target)) <= len(sub(b, target)) ? a : b)) : null;
  };
  const options: NodeMove[] = [];
  const done = new Set<string>();
  for (const raw of pts) {
    const key = raw.map((v) => (Math.round(v * 1e4) / 1e4).toFixed(3)).join(",");
    if (done.has(key) || len(sub(raw, node.pos)) < 1e-3) continue;
    done.add(key);
    const o = evalAt(raw);
    if (o) options.push(o);
  }
  // lugar geométrico do nó (sem as regras): para desenhar o caminho possível
  let locus: NodeLocus | undefined;
  if (plane) locus = plane.locus;
  else if (cons.length === 1) {
    const { c, L } = cons[0];
    if (support) {
      if (c[1] < L) locus = { kind: "circle", p: [c[0], 0, c[2]], h: Math.sqrt(L * L - c[1] * c[1]), e1: [1, 0, 0], e2: [0, 0, 1] };
    } else locus = { kind: "sphere", c, r: L };
  } else {
    const circ = circleOf(cons[0], cons[1]);
    if (circ) {
      if (!support && cons.length === 2) locus = { kind: "circle", ...circ };
      else {
        const { p, h, e1, e2 } = circ;
        let ts: number[];
        if (support) ts = solve(h * e1[1], h * e2[1], -p[1]);
        else {
          const w = sub(p, cons[2].c);
          ts = solve(2 * h * dot(w, e1), 2 * h * dot(w, e2), cons[2].L * cons[2].L - dot(w, w) - h * h);
        }
        locus = { kind: "points", pts: ts.map((t) => onCircle(p, h, e1, e2, t)).filter((q) => cons.every(({ c, L }) => Math.abs(len(sub(q, c)) - L) <= tol)) };
      }
    }
  }
  return { options, evalAt, nearest, nearestWith, locus };
}
/** Leva o nó para o ponto possível mais perto de `target` (as barras acompanham). */

export function nodeMoveNearest(cat: Catalog, model: Model, nodeId: string, target: Vec3): { move?: NodeMove; off?: number; error?: string; } {
  const set = nodeMoveOptions(cat, model, nodeId);
  if (set.locked) return { error: set.locked };
  const p = set.nearest?.(target);
  if (!p) return { error: "As barras não deixam esse nó ir para lá." };
  const move = set.evalAt?.(p);
  if (!move) return { error: "As barras não deixam esse nó ir para lá." };
  if (!move.check.ok) return { error: move.check.errors[0] };
  return { move, off: len(sub(move.pos, target)) };
}
/**
 * Liga uma mola (ou diagonal) `code` entre as esferas A e B, nesta ordem (dois cliques).
 * Se a distância já é a da peça, só liga. Se não, B anda para o ponto possível mais perto em que a peça cabe:
 * as barras presas a B giram em torno das pontas fixas (como "Mover só o nó"). A fica parada.
 */
/** Quem anda para a mola caber entre duas esferas (Tab na ligação): só a segunda, as duas por igual ou só a primeira. */

export type LinkMode = "second" | "both" | "first";
export const LINK_MODES: LinkMode[] = ["second", "both", "first"];
export function connectReach(
  cat: Catalog, inv: InventoryConfig, model: Model, code: string, aId: string, bId: string, mode: LinkMode = "second"
): { model?: Model; ids?: Set<string>; moved?: number; movedA?: number; error?: string; fallback?: string; } {
  const piece = cat.pieces[code];
  const A = model.nodes[aId];
  const B = model.nodes[bId];
  if (!piece?.spanM || (piece.type !== "bar" && piece.type !== "cable")) return { error: `${code} não é mola nem diagonal.` };
  if (!A || !B || aId === bId) return { error: "Escolha duas esferas diferentes." };
  if (Object.values(model.members).some((m) => (m.a === aId && m.b === bId) || (m.a === bId && m.b === aId))) {
    return { error: "Já existe uma peça entre essas duas esferas." };
  }
  const L = piece.type === "cable" ? Math.hypot(piece.spanM[0], piece.spanM[1]) : piece.spanM[0];
  const tol = cat.settings.tolerancia_encaixe_mm / cat.settings.modulo_mm;
  const fmt = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
  const link = (m: Model): { model?: Model; error?: string; } => {
    const ck = validateMember(cat, inv, m, code, aId, m.nodes[bId].pos, { free: true });
    return ck.ok ? { model: addMember(m, code, aId, m.nodes[bId].pos).model } : { error: ck.errors[0] };
  };
  // já na distância certa: só liga
  if (Math.abs(len(sub(B.pos, A.pos)) - L) <= tol) {
    const r = link(model);
    return r.model ? { model: r.model, ids: new Set([bId]), moved: 0, movedA: 0 } : { error: r.error };
  }
  /** `who` anda até ficar a `dist` de `c` (o outro nó fica parado) */
  const walk = (m: Model, who: string, other: string, c: Vec3, dist: number, name: string): { mv?: NodeMove; error?: string; } => {
    const set = nodeMoveOptions(cat, m, who);
    if (set.locked) return { error: `A ${name} esfera não pode andar: ${set.locked.charAt(0).toLowerCase()}${set.locked.slice(1)}` };
    const from = m.nodes[who].pos;
    const p = set.nearestWith?.({ c, L: dist }, from);
    if (!p) return { error: `As barras presas à ${name} esfera não deixam ela chegar a ${fmt(L)} M da outra (estão a ${fmt(len(sub(m.nodes[other].pos, m.nodes[who].pos)))} M).` };
    const mv = set.evalAt?.(p);
    if (!mv) return { error: `As barras presas à ${name} esfera não deixam ela ir para lá.` };
    if (mv.ids.has(other)) return { error: `A outra esfera anda junto com a ${name}: escolha outra esfera, ou outro modo (Tab).` };
    if (!mv.check.ok) return { error: mv.check.errors[0] };
    return { mv };
  };
  const one = (m: Model, who: string, other: string, name: string) => {
    const w = walk(m, who, other, m.nodes[other].pos, L, name);
    if (!w.mv) return { error: w.error };
    const r = link(w.mv.model);
    if (!r.model) return { error: r.error };
    return { model: r.model, ids: w.mv.ids, d: len(sub(w.mv.pos, m.nodes[who].pos)) };
  };
  if (mode === "second" || mode === "first") {
    const second = mode === "second";
    const r = second ? one(model, bId, aId, "segunda") : one(model, aId, bId, "primeira");
    if (!r.model) return { error: r.error };
    return { model: r.model, ids: r.ids, moved: second ? r.d : 0, movedA: second ? 0 : r.d };
  }
  // as duas por igual: cada uma vai até meia mola do ponto médio; a segunda acerta o que sobrar
  const mid: Vec3 = scale(add(A.pos, B.pos), 0.5);
  const attempt = (first: string, last: string, nFirst: string, nLast: string) => {
    const w = walk(model, first, last, mid, L / 2, nFirst);
    if (!w.mv) return { error: w.error };
    const r = one(w.mv.model, last, first, nLast);
    if (!r.model) return { error: r.error };
    const ids = new Set([...w.mv.ids, ...(r.ids ?? [])]);
    const dFirst = len(sub(w.mv.pos, model.nodes[first].pos));
    return { model: r.model, ids, dFirst, dLast: r.d ?? 0 };
  };
  const ab = attempt(aId, bId, "primeira", "segunda");
  if (ab.model) return { model: ab.model, ids: ab.ids, movedA: ab.dFirst, moved: ab.dLast };
  const ba = attempt(bId, aId, "segunda", "primeira");
  if (ba.model) return { model: ba.model, ids: ba.ids, movedA: ba.dLast, moved: ba.dFirst };
  // não deu para dividir: tenta uma só, avisando
  const sec = connectReach(cat, inv, model, code, aId, bId, "second");
  if (sec.model) return { ...sec, fallback: `Não dá para as duas andarem igual: ${ab.error ?? ba.error} Só a segunda anda.` };
  const fst = connectReach(cat, inv, model, code, aId, bId, "first");
  if (fst.model) return { ...fst, fallback: `Não dá para as duas andarem igual: ${ab.error ?? ba.error} Só a primeira anda.` };
  return { error: ab.error ?? ba.error };
}
