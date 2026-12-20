// Regras de encaixe. Numeração conforme docs/regras-de-encaixe.md.
// Nenhum número fixo aqui: tudo vem de catalog.settings (data/parametros.xlsx).
import type { Catalog } from "./catalog";
import { available, regulableOf, remaining, type InventoryConfig } from "./inventory";
import { boardAt, frameRadAt } from "./boards";
import { inside2D, isConvex2, isPlanar, isRectangle, isSimple2, pointSegDist, polyCenter, polygonsCross, polyNormal, polyTo2D, rc90Outline, segmentHitsPolygon, segSegDist } from "./geom";
import { isRopeCode, kit3Usage, nodeEnd, ropeEndAt, ropeInfo, ropeMinMm, ropePlan, ROPE, ROPE_CLIP, ROPE_CONN, ROPE_MCLIP, stiffenerFor, ballsPerRoll, ropeSpec, type RopeEnd } from "./rope";
import {
  DIR_TOL, EPS, UP, type Model, boardsOf, type Vec3, type Member, add, chainOf, cross, dot, findNodeAt, len, membersAt,
  directionFrom, memberAlong, norm, plateKey, rotYRad, samePos, scale, sub, isRigidConn
} from "./model";

export interface Check {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

const result = (errors: string[], warnings: string[] = []): Check => ({ ok: errors.length === 0, errors, warnings });
const typeOf = (cat: Catalog, code: string) => cat.pieces[code]?.type;
const isBarM = (cat: Catalog) => (m: Member) => typeOf(cat, m.code) === "bar";
/** peças finas (diagonal ou cabo de bolinhas): podem se cruzar entre si, não com molas */
const isThin = (cat: Catalog, code: string) => typeOf(cat, code) === "cable" || typeOf(cat, code) === "rope";
const thinName = (cat: Catalog, code: string) => (typeOf(cat, code) === "rope" ? "um cabo" : "uma diagonal");

function stockErrors(cat: Catalog, inv: InventoryConfig, model: Model, code: string): string[] {
  if (remaining(cat, inv, model, code) >= 1) return [];
  const reg = regulableOf(cat, code);
  return [reg ? regulableText(cat, inv, reg) : `Acabaram as ${code} do estoque.`];
}

/** S6: barra criada que sai de uma regulável e já não tem regulável no Estoque (null se cabe ou se é fabricar). */
export function regulableBlock(cat: Catalog, inv: InventoryConfig, model: Model, code: string): string | null {
  const reg = inv.unlimited ? null : regulableOf(cat, code);
  return reg && remaining(cat, inv, model, code) < 1 ? regulableText(cat, inv, reg) : null;
}

/** S6: a barra criada sai de uma regulável; os pacotes de Reguláveis do Estoque limitam quantas de cada modelo. */
function regulableText(cat: Catalog, inv: InventoryConfig, reg: string): string {
  return `Acabaram as reguláveis ${reg} do estoque (${available(cat, inv, reg)} nos pacotes escolhidos). Aumente as Reguláveis no Estoque.`;
}

/**
 * S4: por que o estoque segura a peça `code` (null se não segura). Acabou a própria peça, ou acabaram as esferas (C):
 * a barra até um ponto novo leva uma esfera, então ela só entra ligando duas esferas que já existem.
 */
export function stockBlock(cat: Catalog, inv: InventoryConfig, model: Model, code: string): string | null {
  if (inv.unlimited || !cat.pieces[code]) return null;
  const left = remaining(cat, inv, model, code);
  const reg = regulableOf(cat, code);
  if (left < 1 && reg) return regulableText(cat, inv, reg);
  if (left < 1) return `Acabaram as ${code} do estoque (${available(cat, inv, code)} nos kits escolhidos). Aumente os kits no Estoque.`;
  if (cat.pieces[code].type === "bar" && remaining(cat, inv, model, "C") < 1) {
    return `Acabaram as esferas (C) do estoque (${available(cat, inv, "C")} nos kits escolhidos): a ${code} só entra ligando duas esferas que já existem. Aumente os kits no Estoque.`;
  }
  return null;
}

// ---------------- Ligação de base (GC) ----------------

export function validateSupport(cat: Catalog, inv: InventoryConfig, model: Model, pos: Vec3, ignore: Set<string> = new Set()): Check {
  const s = cat.settings;
  const errors: string[] = [];
  const [x, y, z] = pos;
  // G1: centro dentro da chapa, borda inclusive
  if (Math.abs(y) > EPS) errors.push("A ligação de base fica sobre a chapa.");
  if (!boardAt(cat, boardsOf(model), x, z)) {
    errors.push("O centro da ligação de base precisa ficar dentro da chapa.");
  }
  // G3: sem sobreposição com outra GC
  const minDistM = (s.gc_diametro_mm - s.tolerancia_encaixe_mm) / s.modulo_mm;
  for (const n of Object.values(model.nodes)) {
    if (n.kind !== "support" || ignore.has(n.id)) continue;
    if (len(sub(n.pos, pos)) < minDistM) {
      errors.push("Encosta em outra ligação de base.");
      break;
    }
  }
  const at = findNodeAt(model, pos);
  if (at && !ignore.has(at.id) && at.kind === "sphere") errors.push("Já existe uma esfera nesse ponto.");
  if (!at && !ignore.size) {
    const hit = sphereOnMember(cat, model, pos);
    if (hit) errors.push(hit); // C7
  }
  if (!ignore.size) errors.push(...stockErrors(cat, inv, model, "GC"));
  return result(errors);
}

// ---------------- Geometria auxiliar ----------------

function angleDeg(u: Vec3, v: Vec3) {
  const c = Math.max(-1, Math.min(1, dot(u, v) / (len(u) * len(v))));
  return (Math.acos(c) * 180) / Math.PI;
}

/** N3: ângulo mínimo entre barras no mesmo nó (diagonais são cabos finos e não entram nesta regra). */
function angleErrors(cat: Catalog, model: Model, nodeId: string, dir: Vec3, where: string): string[] {
  const minA = cat.settings.angulo_minimo_membros_graus;
  for (const m of membersAt(model, nodeId)) {
    if (!isBarM(cat)(m)) continue;
    const a = angleDeg(directionFrom(model, m, nodeId), dir);
    if (a < minA - 0.5) return [`Ângulo de ${a.toFixed(0)}° com outra barra na ${where} (mínimo ${minA}°).`];
  }
  return [];
}

/** C1: o segmento não pode sobrepor um membro colinear nem atravessar um nó. */
function collisionErrors(cat: Catalog, model: Model, a: Vec3, b: Vec3, fromId: string, targetId?: string, cable: boolean | "rope" = false): string[] {
  const s = cat.settings;
  const d = sub(b, a);
  const L = len(d);
  const u = scale(d, 1 / L);
  const onSegment = (p: Vec3) => {
    const w = sub(p, a);
    const t = dot(w, u);
    return { t, perp: len(sub(w, scale(u, t))) };
  };
  const mm = (v: number) => (v * s.modulo_mm).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  // C4: a esfera nova da ponta não pode cair em cima de outra (centros a menos de um diâmetro)
  if (!targetId) {
    const minD = s.esfera_diametro_mm / s.modulo_mm;
    for (const n of Object.values(model.nodes)) {
      if (n.id === fromId) continue;
      const gap = len(sub(n.pos, b));
      if (gap < minD) {
        const reach = len(sub(n.pos, a));
        return [
          `A ponta cairia a ${mm(gap)} mm de outra esfera. Para ligar nela, as esferas teriam de estar a ${mm(L)} mm; estão a ${mm(reach)} mm.`,
        ];
      }
    }
  }
  // C5: a peça não passa por dentro de uma esfera (folga = raio da esfera + raio da mola ou do cabo)
  const thinD = cable === "rope" ? Number(s.cabo_bolinha_mm ?? 2.4) : s.cabo_diametro_mm;
  const clear = (s.esfera_diametro_mm / 2 + (cable ? thinD : s.barra_diametro_mm) / 2) / s.modulo_mm;
  for (const n of Object.values(model.nodes)) {
    if (n.id === fromId || n.id === targetId || n.kind === "clip") continue; // o ponto de cabo é só um clip no cabo
    const { t, perp } = onSegment(n.pos);
    if (perp < clear && t > EPS && t < L - EPS) return ["A peça atravessaria uma esfera."];
  }
  // C7: a esfera nova da ponta não cai em cima de outra peça
  if (!targetId) {
    const hit = sphereOnMember(cat, model, b, fromId);
    if (hit) return [hit];
  }
  // C3: molas não se cruzam (nem mola com diagonal); duas diagonais podem se cruzar (cabos finos, em X)
  const rNew = ((cable ? thinD : s.barra_diametro_mm) / 2) / s.modulo_mm;
  for (const m of Object.values(model.members)) {
    if (m.a === fromId || m.b === fromId || (targetId && (m.a === targetId || m.b === targetId))) continue;
    const other = isThin(cat, m.code);
    if (cable && other) continue;
    const pa = model.nodes[m.a].pos;
    const pb = model.nodes[m.b].pos;
    if (samePos(pa, b, 1e-3) || samePos(pb, b, 1e-3) || samePos(pa, a, 1e-3) || samePos(pb, a, 1e-3)) continue;
    if (segSegDist(a, b, pa, pb) < rNew + radiusOf(cat, m.code) - 1e-6) {
      return [cable === "rope" ? "O cabo cruzaria uma barra." : cable ? "A diagonal cruzaria uma barra." : other ? `A barra cruzaria ${thinName(cat, m.code)}.` : "A barra cruzaria outra barra."];
    }
  }
  for (const m of Object.values(model.members)) {
    const sp = onSegment(model.nodes[m.a].pos);
    const sq = onSegment(model.nodes[m.b].pos);
    if (sp.perp > 1e-3 || sq.perp > 1e-3) continue;
    const lo = Math.max(0, Math.min(sp.t, sq.t));
    const hi = Math.min(L, Math.max(sp.t, sq.t));
    if (hi - lo > EPS) return ["Já existe uma peça nesse trecho."];
  }
  return [];
}

/** Passo de inclinação das barras (graus); 0 = só nos eixos. */
export const inclineStep = (cat: Catalog) => {
  const v = Number(cat.settings.passo_inclinacao_graus ?? 15);
  return Number.isFinite(v) && v > 0 && v < 90 ? v : 0;
};

/** A direção está num plano da estrutura (uma componente nula) num ângulo múltiplo do passo? */
export function inStepPlane(cat: Catalog, v: Vec3): boolean {
  const zero = v.map((c) => Math.abs(c) < 1e-6);
  if (zero.filter(Boolean).length !== 1) return zero.filter(Boolean).length === 2; // eixo
  const [i, j] = [0, 1, 2].filter((k) => !zero[k]);
  const ang = (Math.atan2(v[j], v[i]) * 180) / Math.PI;
  const step = inclineStep(cat);
  if (!step) return false;
  const r = ((ang % step) + step) % step;
  return Math.min(r, step - r) < 0.2;
}

/**
 * Diagonal num painel inclinado: as pontas estão à distância da diagonal de um retângulo a × b
 * e existe uma esfera num dos outros cantos desse retângulo (lados a e b, a 90°).
 */
export function inclinedPanel(model: Model, p: Vec3, q: Vec3, a: number, b: number, tol: number): boolean {
  if (Math.abs(len(sub(q, p)) - Math.hypot(a, b)) > tol) return false;
  return Object.values(model.nodes).some((k) => {
    const u = sub(k.pos, p);
    const v = sub(q, k.pos);
    const lu = len(u);
    const lv = len(v);
    const sizes = (Math.abs(lu - a) <= tol && Math.abs(lv - b) <= tol) || (Math.abs(lu - b) <= tol && Math.abs(lv - a) <= tol);
    return sizes && Math.abs(dot(u, v)) / (lu * lv) < 1e-3;
  });
}

// ---------------- Conflitos entre peças na mesma esfera / no mesmo vão ----------------

/** Ângulo (graus) abaixo do qual duas peças disputam o mesmo ponto de ligação na esfera. */
/** Raio da peça (módulos): mola ou cabo. */
const radiusOf = (cat: Catalog, code: string) =>
  (typeOf(cat, code) === "rope" ? Number(cat.settings.cabo_bolinha_mm ?? 2.4) : typeOf(cat, code) === "cable" ? cat.settings.cabo_diametro_mm : cat.settings.barra_diametro_mm) /
  2 / cat.settings.modulo_mm;
/** Folga entre o centro de uma esfera e o eixo de uma peça. */
const sphereClear = (cat: Catalog, code: string) => cat.settings.esfera_diametro_mm / 2 / cat.settings.modulo_mm + radiusOf(cat, code);

/** G12: menor ângulo entre uma mola presa na GC e a chapa (a base). 40° → até 50° a partir da vertical. */
export const gcMinBase = (cat: Catalog) => Number(cat.settings.gc_angulo_minimo_base_graus ?? 40);
/** Erro se a mola que sai da GC na direção `dir` fica baixa demais (null se está ok). */
function gcTiltError(cat: Catalog, dir: Vec3): string | null {
  const min = gcMinBase(cat);
  const elev = (Math.asin(Math.max(-1, Math.min(1, norm(dir)[1]))) * 180) / Math.PI; // ângulo com a chapa
  return elev < min - 0.5
    ? `Na ligação de base (GC) a mola faz no mínimo ${min}° com a chapa (até ${90 - min}° a partir da vertical); aqui seriam ${elev.toFixed(0)}° com a chapa.`
    : null;
}

/** C7: uma esfera em `p` (que não é ponta da peça) encostaria no meio de alguma peça? */
function sphereOnMember(cat: Catalog, model: Model, p: Vec3, skipNode?: string): string | null {
  for (const m of Object.values(model.members)) {
    if (m.a === skipNode || m.b === skipNode) continue;
    const a = model.nodes[m.a].pos;
    const b = model.nodes[m.b].pos;
    if (samePos(a, p, 1e-3) || samePos(b, p, 1e-3)) continue;
    if (pointSegDist(p, a, b) < sphereClear(cat, m.code) - 1e-6) {
      return isThin(cat, m.code) ? `A esfera ficaria em cima de ${thinName(cat, m.code)}.` : "A esfera ficaria em cima de uma barra.";
    }
  }
  return null;
}

/** Contornos das RC90 do modelo. */
const rc90Polys = (cat: Catalog, model: Model) =>
  Object.values(model.connectors)
    .filter((c) => isRigidConn(c.code) && model.nodes[c.node])
    .map((c) => ({ c, poly: rc90Outline(cat, model.nodes[c.node].pos, c.dirs, c.base) }));

const SAME_SPOT_DEG = 20;
const sameSpot = (a: Vec3, b: Vec3) => dot(norm(a), norm(b)) > Math.cos((SAME_SPOT_DEG * Math.PI) / 180);

/** A direção `c` (a partir da esfera) cai dentro do canto ocupado por uma RC90 (dirs = os dois lados do canto)? */
export function inRc90Corner(dirs: Vec3[], c: Vec3): boolean {
  if (dirs.length !== 2) return false;
  const n = norm(cross(dirs[0], dirs[1]));
  const u = norm(c);
  if (Math.abs(dot(u, n)) >= Math.sin((SAME_SPOT_DEG * Math.PI) / 180)) return false;
  // dentro da cunha entre as duas molas (a 90° é o mesmo que estar a menos de 90° das duas; vale para qualquer ângulo)
  const inPlane = norm(sub(u, scale(n, dot(u, n))));
  const ang = (a: Vec3, b: Vec3) => Math.acos(Math.max(-1, Math.min(1, dot(norm(a), norm(b)))));
  const wedge = ang(dirs[0], dirs[1]);
  const a0 = ang(inPlane, dirs[0]);
  const a1 = ang(inPlane, dirs[1]);
  return a0 > 1e-3 && a1 > 1e-3 && a0 + a1 <= wedge + 1e-6;
}

/** Direção, a partir de cada canto, do ponto onde a placa encosta na esfera (rumo ao centro da placa). */
function plateSpots(model: Model, cornerIds: string[]): Map<string, Vec3> {
  const ps = cornerIds.map((id) => model.nodes[id].pos);
  const c = polyCenter(ps);
  return new Map(cornerIds.map((id, i) => [id, norm(sub(c, ps[i]))]));
}

/**
 * L8: uma ligação e uma placa disputam o mesmo canto/lado da esfera?
 * - RC90: a placa encosta na esfera por dentro do canto da RC90 (no plano dele).
 * - CC/CC90: a placa está no plano do par de barras e do lado da peça (a ponte passaria dentro da placa).
 * `spot` = direção, a partir da esfera, do ponto onde a placa encosta (rumo ao centro); `normal` = normal da placa.
 */
export function connectorHitsPlate(c: { code: string; dirs: Vec3[]; side?: Vec3 }, spot: Vec3, normal: Vec3): boolean {
  if (isRigidConn(c.code)) return inRc90Corner(c.dirs, spot);
  const ax = c.dirs[0];
  const side = c.side;
  if (!ax || !side) return false;
  const n = norm(cross(ax, side));
  return Math.abs(dot(norm(normal), n)) > 0.9 && dot(norm(spot), side) > 0.2;
}

const plateNormal = (model: Model, corners: string[]) => {
  const p = corners.map((id) => model.nodes[id].pos);
  if (!isRectangle(p, 1e-2)) return polyNormal(p); // placa que não é retângulo (2.x)
  return norm(cross(sub(p[1], p[0]), sub(p[3], p[0])));
};

/** O segmento a–b atravessa o miolo da placa (cantos em ordem)? Barras no contorno não contam. */
export function segmentHitsPlate(a: Vec3, b: Vec3, corners: Vec3[]): boolean {
  // placa que não é retângulo (placa ajustável da 2.x): conta de polígono convexo, com a mesma margem
  if (!isRectangle(corners, 1e-2)) return segmentHitsPolygon(a, b, corners, 0.3);
  const [c0, c1, , c3] = corners;
  const eu = sub(c1, c0);
  const ev = sub(c3, c0);
  const lu = len(eu);
  const lv = len(ev);
  const u = scale(eu, 1 / lu);
  const v = scale(ev, 1 / lv);
  const n = norm(cross(u, v));
  const margin = 0.3;
  const inside = (p: Vec3) => {
    const w = sub(p, c0);
    const x = dot(w, u);
    const y = dot(w, v);
    return x > margin && x < lu - margin && y > margin && y < lv - margin;
  };
  const da = dot(sub(a, c0), n);
  const db = dot(sub(b, c0), n);
  const tol = 1e-3;
  if (Math.abs(da) < tol && Math.abs(db) < tol) {
    // no plano da placa: passa pelo miolo?
    return [0.25, 0.5, 0.75].some((t) => inside(add(a, scale(sub(b, a), t))));
  }
  if (da * db >= 0 || Math.abs(da) < tol || Math.abs(db) < tol) return false;
  return inside(add(a, scale(sub(b, a), da / (da - db))));
}

/** G6: nada deitado no nível da chapa (barras, diagonais ou placas horizontais em y = 0). */
const onGround = (...ps: Vec3[]) => ps.every((p) => Math.abs(p[1]) < EPS);

// ---------------- Barras e diagonais ----------------

export function validateMember(
  cat: Catalog, inv: InventoryConfig, model: Model, code: string, fromId: string, toPos: Vec3,
  opts: { free?: boolean } = {},
): Check {
  const s = cat.settings;
  const piece = cat.pieces[code];
  const from = model.nodes[fromId];
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!piece || (piece.type !== "bar" && piece.type !== "cable")) return result([`${code} não é barra nem diagonal.`]);
  if (!from) return result(["Nó de origem não existe."]);
  const cable = piece.type === "cable";
  // K7: o ponto de cabo só recebe cabos
  if (from.kind === "clip" || findNodeAt(model, toPos)?.kind === "clip") return result(["O ponto de cabo só recebe cabos."]);
  if (from.kind === "ring" || findNodeAt(model, toPos)?.kind === "ring") return result(["O anel de cabo só recebe cabos."]);

  const v = sub(toPos, from.pos);
  const L = len(v);
  if (L < EPS) return result(["A peça precisa de duas pontas diferentes."]);
  const tolM = s.tolerancia_encaixe_mm / s.modulo_mm;
  // direção nos eixos da chapa embaixo (chapa girada: os eixos giram junto)
  const fr = frameRadAt(cat, boardsOf(model), from.pos[0], from.pos[2]);
  const vLoc = fr ? (rotYRad(v, -fr).map((c) => (Math.abs(c) < 2e-3 ? 0 : c)) as Vec3) : v;
  const absC = vLoc.map(Math.abs);
  const nonZero = absC.filter((c) => c > EPS);

  if (!cable) {
    const span = piece.spanM?.[0] ?? 0;
    if (Math.abs(L - span) > tolM) errors.push(`A ${code} vence ${span} módulos; a distância é ${L.toFixed(2)}.`); // B1
    // B2: eixos, inclinação em passos (num plano da estrutura) ou fechando numa esfera existente
    // B2 (modo Livre: qualquer direção 3D)
    if (!opts.free && nonZero.length !== 1 && !findNodeAt(model, toPos) && !inStepPlane(cat, vLoc)) {
      errors.push(inclineStep(cat) ? `Barra inclinada só em passos de ${inclineStep(cat)}° nos planos da estrutura, ou fechando numa esfera.` : "Barra só na direção dos eixos, ou fechando numa esfera.");
    }
  } else {
    // D1: só no vão nominal, num plano ortogonal
    const [a, b] = piece.spanM ?? [0, 0];
    // D1: o cabo tem comprimento fixo; vale entre duas esferas que estejam exatamente à distância da diagonal
    // de um vão a × b, em qualquer direção (painéis inclinados, torres triangulares, contraventamento em altura)
    const diag = Math.hypot(a, b);
    if (Math.abs(L - diag) > tolM) {
      errors.push(`A ${code} tem ${(diag * s.modulo_mm).toFixed(1).replace(".", ",")} mm entre esferas (vão de ${a} × ${b}); aqui são ${(L * s.modulo_mm).toFixed(1).replace(".", ",")} mm.`);
    }
  }
  if (toPos[1] < -EPS) errors.push("A peça iria para baixo da chapa.");
  if (onGround(from.pos, toPos)) errors.push("Nada pode ficar deitado na chapa: comece pelos pilares."); // G6

  const target = findNodeAt(model, toPos);
  if (target && Object.values(model.members).some((m) => (m.a === fromId && m.b === target.id) || (m.b === fromId && m.a === target.id))) {
    return result(["Já existe uma peça entre essas duas esferas."]);
  }
  if (cable && !target) errors.push("A diagonal liga duas esferas que já existem."); // D5
  const dir = scale(v, 1 / L);
  if (!cable) errors.push(...angleErrors(cat, model, fromId, dir, "origem"));
  // G12: na GC a mola faz pelo menos gc_angulo_minimo_base_graus com a chapa (até 50° da vertical)
  if (!cable && from.kind === "support") {
    const e = gcTiltError(cat, dir);
    if (e) errors.push(e);
  }
  if (!cable && target?.kind === "support") {
    const e = gcTiltError(cat, scale(dir, -1));
    if (e) errors.push(e);
  }
  if (target) {
    if (target.id === fromId) errors.push("As duas pontas estão no mesmo nó.");
    if (!cable) errors.push(...angleErrors(cat, model, target.id, scale(dir, -1), "outra ponta"));
  }
  errors.push(...collisionErrors(cat, model, from.pos, toPos, fromId, target?.id, cable));
  // lado de esfera ocupado por CC/CC90
  const sideTaken = (nodeId: string, d: Vec3) =>
    Object.values(model.connectors).some((c) => c.node === nodeId && c.side && samePos(c.side, d, DIR_TOL));
  if (sideTaken(fromId, dir) || (target && sideTaken(target.id, scale(dir, -1)))) {
    errors.push("Esse lado da esfera está ocupado por uma ligação contínua.");
  }

  // placas: ninguém atravessa o miolo de uma placa (C2); a diagonal não usa o ponto da esfera onde a placa encosta (P5)
  for (const p of Object.values(model.plates)) {
    if (segmentHitsPlate(from.pos, toPos, p.corners.map((id) => model.nodes[id].pos))) {
      errors.push(cable ? "Há uma placa nesse vão: placa e diagonal usam os mesmos pontos das esferas." : "A peça atravessaria uma placa.");
      break;
    }
    if (cable) {
      const spots = plateSpots(model, p.corners);
      const at = (id: string | undefined, d: Vec3) => !!id && spots.has(id) && sameSpot(spots.get(id)!, d);
      if (at(fromId, dir) || at(target?.id, scale(dir, -1))) {
        errors.push("A diagonal usaria o mesmo ponto de ligação da placa na esfera.");
        break;
      }
    }
  }
  // L9: nenhuma peça passa por dentro de uma RC90
  for (const { poly } of rc90Polys(cat, model)) {
    if (segmentHitsPolygon(from.pos, toPos, poly)) {
      errors.push(cable ? "A diagonal passaria por dentro de uma RC90." : "A barra passaria por dentro de uma RC90.");
      break;
    }
  }
  // L7: a diagonal não sai pelo canto de uma RC90
  if (cable) {
    const blocked = (nodeId: string | undefined, d: Vec3) =>
      !!nodeId && Object.values(model.connectors).some((c) => c.node === nodeId && isRigidConn(c.code) && inRc90Corner(c.dirs, d));
    if (blocked(fromId, dir) || blocked(target?.id, scale(dir, -1))) errors.push("A diagonal sairia pelo canto de uma RC90: tire a RC90 ou use outro canto.");
  }

  errors.push(...stockErrors(cat, inv, model, code));
  if (!target && remaining(cat, inv, model, "C") < 1) errors.push("Acabaram as esferas (C) do estoque.");
  if (!target && toPos[1] < EPS) warnings.push("Esfera apoiada direto na chapa, sem ligação de base.");
  return result(errors, warnings);
}

// ---------------- Placas ----------------

export interface PlateGeom {
  /** retângulo do kit: origem, origem+u·a, origem+u·a+v·b, origem+v·b; placa criada (2.x): N cantos em ordem */
  corners: Vec3[];
  normal: Vec3;
}

/** Ordem dos cantos ao redor do retângulo. */
export function plateCorners(origin: Vec3, u: Vec3, a: number, v: Vec3, b: number): PlateGeom {
  const p1 = add(origin, scale(u, a));
  const p3 = add(origin, scale(v, b));
  return { corners: [origin, p1, add(p1, scale(v, b)), p3], normal: norm(cross(u, v)) };
}

/** Duas placas no mesmo plano (qualquer orientação) se sobrepõem? Eixos separadores = lados das duas. */
function platesOverlap(a: Vec3[], b: Vec3[]): boolean {
  if (!isRectangle(a, 1e-2) || !isRectangle(b, 1e-2)) return polygonsCross(a, b, 1e-3); // placa da 2.x
  const n = norm(cross(sub(a[1], a[0]), sub(a[3], a[0])));
  const n2 = norm(cross(sub(b[1], b[0]), sub(b[3], b[0])));
  if (Math.abs(Math.abs(dot(n, n2)) - 1) > DIR_TOL || Math.abs(dot(n, sub(b[0], a[0]))) > 1e-3) return false;
  const axes = [sub(a[1], a[0]), sub(a[3], a[0]), sub(b[1], b[0]), sub(b[3], b[0])].map(norm);
  return axes.every((ax) => {
    const pa = a.map((p) => dot(p, ax));
    const pb = b.map((p) => dot(p, ax));
    return Math.min(Math.max(...pa), Math.max(...pb)) - Math.max(Math.min(...pa), Math.min(...pb)) > 1e-3;
  });
}

/** Quatro pontos formam um retângulo a × b (em qualquer orientação), na ordem ao redor? */
export function isRect(c: Vec3[], a: number, b: number, tol: number): boolean {
  if (c.length !== 4) return false;
  const u = sub(c[1], c[0]);
  const v = sub(c[3], c[0]);
  const lu = len(u);
  const lv = len(v);
  const sizes = (Math.abs(lu - a) <= tol && Math.abs(lv - b) <= tol) || (Math.abs(lu - b) <= tol && Math.abs(lv - a) <= tol);
  return sizes && Math.abs(dot(u, v)) / (lu * lv) < 1e-3 && len(sub(add(c[0], add(u, v)), c[2])) <= tol;
}

export function validatePlate(cat: Catalog, inv: InventoryConfig, model: Model, code: string, g: PlateGeom, ignoreId?: string): Check {
  const s = cat.settings;
  const errors: string[] = [];
  const warnings: string[] = [];
  const piece = cat.pieces[code];
  if (!piece || piece.type !== "plate") return result([`${code} não é placa.`]);
  const nodes = g.corners.map((c) => findNodeAt(model, c));
  if (nodes.some((n) => !n)) errors.push("A placa precisa de uma esfera em cada um dos 4 cantos."); // P1
  if (nodes.some((n) => n && (n.kind === "clip" || n.kind === "ring"))) errors.push("A placa precisa de esferas nos cantos (anel e ponto de cabo só recebem cabos).");
  if (g.corners.some((c) => c[1] < -EPS)) errors.push("A placa iria para baixo da chapa.");
  if (onGround(...g.corners)) errors.push("Nada pode ficar deitado na chapa."); // G6
  if (nodes.every(Boolean)) {
    const key = plateKey(nodes.map((n) => n!.id));
    const [A, B] = piece.spanM ?? [0, 0];
    if (!isRect(g.corners, A, B, s.tolerancia_encaixe_mm / s.modulo_mm)) errors.push(`A ${code} precisa de 4 esferas num retângulo de ${A} × ${B} módulos.`); // P1
    for (const p of Object.values(model.plates)) {
      if (p.id === ignoreId) continue;
      if (plateKey(p.corners) === key) {
        errors.push("Já existe uma placa nesse vão."); // P4
        break;
      }
      if (platesOverlap(g.corners, p.corners.map((id) => model.nodes[id].pos))) {
        errors.push("Encosta em outra placa no mesmo plano.");
        break;
      }
    }
    // C2 / P5: barra atravessando o vão; diagonal no vão ou no ponto da esfera onde a placa encosta
    const ids0 = nodes.map((n) => n!.id);
    const spots = plateSpots(model, ids0);
    for (const m of Object.values(model.members)) {
      const isCable = cat.pieces[m.code]?.type === "cable";
      const pa = model.nodes[m.a].pos;
      const pb = model.nodes[m.b].pos;
      if (segmentHitsPlate(pa, pb, g.corners)) {
        errors.push(isCable ? "Há uma diagonal nesse vão: placa e diagonal usam os mesmos pontos das esferas." : typeOf(cat, m.code) === "rope" ? "Um cabo atravessa esse vão." : "Uma barra atravessa esse vão.");
        break;
      }
      if (isCable) {
        const d = norm(sub(pb, pa));
        if ((spots.has(m.a) && sameSpot(spots.get(m.a)!, d)) || (spots.has(m.b) && sameSpot(spots.get(m.b)!, scale(d, -1)))) {
          errors.push("Uma diagonal já usa o ponto da esfera onde a placa encostaria.");
          break;
        }
      }
    }
    // L8: ligação no canto/lado da esfera onde a placa encosta
    {
      const n0 = polyNormal(g.corners); // qualquer número de cantos
      const hit = Object.values(model.connectors).find((c) => spots.has(c.node) && connectorHitsPlate(c, spots.get(c.node)!, n0));
      if (hit) errors.push(`Há uma ${hit.code} nesse canto da placa: tire a ligação ou use outro vão.`);
    }
    // P3: barras do contorno recomendadas
    const ids = nodes.map((n) => n!.id);
    const edges = [0, 1, 2, 3].filter((i) => {
      const a = ids[i];
      const b = ids[(i + 1) % 4];
      return !Object.values(model.members).some((m) => isBarM(cat)(m) && ((m.a === a && m.b === b) || (m.a === b && m.b === a)));
    });
    if (edges.length) warnings.push("Placa sem barras em todo o contorno: menos estável.");
  }
  if (!ignoreId) errors.push(...stockErrors(cat, inv, model, code));
  return result(errors, warnings);
}

/**
 * Placa de N lados (placa ajustável da 2.x, P2/P7): as esferas `ids`, em ordem ao redor. Plana (X7), convexa (as
 * contas de colisão das placas supõem convexa; a côncava fica para depois), sem esferas repetidas, sem barra
 * atravessando o miolo, sem diagonal ou ligação no ponto onde ela encosta na esfera (P5, L8) e sem outra placa
 * no mesmo lugar (P4).
 */
export function validatePolyPlate(cat: Catalog, model: Model, ids: string[]): Check {
  const s = cat.settings;
  const errors: string[] = [];
  const warnings: string[] = [];
  if (ids.length < 3) return result(["A placa precisa de pelo menos 3 esferas."]);
  if (new Set(ids).size !== ids.length) return result(["Cada esfera entra uma vez só no contorno da placa."]);
  const nodes = ids.map((id) => model.nodes[id]);
  if (nodes.some((n) => !n)) return result(["A placa precisa de uma esfera em cada canto."]);
  if (nodes.some((n) => n.kind === "clip" || n.kind === "ring")) errors.push("A placa precisa de esferas nos cantos (anel e ponto de cabo só recebem cabos).");
  const ps = nodes.map((n) => n.pos);
  const tol = s.tolerancia_encaixe_mm / s.modulo_mm;
  if (!isPlanar(ps, tol)) return result(["As esferas não estão no mesmo plano: a placa é sempre plana (X7)."]);
  const { pts } = polyTo2D(ps);
  if (!isSimple2(pts)) return result(["Os lados da placa se cruzariam: clique as esferas na ordem, em volta do contorno."]);
  if (!isConvex2(pts)) return result(["Por enquanto a placa ajustável precisa ser convexa (sem cantos para dentro)."]);
  if (ps.some((p) => p[1] < -EPS)) errors.push("A placa iria para baixo da chapa.");
  if (onGround(...ps)) errors.push("Nada pode ficar deitado na chapa."); // G6
  // uma esfera no meio do vão (no plano da placa) ficaria dentro dela
  const f2 = polyTo2D(ps);
  const inner = Object.values(model.nodes).find((nd) => {
    if (ids.includes(nd.id)) return false;
    const d = sub(nd.pos, f2.origin);
    return Math.abs(dot(d, f2.n)) < 0.3 && inside2D(pts, [dot(d, f2.ex), dot(d, f2.ey)]);
  });
  if (inner) errors.push("Há uma esfera dentro desse vão: a placa passaria por ela.");
  const key = plateKey(ids);
  for (const p of Object.values(model.plates)) {
    if (plateKey(p.corners) === key) {
      errors.push("Já existe uma placa nesse vão."); // P4
      break;
    }
    if (polygonsCross(ps, p.corners.map((id) => model.nodes[id].pos), 1e-3)) {
      errors.push("Encosta em outra placa no mesmo plano.");
      break;
    }
  }
  const spots = plateSpots(model, ids);
  for (const m of Object.values(model.members)) {
    const isCable = cat.pieces[m.code]?.type === "cable";
    const pa = model.nodes[m.a].pos;
    const pb = model.nodes[m.b].pos;
    if (segmentHitsPolygon(pa, pb, ps, 0.3)) {
      errors.push(isCable ? "Há uma diagonal nesse vão: placa e diagonal usam os mesmos pontos das esferas." : typeOf(cat, m.code) === "rope" ? "Um cabo atravessa esse vão." : "Uma barra atravessa esse vão.");
      break;
    }
    if (isCable) {
      const d = norm(sub(pb, pa));
      if ((spots.has(m.a) && sameSpot(spots.get(m.a)!, d)) || (spots.has(m.b) && sameSpot(spots.get(m.b)!, scale(d, -1)))) {
        errors.push("Uma diagonal já usa o ponto da esfera onde a placa encostaria.");
        break;
      }
    }
  }
  const n0 = polyNormal(ps);
  const hit = Object.values(model.connectors).find((c) => spots.has(c.node) && connectorHitsPlate(c, spots.get(c.node)!, n0));
  if (hit) errors.push(`Há uma ${hit.code} num canto da placa: tire a ligação ou escolha outras esferas.`);
  // P3: barras do contorno recomendadas
  const open = ids.some((a, i) => {
    const b = ids[(i + 1) % ids.length];
    return !Object.values(model.members).some((m) => isBarM(cat)(m) && ((m.a === a && m.b === b) || (m.a === b && m.b === a)));
  });
  if (open) warnings.push("Placa sem barras em todo o contorno: menos estável.");
  return result(errors, warnings);
}

// ---------------- Ligações ----------------

export interface ConnectorSpec {
  code: string;
  node: string;
  dirs: Vec3[];
  base?: boolean;
  side?: Vec3;
}

const sameDirs = (a: Vec3[], b: Vec3[]) =>
  a.length === b.length && a.every((d) => b.some((e) => samePos(d, e, DIR_TOL)));

export function validateConnector(cat: Catalog, inv: InventoryConfig, model: Model, spec: ConnectorSpec): Check {
  const errors: string[] = [];
  const n = model.nodes[spec.node];
  if (!n) return result(["Escolha uma esfera."]);
  if (n.kind === "clip" || n.kind === "ring") return result(["As ligações vão nas esferas (anel e ponto de cabo só recebem cabos)."]);
  const existing = Object.values(model.connectors).filter((c) => c.node === spec.node);
  const barAlong = (d: Vec3) => !!memberAlong(model, spec.node, d, isBarM(cat));
  if (isRigidConn(spec.code)) {
    // RC90 do kit, ou RC de qualquer ângulo criada na 2.x (geometry.angleDeg)
    const want = spec.code === "RC90" ? 90 : Number(cat.pieces[spec.code]?.geometry?.angleDeg);
    const got = spec.dirs.length === 2 ? (Math.acos(Math.max(-1, Math.min(1, dot(norm(spec.dirs[0]), norm(spec.dirs[1]))))) * 180) / Math.PI : NaN;
    if (spec.base) {
      // L3/L11: entre a chapa (o lado da RC, na horizontal) e a mola que sai da GC, no ângulo da peça
      const d = spec.dirs[0] ?? UP;
      const side = spec.dirs[1];
      const atPlate = side ? (Math.acos(Math.max(-1, Math.min(1, dot(norm(d), norm(side))))) * 180) / Math.PI : NaN;
      if (n.kind !== "support" || !barAlong(d)) errors.push(spec.code === "RC90" ? "Na ligação de base, a RC90 precisa de um pilar subindo." : `Na ligação de base, a ${spec.code} precisa de uma mola saindo da GC.`);
      else if (!side || Math.abs(side[1]) > 1e-6 || Math.abs(dot(norm(side), cross(UP, d))) > 1e-3) errors.push("A RC na base fica no plano da mola, de um lado dela.");
      else if (!(Math.abs(atPlate - want) <= (spec.code === "RC90" ? 0.5 : 0.06))) {
        errors.push(spec.code === "RC90" ? "A RC90 na base precisa do pilar a 90° da chapa (em pé)." : `A ${spec.code} é de ${String(want).replace(".", ",")}°; a mola faz ${atPlate.toFixed(1).replace(".", ",")}° com a chapa desse lado.`);
      }
    } else if (spec.dirs.length !== 2 || !spec.dirs.every(barAlong)) {
      errors.push(`A ${spec.code} vai no canto entre duas barras.`); // L1
    } else if (!(Math.abs(got - want) <= (spec.code === "RC90" ? 0.5 : 0.06))) {
      errors.push(spec.code === "RC90" ? "A RC90 vai no canto entre duas barras a 90°." : `A ${spec.code} é de ${String(want).replace(".", ",")}°; as barras estão a ${got.toFixed(1).replace(".", ",")}°.`); // L1
    }
    const same = existing.find((c) => isRigidConn(c.code) && !!c.base === !!spec.base && sameDirs(c.dirs, spec.dirs));
    if (same) errors.push(`Esse canto já tem uma ${same.code}.`); // L2
    // L9: a RC90 não cruza outra RC90 nem uma peça (de qualquer esfera)
    if (spec.dirs.length === 2) {
      const poly = rc90Outline(cat, n.pos, spec.dirs, spec.base);
      if (rc90Polys(cat, model).some((o) => !(o.c.node === spec.node && !!o.c.base === !!spec.base && sameDirs(o.c.dirs, spec.dirs)) && polygonsCross(poly, o.poly))) {
        errors.push(`Essa ${spec.code} cruzaria outra ligação rígida.`);
      }
      const hitM = Object.values(model.members).find((m) => segmentHitsPolygon(model.nodes[m.a].pos, model.nodes[m.b].pos, poly));
      if (hitM) errors.push(isThin(cat, hitM.code) ? `${thinName(cat, hitM.code).replace(/^u/, "U")} passa por esse canto: a ${spec.code} não cabe.` : `Uma barra passa por esse canto: a ${spec.code} não cabe.`);
    }
    // L7: canto por onde sai uma diagonal não recebe RC90
    const cables = membersAt(model, spec.node).filter((m) => isThin(cat, m.code));
    const out = cables.find((m) => inRc90Corner(spec.dirs, directionFrom(model, m, spec.node)));
    if (out) errors.push(`Nesse canto sai ${thinName(cat, out.code)}: a ${spec.code} não cabe.`);
  } else if (spec.code === "CC" || spec.code === "CC90") {
    const ax = spec.dirs[0];
    if (!ax || !barAlong(ax) || !barAlong(scale(ax, -1))) errors.push(`A ${spec.code} precisa de duas barras alinhadas no nó.`);
    const side = spec.side;
    if (!side || Math.abs(dot(side, ax)) > DIR_TOL) errors.push("Escolha um lado da esfera perpendicular às barras.");
    else if (barAlong(side)) errors.push("Esse lado tem uma barra transversal: a ligação não cabe."); // L6
    // L4: uma peça por lado da esfera; o mesmo par pode ter CC em vários lados
    const onSide = (c: { side?: Vec3 }) => !!side && !!c.side && samePos(c.side, side, DIR_TOL);
    const cc = existing.filter((c) => c.code === "CC");
    const sameAxis = (c: { dirs: Vec3[] }) => Math.abs(dot(c.dirs[0], ax)) > 1 - DIR_TOL;
    const cc90 = existing.filter((c) => c.code === "CC90");
    if (spec.code === "CC" && side) {
      const same = cc.find(onSide);
      if (same) {
        errors.push(sameAxis(same) ? "Esse lado já tem uma CC." : "Nesse lado já há uma CC no outro par: use a CC90 por cima dela.");
      }
      // a CC entra por baixo de uma CC90 do outro par (em cruz); no mesmo par, não cabe
      const top = cc90.find(onSide);
      if (top && sameAxis(top)) errors.push("Esse lado já tem uma CC90 nesse par.");
    }
    if (spec.code === "CC90" && side) {
      // L5 (1.10.8): sozinha, a CC90 faz o papel da CC; com uma CC do outro par no mesmo lado, vai em cruz por cima dela
      const under = cc.find(onSide);
      if (under && sameAxis(under)) errors.push("Esse lado já tem uma CC nesse par: a CC90 vai em cruz, por cima de uma CC do outro par.");
      if (cc90.some(onSide)) errors.push("Esse lado já tem uma CC90.");
    }
  } else {
    errors.push(`${spec.code} não é uma ligação.`);
  }
  // L8: placa encostando na esfera pelo mesmo canto/lado
  for (const p of Object.values(model.plates)) {
    if (!p.corners.includes(spec.node)) continue;
    const spot = plateSpots(model, p.corners).get(spec.node)!;
    if (connectorHitsPlate(spec, spot, plateNormal(model, p.corners))) {
      errors.push(isRigidConn(spec.code) ? `Nesse canto há uma placa: a ${spec.code} não cabe.` : `Nesse lado há uma placa: a ${spec.code} não cabe.`);
      break;
    }
  }
  errors.push(...stockErrors(cat, inv, model, spec.code));
  return result(errors);
}

/** Depois de mover ou girar uma estrutura: tudo continua válido? */
export function validateMovedModel(cat: Catalog, model: Model, moved: Set<string>): Check {
  const errors: string[] = [];
  for (const id of moved) {
    const n = model.nodes[id];
    if (n.pos[1] < -EPS) errors.push("A estrutura iria para baixo da chapa.");
    if (n.kind === "support") {
      const c = validateSupport(cat, { kits: {}, unlimited: true }, model, n.pos, moved);
      errors.push(...c.errors);
    }
    for (const o of Object.values(model.nodes)) {
      if (o.id !== id && !moved.has(o.id) && len(sub(o.pos, n.pos)) < cat.settings.esfera_diametro_mm / cat.settings.modulo_mm) {
        errors.push("Bateria em outra esfera.");
      }
    }
  }
  // C7: esfera movida em cima de uma peça parada (ou o contrário)
  for (const id of moved) {
    const n = model.nodes[id];
    const fixed = { ...model, members: Object.fromEntries(Object.entries(model.members).filter(([, m]) => m.a !== id && m.b !== id)) };
    const hit = sphereOnMember(cat, fixed, n.pos);
    if (hit) errors.push(hit);
  }
  // L9: RC90 que se mexem não cruzam outras RC90 nem peças
  const polys = rc90Polys(cat, model);
  for (let i = 0; i < polys.length; i++) {
    const mi = moved.has(polys[i].c.node);
    for (let j = i + 1; j < polys.length; j++) {
      if ((mi || moved.has(polys[j].c.node)) && polygonsCross(polys[i].poly, polys[j].poly)) errors.push("Uma RC90 cruzaria outra RC90.");
    }
    for (const m of Object.values(model.members)) {
      if (!mi && !moved.has(m.a) && !moved.has(m.b)) continue;
      if (segmentHitsPolygon(model.nodes[m.a].pos, model.nodes[m.b].pos, polys[i].poly)) errors.push("Uma peça passaria por dentro de uma RC90.");
    }
  }
  for (const m of Object.values(model.members)) {
    if (!moved.has(m.a) && !moved.has(m.b)) continue;
    const a = model.nodes[m.a].pos;
    const b = model.nodes[m.b].pos;
    if (onGround(a, b)) errors.push("Uma peça ficaria deitada na chapa.");
    if (typeOf(cat, m.code) === "bar") {
      for (const [end, other] of [[m.a, b], [m.b, a]] as const) {
        if (model.nodes[end].kind !== "support") continue;
        const e = gcTiltError(cat, sub(other, model.nodes[end].pos));
        if (e) errors.push(e);
      }
    }
    const others = { ...model, members: Object.fromEntries(Object.entries(model.members).filter(([k]) => k !== m.id)) };
    errors.push(...collisionErrors(cat, others, a, b, m.a, m.b, typeOf(cat, m.code) === "rope" ? "rope" : typeOf(cat, m.code) === "cable"));
    if (typeOf(cat, m.code) === "rope" && !ropeInfo(cat, a, b, [ropeEndAt(model, m, m.a), ropeEndAt(model, m, m.b)])) {
      errors.push("Um cabo ficaria curto demais para as ligações das pontas.");
    }
  }
  return result([...new Set(errors)]);
}

/** Pares de esferas sobrepostas (centros a menos de um diâmetro): defeito de modelos feitos antes da regra C4. */
export function overlappingNodes(cat: Catalog, model: Model): [string, string][] {
  const minD = cat.settings.esfera_diametro_mm / cat.settings.modulo_mm;
  const ns = Object.values(model.nodes);
  const out: [string, string][] = [];
  for (let i = 0; i < ns.length; i++) {
    for (let j = i + 1; j < ns.length; j++) if (len(sub(ns[i].pos, ns[j].pos)) < minD) out.push([ns[i].id, ns[j].id]);
  }
  return out;
}

// ---------------- Cabo e enrijecedor (Kit 3) ----------------

/**
 * K1–K6: cabo de bolinhas entre duas esferas que já existem (dois cliques). O pedaço sai da distância entre elas;
 * as ligações de cabo (CABLE C) e os clipes (CABLE CLIP C) das pontas entram sozinhos.
 */
export function validateRope(cat: Catalog, inv: InventoryConfig, model: Model, aId: string, bId: string): Check {
  const s = cat.settings;
  const errors: string[] = [];
  const A = model.nodes[aId];
  const B = model.nodes[bId];
  if (!A || !B) return result(["Escolha duas esferas."]);
  if (aId === bId) return result(["Escolha outra esfera para a outra ponta do cabo."]);
  if (Object.values(model.members).some((m) => (m.a === aId && m.b === bId) || (m.a === bId && m.b === aId))) {
    return result(["Já existe uma peça entre essas duas esferas."]);
  }
  // K7: ponta num ponto de cabo (pendural): um clip por bolinha, e não liga um cabo nele mesmo
  const passing = (id: string) => new Set(membersAt(model, id).filter((m) => ropeEndAt(model, m, id) === "pass").map(chainOf));
  for (const n of [A, B]) {
    if (n.kind === "clip" && membersAt(model, n.id).some((m) => ropeEndAt(model, m, n.id) === "tap")) {
      return result(["Essa bolinha já prende outro cabo: escolha outra bolinha."]);
    }
  }
  if (A.kind === "clip" && B.kind === "clip" && [...passing(aId)].some((c) => passing(bId).has(c))) return result(["As duas pontas ficariam no mesmo cabo."]);
  const mclipDeg = Number(s.cabo_angulo_minimo_graus ?? 20);
  const ends: [RopeEnd, RopeEnd] = [nodeEnd(model, aId, B.pos, mclipDeg), nodeEnd(model, bId, A.pos, mclipDeg)];
  const fmt = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  // K1: comprimento mínimo (as duas ligações de cabo e os clipes já ocupam um tanto)
  const info = ropeInfo(cat, A.pos, B.pos, ends);
  if (!info) {
    const d = len(sub(B.pos, A.pos)) * s.modulo_mm;
    return result([`Curto demais para um cabo: as ligações das pontas pedem ${fmt(ropeMinMm(cat, ends))} mm entre os centros; aqui são ${fmt(d)} mm.`]);
  }
  if (onGround(A.pos, B.pos)) errors.push("Nada pode ficar deitado na chapa."); // G6
  // K2: lugar da CABLE C em cada esfera (ângulo mínimo com as outras peças); no ponto de cabo, o clip prende em qualquer ângulo
  const minA = Number(s.cabo_angulo_minimo_graus ?? 20);
  const d = norm(sub(B.pos, A.pos));
  for (const [id, dir] of [[aId, d], [bId, scale(d, -1)]] as const) {
    if (model.nodes[id].kind === "clip" || model.nodes[id].kind === "ring") continue; // clip e anel prendem em qualquer ângulo
    for (const m of membersAt(model, id)) {
      if (isRopeCode(cat, m.code)) continue; // outro cabo perto: os dois vão num clip múltiplo (K11), não bloqueia
      const ang = angleDeg(directionFrom(model, m, id), dir);
      if (ang < minA - 0.5) {
        errors.push(`O cabo ficaria a ${ang.toFixed(0)}° de outra peça na esfera (mínimo ${minA}°): a ligação de cabo não teria lugar.`);
        break;
      }
    }
    const rc = Object.values(model.connectors).find((c) => c.node === id && isRigidConn(c.code) && inRc90Corner(c.dirs, dir));
    if (rc) {
      errors.push(`O cabo sairia pelo canto de uma ${rc.code}.`);
    }
  }
  // K3: não atravessa esferas nem molas (pode cruzar diagonais e outros cabos)
  errors.push(...collisionErrors(cat, model, A.pos, B.pos, aId, bId, "rope"));
  // K4: não atravessa placas nem RC90
  if (Object.values(model.plates).some((p) => segmentHitsPlate(A.pos, B.pos, p.corners.map((id) => model.nodes[id].pos)))) errors.push("O cabo atravessaria uma placa.");
  if (rc90Polys(cat, model).some(({ poly }) => segmentHitsPolygon(A.pos, B.pos, poly))) errors.push("O cabo passaria por dentro de uma RC90.");
  // K5: estoque — cabo pelos rolos (plano de corte) e as peças das pontas (contadas com o cabo novo no modelo)
  if (!inv.unlimited) {
    const after: Model = { ...model, members: { ...model.members, _novo: { id: "_novo", code: ROPE, a: aId, b: bId } } };
    const rolls = available(cat, inv, ROPE);
    if (rolls < 1) errors.push("Não há cabo no estoque: o cabo vem no Kit 3.");
    else {
      const plan = ropePlan(cat, after);
      const cap = ballsPerRoll(ropeSpec(cat));
      // maior que um rolo: só com emenda (vários rolos)
      if (info.balls > cap && rolls < 2) errors.push(`Esse cabo pede ${info.balls} bolinhas; um rolo inteiro tem ${cap} (com emenda, precisa de mais rolos).`);
      else if (plan.rolls.length > rolls) {
        errors.push(`Acabou o cabo: esse pedaço (${info.balls} bolinhas) não cabe no que sobrou ${rolls > 1 ? `dos ${rolls} rolos` : "do rolo"}.`);
      }
    }
    const use = kit3Usage(cat, after);
    for (const code of [ROPE_CONN, ROPE_CLIP, ROPE_MCLIP, "RING-P", "RING-M"]) {
      const have = available(cat, inv, code);
      if ((use[code] ?? 0) > have) errors.push(`Acabaram as ${cat.pieces[code]?.name ?? code} do estoque (${have} nos kits escolhidos).`);
    }
  }
  return result(errors);
}

/** K7: enrijecedor numa mola (clique na mola): B6 → BS6, B12 → BS12. Clicar numa mola enrijecida tira o enrijecedor. */
export function validateStiffener(cat: Catalog, inv: InventoryConfig, model: Model, memberId: string): Check & { code?: string; remove?: boolean } {
  const m = model.members[memberId];
  if (!m) return result(["Clique numa mola."]);
  if (typeOf(cat, m.code) !== "bar") return result([typeOf(cat, m.code) === "rope" ? "O enrijecedor vai numa mola, não no cabo." : "O enrijecedor vai numa mola, não na diagonal."]);
  const code = stiffenerFor(cat, m.code);
  if (!code) return result([`Não há enrijecedor para a ${m.code} (só para B6 e B12).`]);
  if (m.stiff) return { ...result([]), code, remove: true };
  const errors = inv.unlimited ? [] : remaining(cat, inv, model, code) < 1 ? [`Acabaram os enrijecedores ${code} do estoque.`] : [];
  return { ...result(errors), code };
}

/**
 * K10: anel de cabo (CABLE R) no ar. Fica acima da chapa, longe das esferas e de outros anéis (folga de uma esfera), e
 * conta no estoque (RING-P ou RING-M).
 */
export function validateRing(cat: Catalog, inv: InventoryConfig, model: Model, pos: Vec3, code: string, ignore?: string): Check {
  const s = cat.settings;
  const errors: string[] = [];
  if (pos[1] < 1 - EPS) errors.push("O anel fica no ar: pelo menos 1 módulo acima da chapa.");
  const minD = s.esfera_diametro_mm / s.modulo_mm;
  if (Object.values(model.nodes).some((n) => n.id !== ignore && len(sub(n.pos, pos)) < minD)) errors.push("Encostaria numa esfera ou em outro anel.");
  const hit = sphereOnMember(cat, model, pos);
  if (hit) errors.push(hit);
  if (!ignore) errors.push(...stockErrors(cat, inv, model, code));
  return result(errors);
}
