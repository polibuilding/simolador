// Estabilidade com tirantes (Fase R, passo R1; 2.0.0-beta.20, regra E2i).
//
// Diagonais, tirantes e cabos só trabalham à tração: não deixam as duas esferas se afastarem, mas deixam chegar
// mais perto (afrouxam). O ímã da ponta desliza em volta da esfera, então o tirante sempre puxa na linha entre os
// centros. Para a estabilidade, isso é um vínculo de UM LADO SÓ:
//
//   movimentos possíveis v = os do resto da estrutura (molas, ligações, placas: `mobility`, já com o teste finito)
//                            que não esticam nenhum tirante esticado:  gᵢ · v ≤ 0  (gᵢ = direção do tirante i)
//
// Escrevendo v = B·α (B = base dos movimentos de verdade), fica o cone A·α ≤ 0, com A = G·B. Daí saem três casos:
//   - mecanismo nos dois sentidos: movimentos que não mudam o comprimento de tirante nenhum (A·α = 0);
//     contados tratando os tirantes esticados como molas (`dofTied`);
//   - estável só para um lado: há movimento que só AFROUXA tirantes (A·α ≤ 0 com algum < 0). Uma programação
//     linear pequena acha (ou não) esse movimento (`coneMin`);
//   - estável: nenhum dos dois.
import type { Catalog } from "./catalog";
import { buildMech, mechComponent, mobility, newtonProject, type Mech } from "./mechanism";
import type { Model } from "./model";

/** Tirantes esticados viram vínculos de distância (para contar o que eles não seguram de jeito nenhum). */
export function withTies(mech: Mech): Mech {
  return { ...mech, dists: [...mech.dists, ...mech.ties.filter((t) => t.taut !== false).map((t) => ({ a: t.a, b: t.b, L: t.L, ref: t.member }))] };
}

/** Gradiente do comprimento de cada tirante esticado, nas coordenadas de todas as esferas (3 por esfera). */
function tieRows(mech: Mech, x: Float64Array): { rows: number[][]; members: string[] } {
  const rows: number[][] = [];
  const members: string[] = [];
  const n = mech.ids.length;
  for (const t of mech.ties) {
    if (t.taut === false) continue;
    const d = [0, 1, 2].map((k) => x[3 * t.b + k] - x[3 * t.a + k]);
    const L = Math.hypot(d[0], d[1], d[2]) || 1;
    const r = new Array(3 * n).fill(0);
    for (let k = 0; k < 3; k++) (r[3 * t.b + k] += d[k] / L), (r[3 * t.a + k] -= d[k] / L);
    rows.push(r);
    members.push(t.member);
  }
  return { rows, members };
}

const dotv = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i], 0);

/**
 * Confere com um passo de verdade um movimento de primeira ordem que só afrouxa tirantes: anda um pouco nele,
 * volta aos vínculos (molas, ligações, placas) e vê se ele sobreviveu sem esticar tirante nenhum.
 */
function survives(mech: Mech, x: Float64Array, v: number[]): boolean {
  const big = Math.max(1e-12, ...v.map(Math.abs));
  const s = 0.05 / big;
  const xt = Float64Array.from(x, (xi, i) => xi + s * v[i]);
  const w = Float64Array.from(mech.fixed, (f) => (f ? 0 : 1));
  if (!(newtonProject(mech, xt, w) < 1e-8)) return false;
  let moved = 0;
  for (let i = 0; i < xt.length; i++) moved = Math.max(moved, Math.abs(xt[i] - x[i]));
  if (moved < 0.3 * 0.05) return false; // a projeção desfez o movimento: só existia no infinitesimal
  const tol = 1e-4;
  return mech.ties.every((t) => t.taut === false || Math.hypot(...[0, 1, 2].map((k) => xt[3 * t.b + k] - xt[3 * t.a + k])) <= t.L + tol);
}

/**
 * Programação linear pequena: mínimo de c·α com A·α ≤ 0 e |α|₁ ≤ 1 (o cone, cortado para ficar limitado).
 * α = p − q, p, q ≥ 0; folgas s ≥ 0 em A(p − q) + s = 0 e r ≥ 0 em Σp + Σq + r = 1. Começa com p = q = 0 (viável);
 * simplex com a regra de Bland (não entra em ciclo). Devolve o valor e o α.
 */
export function coneMin(c: number[], A: number[][]): { value: number; alpha: number[] } {
  const k = c.length;
  const m = A.length;
  const cols = 2 * k + m + 1;
  // tableau: m + 1 linhas de restrição, cada uma com `cols` coeficientes e o lado direito no fim
  const T: number[][] = [];
  for (let i = 0; i < m; i++) {
    const row = new Array(cols + 1).fill(0);
    for (let j = 0; j < k; j++) (row[j] = A[i][j]), (row[k + j] = -A[i][j]);
    row[2 * k + i] = 1;
    T.push(row);
  }
  const norm = new Array(cols + 1).fill(0);
  for (let j = 0; j < 2 * k; j++) norm[j] = 1;
  norm[cols - 1] = 1;
  norm[cols] = 1;
  T.push(norm);
  const cost = new Array(cols).fill(0);
  for (let j = 0; j < k; j++) (cost[j] = c[j]), (cost[k + j] = -c[j]);
  const basis = [...Array(m).keys()].map((i) => 2 * k + i).concat([cols - 1]);
  const eps = 1e-10;
  for (let it = 0; it < 500; it++) {
    // custos reduzidos: c_j − c_B·B⁻¹a_j (o tableau já está em B⁻¹)
    let enter = -1;
    for (let j = 0; j < cols; j++) {
      if (basis.includes(j)) continue;
      let rc = cost[j];
      for (let i = 0; i < T.length; i++) rc -= cost[basis[i]] * T[i][j];
      if (rc < -eps) {
        enter = j; // Bland: o primeiro que melhora
        break;
      }
    }
    if (enter < 0) break;
    let leave = -1;
    let best = Infinity;
    for (let i = 0; i < T.length; i++) {
      if (T[i][enter] > eps) {
        const ratio = T[i][cols] / T[i][enter];
        if (ratio < best - eps || (Math.abs(ratio - best) <= eps && basis[i] < basis[leave])) (best = ratio), (leave = i);
      }
    }
    if (leave < 0) break; // não acontece: o problema é limitado
    const pv = T[leave][enter];
    for (let j = 0; j <= cols; j++) T[leave][j] /= pv;
    for (let i = 0; i < T.length; i++) {
      if (i === leave || Math.abs(T[i][enter]) < 1e-15) continue;
      const f = T[i][enter];
      for (let j = 0; j <= cols; j++) T[i][j] -= f * T[leave][j];
    }
    basis[leave] = enter;
  }
  const v = new Array(cols).fill(0);
  basis.forEach((b, i) => (v[b] = T[i][cols]));
  const alpha = [...Array(k).keys()].map((j) => v[j] - v[k + j]);
  return { value: dotv(c, alpha), alpha };
}

export interface TieStability {
  /** graus de liberdade sem contar os tirantes (como antes) */
  dof: number;
  /** graus de liberdade que nem os tirantes seguram (mecanismo nos dois sentidos) */
  dofTied: number;
  /** há um movimento que só afrouxa tirantes: a estrutura é estável só para um lado */
  oneSided: boolean;
  /** tirantes que afrouxam nesse movimento (e os que seguram o outro lado) */
  slack: string[];
  /** um movimento desses (3 números por esfera), para mostrar na cena */
  motion?: number[];
  /** tirantes esticados que entram na conta */
  ties: number;
}

/** Estabilidade do conjunto `mech` (posições `x`) contando os tirantes como vínculo de um lado só. */
export function tieStability(mech: Mech, x: Float64Array): TieStability {
  const free = mobility(mech, x, []);
  const { rows, members } = tieRows(mech, x);
  if (!free.dof || !rows.length) return { dof: free.dof, dofTied: free.dof, oneSided: false, slack: [], ties: rows.length };
  const tied = mobility(withTies(mech), x, []);
  // direções exatas de primeira ordem (os movimentos do teste finito carregam um resto de segunda ordem)
  const B = free.tangent ?? [];
  const A = rows.map((g) => B.map((b) => dotv(g, b)));
  // procura o movimento que mais afrouxa os tirantes sem esticar nenhum
  const c = B.map((_, j) => A.reduce((s, row) => s + row[j], 0));
  const r = coneMin(c, A);
  const rates = A.map((row) => dotv(row, r.alpha));
  const scale = Math.max(1e-12, ...r.alpha.map(Math.abs));
  const cand = r.value < -1e-7 && rates.every((v) => v <= 1e-9 * scale) && rates.some((v) => v < -1e-7);
  const motion = cand ? B[0].map((_, i) => B.reduce((s, b, j) => s + b[i] * r.alpha[j], 0)) : undefined;
  const oneSided = cand && !!motion && survives(mech, x, motion);
  return {
    dof: free.dof,
    dofTied: tied.dof,
    oneSided,
    slack: oneSided ? members.filter((_, i) => rates[i] < -1e-7) : [],
    motion,
    ties: rows.length,
  };
}

/**
 * A peça (esferas `hand`) consegue mexer? Com os tirantes: "dois" (mexe para os dois lados), "um" (só para o lado em
 * que os tirantes afrouxam) ou "nenhum" (os tirantes seguram).
 */
export function handTieMotion(mech: Mech, x: Float64Array, hand: number[]): "dois" | "um" | "nenhum" {
  if (!mech.ties.some((t) => t.taut !== false)) return "dois";
  if (mobility(withTies(mech), x, hand).hand > 0) return "dois";
  const free = mobility(mech, x, hand);
  const B = free.tangent ?? [];
  if (!free.hand || !B.length) return "nenhum";
  const { rows } = tieRows(mech, x);
  const A = rows.map((g) => B.map((b) => dotv(g, b)));
  // em cada direção (±x, ±y, ±z), quanto a mão consegue andar sem esticar tirante
  for (let k = 0; k < 3; k++) {
    for (const sg of [1, -1]) {
      const c = B.map((b) => -sg * hand.reduce((s, h) => s + b[3 * h + k], 0) / hand.length);
      const r = coneMin(c, A);
      if (r.value < -1e-6 && survives(mech, x, B[0].map((_, i) => B.reduce((s, b, j) => s + b[i] * r.alpha[j], 0)))) return "um";
    }
  }
  return "nenhum";
}

export interface PartStability extends TieStability {
  nodes: number;
  supports: number;
}

/** Estabilidade de cada parte da estrutura (as GC separam as partes), com os tirantes. Partes soltas: 6 graus. */
export function structureStability(cat: Catalog, model: Model): PartStability[] {
  const seen = new Set<string>();
  const out: PartStability[] = [];
  for (const n of Object.values(model.nodes)) {
    if (seen.has(n.id) || n.kind === "support" || n.kind === "clip" || n.kind === "ring") continue;
    const comp = mechComponent(cat, model, [n.id]);
    for (const id of comp) if (model.nodes[id].kind !== "support") seen.add(id);
    const supports = [...comp].filter((id) => model.nodes[id].kind === "support").length;
    if (!supports) {
      out.push({ nodes: comp.size, supports: 0, dof: 6, dofTied: 6, oneSided: false, slack: [], ties: 0 });
      continue;
    }
    const mech = buildMech(cat, model, comp);
    const x = Float64Array.from(mech.ids.flatMap((id) => model.nodes[id].pos));
    out.push({ nodes: comp.size - supports, supports, ...tieStability(mech, x) });
  }
  return out;
}
