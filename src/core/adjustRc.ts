// RC de qualquer ângulo (2.x, plano §11.1, X2, X6): clicando em duas molas que saem da mesma esfera, nasce uma
// ligação rígida como a RC90, mas no ângulo das duas (código RC72.5, passo de 0,1°). Não existe à venda: o programa
// dá a peça para fabricar (a equipe vai imprimir as de ângulos notáveis). A 90°, é a RC90 do kit.
import { type Catalog, type PieceDef } from "./catalog";
import { addConnector, boardsOf, directionFrom, dot, norm, rotDir, UP, type Model, type Vec3 } from "./model";
import { frameRadAt } from "./boards";
import { validateConnector, type Check, type ConnectorSpec } from "./rules";
import { barPair } from "./pairs";
import { angleStep, KIT_X_COLOR, rcCode } from "./userPieces";
import { ADJ_RC, ensureAdjustable } from "./adjustable";
import type { InventoryConfig } from "./inventory";

/** Ângulo no passo do Kit X (0,1°, X2). */
export function rcAngle(cat: Catalog, deg: number): number {
  const s = angleStep(cat);
  return Math.round(Math.round(deg / s) * s * 1e6) / 1e6;
}

/** A peça RC de `deg` graus (para o catálogo da sessão). Massa: a da RC90 (2,2 g, pesagem de 13/11/2026). */
export function rcPiece(cat: Catalog, deg: number): PieceDef {
  const a = rcAngle(cat, deg);
  return {
    code: rcCode(cat, a),
    name: `RC ajustável ${String(a).replace(".", ",")}°`,
    type: "connector",
    spanM: null,
    geometry: { angleDeg: a },
    status: null,
    notes: "fabricar",
    origin: "user",
    parent: ADJ_RC,
    color: KIT_X_COLOR,
    weightG: cat.pieces.RC90?.weightG ?? 2.2,
  };
}

/**
 * Põe a RC entre as molas `barA` e `barB` (com uma esfera em comum), no ângulo delas. A 90° (dentro do passo), usa a
 * RC90 do kit; em outro ângulo, cria a RC ajustável. Entre 0° e o mínimo entre molas não cabe (N3); a 180° é CC.
 */
export function rcBetween(cat: Catalog, inv: InventoryConfig, model: Model, barA: string, barB: string): { model?: Model; piece?: PieceDef; check: Check; angle?: number } {
  const pr = barPair(cat, model, barA, barB);
  const fail = (e: string): { check: Check } => ({ check: { ok: false, errors: [e], warnings: [] } });
  if (!pr) return fail("Escolha duas molas que saem da mesma esfera.");
  const angle = rcAngle(cat, pr.angle);
  if (angle > 179) return fail("As duas molas estão alinhadas: aí vai uma CC (ligação contínua), não uma RC.");
  const kit = Math.abs(angle - 90) < angleStep(cat) / 2;
  const piece = kit ? cat.pieces.RC90 : rcPiece(cat, angle);
  if (!kit) ensureAdjustable(cat, piece); // fica no catálogo da sessão; só entra no arquivo se for usada
  const dirs = [directionFrom(model, model.members[barA], pr.common), directionFrom(model, model.members[barB], pr.common)];
  const spec = { code: piece.code, node: pr.common, dirs };
  const check = validateConnector(cat, kit ? inv : { ...inv, unlimited: true }, model, spec);
  if (!check.ok) return { check, angle, piece };
  return { model: addConnector(model, spec).model, piece, check, angle };
}

/**
 * Lados possíveis da RC na base (L11): a mola `barId` sai da GC `gcId`. Em pé, os 4 lados da chapa (como a RC90);
 * inclinada, o lado para onde ela tomba (ângulo agudo com a chapa) e o oposto (obtuso). Cada lado com o ângulo.
 */
export function baseSides(cat: Catalog, model: Model, gcId: string, barId: string): { side: Vec3; angle: number }[] {
  const gc = model.nodes[gcId];
  const m = model.members[barId];
  if (!gc || gc.kind !== "support" || !m || (m.a !== gcId && m.b !== gcId)) return [];
  const d = directionFrom(model, m, gcId);
  const h: Vec3 = [d[0], 0, d[2]];
  const deg = (a: Vec3, b: Vec3) => (Math.acos(Math.max(-1, Math.min(1, dot(norm(a), norm(b))))) * 180) / Math.PI;
  if (Math.hypot(h[0], h[2]) < 1e-6) {
    const fr = frameRadAt(cat, boardsOf(model), gc.pos[0], gc.pos[2]);
    return ([[1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1]] as Vec3[]).map((sd) => ({ side: rotDir(sd, fr), angle: 90 }));
  }
  const u = norm(h);
  const back: Vec3 = [-u[0], 0, -u[2]];
  return [{ side: u, angle: deg(d, u) }, { side: back, angle: deg(d, back) }];
}

/** Põe a RC na base: entre a chapa (lado `side`) e a mola `barId` da GC `gcId`. A 90° (mola em pé), a RC90 do kit. */
export function rcAtBase(cat: Catalog, inv: InventoryConfig, model: Model, gcId: string, barId: string, side: Vec3): { model?: Model; piece?: PieceDef; check: Check; angle?: number } {
  const m = model.members[barId];
  const fail = (e: string): { check: Check } => ({ check: { ok: false, errors: [e], warnings: [] } });
  if (!m || (m.a !== gcId && m.b !== gcId) || model.nodes[gcId]?.kind !== "support") return fail("Escolha uma mola que sai dessa GC.");
  if (cat.pieces[m.code]?.type !== "bar") return fail("A RC na base vai entre a chapa e uma mola (não uma diagonal ou cabo).");
  const d = directionFrom(model, m, gcId);
  const angle = rcAngle(cat, (Math.acos(Math.max(-1, Math.min(1, dot(d, norm(side))))) * 180) / Math.PI);
  const kit = Math.abs(angle - 90) < angleStep(cat) / 2;
  const piece = kit ? cat.pieces.RC90 : rcPiece(cat, angle);
  if (!kit) ensureAdjustable(cat, piece);
  const spec = { code: piece.code, node: gcId, dirs: [kit ? UP : d, side] as Vec3[], base: true };
  const check = validateConnector(cat, kit ? inv : { ...inv, unlimited: true }, model, spec);
  if (!check.ok) return { check, angle, piece };
  return { model: addConnector(model, spec).model, piece, check, angle };
}

/** Um canto onde cabe uma RC (2.x, 2.0.0-beta.8): entre duas molas de uma esfera, ou entre a chapa e a mola da GC. */
export type RcSpot = ({ kind: "pair"; node: string; a: string; b: string; at: Vec3 } | { kind: "base"; node: string; bar: string; side: Vec3; at: Vec3 }) & {
  /** a peça que vai nesse canto (RC90 ou a RC do ângulo) e a ligação pronta */
  code: string;
  spec: ConnectorSpec;
};

/**
 * Todos os cantos livres onde cabe uma RC (passa em validateConnector), com um ponto para marcar na cena: na
 * bissetriz do canto, a ~1 módulo da esfera. Barato: só pares de molas de cada esfera.
 */
export function rcSpots(cat: Catalog, inv: InventoryConfig, model: Model): RcSpot[] {
  const out: RcSpot[] = [];
  const bars = Object.values(model.members).filter((m) => cat.pieces[m.code]?.type === "bar");
  const at = new Map<string, string[]>();
  for (const m of bars) for (const id of [m.a, m.b]) (at.get(id) ?? at.set(id, []).get(id)!).push(m.id);
  const U = { ...inv, unlimited: true };
  for (const [node, ms] of at) {
    for (let i = 0; i < ms.length; i++) {
      for (let j = i + 1; j < ms.length; j++) {
        const r = rcBetween(cat, U, model, ms[i], ms[j]);
        if (!r.model) continue;
        const d1 = directionFrom(model, model.members[ms[i]], node);
        const d2 = directionFrom(model, model.members[ms[j]], node);
        const b = norm([d1[0] + d2[0], d1[1] + d2[1], d1[2] + d2[2]]);
        const p = model.nodes[node].pos;
        const c = Object.values(r.model.connectors).find((x) => !model.connectors[x.id])!;
        out.push({ kind: "pair", node, a: ms[i], b: ms[j], at: [p[0] + b[0], p[1] + b[1], p[2] + b[2]], code: c.code, spec: { code: c.code, node, dirs: c.dirs } });
      }
    }
    if (model.nodes[node]?.kind !== "support") continue;
    for (const m of ms) {
      for (const s of baseSides(cat, model, node, m)) {
        const rb = rcAtBase(cat, U, model, node, m, s.side);
        if (!rb.model) continue;
        const c = Object.values(rb.model.connectors).find((x) => !model.connectors[x.id])!;
        const d = directionFrom(model, model.members[m], node);
        const b = norm([d[0] + s.side[0], d[1] + s.side[1], d[2] + s.side[2]]);
        const p = model.nodes[node].pos;
        out.push({ kind: "base", node, bar: m, side: s.side, at: [p[0] + b[0] * 0.9, p[1] + 0.35 + b[1] * 0.9, p[2] + b[2] * 0.9], code: c.code, spec: { code: c.code, node, dirs: c.dirs, base: true } });
      }
    }
  }
  return out;
}
