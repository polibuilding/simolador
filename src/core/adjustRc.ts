// RC de qualquer ângulo (2.x, plano §11.1, X2, X6): clicando em duas molas que saem da mesma esfera, nasce uma
// ligação rígida como a RC90, mas no ângulo das duas (código RC72.5, passo de 0,1°). Não existe à venda: o programa
// dá a peça para fabricar (a equipe vai imprimir as de ângulos notáveis). A 90°, é a RC90 do kit.
import { type Catalog, type PieceDef } from "./catalog";
import { addConnector, directionFrom, type Model } from "./model";
import { validateConnector, type Check } from "./rules";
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
