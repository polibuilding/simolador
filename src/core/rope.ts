// Kit 3: cabo (corrente de bolinhas) e enrijecedor de mola.
//
// Montagem padrão do cabo, de uma esfera a outra (só tração):
//   esfera · CABLE C (ímã na esfera, anel na ponta) · CABLE CLIP C (anel numa ponta, bolinha do cabo na outra)
//   · cabo · CABLE CLIP C · CABLE C · esfera
// As ligações e os clipes entram sozinhos (2 de cada por cabo). O cabo vem num rolo (cabo_rolo_mm) e é cortado
// na montagem; cada pedaço é contado em bolinhas (régua do manual do Kit 3).
//
// Cabo preso em cabo (pendural, K7): um CABLE CLIP C prende uma bolinha do cabo principal pelo furo do meio e a
// bolinha da ponta do pendural. No modelo, essa bolinha vira um ponto de cabo (nó "clip") que divide o cabo principal
// em trechos do mesmo pedaço (`chain`); o pendural começa ali. Tudo fica esticado (1.x): reto entre os pontos.
import type { Catalog } from "./catalog";
import type { InventoryConfig } from "./inventory";
import type { Member, Model, Vec3 } from "./model";
import { add, addRing, chainOf, len, membersAt, scale, splitRope, sub } from "./model";

export const ROPE = "CABLE";
export const ROPE_CONN = "CABLE-C";
export const ROPE_CLIP = "CLIP-C";
export const ROPE_MCLIP = "MCLIP-C";
/** cabos que cabem num clip de múltiplos cabos */
export const MCLIP_MAX = 5;

export const isRopeCode = (cat: Catalog, code: string) => cat.pieces[code]?.type === "rope";

export interface RopeSpec {
  /** distância entre centros de bolinhas vizinhas (mm) */
  pitch: number;
  /** diâmetro da bolinha (mm) */
  ball: number;
  /** comprimento do rolo (mm) */
  roll: number;
  /** de cada ponta: raio da esfera + CABLE C + CABLE CLIP C, até o centro da primeira bolinha (mm) */
  end: number;
  /** quanto a CABLE C estica girando (mm) */
  adjust: number;
  /** pendural: da bolinha do cabo principal (no ponto de cabo) até a primeira bolinha do pendural (mm) */
  tap: number;
  /** ponta numa esfera com clip de múltiplos cabos: raio + CABLE C + M CABLE CLIP C (mm) */
  multi: number;
  /** ponta num anel: do centro do anel até a primeira bolinha (meio anel + CABLE CLIP C), pequeno e médio (mm) */
  ringP: number;
  ringM: number;
  /** ponto no ar com duas pontas: um CABLE CLIP C une as duas; do meio do clip até a bolinha (mm) */
  join: number;
  /** ângulo abaixo do qual dois cabos não cabem separados na esfera (K2): vão num clip múltiplo */
  mclipDeg: number;
}

/** comprimento (mm) de uma peça do Kit 3 pelo catálogo, com um padrão se faltar */
const piece = (cat: Catalog, code: string, d: number) => {
  const v = Number((cat.pieces[code]?.geometry as { lengthMm?: number } | undefined)?.lengthMm);
  return Number.isFinite(v) && v > 0 ? v : d;
};

export function ropeSpec(cat: Catalog): RopeSpec {
  const s = cat.settings;
  const n = (k: string, d: number) => {
    const v = Number(s[k]);
    return Number.isFinite(v) && v > 0 ? v : d;
  };
  return {
    pitch: n("cabo_passo_mm", 3.2),
    ball: n("cabo_bolinha_mm", 2.4),
    roll: n("cabo_rolo_mm", 3350),
    end: s.esfera_diametro_mm / 2 + n("cabo_ligacao_mm", 16) + n("cabo_clip_mm", 9),
    adjust: Number(s.cabo_ajuste_mm ?? 0) || 0,
    tap: n("cabo_pendural_mm", 5),
    multi: s.esfera_diametro_mm / 2 + n("cabo_ligacao_mm", 16) + piece(cat, "MCLIP-C", 11),
    ringP: piece(cat, "RING-P", 10) / 2 + n("cabo_clip_mm", 9),
    ringM: piece(cat, "RING-M", 15) / 2 + n("cabo_clip_mm", 9),
    join: n("cabo_clip_mm", 9) / 2,
    mclipDeg: n("cabo_angulo_minimo_graus", 20),
  };
}

/**
 * Ponta de um trecho de cabo num nó: "sphere" (esfera ou GC: CABLE C + clip), "multi" (esfera, cabo a menos de
 * `mclipDeg` de outro: clip de múltiplos cabos), "pass" (o cabo passa pelo ponto de cabo; a bolinha fica no ponto),
 * "tap" (pendural preso no ponto de cabo), "join" (ponto no ar com duas pontas: um clip une as duas) ou "ring-p" /
 * "ring-m" (ponto no ar com 3 a 5 pontas, anel pequeno; 6 ou mais, médio: só o clip de cada cabo).
 * Desde 2.0.0-beta.11 (K10, K11) o anel e o clip múltiplo não se colocam: saem daqui, pelo que chega em cada ponto.
 */
export type RopeEnd = "sphere" | "multi" | "pass" | "tap" | "join" | "ring-p" | "ring-m";

/** ângulo entre duas direções (graus) */
const angleBetween = (u: Vec3, v: Vec3) => {
  const lu = len(u) || 1;
  const lv = len(v) || 1;
  return (Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (lu * lv)))) * 180) / Math.PI;
};
const isRopeMember = (m: Member) => m.code === ROPE;
/** cabos (trechos) que chegam no nó */
const ropesAt = (model: Model, nodeId: string) => membersAt(model, nodeId).filter(isRopeMember);
/** direção de um trecho saindo do nó */
const dirFrom = (model: Model, m: Member, nodeId: string) => sub(model.nodes[m.a === nodeId ? m.b : m.a].pos, model.nodes[nodeId].pos);

/** O que um ponto no ar com `k` pontas de cabo usa: até 2, um CABLE CLIP C; de 3 a 5, o anel pequeno; 6 ou mais, o médio. */
export const airCode = (k: number) => (k <= 2 ? ROPE_CLIP : k <= 5 ? "RING-P" : "RING-M");
const airEnd = (k: number): RopeEnd => (k <= 2 ? "join" : k <= 5 ? "ring-p" : "ring-m");
/** Peça de um ponto no ar (nó "ring") pelo que chega nele. */
export const airPiece = (model: Model, nodeId: string) => airCode(ropesAt(model, nodeId).length);

/**
 * Ponta que um nó dá a um cabo novo (antes de ligar). `toward`: a outra ponta (numa esfera, diz se o cabo novo fica a
 * menos de `mclipDeg` de outro cabo e vai num clip múltiplo).
 */
export function nodeEnd(model: Model, nodeId: string, toward?: Vec3, mclipDeg = 20): RopeEnd {
  const n = model.nodes[nodeId];
  if (!n) return "sphere";
  if (n.kind === "clip") return "tap";
  if (n.kind === "ring") return airEnd(ropesAt(model, nodeId).length + 1);
  if (!toward) return "sphere";
  const d = sub(toward, n.pos);
  return ropesAt(model, nodeId).some((o) => angleBetween(dirFrom(model, o, nodeId), d) < mclipDeg) ? "multi" : "sphere";
}

export function ropeEndAt(model: Model, m: Member, nodeId: string, mclipDeg = 20): RopeEnd {
  const n = model.nodes[nodeId];
  if (n?.kind === "clip") return membersAt(model, nodeId).some((o) => o.id !== m.id && chainOf(o) === chainOf(m)) ? "pass" : "tap";
  if (n?.kind === "ring") return airEnd(ropesAt(model, nodeId).length);
  if (!n) return "sphere";
  const d = dirFrom(model, m, nodeId);
  return ropesAt(model, nodeId).some((o) => o.id !== m.id && angleBetween(dirFrom(model, o, nodeId), d) < mclipDeg) ? "multi" : "sphere";
}

/**
 * Grupos de cabos de uma esfera que vão juntos num clip múltiplo (cabos a menos de `mclipDeg` um do outro, em
 * cadeia). Cada grupo de 2 ou mais usa uma CABLE C e um M CABLE CLIP C a cada 5 cabos (K11).
 */
export function mclipGroups(model: Model, nodeId: string, mclipDeg = 20): Member[][] {
  const ropes = ropesAt(model, nodeId);
  const parent = ropes.map((_, i) => i);
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i])));
  for (let i = 0; i < ropes.length; i++) {
    for (let j = i + 1; j < ropes.length; j++) {
      if (angleBetween(dirFrom(model, ropes[i], nodeId), dirFrom(model, ropes[j], nodeId)) < mclipDeg) parent[root(i)] = root(j);
    }
  }
  const groups = new Map<number, Member[]>();
  ropes.forEach((m, i) => (groups.get(root(i)) ?? groups.set(root(i), []).get(root(i))!).push(m));
  return [...groups.values()].filter((g) => g.length > 1);
}

/** Quanto a ponta ocupa antes da primeira bolinha (mm). */
export const endMm = (sp: RopeSpec, e: RopeEnd) =>
  e === "sphere" ? sp.end : e === "multi" ? sp.multi : e === "tap" ? sp.tap : e === "join" ? sp.join : e === "ring-p" ? sp.ringP : e === "ring-m" ? sp.ringM : 0;
/** ponta presa numa esfera ou GC (com CABLE C) */
export const sphereEnd = (e: RopeEnd) => e === "sphere" || e === "multi";
/** ponta presa num anel */
export const ringEnd = (e: RopeEnd) => e === "ring-p" || e === "ring-m";

/**
 * Bolinhas de um trecho de `Lmm` (centro a centro dos nós): distância de cada uma até a ponta `a` (mm). Num ponto de
 * cabo a bolinha fica no ponto e as outras seguem dali; entre duas esferas, a sobra fica dividida nos esticadores.
 */
export function segmentBallOffsets(sp: RopeSpec, Lmm: number, ea: RopeEnd, eb: RopeEnd): number[] {
  const a0 = endMm(sp, ea);
  const room = Lmm - a0 - endMm(sp, eb);
  if (room < -1e-9) return [];
  const n = Math.floor(Math.max(0, room) / sp.pitch + 1e-9) + 1;
  const slack = Math.max(0, room) - (n - 1) * sp.pitch;
  // a sobra fica no esticador da CABLE C: nas duas pontas em esferas, dividida; numa só, toda nela
  const start = ea === "pass" ? a0 : eb === "pass" ? a0 + slack : sphereEnd(ea) && sphereEnd(eb) ? a0 + slack / 2 : sphereEnd(ea) ? a0 + slack : a0;
  return Array.from({ length: n }, (_, i) => start + i * sp.pitch);
}

export interface RopeChain {
  /** id do pedaço (`chain` dos trechos) */
  id: string;
  code: string;
  /** trechos em ordem, de uma ponta à outra */
  members: string[];
  /** nós em ordem (um a mais que os trechos) */
  nodes: string[];
  /** pontas do pedaço */
  ends: [RopeEnd, RopeEnd];
  /** do centro da primeira bolinha ao da última (mm), antes de arredondar; null se curto demais */
  chainMm: number;
  balls: number;
  cutMm: number;
  /** pontos de cabo por onde o pedaço passa, com a bolinha (1 = a da primeira ponta) */
  points: { node: string; ball: number }[];
  /** sem cortar (laço): o resto do rolo fica preso */
  uncut?: boolean;
}

/** Pedaços de cabo do modelo (cada um com seus trechos em ordem). */
export function ropeChains(cat: Catalog, model: Model): RopeChain[] {
  const sp = ropeSpec(cat);
  const M = cat.settings.modulo_mm;
  const groups = new Map<string, Member[]>();
  for (const m of Object.values(model.members)) {
    if (!isRopeCode(cat, m.code) || !model.nodes[m.a] || !model.nodes[m.b]) continue;
    groups.set(chainOf(m), [...(groups.get(chainOf(m)) ?? []), m]);
  }
  const out: RopeChain[] = [];
  for (const [id, list] of groups) {
    // ordem: começa num nó que só um trecho toca
    const deg = new Map<string, number>();
    for (const m of list) for (const k of [m.a, m.b]) deg.set(k, (deg.get(k) ?? 0) + 1);
    let at = [...deg].find(([, d]) => d === 1)?.[0] ?? list[0].a;
    const nodes = [at];
    const members: string[] = [];
    const left = new Set(list.map((m) => m.id));
    while (left.size) {
      const m = list.find((x) => left.has(x.id) && (x.a === at || x.b === at));
      if (!m) break;
      left.delete(m.id);
      members.push(m.id);
      at = m.a === at ? m.b : m.a;
      nodes.push(at);
    }
    const first = model.members[members[0]];
    const last = model.members[members[members.length - 1]];
    const ends: [RopeEnd, RopeEnd] = [ropeEndAt(model, first, nodes[0]), ropeEndAt(model, last, nodes[nodes.length - 1])];
    const segMm = members.map((_, i) => len(sub(model.nodes[nodes[i + 1]].pos, model.nodes[nodes[i]].pos)) * M);
    const chainMm = segMm.reduce((s, v) => s + v, 0) - endMm(sp, ends[0]) - endMm(sp, ends[1]);
    const balls = chainMm >= sp.pitch - 1e-9 ? Math.floor(chainMm / sp.pitch + 1e-9) + 1 : 0;
    const points: RopeChain["points"] = [];
    let d = -endMm(sp, ends[0]);
    for (let i = 1; i < nodes.length - 1; i++) {
      d += segMm[i - 1];
      points.push({ node: nodes[i], ball: Math.round(d / sp.pitch) + 1 });
    }
    const uncut = members.some((k) => model.members[k].uncut);
    out.push({ id, code: first.code, members, nodes, ends, chainMm, balls, cutMm: balls * sp.pitch, points, ...(uncut ? { uncut } : {}) });
  }
  return out;
}

/** Pedaço de cabo de um membro. */
export const ropeChainOf = (cat: Catalog, model: Model, memberId: string) => {
  const m = model.members[memberId];
  return m ? ropeChains(cat, model).find((c) => c.id === chainOf(m)) ?? null : null;
};

/** Uma bolinha de um trecho de cabo: posição (módulos) e número no pedaço (1 = a da primeira ponta). */
export interface RopeBall {
  member: string;
  pos: Vec3;
  ball: number;
}

/** Bolinhas de um trecho (para destacar sob o cursor e escolher onde prender outro cabo). */
export function ropeBalls(cat: Catalog, model: Model, memberId: string, chains?: RopeChain[]): RopeBall[] {
  const m = model.members[memberId];
  if (!m) return [];
  const sp = ropeSpec(cat);
  const M = cat.settings.modulo_mm;
  const ch = (chains ?? ropeChains(cat, model)).find((c) => c.id === chainOf(m));
  if (!ch) return [];
  const i = ch.members.indexOf(m.id);
  const A = model.nodes[ch.nodes[i]].pos;
  const B = model.nodes[ch.nodes[i + 1]].pos;
  const Lmm = len(sub(B, A)) * M;
  if (Lmm < 1e-9) return [];
  // distância (mm) ao longo do pedaço até o começo deste trecho
  let d0 = -endMm(sp, ch.ends[0]);
  for (let k = 0; k < i; k++) d0 += len(sub(model.nodes[ch.nodes[k + 1]].pos, model.nodes[ch.nodes[k]].pos)) * M;
  const ea = i === 0 ? ch.ends[0] : "pass";
  const eb = i === ch.members.length - 1 ? ch.ends[1] : "pass";
  const u = scale(sub(B, A), 1 / Lmm);
  return segmentBallOffsets(sp, Lmm, ea, eb).map((o) => ({ member: m.id, pos: add(A, scale(u, o)), ball: Math.round((d0 + o) / sp.pitch) + 1 }));
}

/** bolinhas que cabem num rolo inteiro */
export const ballsPerRoll = (sp: RopeSpec) => Math.floor(sp.roll / sp.pitch);

export interface RopeInfo {
  /** distância entre os centros das esferas (mm) */
  centerMm: number;
  /** do centro da primeira bolinha ao centro da última (mm), antes de arredondar */
  chainMm: number;
  /** bolinhas do pedaço */
  balls: number;
  /** comprimento do pedaço a cortar (mm, ≈ bolinhas × passo) */
  cutMm: number;
  /** sobra (mm) que o esticador da CABLE C absorve (menos de uma bolinha) */
  slackMm: number;
}

/**
 * Pedaço de cabo entre esferas em `a` e `b` (módulos). null: curto demais para as ligações das duas pontas.
 * `ends`: pontas num ponto de cabo (pendural: "tap").
 */
export function ropeInfo(cat: Catalog, a: Vec3, b: Vec3, ends: [RopeEnd, RopeEnd] = ["sphere", "sphere"]): RopeInfo | null {
  const sp = ropeSpec(cat);
  const centerMm = len(sub(b, a)) * cat.settings.modulo_mm;
  const chainMm = centerMm - endMm(sp, ends[0]) - endMm(sp, ends[1]);
  if (chainMm < sp.pitch) return null; // pelo menos duas bolinhas
  const balls = Math.floor(chainMm / sp.pitch + 1e-9) + 1;
  return { centerMm, chainMm, balls, cutMm: balls * sp.pitch, slackMm: chainMm - (balls - 1) * sp.pitch };
}

/** menor distância entre esferas (ou pontos de cabo) para caber um cabo (mm) */
export const ropeMinMm = (cat: Catalog, ends: [RopeEnd, RopeEnd] = ["sphere", "sphere"]) => {
  const sp = ropeSpec(cat);
  return endMm(sp, ends[0]) + endMm(sp, ends[1]) + sp.pitch;
};

export interface RopeCut {
  id: string;
  balls: number;
  cutMm: number;
  /** cabo "sem cortar": ocupa um rolo inteiro (a sobra fica presa, num laço) */
  uncut?: boolean;
  /** pedaço de um cabo emendado: parte i de n (as partes se unem com CABLE CLIP C) */
  part?: number;
  of?: number;
}

export interface RopePlan {
  cuts: RopeCut[];
  /** cortes de cada rolo (plano de corte: maiores primeiro, no primeiro rolo onde couber) */
  rolls: RopeCut[][];
  balls: number;
  mm: number;
  /** emendas (cada uma usa um CABLE CLIP C, que une dois pedaços em linha) */
  splices: number;
}

/** menor pedaço que vale emendar (bolinhas) */
const MIN_PIECE = 4;

/**
 * Pedaços de cabo do modelo e como tirá-los dos rolos. `extra`: um pedaço a mais (cabo sendo colocado).
 * Plano: maiores primeiro, cada um no primeiro rolo onde couber. Se não cabe em nenhum, mas cabe somando as sobras
 * dos rolos já abertos, é **emendado** (pedaços unidos por CABLE CLIP C) em vez de abrir outro rolo; maior que um rolo
 * inteiro, sempre emenda. Cabo "sem cortar" ocupa um rolo só para ele.
 */
export function ropePlan(cat: Catalog, model: Model, extra?: RopeCut): RopePlan {
  const sp = ropeSpec(cat);
  const cuts: RopeCut[] = [];
  // um corte por pedaço (o cabo principal de uma ponte pênsil é um pedaço só, com os pendurais presos nele)
  for (const ch of ropeChains(cat, model)) if (ch.balls) cuts.push({ id: ch.id, balls: ch.balls, cutMm: ch.cutMm, ...(ch.uncut ? { uncut: true } : {}) });
  if (extra) cuts.push(extra);
  const cap = ballsPerRoll(sp);
  const rolls: RopeCut[][] = [];
  const free: number[] = [];
  let splices = 0;
  const piece = (c: RopeCut, balls: number, i: number, n: number): RopeCut => ({ ...c, balls, cutMm: balls * sp.pitch, ...(n > 1 ? { part: i, of: n } : {}) });
  const ordered = [...cuts].sort((x, y) => Number(!!y.uncut) - Number(!!x.uncut) || y.balls - x.balls);
  for (const c of ordered) {
    if (c.uncut) {
      // sem cortar: um rolo inteiro (a sobra fica presa)
      rolls.push([c]);
      free.push(0);
      continue;
    }
    const i = free.findIndex((f) => f >= c.balls);
    if (i >= 0) {
      rolls[i].push(c);
      free[i] -= c.balls;
      continue;
    }
    // não cabe inteiro em nenhum rolo aberto: emenda nas sobras (as maiores primeiro), se elas bastam
    const spare = free.map((f, k) => ({ f, k })).filter((x) => x.f >= MIN_PIECE).sort((a, b) => b.f - a.f);
    const total = spare.reduce((s, x) => s + x.f, 0);
    const parts: { k: number; balls: number }[] = [];
    if (total >= c.balls) {
      let left = c.balls;
      for (const x of spare) {
        if (left <= 0) break;
        const take = Math.min(x.f, left);
        // o resto não pode ficar curto demais para um pedaço
        const after = left - take;
        const use = after > 0 && after < MIN_PIECE ? take - (MIN_PIECE - after) : take;
        if (use < MIN_PIECE) continue;
        parts.push({ k: x.k, balls: use });
        left -= use;
      }
      if (left > 0) parts.length = 0;
    }
    if (!parts.length) {
      // rolos novos (emenda só se for maior que um rolo inteiro)
      let left = c.balls;
      while (left > 0) {
        const take = Math.min(cap, left);
        rolls.push([]);
        free.push(cap);
        parts.push({ k: rolls.length - 1, balls: take });
        left -= take;
      }
    }
    parts.forEach((p, j) => {
      rolls[p.k].push(piece(c, p.balls, j + 1, parts.length));
      free[p.k] -= p.balls;
    });
    splices += parts.length - 1;
  }
  return { cuts, rolls, balls: cuts.reduce((s, c) => s + c.balls, 0), mm: cuts.reduce((s, c) => s + c.cutMm, 0), splices };
}

/** Onde fica uma ponta de um cabo novo: num nó (esfera, GC ou ponto de cabo) ou numa bolinha de um cabo. */
/** Ponta de um cabo novo: um nó, uma bolinha de outro cabo (K7) ou um ponto no ar (K10, em módulos). */
export type RopePick = { node: string } | RopeBall | { air: Vec3 };

/**
 * Cabo novo entre duas pontas. Ponta numa bolinha de cabo: o cabo é dividido ali (ponto de cabo, K7) e o cabo novo
 * vira um pendural preso nele. Tudo esticado. `clips`: pontos de cabo novos.
 */
export function ropeLink(model: Model, code: string, a: RopePick, b: RopePick): { model: Model; a: string; b: string; id: string; clips: string[] } {
  let m = model;
  const clips: string[] = [];
  const place = (p: RopePick): string => {
    if ("node" in p) return p.node;
    if ("air" in p) {
      // ponto no ar: um que já está lá, ou um novo (anel ou clip, pelo que chegar nele)
      const there = Object.values(m.nodes).find((n) => len(sub(n.pos, p.air)) < 1e-3);
      if (there) return there.id;
      const r = addRing(m, p.air, "RING-P");
      m = r.model;
      clips.push(r.id);
      return r.id;
    }
    // o trecho pode ter sido dividido pela outra ponta: vale o trecho do mesmo pedaço mais perto da bolinha
    const orig = model.members[p.member];
    const seg = Object.values(m.members)
      .filter((x) => chainOf(x) === chainOf(orig))
      .map((x) => ({ x, d: segDist(m.nodes[x.a].pos, m.nodes[x.b].pos, p.pos) }))
      .sort((u, v) => u.d - v.d)[0]?.x;
    const at = Object.values(m.nodes).find((n) => len(sub(n.pos, p.pos)) < 1e-3);
    if (at) return at.id;
    const r = splitRope(m, seg.id, p.pos);
    m = r.model;
    clips.push(r.id);
    return r.id;
  };
  const ia = place(a);
  const ib = place(b);
  const id = `m${m.nextId}`;
  m = { ...m, nextId: m.nextId + 1, members: { ...m.members, [id]: { id, code, a: ia, b: ib } } };
  return { model: m, a: ia, b: ib, id, clips };
}

/** Distância de um ponto a um segmento. */
function segDist(a: Vec3, b: Vec3, p: Vec3): number {
  const d = sub(b, a);
  const L2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
  const t = L2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2]) / L2)) : 0;
  return len(sub(p, add(a, scale(d, t))));
}

/** Bolinha-referência num cabo, para prender outro cabo: verde (na vertical de uma esfera) ou amarela (meio, perpendicular). */
export interface RopeRef extends RopeBall {
  kind: "green" | "yellow";
  text: string;
}

/**
 * Referências nos cabos (K8), como os pontos verdes e amarelos das barras:
 * - verde: a bolinha na vertical de uma esfera ou GC (o pendural sai a prumo até ela);
 * - amarela: a do meio do cabo e, com a primeira ponta já escolhida em `from`, a mais perto dela (pendural
 *   perpendicular ao cabo).
 */
export function ropeRefs(cat: Catalog, model: Model, from?: Vec3): RopeRef[] {
  const out: RopeRef[] = [];
  const chains = ropeChains(cat, model);
  const fmt = (p: Vec3) => `(${[p[0], p[2], p[1]].map((v) => +v.toFixed(2)).join("; ")})`;
  const tolPlan = 0.3; // módulos: a bolinha fica a menos disso da vertical da esfera
  for (const ch of chains) {
    const balls = ch.members.flatMap((id) => ropeBalls(cat, model, id, chains));
    if (!balls.length) continue;
    const add1 = (b: RopeBall, kind: RopeRef["kind"], text: string) => {
      if (!out.some((r) => len(sub(r.pos, b.pos)) < 1e-6)) out.push({ ...b, kind, text });
    };
    for (const n of Object.values(model.nodes)) {
      if (n.kind === "clip" || ch.nodes.includes(n.id)) continue;
      let best: { b: RopeBall; d: number } | null = null;
      for (const b of balls) {
        const d = Math.hypot(b.pos[0] - n.pos[0], b.pos[2] - n.pos[2]);
        if (Math.abs(b.pos[1] - n.pos[1]) > 0.5 && (!best || d < best.d)) best = { b, d };
      }
      if (best && best.d < tolPlan) add1(best.b, "green", `na vertical ${n.kind === "support" ? "da GC" : n.kind === "ring" ? "do anel" : "da esfera"} ${fmt(n.pos)}`);
    }
    const mid = balls.find((b) => b.ball === Math.ceil(ch.balls / 2));
    if (mid) add1(mid, "yellow", `meio do cabo (bolinha ${mid.ball} de ${ch.balls})`);
    if (from) {
      const b = balls.reduce((x, y) => (len(sub(x.pos, from)) <= len(sub(y.pos, from)) ? x : y));
      if (b.ball > 1 && b.ball < ch.balls) add1(b, "yellow", "pendural perpendicular ao cabo");
    }
  }
  return out;
}

/** Enrijecedor que serve na mola `code` (B6 → BS6, B12 → BS12); null se não há. */
export function stiffenerFor(cat: Catalog, code: string): string | null {
  const span = cat.pieces[code]?.type === "bar" ? cat.pieces[code].spanM?.[0] : undefined;
  if (span == null) return null;
  const s = Object.values(cat.pieces).find((p) => p.type === "stiffener" && p.spanM?.[0] === span);
  return s?.code ?? null;
}

/**
 * Peças que entram sozinhas com os cabos e os enrijecedores (para o estoque e o resumo): cada ponta numa esfera usa
 * uma CABLE C e um CABLE CLIP C (numa esfera com clip múltiplo, até 5 cabos dividem uma CABLE C e um M CABLE CLIP C);
 * cada ponta num anel, um CABLE CLIP C; cada ponto de cabo, um CABLE CLIP C (prende a bolinha do cabo principal e a
 * do pendural); cada emenda, um CABLE CLIP C.
 */
export function kit3Usage(cat: Catalog, model: Model): Record<string, number> {
  const u: Record<string, number> = {};
  const inc = (k: string, n = 1) => (u[k] = (u[k] ?? 0) + n);
  let ropes = false;
  for (const m of Object.values(model.members)) {
    if (isRopeCode(cat, m.code)) ropes = true;
    else if (m.stiff) {
      const s = stiffenerFor(cat, m.code);
      if (s) inc(s);
    }
  }
  if (ropes) {
    const sp = ropeSpec(cat);
    // esferas e GCs: cada cabo usa CABLE C + CABLE CLIP C; os que não cabem separados (a menos de K2 um do outro)
    // dividem CABLE C + M CABLE CLIP C, até 5 por clip (K11)
    let single = 0;
    let groups = 0;
    let airClips = 0;
    for (const n of Object.values(model.nodes)) {
      const k = ropesAt(model, n.id).length;
      if (!k || n.kind === "clip") continue;
      if (n.kind === "ring") {
        // ponto no ar (K10): até 2 pontas, um clip une as duas; 3 ou mais, um anel e um clip por cabo
        if (k <= 2) airClips++;
        else (inc(airCode(k)), (airClips += k));
        continue;
      }
      const gs = mclipGroups(model, n.id, sp.mclipDeg);
      const grouped = gs.reduce((t, g) => t + g.length, 0);
      single += k - grouped;
      groups += gs.reduce((t, g) => t + Math.ceil(g.length / MCLIP_MAX), 0);
    }
    const clips = Object.values(model.nodes).filter((n) => n.kind === "clip").length;
    const plan = ropePlan(cat, model);
    inc(ROPE_CONN, single + groups);
    if (groups) inc(ROPE_MCLIP, groups);
    // clips: pontas simples, pontos no ar, pontos de cabo e emendas
    inc(ROPE_CLIP, single + airClips + clips + plan.splices);
    inc(ROPE, plan.rolls.length);
  }
  return u;
}

/** Texto curto de um pedaço: "25 bolinhas · 8,0 cm". */
export const ropeText = (balls: number, cutMm: number) =>
  `${balls} bolinhas · ${(cutMm / 10).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} cm`;

/** Cabo disponível no estoque (mm e bolinhas); Infinity sem limite. */
export function ropeStock(cat: Catalog, inv: InventoryConfig, availableRolls: number): { rolls: number; mm: number; balls: number } {
  const sp = ropeSpec(cat);
  if (inv.unlimited || !Number.isFinite(availableRolls)) return { rolls: Infinity, mm: Infinity, balls: Infinity };
  return { rolls: availableRolls, mm: availableRolls * sp.roll, balls: availableRolls * ballsPerRoll(sp) };
}

/** Código da ferramenta "Enrijecedor" na paleta (escolhe BS6 ou BS12 pela mola clicada). */
export const STIFF_TOOL = "BS";

/** Anel movido para `pos`: o modelo novo (os cabos presos nele são recontados pela distância). */
export function moveRingTo(model: Model, ringId: string, pos: Vec3): Model {
  const n = model.nodes[ringId];
  return { ...model, nodes: { ...model.nodes, [ringId]: { ...n, pos: [Math.round(pos[0] * 1e4) / 1e4 + 0, Math.round(pos[1] * 1e4) / 1e4 + 0, Math.round(pos[2] * 1e4) / 1e4 + 0] } } };
}
