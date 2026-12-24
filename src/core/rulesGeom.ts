// Contas de geometria das regras: ângulos entre peças, colisões (C1–C7), passos inclinados (B2), GC (G12), cantos de
// RC90 (L7–L9) e encontros com placas (L8, P5). (Saiu de rules.ts na 2.0.0-beta.24, R6.)
import type { Catalog } from "./catalog";
import { isRectangle, pointSegDist, polyCenter, polyNormal, rc90Outline, segmentHitsPolygon, segSegDist } from "./geom";
import { add, cross, directionFrom, dot, EPS, isRigidConn, len, membersAt, norm, samePos, scale, sub, type Model, type Vec3 } from "./model";
import { continuousOutline, continuousSize } from "./shapes";
import { isBarM, isThin, thinName, typeOf } from "./rules";


// ---------------- Geometria auxiliar ----------------

export function angleDeg(u: Vec3, v: Vec3) {
  const c = Math.max(-1, Math.min(1, dot(u, v) / (len(u) * len(v))));
  return (Math.acos(c) * 180) / Math.PI;
}
/** N3: ângulo mínimo entre barras no mesmo nó (diagonais são cabos finos e não entram nesta regra). */
export function angleErrors(cat: Catalog, model: Model, nodeId: string, dir: Vec3, where: string): string[] {
  const minA = cat.settings.angulo_minimo_membros_graus;
  for (const m of membersAt(model, nodeId)) {
    if (!isBarM(cat)(m)) continue;
    const a = angleDeg(directionFrom(model, m, nodeId), dir);
    if (a < minA - 0.5) return [`Ângulo de ${a.toFixed(0)}° com outra barra na ${where} (mínimo ${minA}°).`];
  }
  return [];
}
/** C1: o segmento não pode sobrepor um membro colinear nem atravessar um nó. */

export function collisionErrors(cat: Catalog, model: Model, a: Vec3, b: Vec3, fromId: string, targetId?: string, cable: boolean | "rope" = false): string[] {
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
          `A ponta cairia a ${mm(gap)} mm de outra esfera: para ligar, teriam de estar a ${mm(L)} mm (estão a ${mm(reach)}).`,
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

export const radiusOf = (cat: Catalog, code: string) => (typeOf(cat, code) === "rope" ? Number(cat.settings.cabo_bolinha_mm ?? 2.4) : typeOf(cat, code) === "cable" ? cat.settings.cabo_diametro_mm : cat.settings.barra_diametro_mm) /
  2 / cat.settings.modulo_mm;
/** Folga entre o centro de uma esfera e o eixo de uma peça. */
export const sphereClear = (cat: Catalog, code: string) => cat.settings.esfera_diametro_mm / 2 / cat.settings.modulo_mm + radiusOf(cat, code);
/** G12: menor ângulo entre uma mola presa na GC e a chapa (a base). 40° → até 50° a partir da vertical. */

export const gcMinBase = (cat: Catalog) => Number(cat.settings.gc_angulo_minimo_base_graus ?? 40);
/** Erro se a mola que sai da GC na direção `dir` fica baixa demais (null se está ok). */
export function gcTiltError(cat: Catalog, dir: Vec3): string | null {
  const min = gcMinBase(cat);
  const elev = (Math.asin(Math.max(-1, Math.min(1, norm(dir)[1]))) * 180) / Math.PI; // ângulo com a chapa
  return elev < min - 0.5
    ? `Na GC, a mola faz no mínimo ${min}° com a chapa; aqui seriam ${elev.toFixed(0)}°.`
    : null;
}
/** C7: uma esfera em `p` (que não é ponta da peça) encostaria no meio de alguma peça? */

export function sphereOnMember(cat: Catalog, model: Model, p: Vec3, skipNode?: string): string | null {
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

export const rc90Polys = (cat: Catalog, model: Model) => Object.values(model.connectors)
  .filter((c) => isRigidConn(c.code) && model.nodes[c.node])
  .map((c) => ({ c, poly: rc90Outline(cat, model.nodes[c.node].pos, c.dirs, c.base) }));
export const SAME_SPOT_DEG = 20;
export const sameSpot = (a: Vec3, b: Vec3) => dot(norm(a), norm(b)) > Math.cos((SAME_SPOT_DEG * Math.PI) / 180);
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

export function plateSpots(model: Model, cornerIds: string[]): Map<string, Vec3> {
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

export function connectorHitsPlate(c: { code: string; dirs: Vec3[]; side?: Vec3; }, spot: Vec3, normal: Vec3): boolean {
  if (isRigidConn(c.code)) return inRc90Corner(c.dirs, spot);
  const ax = c.dirs[0];
  const side = c.side;
  if (!ax || !side) return false;
  const n = norm(cross(ax, side));
  return Math.abs(dot(norm(normal), n)) > 0.9 && dot(norm(spot), side) > 0.2;
}
export const plateNormal = (model: Model, corners: string[]) => {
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

export const onGround = (...ps: Vec3[]) => ps.every((p) => Math.abs(p[1]) < EPS);

// ---------------- CC e CC90: espaço da peça (L6) ----------------
/** Quanto uma peça pode encostar na CC sem contar como cruzamento (mm): a folga do ímã e das medidas por foto. */
const CC_PLAY_MM = 0.5;

/** Distância (mm) de um ponto a um polígono no plano; 0 dentro dele. */
function polyDist2(poly: [number, number][], x: number, y: number): number {
  let inside = false;
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[j];
    const [bx, by] = poly[i];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    const l2 = (bx - ax) ** 2 + (by - ay) ** 2;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l2)) : 0;
    best = Math.min(best, Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)));
  }
  return inside ? 0 : best;
}

/**
 * L6 (3.1.3): a peça de `a` a `b`, com raio `r` (módulos), passa por dentro da CC/CC90? Usa a forma da peça (trapézio com
 * espessura), então pega também as molas inclinadas das treliças, em qualquer plano. As duas molas que a CC une não contam.
 */
export function segmentHitsCC(cat: Catalog, c: { code: string; dirs: Vec3[]; side?: Vec3 }, at: Vec3, a: Vec3, b: Vec3, r: number): boolean {
  if ((c.code !== "CC" && c.code !== "CC90") || !c.side || !c.dirs[0]) return false;
  const M = cat.settings.modulo_mm;
  const { length, width, thickness } = continuousSize(cat, c.code);
  const reach = Math.hypot(length / 2, cat.settings.barra_diametro_mm / 2 + width) + thickness;
  if (pointSegDist(at, a, b) * M > reach + r * M) return false;
  const u = norm(c.dirs[0]);
  const v = norm(c.side);
  const n = cross(u, v);
  const d = norm(sub(b, a));
  // as duas molas alinhadas que ela une
  if (Math.abs(dot(d, u)) > 1 - 1e-3 && pointSegDist(at, a, b) < 1e-3) return false;
  const outline = continuousOutline(cat, c.code);
  const L = len(sub(b, a));
  const t0 = dot(sub(at, a), d);
  const span = reach / M + r;
  const lo = Math.max(0, t0 - span);
  const hi = Math.min(L, t0 + span);
  const steps = Math.max(1, Math.ceil(((hi - lo) * M) / 0.5));
  for (let i = 0; i <= steps; i++) {
    const p = scale(sub(add(a, scale(d, lo + ((hi - lo) * i) / steps)), at), M);
    const out = Math.max(0, Math.abs(dot(p, n)) - thickness / 2);
    if (Math.hypot(polyDist2(outline, dot(p, u), dot(p, v)), out) < r * M - CC_PLAY_MM) return true;
    // cabo mais fino que a folga: conta quando o eixo entra na peça
    if (r * M <= CC_PLAY_MM && out === 0 && polyDist2(outline, dot(p, u), dot(p, v)) === 0) return true;
  }
  return false;
}

/** CCs do modelo que uma peça atravessa (id da CC e da peça). */
export function ccCrossings(cat: Catalog, model: Model, only?: Set<string>): { cc: string; member: string }[] {
  const out: { cc: string; member: string }[] = [];
  for (const c of Object.values(model.connectors)) {
    const n = model.nodes[c.node];
    if (!n || !c.side || isRigidConn(c.code)) continue;
    for (const m of Object.values(model.members)) {
      if (only && !only.has(c.node) && !only.has(m.a) && !only.has(m.b)) continue;
      if (segmentHitsCC(cat, c, n.pos, model.nodes[m.a].pos, model.nodes[m.b].pos, radiusOf(cat, m.code))) {
        out.push({ cc: c.id, member: m.id });
        break;
      }
    }
  }
  return out;
}
