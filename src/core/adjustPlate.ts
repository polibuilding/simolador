// Placa ajustável da 2.x (plano §11.1, X3, X7): clicando as esferas do contorno, nasce uma placa plana de N lados.
// A peça criada guarda o contorno (em módulos, no plano dela). Outra placa com o mesmo formato (mesmos lados e
// ângulos, em qualquer posição, girada ou espelhada) usa a mesma peça; formato novo ganha código novo: P5, P5-2…
import { type Catalog, type PieceDef } from "./catalog";
import { polyTo2D } from "./geom";
import { addPlate, type Model, type Vec3 } from "./model";
import { validatePolyPlate, type Check } from "./rules";
import { KIT_X_COLOR, plateCode } from "./userPieces";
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
  return {
    code: plateCode(cat, n),
    name: `Placa ajustável de ${n} lados`,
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

/** Põe a placa ajustável nas esferas `ids` (em ordem ao redor). A peça entra no catálogo da sessão. */
export function addPolyPlate(cat: Catalog, model: Model, ids: string[]): { model?: Model; piece?: PieceDef; check: Check } {
  const check = validatePolyPlate(cat, model, ids);
  if (!check.ok) return { check };
  const piece = polyPlatePiece(cat, ids.map((id) => model.nodes[id].pos));
  ensureAdjustable(cat, piece);
  return { model: addPlate(model, piece.code, ids).model, piece, check };
}
