// Regras do Kit 3: cabo (K1–K14), enrijecedor (K6) e ponto de cabo no ar (K10). (Saiu de rules.ts na 2.0.0-beta.24, R6.)
import { flatError } from "./flat";
import type { Catalog } from "./catalog";
import { segmentHitsPolygon } from "./geom";
import { type InventoryConfig, available, remaining } from "./inventory";
import { type Model, type Vec3, chainOf, directionFrom, EPS, isRigidConn, len, membersAt, norm, scale, sub } from "./model";
import { type RopeEnd, ballsPerRoll, isRopeCode, kit3Usage, nodeEnd, ROPE, ROPE_CLIP, ROPE_CONN, ROPE_MCLIP, ropeEndAt, ropeInfo, ropeMinMm, ropePlan, ropeSpec, stiffenerFor } from "./rope";
import { type Check, result, stockErrors, typeOf } from "./rules";
import { angleDeg, collisionErrors, inRc90Corner, onGround, rc90Polys, segmentHitsPlate, sphereOnMember } from "./rulesGeom";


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
    return result([`Curto demais para um cabo: pede ${fmt(ropeMinMm(cat, ends))} mm entre os centros; aqui são ${fmt(d)} mm.`]);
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
        errors.push(`O cabo ficaria a ${ang.toFixed(0)}° de outra peça (mínimo ${minA}°): não há lugar para a ligação.`);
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

export function validateStiffener(cat: Catalog, inv: InventoryConfig, model: Model, memberId: string): Check & { code?: string; remove?: boolean; } {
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
  const out2d = flatError(model, pos); // T2
  if (out2d) errors.push(out2d);
  if (pos[1] < 1 - EPS) errors.push("O anel fica no ar: pelo menos 1 módulo acima da chapa.");
  const minD = s.esfera_diametro_mm / s.modulo_mm;
  if (Object.values(model.nodes).some((n) => n.id !== ignore && len(sub(n.pos, pos)) < minD)) errors.push("Encostaria numa esfera ou em outro anel.");
  const hit = sphereOnMember(cat, model, pos);
  if (hit) errors.push(hit);
  if (!ignore) errors.push(...stockErrors(cat, inv, model, code));
  return result(errors);
}
