// Regras das placas: do kit (P1–P5) e de N lados (P6). (Saiu de rules.ts na 2.0.0-beta.24, R6.)
import type { Catalog } from "./catalog";
import { inside2D, isConvex2, isPlanar, isRectangle, isSimple2, polygonsCross, polyNormal, polyTo2D, segmentHitsPolygon } from "./geom";
import type { InventoryConfig } from "./inventory";
import { add, cross, DIR_TOL, dot, EPS, findNodeAt, len, norm, plateKey, scale, sub, type Model, type Vec3 } from "./model";
import { type Check, isBarM, result, stockErrors, typeOf } from "./rules";
import { connectorHitsPlate, onGround, plateSpots, sameSpot, segmentHitsPlate } from "./rulesGeom";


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
export function platesOverlap(a: Vec3[], b: Vec3[]): boolean {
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
