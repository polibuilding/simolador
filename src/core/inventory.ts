// Estoque: quantos kits de cada tipo o usuário tem (A-CONFIRMAR Q03) e quantas peças já foram usadas.
import { catalog as defaultCatalog, type Catalog } from "./catalog";
import { nodeCode, type Model } from "./model";
import { isRopeCode, kit3Usage, ropePlan } from "./rope";
import { adjustableNeeds } from "./adjustable";
import { adjustableModel } from "./userPieces";

export interface InventoryConfig {
  kits: Record<string, number>; // id do kit → quantidade de caixas
  unlimited: boolean; // modo "sem limite" (S2)
}

export const defaultInventory = (cat: Catalog): InventoryConfig => ({
  kits: Object.fromEntries(Object.keys(cat.kits).map((k) => [k, 1])),
  unlimited: false,
});

/**
 * Quanto de uma peça `count` caixas do kit dão. Kit sem limite (Kit X, 2.x): Infinity para as peças que ele traz,
 * com pelo menos uma caixa. Sem caixa, 0 (nunca 0 × Infinity). `packs` (para o mínimo de kits): o kit sem limite
 * vendido em pacotes (ligações super leves, 12 por pacote) conta as peças de verdade de cada pacote.
 */
export function kitAmount(kit: Catalog["kits"][string] | undefined, code: string, count: number, packs = false): number {
  const q = kit?.pieces[code] ?? 0;
  if (!(count > 0) || !(q > 0)) return 0;
  return kit!.unlimited && !(packs && kit!.packs) ? Infinity : q * count;
}

/** Quantidade disponível de uma peça, somando todas as caixas. Infinity no modo sem limite. */
export function available(cat: Catalog, inv: InventoryConfig, code: string): number {
  if (inv.unlimited) return Infinity;
  let total = 0;
  for (const [kitId, kit] of Object.entries(cat.kits)) {
    const count = inv.kits[kitId] ?? 0;
    // kits sem limite (Kit X das peças criadas) valem sem escolher caixas: não aparecem no Estoque (equipe, 17/11/2026)
    total += kitAmount(kit, code, kit.unlimited ? Math.max(1, count) : count);
  }
  return total;
}

/**
 * Quantidade usada de cada peça no modelo. A esfera da GC é embutida e não conta como C (N1).
 * Cabos (Kit 3): CABLE conta rolos (pelo plano de corte); CABLE C e CABLE CLIP C entram 2 por cabo; enrijecedores
 * contam pelas molas com `stiff`.
 */
export function usage(model: Model, cat: Catalog = defaultCatalog): Record<string, number> {
  const u: Record<string, number> = {};
  const inc = (k: string, n = 1) => (u[k] = (u[k] ?? 0) + n);
  // ponto de cabo e ponto no ar (anel ou clip): em kit3Usage, pelo que chega em cada um
  for (const n of Object.values(model.nodes)) if (n.kind !== "clip" && n.kind !== "ring") inc(nodeCode(n));
  for (const m of Object.values(model.members)) if (!isRopeCode(cat, m.code)) inc(m.code);
  for (const p of Object.values(model.plates)) inc(p.code);
  for (const c of Object.values(model.connectors)) inc(c.code);
  for (const [k, n] of Object.entries(kit3Usage(cat, model))) inc(k, n);
  return u;
}

/**
 * Massa da estrutura (g), pela coluna "Massa (g)" da planilha (pesagens da equipe, 13/11/2026) ou pelas configurações.
 * O cabo do Kit 3 conta em g por metro. A chapa de base não entra. `missing`: peças usadas ainda sem massa.
 */
export function structureMass(model: Model, cat: Catalog = defaultCatalog): { g: number; missing: string[] } {
  let g = 0;
  const missing: string[] = [];
  const add = (code: string, n: number) => {
    const w = cat.pieces[code]?.weightG;
    if (typeof w === "number" && w > 0) g += w * n;
    else if (!missing.includes(code)) missing.push(code);
  };
  for (const [code, n] of Object.entries(usage(model, cat))) if (n > 0 && !isRopeCode(cat, code)) add(code, n);
  const rope = Object.values(model.members).some((m) => isRopeCode(cat, m.code)) ? ropePlan(cat, model).mm : 0;
  if (rope > 0) add("CABLE", rope / 1000);
  return { g, missing };
}

/**
 * Barra criada (Kit X) que sai de uma Barra de Comprimento Regulável: o modelo dela (A.B4-B6…), que é o que o
 * Estoque conta (pacotes de Reguláveis). Fora das reguláveis (fabricar) ou outra peça: null.
 */
export function regulableOf(cat: Catalog, code: string): string | null {
  const p = cat.pieces[code];
  return p?.origin === "user" && p.type === "bar" && p.spanM ? adjustableModel(cat, p.spanM[0]) : null;
}

/** Quanto há e quanto resta de uma peça. A barra criada conta no modelo de regulável dela (as B5.12 e B4.8 dividem a A.B4-B6). */
export function stockOf(cat: Catalog, inv: InventoryConfig, model: Model, code: string): { total: number; left: number } {
  const reg = regulableOf(cat, code);
  if (reg) {
    const total = available(cat, inv, reg);
    return { total, left: total - (adjustableNeeds(cat, model).perModel[reg] ?? 0) };
  }
  const total = available(cat, inv, code);
  return { total, left: total - (usage(model, cat)[code] ?? 0) };
}

export function remaining(cat: Catalog, inv: InventoryConfig, model: Model, code: string): number {
  return stockOf(cat, inv, model, code).left;
}

/**
 * Kits extras (pacotes) que o inventário ainda não conhece (estoque salvo antes da 2.0.0-beta.17): entram com o
 * que a montagem pede, no mínimo 1, para nada que já estava montado ficar sem estoque.
 */
export function withExtraKits(cat: Catalog, inv: InventoryConfig, model: Model): InventoryConfig {
  const missing = Object.entries(cat.kits).filter(([id, k]) => k.packs && inv.kits[id] === undefined);
  if (!missing.length) return inv;
  const kits = { ...inv.kits };
  const need = minKits(cat, usage(model, cat)).kits;
  const reg = adjustableNeeds(cat, model).packs;
  for (const [id] of missing) kits[id] = Math.max(1, need[id] ?? 0, id === "REG" ? reg : 0);
  return { ...inv, kits };
}

/**
 * Menor número de caixas que cobre as peças usadas (modo sem limite): busca em todas as combinações de kits, até
 * o necessário de cada um. Ligações super leves: pacotes de 12, arredondando para cima (2.x, plano §11.7). Empate: a que sobra menos peça. `missing`: peças que não existem em nenhum kit.
 */
export function minKits(cat: Catalog, used: Record<string, number>): { kits: Record<string, number>; total: number; missing: string[] } {
  const ids = Object.keys(cat.kits);
  const need = Object.entries(used).filter(([, n]) => n > 0);
  const missing = need.filter(([c]) => !ids.some((k) => (cat.kits[k].pieces[c] ?? 0) > 0)).map(([c]) => c);
  const req = need.filter(([c]) => !missing.includes(c));
  // teto de cada kit: o bastante para cobrir sozinho as peças que ele tem (kit sem limite: uma caixa basta)
  const cap = ids.map((k) =>
    Math.max(0, ...req.map(([c, n]) => ((cat.kits[k].pieces[c] ?? 0) > 0 ? (cat.kits[k].unlimited && !cat.kits[k].packs ? 1 : Math.ceil(n / cat.kits[k].pieces[c])) : 0))),
  );
  let best: { counts: number[]; total: number; spare: number } | null = null;
  const counts = ids.map(() => 0);
  let visited = 0;
  const walk = (i: number, total: number) => {
    if (best && total > best.total) return;
    if (++visited > 2_000_000) return; // segurança (muitos kits)
    if (i === ids.length) {
      let spare = 0;
      for (const [c, n] of req) {
        const have = ids.reduce((s, k, j) => s + kitAmount(cat.kits[k], c, counts[j], true), 0);
        if (have < n) return;
        if (Number.isFinite(have)) spare += have - n;
      }
      if (!best || total < best.total || (total === best.total && spare < best.spare)) best = { counts: [...counts], total, spare };
      return;
    }
    for (let n = 0; n <= cap[i]; n++) {
      counts[i] = n;
      walk(i + 1, total + n);
    }
    counts[i] = 0;
  };
  walk(0, 0);
  const b = best as { counts: number[]; total: number } | null;
  return { kits: Object.fromEntries(ids.map((k, j) => [k, b ? b.counts[j] : 0]).filter(([, n]) => (n as number) > 0)), total: b?.total ?? 0, missing };
}
