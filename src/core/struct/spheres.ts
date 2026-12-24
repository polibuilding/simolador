// Geometria universal (Fase R, passo R4; regra B7): esferas de referência para cúpulas e geodésicas.
//
// Numa geodésica, cada esfera nova liga em duas já colocadas, mas duas distâncias só dizem que ela está num
// círculo em volta delas. O que fixa o ponto é a cúpula: todas as esferas ficam numa mesma esfera de referência.
// Ela vem de dois jeitos:
//   - um anel de GC (cinco ou mais na mesma circunferência, como o polígono regular de E16): a cúpula que nasce
//     dele, com o centro no centro do anel (meia esfera: o anel é o equador);
//   - cinco ou mais esferas já colocadas, perto da de partida, numa mesma esfera (a cúpula que está sendo montada).
// O ponto novo é o encontro do círculo (as duas distâncias) com a esfera de referência.
//
// Desde a 3.2.2 (equipe 24/12) a montagem não usa isto: os pontos roxos saíram, porque os cantos de qualquer caixa também
// ficam numa mesma esfera e os pontos apareciam em toda montagem. Fica aqui para a nova montagem de cúpulas (plano §11.9).
import type { Catalog } from "../catalog";
import { add, cross, dot, len, norm, scale, sub, type Model, type MolaNode, type Vec3 } from "../model";

export interface RefSphere {
  o: Vec3;
  r: number;
  /** "anel": cúpula sobre um anel de GC; "esferas": esfera que passa pelas esferas já colocadas */
  from: "anel" | "esferas";
}

const ringCache = new WeakMap<Model, RefSphere[]>();

/** Circunferência (no plano horizontal das GC) por três pontos; null se alinhados. */
function circle2(a: Vec3, b: Vec3, c: Vec3): { o: Vec3; r: number } | null {
  const [ax, az, bx, bz, cx, cz] = [a[0], a[2], b[0], b[2], c[0], c[2]];
  const d = 2 * (ax * (bz - cz) + bx * (cz - az) + cx * (az - bz));
  if (Math.abs(d) < 1e-9) return null;
  const a2 = ax * ax + az * az;
  const b2 = bx * bx + bz * bz;
  const c2 = cx * cx + cz * cz;
  const ox = (a2 * (bz - cz) + b2 * (cz - az) + c2 * (az - bz)) / d;
  const oz = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d;
  return { o: [ox, a[1], oz], r: Math.hypot(ax - ox, az - oz) };
}

/** Anéis de GC: cinco ou mais na mesma circunferência (na mesma altura). Em cache por modelo. */
export function supportRings(cat: Catalog, model: Model): RefSphere[] {
  const c = ringCache.get(model);
  if (c) return c;
  const tol = cat.settings.tolerancia_encaixe_mm / cat.settings.modulo_mm;
  const gcs = Object.values(model.nodes).filter((n) => n.kind === "support").slice(0, 80);
  const out: RefSphere[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < gcs.length; i++) {
    for (let j = i + 1; j < gcs.length; j++) {
      for (let k = j + 1; k < gcs.length; k++) {
        const [a, b, d] = [gcs[i].pos, gcs[j].pos, gcs[k].pos];
        if (Math.abs(a[1] - b[1]) > tol || Math.abs(a[1] - d[1]) > tol) continue;
        const cc = circle2(a, b, d);
        if (!cc || cc.r > 60) continue;
        const key = [cc.o[0], cc.o[2], cc.r].map((v) => Math.round(v * 20)).join(",");
        if (seen.has(key)) continue;
        seen.add(key);
        const on = gcs.filter((g) => Math.abs(g.pos[1] - a[1]) <= tol && Math.abs(Math.hypot(g.pos[0] - cc.o[0], g.pos[2] - cc.o[2]) - cc.r) <= tol);
        if (on.length >= 5) out.push({ o: cc.o, r: cc.r, from: "anel" });
      }
    }
  }
  ringCache.set(model, out);
  return out;
}

/** Esfera por quatro pontos (fora de um plano); null se estão num plano. */
function sphere4(p: Vec3[]): { o: Vec3; r: number } | null {
  const [a, b, c, d] = p;
  const u = sub(b, a);
  const v = sub(c, a);
  const w = sub(d, a);
  const det = dot(u, cross(v, w));
  if (Math.abs(det) < 1e-6) return null;
  const s = (x: Vec3) => dot(x, x) / 2;
  // o − a = (s(u)·(v×w) + s(v)·(w×u) + s(w)·(u×v)) / det
  const o = add(a, scale(add(add(scale(cross(v, w), s(u)), scale(cross(w, u), s(v))), scale(cross(u, v), s(w))), 1 / det));
  return { o, r: len(sub(o, a)) };
}

/**
 * Esferas de referência que passam pela esfera de partida `A`: os anéis de GC e as esferas por cinco ou mais das
 * vizinhas (com a de partida).
 */
export function refSpheres(cat: Catalog, model: Model, A: MolaNode, neighbors: MolaNode[]): RefSphere[] {
  const tol = cat.settings.tolerancia_encaixe_mm / cat.settings.modulo_mm;
  const out = supportRings(cat, model).filter((s) => Math.abs(len(sub(A.pos, s.o)) - s.r) <= tol);
  const pts = [A, ...neighbors.slice(0, 8)].map((n) => n.pos);
  const seen = new Set(out.map((s) => s.o.map((v) => Math.round(v * 20)).join(",") + ":" + Math.round(s.r * 20)));
  for (let i = 1; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      for (let k = j + 1; k < pts.length; k++) {
        const s = sphere4([pts[0], pts[i], pts[j], pts[k]]);
        if (!s || s.r > 60) continue;
        const key = s.o.map((v) => Math.round(v * 20)).join(",") + ":" + Math.round(s.r * 20);
        if (seen.has(key)) continue;
        seen.add(key);
        const on = pts.filter((p) => Math.abs(len(sub(p, s.o)) - s.r) <= tol).length;
        if (on >= 5) out.push({ ...s, from: "esferas" });
      }
    }
  }
  return out;
}

/**
 * Pontos a `la` de `a` e a `lb` de `b` (um círculo) que ficam na esfera `s` (até dois pontos).
 */
export function circleOnSphere(a: Vec3, la: number, b: Vec3, lb: number, s: { o: Vec3; r: number }): Vec3[] {
  const d = len(sub(b, a));
  if (d < 1e-9 || la + lb <= d + 1e-9 || Math.abs(la - lb) >= d - 1e-9) return [];
  const u = scale(sub(b, a), 1 / d);
  const x = (la * la - lb * lb + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, la * la - x * x));
  const c = add(a, scale(u, x));
  // base do plano do círculo
  const t = Math.abs(u[1]) < 0.9 ? ([0, 1, 0] as Vec3) : ([1, 0, 0] as Vec3);
  const e1 = norm(cross(u, t));
  const e2 = cross(u, e1);
  const co = sub(c, s.o);
  const p = dot(co, e1);
  const q = dot(co, e2);
  const K = (s.r * s.r - dot(co, co) - h * h) / (2 * h);
  const m = Math.hypot(p, q);
  if (m < 1e-12 || Math.abs(K) > m + 1e-9) return [];
  const base = Math.atan2(q, p);
  const dth = Math.acos(Math.max(-1, Math.min(1, K / m)));
  const pts = [base + dth, base - dth].map((th) => add(c, add(scale(e1, h * Math.cos(th)), scale(e2, h * Math.sin(th)))));
  return dth < 1e-9 ? [pts[0]] : pts;
}
