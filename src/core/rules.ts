// Regras de encaixe. Numeração conforme docs/regras-de-encaixe.md.
// Nenhum número fixo aqui: tudo vem de catalog.settings (data/parametros.xlsx).
import type { Catalog } from "./catalog";
import { available, regulableOf, remaining, type InventoryConfig } from "./inventory";
import { adjustableNeeds } from "./adjustable";
import { boardAt, frameRadAt } from "./boards";
import { polygonsCross, rc90Outline, segmentHitsPolygon } from "./geom";
import { alongFlat, flatError, onFlat } from "./flat";
import { ropeEndAt, ropeInfo } from "./rope";
import {
  DIR_TOL, EPS, UP, type Model, boardsOf, type Vec3, type Member, cross, dot, findNodeAt, len, membersAt,
  directionFrom, memberAlong, norm, rotYRad, samePos, scale, sub, isRigidConn
} from "./model";
import { angleErrors, ccCrossings, collisionErrors, connectorHitsPlate, gcTiltError, inclineStep, inRc90Corner, inStepPlane, onGround, plateNormal, plateSpots, radiusOf, rc90Polys, sameSpot, segmentHitsCC, segmentHitsPlate, sphereOnMember } from "./rulesGeom";

export interface Check {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

export const result = (errors: string[], warnings: string[] = []): Check => ({ ok: errors.length === 0, errors, warnings });
export const typeOf = (cat: Catalog, code: string) => cat.pieces[code]?.type;
export const isBarM = (cat: Catalog) => (m: Member) => typeOf(cat, m.code) === "bar";
/** peças finas (diagonal ou cabo de bolinhas): podem se cruzar entre si, não com molas */
export const isThin = (cat: Catalog, code: string) => typeOf(cat, code) === "cable" || typeOf(cat, code) === "rope";
export const thinName = (cat: Catalog, code: string) => (typeOf(cat, code) === "rope" ? "um cabo" : "uma diagonal");

export function stockErrors(cat: Catalog, inv: InventoryConfig, model: Model, code: string): string[] {
  if (remaining(cat, inv, model, code) >= 1) return [];
  const reg = regulableOf(cat, code);
  return [reg ? regulableText(cat, reg, model) : `Acabaram as ${code} do estoque.`];
}

/** S6: barra criada que sai de uma regulável e já não tem regulável no Estoque (null se cabe ou se é fabricar). */
export function regulableBlock(cat: Catalog, inv: InventoryConfig, model: Model, code: string): string | null {
  const reg = inv.unlimited ? null : regulableOf(cat, code);
  return reg && remaining(cat, inv, model, code) < 1 ? regulableText(cat, reg, model) : null;
}

/** S6: a barra criada sai de uma regulável; os pacotes de Reguláveis do Estoque limitam quantas de cada modelo. */
function regulableText(cat: Catalog, reg: string, model: Model): string {
  // quantos pacotes a montagem pede com mais esta barra (cada pacote traz poucas de cada alcance)
  const per = Number(cat.settings.regulavel_pacote_por_modelo) || 2;
  const used = adjustableNeeds(cat, model).perModel[reg] ?? 0;
  const need = Math.ceil((used + 1) / per);
  return `Acabaram as ${reg} (alcance desta barra): precisa de ${need} ${need === 1 ? "pacote" : "pacotes"} de Reguláveis no Estoque.`;
}

/**
 * S4: por que o estoque segura a peça `code` (null se não segura). Acabou a própria peça, ou acabaram as esferas (C):
 * a barra até um ponto novo leva uma esfera, então ela só entra ligando duas esferas que já existem.
 */
export function stockBlock(cat: Catalog, inv: InventoryConfig, model: Model, code: string): string | null {
  if (inv.unlimited || !cat.pieces[code]) return null;
  const left = remaining(cat, inv, model, code);
  const reg = regulableOf(cat, code);
  if (left < 1 && reg) return regulableText(cat, reg, model);
  if (left < 1) return `Acabaram as ${code} do estoque (${available(cat, inv, code)} nos kits escolhidos). Aumente os kits no Estoque.`;
  if (cat.pieces[code].type === "bar" && remaining(cat, inv, model, "C") < 1) {
    return `Acabaram as esferas (C): a ${code} só liga duas esferas que já existem. Aumente os kits no Estoque.`;
  }
  return null;
}

// ---------------- Ligação de base (GC) ----------------

export function validateSupport(cat: Catalog, inv: InventoryConfig, model: Model, pos: Vec3, ignore: Set<string> = new Set()): Check {
  const s = cat.settings;
  const errors: string[] = [];
  const [x, y, z] = pos;
  const out2d = flatError(model, pos); // T2
  if (out2d) errors.push(out2d);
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

// ---------------- Barras e diagonais ----------------

/** Estoque para pôr mais uma peça: o que falta dela e as esferas que sobram (contado uma vez para muitas posições). */
export interface MemberStock {
  errors: string[];
  balls: number;
}
export const memberStock = (cat: Catalog, inv: InventoryConfig, model: Model, code: string): MemberStock => ({
  errors: stockErrors(cat, inv, model, code),
  balls: remaining(cat, inv, model, "C"),
});

export function validateMember(
  cat: Catalog, inv: InventoryConfig, model: Model, code: string, fromId: string, toPos: Vec3,
  opts: { free?: boolean; stock?: MemberStock } = {},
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
  const out2d = flatError(model, from.pos, toPos); // T2
  if (out2d) return result([out2d]);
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
  } else {
    // L6 (3.1.3): a peça inclinada também não passa por dentro de uma CC (treliças)
    const cc = Object.values(model.connectors).find((c) => model.nodes[c.node] && segmentHitsCC(cat, c, model.nodes[c.node].pos, from.pos, toPos, radiusOf(cat, code)));
    if (cc) errors.push(cable ? `A diagonal passaria por dentro de uma ${cc.code}.` : `A barra passaria por dentro de uma ${cc.code}.`);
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

  const stock = opts.stock ?? memberStock(cat, inv, model, code);
  errors.push(...stock.errors);
  if (!target && stock.balls < 1) errors.push("Acabaram as esferas (C) do estoque.");
  if (!target && toPos[1] < EPS) warnings.push("Esfera apoiada direto na chapa, sem ligação de base.");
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
      else if (side && !alongFlat(model, side)) errors.push("No modo 2D, a RC na base fica no plano da estrutura."); // T3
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
    else if (model.flat !== undefined && side[2] < -1e-3) errors.push(`No modo 2D, a ${spec.code} vai no plano da estrutura ou na frente dela.`); // T3
    else if (barAlong(side)) errors.push("Esse lado tem uma barra transversal: a ligação não cabe."); // L6
    else {
      // L6 (3.1.3): nem uma peça inclinada passando por dentro dela, como as molas das treliças
      const hit = Object.values(model.members).find((m) => segmentHitsCC(cat, spec, n.pos, model.nodes[m.a].pos, model.nodes[m.b].pos, radiusOf(cat, m.code)));
      if (hit) errors.push(isThin(cat, hit.code) ? `${thinName(cat, hit.code).replace(/^u/, "U")} passa por esse lado: a ${spec.code} não cabe.` : `Uma barra inclinada passa por esse lado: a ${spec.code} não cabe.`);
    }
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
    if (!onFlat(model, n.pos)) errors.push(flatError(model, n.pos)!); // T2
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
  // L6: uma peça que se mexe não entra numa CC (o que anda junto, inteiro, não muda)
  for (const x of ccCrossings(cat, model, moved)) {
    const m = model.members[x.member];
    if (![model.connectors[x.cc].node, m.a, m.b].every((id) => moved.has(id))) errors.push(`Uma peça passaria por dentro de uma ${model.connectors[x.cc].code}.`);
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

