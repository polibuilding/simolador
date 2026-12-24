// Posições candidatas (encaixe) para cada tipo de peça, já validadas.
import type { Catalog } from "./catalog";
import { congruentPlacements } from "./adjustPlate";
import { rcSpots } from "./adjustRc";
import { polyNormal } from "./geom";
import { alongFlat, isFlat, onFlat } from "./flat";
import type { InventoryConfig } from "./inventory";
import { boardAt, boardSize, frameRadAt, fromBoardLocal, nearestBoard, toBoardLocal } from "./boards";
import {
  AXES, DEFAULT_BOARD, DIR_TOL, EPS, UP, type Board, type Model, boardsOf, type Vec3, add, addConnector, addMember, addPlate, addSupport, canonicalDir, cross, dot,
  findNodeAt, len, membersAt, directionFrom, norm, plateKey, rotDir, samePos, scale, sidesAround, sub, toDisp,
} from "./model";
import {
  validateConnector, validateMember, validateSupport,
  type Check, type ConnectorSpec,
} from "./rules";
import { inclineStep } from "./rulesGeom";
import { validatePolyPlate } from "./rulesPlates";
import { validatePlate } from "./rulesPlates";
import { type PlateGeom } from "./rulesPlates";
import { circleOnSphere, refSpheres } from "./struct/spheres";
import { topologyOf } from "./struct/topology";

export type Candidate =
  | { kind: "support"; code: string; pos: Vec3; check: Check }
  /** `inclined`: barra inclinada (fora dos eixos); não ganha ponto verde, aparece ao puxar o cursor a partir da esfera */
  | { kind: "member"; code: string; fromId: string; toPos: Vec3; check: Check; inclined?: boolean }
  | { kind: "plate"; code: string; geom: PlateGeom; check: Check }
  /** `at`: ponto do canto (RC criada na 2.x): o ponto verde e o clique ficam no canto, não na esfera */
  | { kind: "connector"; spec: ConnectorSpec; check: Check; at?: Vec3 };

export const candidateCode = (c: Candidate) => (c.kind === "connector" ? c.spec.code : c.code);

/** Onde fica o marcador verde da candidata (em módulos). */
export function markerPos(model: Model, c: Candidate): Vec3 {
  switch (c.kind) {
    case "support": return c.pos;
    case "member": return c.toPos;
    case "plate": return scale(c.geom.corners.reduce((s, p) => add(s, p), [0, 0, 0] as Vec3), 1 / c.geom.corners.length);
    case "connector": return c.at ?? model.nodes[c.spec.node].pos;
  }
}

/** Ponto de onde a candidata "sai" (para barras: o nó de origem). */
export function anchorPos(model: Model, c: Candidate): Vec3 | null {
  return c.kind === "member" ? model.nodes[c.fromId].pos : null;
}

export function applyCandidate(model: Model, c: Candidate): Model {
  switch (c.kind) {
    case "support": return addSupport(model, c.pos).model;
    case "member": return addMember(model, c.code, c.fromId, c.toPos).model;
    case "plate": {
      const ids = c.geom.corners.map((p) => findNodeAt(model, p)!.id);
      return addPlate(model, c.code, ids).model;
    }
    case "connector": return addConnector(model, c.spec).model;
  }
}

/** Direções do vão de uma diagonal (a, b) nos três planos ortogonais, com sinais e as duas ordens. */
function cableOffsets(a: number, b: number): Vec3[] {
  const out: Vec3[] = [];
  const planes: [number, number][] = [[0, 1], [0, 2], [1, 2]];
  for (const [i, j] of planes) {
    for (const [p, q] of a === b ? [[a, b]] : [[a, b], [b, a]]) {
      for (const si of [1, -1]) for (const sj of [1, -1]) {
        const v: Vec3 = [0, 0, 0];
        v[i] = si * p;
        v[j] = sj * q;
        out.push(v);
      }
    }
  }
  return out;
}

/** Direções inclinadas: nos três planos da estrutura, em múltiplos do passo, sem os eixos. */
const dirCache = new Map<number, Vec3[]>();
export function inclinedDirs(stepDeg: number): Vec3[] {
  let out = dirCache.get(stepDeg);
  if (out) return out;
  out = [];
  if (!(stepDeg > 0)) return out;
  const seen = new Set<string>();
  for (const [i, j] of [[0, 1], [0, 2], [1, 2]] as [number, number][]) {
    for (let a = 0; a < 360; a += stepDeg) {
      if (a % 90 === 0) continue;
      const v: Vec3 = [0, 0, 0];
      v[i] = Math.cos((a * Math.PI) / 180);
      v[j] = Math.sin((a * Math.PI) / 180);
      const k = v.map((x) => x.toFixed(5)).join(",");
      if (!seen.has(k)) (seen.add(k), out.push(v));
    }
  }
  dirCache.set(stepDeg, out);
  return out;
}

export interface CandidateOptions {
  /** oferecer barras inclinadas até pontos novos (passos de 15°); o fechamento entre esferas existentes vale sempre */
  inclined?: boolean;
}

/** Barras e diagonais que saem de uma esfera. No modo 2D, só as que ficam no plano (T2). */
export function memberCandidates(
  cat: Catalog, inv: InventoryConfig, model: Model, code: string, fromId: string, opts: CandidateOptions = {},
): Candidate[] {
  const all = memberCandidatesIn(cat, inv, model, code, fromId, opts);
  return isFlat(model) ? all.filter((c) => c.kind === "member" && onFlat(model, c.toPos)) : all;
}
function memberCandidatesIn(
  cat: Catalog, inv: InventoryConfig, model: Model, code: string, fromId: string, opts: CandidateOptions = {},
): Candidate[] {
  const piece = cat.pieces[code];
  const from = model.nodes[fromId];
  if (!piece || !from || !piece.spanM) return [];
  const mk = (toPos: Vec3, inclined = false): Candidate => ({
    kind: "member", code, fromId, toPos, inclined, check: validateMember(cat, inv, model, code, fromId, toPos),
  });
  // chapa girada: os eixos da estrutura giram junto
  const fr = frameRadAt(cat, boardsOf(model), from.pos[0], from.pos[2]);
  const R = (d: Vec3) => rotDir(d, fr);
  if (piece.type === "cable") {
    const out = cableOffsets(piece.spanM[0], piece.spanM[1]).map((o) => mk(add(from.pos, R(o))));
    // painéis inclinados: esferas existentes à distância da diagonal (a regra confere o canto a 90°)
    const seen = new Set(out.map((c) => (c as { toPos: Vec3 }).toPos.map((v) => v.toFixed(3)).join(",")));
    const diag = Math.hypot(piece.spanM[0], piece.spanM[1]);
    const tol = cat.settings.tolerancia_encaixe_mm / cat.settings.modulo_mm;
    // só as esferas perto (grade espacial da camada estrutural, R4)
    for (const n of topologyOf(cat, model).grid.near(from.pos, diag + tol)) {
      if (n.id === fromId || seen.has(n.pos.map((v) => v.toFixed(3)).join(","))) continue;
      if (Math.abs(len(sub(n.pos, from.pos)) - diag) <= tol) out.push(mk(n.pos));
    }
    return out;
  }
  const span = piece.spanM[0];
  const axes = AXES.map(R);
  const out = axes.map((d) => mk(add(from.pos, scale(d, span)).map((x) => Math.round(x * 1e4) / 1e4 + 0) as Vec3));
  const seen = new Set(out.map((c) => (c as { toPos: Vec3 }).toPos.join(",")));
  // fechar numa esfera existente à distância exata (triângulos, geodésicas)
  const tol = cat.settings.tolerancia_encaixe_mm / cat.settings.modulo_mm;
  for (const n of topologyOf(cat, model).grid.near(from.pos, span + tol)) {
    if (n.id === fromId) continue;
    const d = Math.hypot(n.pos[0] - from.pos[0], n.pos[1] - from.pos[1], n.pos[2] - from.pos[2]);
    if (Math.abs(d - span) <= tol && !seen.has(n.pos.join(","))) {
      seen.add(n.pos.join(","));
      out.push(mk(n.pos, !axes.some((a) => samePos(scale(a, span), [n.pos[0] - from.pos[0], n.pos[1] - from.pos[1], n.pos[2] - from.pos[2]], 1e-3))));
    }
  }
  // inclinadas até um ponto novo
  if (opts.inclined === false) return out;
  for (const d of inclinedDirs(inclineStep(cat))) {
    const p = add(from.pos, scale(R(d), span)).map((x) => Math.round(x * 1e4) / 1e4 + 0) as Vec3;
    if (seen.has(p.join(",")) || findNodeAt(model, p)) continue;
    out.push(mk(p, true));
  }
  return out;
}

export function plateCandidates(cat: Catalog, inv: InventoryConfig, model: Model, code: string): Candidate[] {
  const piece = cat.pieces[code];
  if (!piece?.spanM) return [];
  const [A, B] = piece.spanM;
  const tol = cat.settings.tolerancia_encaixe_mm / cat.settings.modulo_mm;
  const nodes = Object.values(model.nodes);
  const seen = new Set<string>();
  const out: Candidate[] = [];
  // qualquer plano: esfera O, vizinhas U (a A módulos) e V (a B módulos) a 90°, e a quarta esfera em O + OU + OV
  for (const o of nodes) {
    const near = (d: number) => nodes.filter((n) => n.id !== o.id && Math.abs(len(sub(n.pos, o.pos)) - d) <= tol);
    const us = near(A);
    const vs = A === B ? us : near(B);
    for (const u of us) {
      for (const v of vs) {
        if (u.id === v.id) continue;
        const ou = sub(u.pos, o.pos);
        const ov = sub(v.pos, o.pos);
        if (Math.abs(dot(ou, ov)) / (len(ou) * len(ov)) > 1e-3) continue;
        const far = findNodeAt(model, add(o.pos, add(ou, ov)), Math.max(1e-3, tol));
        if (!far) continue;
        const key = plateKey([o.id, u.id, far.id, v.id]);
        if (seen.has(key)) continue;
        seen.add(key);
        const geom: PlateGeom = { corners: [o.pos, u.pos, far.pos, v.pos], normal: norm(cross(ou, ov)) };
        out.push({ kind: "plate", code, geom, check: validatePlate(cat, inv, model, code, geom) });
      }
    }
  }
  return out;
}

export function connectorCandidates(cat: Catalog, inv: InventoryConfig, model: Model, code: string, nodeId: string): Candidate[] {
  return connectorSpecs(cat, model, code, nodeId).map((spec) => ({ kind: "connector" as const, spec, check: validateConnector(cat, inv, model, spec) }));
}

/**
 * Onde a ligação `code` poderia ir na esfera (ou GC) `nodeId`, sem conferir as regras (isso é `validateConnector`).
 * No modo 2D (T3): a RC na base só nos lados do plano; a CC em cima, embaixo e, por último, na frente.
 */
export function connectorSpecs(cat: Catalog, model: Model, code: string, nodeId: string): ConnectorSpec[] {
  const all = connectorSpecsIn(cat, model, code, nodeId);
  if (!isFlat(model)) return all;
  const front = (s: ConnectorSpec) => (s.side && !alongFlat(model, s.side) ? 1 : 0);
  return all.filter((s) => s.dirs.every((d) => alongFlat(model, d)) && !(s.side && s.side[2] < -1e-3)).sort((a, b) => front(a) - front(b));
}
function connectorSpecsIn(cat: Catalog, model: Model, code: string, nodeId: string): ConnectorSpec[] {
  const n = model.nodes[nodeId];
  if (!n) return [];
  const bars = membersAt(model, nodeId).filter((m) => cat.pieces[m.code]?.type === "bar");
  const dirs = bars.map((m) => directionFrom(model, m, nodeId));
  const specs: ConnectorSpec[] = [];
  if (code === "RC90") {
    for (let i = 0; i < dirs.length; i++) {
      for (let j = i + 1; j < dirs.length; j++) {
        if (Math.abs(dot(dirs[i], dirs[j])) < DIR_TOL) specs.push({ code, node: nodeId, dirs: [dirs[i], dirs[j]] });
      }
    }
    if (n.kind === "support" && dirs.some((d) => Math.abs(d[1] - 1) < EPS)) {
      const fr = frameRadAt(cat, boardsOf(model), n.pos[0], n.pos[2]);
      for (const side of [[1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1]] as Vec3[]) {
        specs.push({ code, node: nodeId, dirs: [UP, rotDir(side, fr)], base: true });
      }
    }
  } else if (code === "CC" || code === "CC90") {
    // CC90 (1.10.8): sozinha, faz o papel da CC; com uma CC do outro par no mesmo lado, vai em cruz por cima dela (L5)
    const has = (d: Vec3) => dirs.some((x) => Math.abs(dot(x, d) - 1) < DIR_TOL);
    const axes: Vec3[] = [];
    for (const d of dirs) {
      const ax = canonicalDir(d);
      if (has(ax) && has(scale(ax, -1)) && !axes.some((a) => samePos(a, ax, DIR_TOL))) axes.push(ax);
    }
    for (const ax of axes) {
      // os 4 lados em volta do par; lado com barra transversal fica de fora (L6)
      for (const side of sidesAround(ax, frameRadAt(cat, boardsOf(model), n.pos[0], n.pos[2]))) if (!has(side)) specs.push({ code, node: nodeId, dirs: [ax], side });
    }
  }
  return specs;
}

/** GC: ponto (em módulos) → posição encaixada na grade da chapa mais perto, ou livre. */
export function supportPosition(cat: Catalog, point: { x: number; z: number }, snap: boolean, boards: Board[] = [DEFAULT_BOARD]): Vec3 {
  const b = boardAt(cat, boards, point.x, point.z) ?? nearestBoard(cat, boards, point.x, point.z);
  const { w, d } = boardSize(cat);
  // nos eixos da chapa (que pode estar girada): a grade começa no canto dela
  const [lx, lz] = toBoardLocal(b, point.x, point.z);
  const cx = Math.min(w, Math.max(0, lx));
  const cz = Math.min(d, Math.max(0, lz));
  const r4 = (v: number) => Math.round(v * 1e4) / 1e4 + 0;
  const [gx, gz] = snap ? fromBoardLocal(b, Math.round(cx), Math.round(cz)) : fromBoardLocal(b, Math.round(cx * 100) / 100, Math.round(cz * 100) / 100);
  if (!b.rot && !snap) return [Math.round(gx * 100) / 100, 0, Math.round(gz * 100) / 100];
  return [r4(gx), 0, r4(gz)];
}

export function supportCandidate(cat: Catalog, inv: InventoryConfig, model: Model, pos: Vec3): Candidate {
  return { kind: "support", code: "GC", pos, check: validateSupport(cat, inv, model, pos) };
}

/** Ponto-guia para colocar uma GC: azul = a um vão de barra de outra GC num eixo; amarelo = vértice de triângulo. */
export interface SupportGuide {
  pos: Vec3;
  kind: "blue" | "yellow";
  text: string;
}

/**
 * Guias para a ligação de base:
 * - azul: a 4, 6 ou 12 módulos (vão de uma barra) de uma GC, nas direções X e Z;
 * - amarelo: o terceiro vértice de um triângulo equilátero (ou outro com todos os ângulos ≥ ao mínimo) cujos três lados
 *   são vãos de barra, apoiado em duas GC que já estão a um vão de barra uma da outra.
 * `ignore`: GC que estão sendo movidas (não servem de referência).
 */
/** `userBars` = false: chave Ajustável desligada; os vãos das barras criadas não viram pontos de encaixe (X11). */
export function supportGuides(cat: Catalog, inv: InventoryConfig, model: Model, ignore: Set<string> = new Set(), userBars = true): SupportGuide[] {
  const s = cat.settings;
  const tol = s.tolerancia_encaixe_mm / s.modulo_mm;
  const bars = Object.values(cat.pieces)
    .filter((p) => p.type === "bar" && p.spanM && (userBars || p.origin !== "user"))
    .map((p) => ({ code: p.code, span: p.spanM![0] }));
  const gcs = Object.values(model.nodes).filter((n) => n.kind === "support" && !ignore.has(n.id));
  const out: SupportGuide[] = [];
  // cada cor tem seus pontos: um vértice de triângulo que também está a um vão de barra aparece nas duas
  const occupied = Object.values(model.nodes).map((n) => n.pos.map((v) => v.toFixed(3)).join(","));
  const taken = { blue: new Set(occupied), yellow: new Set(occupied) };
  const push = (pos: Vec3, kind: SupportGuide["kind"], text: string) => {
    const p = pos.map((v) => Math.round(v * 1e4) / 1e4 + 0) as Vec3;
    const k = p.map((v) => v.toFixed(3)).join(",");
    if (taken[kind].has(k) || !validateSupport(cat, inv, model, p, ignore).ok) return;
    taken[kind].add(k);
    out.push({ pos: p, kind, text });
  };
  const xz = (p: Vec3) => `(${[p[0], p[2]].map((v) => v.toLocaleString("pt-BR", { maximumFractionDigits: 2 })).join("; ")})`;
  for (const g of gcs) {
    const fr = frameRadAt(cat, boardsOf(model), g.pos[0], g.pos[2]);
    for (const b of bars) {
      for (const d of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]] as Vec3[]) {
        push(add(g.pos, scale(rotDir(d, fr), b.span)), "blue", `A ${b.span} M da GC ${xz(g.pos)}: cabe uma ${b.code} entre os pilares.`);
      }
    }
  }
  const minAng = (s.angulo_minimo_membros_graus * Math.PI) / 180 - 1e-6;
  const angle = (a: number, b: number, c: number) => Math.acos(Math.min(1, Math.max(-1, (a * a + b * b - c * c) / (2 * a * b))));
  for (let i = 0; i < gcs.length; i++) {
    for (let j = i + 1; j < gcs.length; j++) {
      const p1 = gcs[i].pos;
      const p2 = gcs[j].pos;
      const d = Math.hypot(p2[0] - p1[0], p2[2] - p1[2]);
      const base = bars.find((b) => Math.abs(b.span - d) <= tol);
      if (!base) continue;
      for (const b1 of bars) {
        for (const b2 of bars) {
          const r1 = b1.span;
          const r2 = b2.span;
          if (r1 + r2 <= d + 1e-9 || Math.abs(r1 - r2) >= d) continue;
          // ângulos do triângulo: todos ≥ ao mínimo (as três vigas se encontram nos topos dos pilares)
          if (angle(r1, r2, d) < minAng || angle(d, r1, r2) < minAng || angle(d, r2, r1) < minAng) continue;
          const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
          const h = Math.sqrt(Math.max(0, r1 * r1 - a * a));
          const ux = (p2[0] - p1[0]) / d;
          const uz = (p2[2] - p1[2]) / d;
          for (const sg of [1, -1]) {
            const pos: Vec3 = [p1[0] + ux * a - sg * uz * h, 0, p1[2] + uz * a + sg * ux * h];
            const kind = r1 === r2 && r1 === base.span ? `triângulo equilátero de ${base.code}` : `triângulo ${b1.code}–${b2.code}–${base.code}`;
            push(pos, "yellow", `Vértice de ${kind} com as GC ${xz(p1)} e ${xz(p2)}.`);
          }
        }
      }
    }
  }
  return out;
}

/** Todas as candidatas de uma peça (para os marcadores verdes). GC: os cruzamentos da grade. */
export function allCandidates(cat: Catalog, inv: InventoryConfig, model: Model, code: string, opts: CandidateOptions = {}): Candidate[] {
  const t = cat.pieces[code]?.type;
  if (t === "support") {
    const out: Candidate[] = [];
    const seen = new Set<string>();
    for (const b of boardsOf(model)) {
      for (let x = 0; x <= cat.settings.chapa_modulos_x; x++) {
        for (let z = 0; z <= cat.settings.chapa_modulos_y; z++) {
          const [wx, wz] = fromBoardLocal(b, x, z);
          const p = [wx, 0, model.flat ?? wz].map((v) => Math.round(v * 1e4) / 1e4 + 0) as Vec3; // 2D: na linha do plano
          const k = p.join(",");
          if (seen.has(k)) continue;
          seen.add(k);
          out.push(supportCandidate(cat, inv, model, p));
        }
      }
    }
    return out;
  }
  // peças criadas na 2.x (2.0.0-beta.9): a placa vai nos vãos com o mesmo formato; a RC, nos cantos com o mesmo ângulo
  if (cat.pieces[code]?.origin === "user" && t === "plate") return userPlateCandidates(cat, model, code);
  if (cat.pieces[code]?.origin === "user" && t === "connector") {
    return rcSpots(cat, inv, model).filter((s) => s.code === code).map((s) => ({ kind: "connector" as const, spec: s.spec, at: s.at, check: { ok: true, errors: [], warnings: [] } }));
  }
  if (t === "plate") return plateCandidates(cat, inv, model, code);
  const ids = Object.keys(model.nodes);
  if (t === "connector") return ids.flatMap((id) => connectorCandidates(cat, inv, model, code, id));
  return ids.flatMap((id) => memberCandidates(cat, inv, model, code, id, opts));
}

/**
 * Placa criada (P5, P5-2…): todo conjunto de esferas com o mesmo formato dela (girado, espelhado, em qualquer plano),
 * com ou sem molas em volta (2.0.0-beta.19). As que têm obstrução no plano ficam com o motivo (`validatePolyPlate`).
 */
function userPlateCandidates(cat: Catalog, model: Model, code: string): Candidate[] {
  const outline = cat.pieces[code]?.outline;
  if (!outline) return [];
  const places = congruentPlacements(cat, model, outline);
  if (!places.length) return [];
  // a conferência de cada lugar olha só as peças perto dele (caixa envolvente + 1 M), não a estrutura inteira
  type Box = [number, number, number, number, number, number];
  const boxOf = (ps: Vec3[]): Box => {
    const b: Box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (const p of ps) for (let k = 0; k < 3; k++) (b[k] = Math.min(b[k], p[k])), (b[k + 3] = Math.max(b[k + 3], p[k]));
    return b;
  };
  const meets = (a: Box, b: Box) => a[0] <= b[3] && b[0] <= a[3] && a[1] <= b[4] && b[1] <= a[4] && a[2] <= b[5] && b[2] <= a[5];
  const P = (id: string) => model.nodes[id].pos;
  const members = Object.values(model.members).map((m) => ({ m, b: boxOf([P(m.a), P(m.b)]) }));
  const plates = Object.values(model.plates).map((p) => ({ p, b: boxOf(p.corners.map(P)) }));
  return places.map((ids) => {
    const corners = ids.map(P);
    const bb = boxOf(corners);
    const big: Box = [bb[0] - 1, bb[1] - 1, bb[2] - 1, bb[3] + 1, bb[4] + 1, bb[5] + 1];
    const local: Model = { ...model, nodes: {}, members: {}, plates: {}, connectors: {} };
    const keepNode = (id: string) => (local.nodes[id] = model.nodes[id]);
    for (const n of Object.values(model.nodes)) if (meets(boxOf([n.pos]), big)) keepNode(n.id);
    for (const { m, b } of members) if (meets(b, big)) ((local.members[m.id] = m), keepNode(m.a), keepNode(m.b));
    for (const { p, b } of plates) if (meets(b, big)) ((local.plates[p.id] = p), p.corners.forEach(keepNode));
    for (const c of Object.values(model.connectors)) if (local.nodes[c.node]) local.connectors[c.id] = c;
    return { kind: "plate" as const, code, geom: { corners, normal: polyNormal(corners) }, check: validatePolyPlate(cat, local, ids) };
  });
}

/**
 * Ponto amarelo para barras: a ponta de uma barra que sai da esfera `fromId` e forma triângulo com esferas vizinhas.
 * `bar`: só a barra; `model`: a barra e as que fecham o triângulo (ou a pirâmide), já validadas em sequência.
 */
export interface BarGuide {
  pos: Vec3;
  text: string;
  bar: Candidate;
  closes: { code: string; fromId: string }[];
  model: Model;
  /** ponto de cúpula (na esfera de referência, B7): roxo; tem a vez quando cai junto de outro na tela */
  dome?: boolean;
  /** também é um ponto de triângulo comum (amarelo/laranja), além de cúpula, ou só ele */
  plain?: boolean;
}

const NEAR_M = 13; // vizinhas: até um pouco mais que uma B12 (cobre a diagonal 6 × 12)
const MAX_NEIGHBORS = 8;

/**
 * Pontos amarelos de uma barra `code` saindo de `fromId`. Os vértices P têm |PA| = vão da barra e |PB| = vão de uma
 * barra (B4, B6, B12) para uma esfera vizinha B — triângulos equiláteros, isósceles ou quaisquer, com ângulos ≥ ao mínimo.
 * O vértice de um triângulo gira num círculo em volta de AB; dele valem os pontos nos planos que contêm AB e um eixo
 * (X, Y ou Z), e os pontos que também estão a um vão de barra de uma terceira esfera (pirâmides, treliças espaciais).
 */
export function barTriangleGuides(cat: Catalog, inv: InventoryConfig, model: Model, code: string, fromId: string, userBars = true): BarGuide[] {
  const piece = cat.pieces[code];
  const A = model.nodes[fromId];
  if (!piece || piece.type !== "bar" || !piece.spanM || !A) return [];
  const L = piece.spanM[0];
  const s = cat.settings;
  const tol = s.tolerancia_encaixe_mm / s.modulo_mm;
  const minAng = (s.angulo_minimo_membros_graus * Math.PI) / 180 - 1e-6;
  const bars = Object.values(cat.pieces)
    .filter((p) => p.type === "bar" && p.spanM && (userBars || p.origin !== "user"))
    .map((p) => ({ code: p.code, span: p.spanM![0] }))
    .sort((a, b) => a.span - b.span);
  const maxSpan = Math.max(...bars.map((b) => b.span));
  const grid = topologyOf(cat, model).grid;
  const neighbors = grid.near(A.pos, Math.min(NEAR_M, L + maxSpan))
    .filter((n) => n.id !== fromId)
    .map((n) => ({ n, d: len(sub(n.pos, A.pos)) }))
    .filter((x) => x.d > 1e-6 && x.d <= Math.min(NEAR_M, L + maxSpan) - 1e-6)
    .sort((a, b) => a.d - b.d)
    .slice(0, MAX_NEIGHBORS);

  // pontos (arredondados) e as esferas que fecham neles
  // `plane`: veio de um plano com eixo (vale com uma só vizinha); pontos só de pirâmide precisam fechar com duas
  const pts = new Map<string, { pos: Vec3; plane: boolean; dome: boolean; plain: boolean; gens: Map<string, { id: string; code: string; span: number; dAB: number }> }>();
  const round = (p: Vec3) => p.map((v) => Math.round(v * 1e4) / 1e4 + 0) as Vec3;
  const angleAt = (p: Vec3, q: Vec3, r: Vec3) => {
    const u = sub(q, p);
    const v = sub(r, p);
    return Math.acos(Math.max(-1, Math.min(1, dot(u, v) / (len(u) * len(v)))));
  };
  const addPoint = (raw: Vec3, gens: { id: string; code: string; span: number; dAB: number }[], plane: boolean, dome = false) => {
    const p = round(raw);
    if (!onFlat(model, p)) return; // 2D: só os do plano
    if (p[1] < 0.5) return; // abaixo da chapa (ou encostado nela)
    if (findNodeAt(model, p, Math.max(1e-3, tol))) return; // esfera que já existe: o fechamento comum resolve
    // as barras que chegam em P (de A e das vizinhas) também precisam de ângulo ≥ ao mínimo
    for (const g of gens) if (angleAt(p, A.pos, model.nodes[g.id].pos) < minAng) return;
    const k = p.map((v) => v.toFixed(3)).join(",");
    let e = pts.get(k);
    if (!e) pts.set(k, (e = { pos: p, plane, dome, plain: !dome, gens: new Map() }));
    e.plane ||= plane;
    e.dome ||= dome;
    e.plain ||= !dome;
    for (const g of gens) if (!e.gens.has(g.id)) e.gens.set(g.id, g);
  };

  // 1) triângulos com uma vizinha: círculo em volta de AB, nos planos que contêm AB e um eixo
  for (const { n: B, d } of neighbors) {
    const u = scale(sub(B.pos, A.pos), 1 / d);
    for (const b of bars) {
      if (L + b.span <= d + 1e-6 || Math.abs(L - b.span) >= d - 1e-6) continue;
      const x = (L * L - b.span * b.span + d * d) / (2 * d);
      const h = Math.sqrt(Math.max(0, L * L - x * x));
      const c = add(A.pos, scale(u, x));
      for (const ax of [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as Vec3[]) {
        const w = sub(ax, scale(u, dot(ax, u)));
        if (len(w) < 1e-3) continue;
        const wn = norm(w);
        for (const sg of [1, -1]) addPoint(add(c, scale(wn, sg * h)), [{ id: B.id, code: b.code, span: b.span, dAB: d }], true);
      }
    }
  }

  // 2) pirâmides: a um vão de barra de duas vizinhas ao mesmo tempo
  for (let i = 0; i < neighbors.length; i++) {
    for (let j = i + 1; j < neighbors.length; j++) {
      const B = neighbors[i];
      const C = neighbors[j];
      const ex = scale(sub(B.n.pos, A.pos), 1 / B.d);
      const ac = sub(C.n.pos, A.pos);
      const ii = dot(ex, ac);
      const eyRaw = sub(ac, scale(ex, ii));
      const jj = len(eyRaw);
      if (jj < 1e-3) continue; // A, B e C alinhadas
      const ey = scale(eyRaw, 1 / jj);
      const ez = cross(ex, ey);
      for (const b of bars) {
        for (const c of bars) {
          const x = (L * L - b.span * b.span + B.d * B.d) / (2 * B.d);
          const y = (L * L - c.span * c.span + ii * ii + jj * jj) / (2 * jj) - (ii / jj) * x;
          const z2 = L * L - x * x - y * y;
          if (z2 < 1e-6) continue;
          const z = Math.sqrt(z2);
          const base = add(A.pos, add(scale(ex, x), scale(ey, y)));
          for (const sg of [1, -1]) {
            addPoint(add(base, scale(ez, sg * z)), [
              { id: B.n.id, code: b.code, span: b.span, dAB: B.d },
              { id: C.n.id, code: c.code, span: c.span, dAB: C.d },
            ], false);
          }
        }
      }
    }
  }

  // 3) cúpulas e geodésicas (R4, B7): o círculo em volta de AB encontra a esfera de referência (anel de GC, ou a esfera
  //    que passa pelas esferas já colocadas)
  for (const S of refSpheres(cat, model, A, neighbors.map((x) => x.n))) {
    for (const { n: B, d } of neighbors) {
      if (Math.abs(len(sub(B.pos, S.o)) - S.r) > tol) continue;
      for (const b of bars) for (const p of circleOnSphere(A.pos, L, B.pos, b.span, S)) addPoint(p, [{ id: B.id, code: b.code, span: b.span, dAB: d }], true, true);
    }
  }

  const fmt = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
  const where = (p: Vec3) => `(${toDisp(p).map(fmt).join("; ")})`;
  const kind = (g: { code: string; span: number; dAB: number }) => {
    const sides = [L, g.span, g.dAB];
    const eq = (a: number, b: number) => Math.abs(a - b) <= tol;
    if (eq(L, g.span) && eq(L, g.dAB)) return `triângulo equilátero de ${code}`;
    const baseTxt = bars.find((b) => eq(b.span, g.dAB))?.code ?? `${fmt(g.dAB)} M`;
    const iso = eq(sides[0], sides[1]) || eq(sides[0], sides[2]) || eq(sides[1], sides[2]);
    return `triângulo ${iso ? "isósceles " : ""}${code}–${g.code}–${baseTxt}`;
  };

  const out: BarGuide[] = [];
  for (const { pos, gens, plane, dome, plain } of pts.values()) {
    const check = validateMember(cat, inv, model, code, fromId, pos, { free: true });
    if (!check.ok) continue;
    // as outras esferas a um vão das mesmas barras (a da mão e as que fecham) também fecham: a cúpula fecha duas ou
    // três de uma vez, sem puxar uma peça de outro tamanho que caiu perto por acaso
    const inPlay = bars.filter((x) => x.code === code || [...gens.values()].some((g) => g.code === x.code));
    for (const n of grid.near(pos, maxSpan + tol)) {
      if (n.id === fromId || gens.has(n.id)) continue;
      const dn = len(sub(n.pos, pos));
      const b = inPlay.find((x) => Math.abs(x.span - dn) <= tol);
      if (b && angleAt(pos, A.pos, n.pos) >= minAng) gens.set(n.id, { id: n.id, code: b.code, span: b.span, dAB: len(sub(n.pos, A.pos)) });
    }
    let m = addMember(model, code, fromId, pos).model;
    const closes: BarGuide["closes"] = [];
    const used: { code: string; span: number; dAB: number; id: string }[] = [];
    for (const g of [...gens.values()].sort((a, b) => a.dAB - b.dAB)) {
      if (!validateMember(cat, inv, m, g.code, g.id, pos, { free: true }).ok) continue;
      m = addMember(m, g.code, g.id, pos).model;
      closes.push({ code: g.code, fromId: g.id });
      used.push(g);
    }
    if (!closes.length || (!plane && closes.length < 2)) continue;
    const text = (dome ? "cúpula, " : "") + (used.length === 1
      ? `${kind(used[0])} com a esfera ${where(model.nodes[used[0].id].pos)}`
      : `${dome ? "triângulos" : "pirâmide (ou treliça)"} com ${used.length} esferas vizinhas`);
    out.push({ pos, text, bar: { kind: "member", code, fromId, toPos: pos, inclined: true, check }, closes, model: m, dome, plain });
  }
  return out;
}
