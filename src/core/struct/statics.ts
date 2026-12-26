// Estaticidade (Fase R, passo R3; a 3.0 do plano §10.3; regras M1–M3).
//
// Para cada parte da estrutura (as GC separam as partes), a partir da camada estrutural:
//   - movimentos livres de verdade (finitos), com as diagonais segurando como molas (`tieStability.dofTied`);
//   - movimentos que só as diagonais seguram, para um lado (E2i);
//   - vínculos a mais (estados de autotensão = vínculos − posto da matriz B, com as diagonais esticadas);
//   - movimentos que só existem na conta de primeira ordem (formas planas: rígidas, mas no limite).
// Daí a classificação: solta · hipostática · estável só para um lado · isostática · hiperestática (grau r).
//
// "O que falta travar": entre as peças do kit que cabem na montagem (diagonais, RC90 também na base, CC e CC90),
// escolhe, uma de cada vez, a que mais tira movimentos livres: a linha nova da matriz B que não é combinação das
// outras trava os movimentos v com g·v ≠ 0. É a mesma conta, sem tentar montagem por montagem.
import type { Catalog } from "../catalog";
import type { InventoryConfig } from "../inventory";
import { buildMech, mechComponent, mobility, nullSpace, tracePath, type Mech } from "../mechanism";
import { add as add3, len, scale, sub, type Connector, type Model, type Vec3 } from "../model";
import { validateConnector, validateMember } from "../rules";
import { applyCandidate, connectorSpecs, type Candidate } from "../snapping";
import { tieStability, withTies } from "../stability";
import { connCondition } from "./elements";
import { compatibility, staticCountOf } from "./matrices";
import { topologyOf } from "./topology";

export type StaticKind = "solta" | "hipostatica" | "um-lado" | "isostatica" | "hiperestatica";

export interface PartStatics {
  /** esferas da parte (sem as GC) */
  ids: string[];
  supports: number;
  kind: StaticKind;
  /** movimentos livres (finitos) que nem as diagonais seguram */
  free: number;
  /** movimentos que as diagonais seguram só para um lado */
  oneSide: number;
  /** movimentos só de primeira ordem (forma plana): rígida no finito, mas instável na conta linear */
  firstOrder: number;
  /** vínculos a mais (grau de hiperestaticidade, com as diagonais esticadas contando) */
  degree: number;
  /** diagonais que afrouxam no movimento para um lado */
  slack: string[];
  /** movimentos para mostrar na cena (3 números por esfera do mecanismo) */
  modes: { v: number[]; oneSide: boolean }[];
  mech: Mech;
  x: Float64Array;
  /** base dos movimentos livres de primeira ordem (diagonais como molas), nas colunas das esferas soltas */
  kernel: number[][];
}

const posOf = (model: Model, mech: Mech) => Float64Array.from(mech.ids.flatMap((id) => model.nodes[id].pos));

/** Estaticidade de cada parte da estrutura. Conta pesada: calcular só quando pedido (Simolar). */
export function staticsReport(cat: Catalog, model: Model): PartStatics[] {
  const seen = new Set<string>();
  const out: PartStatics[] = [];
  for (const n of Object.values(model.nodes)) {
    if (seen.has(n.id) || n.kind === "support" || n.kind === "clip" || n.kind === "ring") continue;
    const comp = mechComponent(cat, model, [n.id]);
    const ids = [...comp].filter((id) => model.nodes[id].kind !== "support");
    ids.forEach((id) => seen.add(id));
    const supports = comp.size - ids.length;
    const mech = buildMech(cat, model, comp);
    const x = posOf(model, mech);
    if (!supports) {
      out.push({ ids, supports, kind: "solta", free: model.flat !== undefined ? 3 : 6, oneSide: 0, firstOrder: 0, degree: 0, slack: [], modes: [], mech, x, kernel: [] });
      continue;
    }
    const st = tieStability(mech, x);
    const count = staticCountOf(mech, x, { ties: true });
    const tied = st.dofTied ? mobility(withTies(mech), x, []) : null;
    const modes = (tied?.basis ?? []).map((v) => ({ v, oneSide: false }));
    if (st.oneSided && st.motion) modes.push({ v: st.motion, oneSide: true });
    const oneSide = st.oneSided ? Math.max(1, st.dof - st.dofTied) : 0;
    const kind: StaticKind = st.dofTied > 0 ? "hipostatica" : st.oneSided ? "um-lado" : count.selfStress > 0 ? "hiperestatica" : "isostatica";
    out.push({
      ids, supports, kind,
      free: st.dofTied,
      oneSide,
      firstOrder: Math.max(0, count.mechanisms - st.dofTied),
      degree: count.selfStress,
      slack: st.slack,
      modes,
      mech, x,
      kernel: count.kernel,
    });
  }
  return out;
}

/**
 * Posições para animar um movimento, em ordem, com o índice da posição de agora (`start`): vai e volta (um lado só,
 * se `oneSide`), com a esfera que mais anda indo até `reach` módulos.
 */
export function modeFrames(part: PartStatics, mode: { v: number[]; oneSide: boolean }, reach = 1.5, step = 0.1): { frames: Float64Array[]; start: number } {
  const mech = mode.oneSide ? part.mech : withTies(part.mech);
  let hand = -1;
  let best = 0;
  for (let i = 0; i < mech.ids.length; i++) {
    if (mech.fixed[i]) continue;
    const m = Math.hypot(mode.v[3 * i], mode.v[3 * i + 1], mode.v[3 * i + 2]);
    if (m > best) (best = m), (hand = i);
  }
  if (hand < 0 || best < 1e-9) return { frames: [], start: 0 };
  const steps = Math.max(2, Math.round(reach / step));
  const { samples, start } = tracePath(mech, part.x, [hand], Float64Array.from(mode.v), step, steps);
  const xs = samples.map((s) => s.x);
  return mode.oneSide ? { frames: xs.slice(start), start: 0 } : { frames: xs, start };
}

export type LockWhat = "diagonal" | "base" | "rc" | "cc";

export interface LockSuggestion {
  cand: Candidate;
  code: string;
  what: LockWhat;
  /** quantos movimentos livres ela tira */
  gain: number;
  /** diagonal: segura só para um lado (com a outra, em X, os dois) */
  oneSide: boolean;
  /** a outra diagonal do mesmo vão, que fecha o X da anterior */
  cross?: boolean;
}

/** Posto de poucas linhas (eliminação com pivô; sem montar a base do núcleo, que custa caro). */
function rowRank(M: number[][]): number {
  const A = M.map((r) => {
    const n = Math.hypot(...r) || 1;
    return r.map((v) => v / n);
  });
  let rank = 0;
  const C = A[0]?.length ?? 0;
  for (let c = 0; c < C && rank < A.length; c++) {
    let best = rank;
    for (let r = rank + 1; r < A.length; r++) if (Math.abs(A[r][c]) > Math.abs(A[best][c])) best = r;
    if (Math.abs(A[best][c]) < 1e-9) continue;
    [A[rank], A[best]] = [A[best], A[rank]];
    for (let r = rank + 1; r < A.length; r++) {
      const f = A[r][c] / A[rank][c];
      if (f) for (let k = c; k < C; k++) A[r][k] -= f * A[rank][k];
    }
    rank++;
  }
  return rank;
}

const ORDER: Record<LockWhat, number> = { diagonal: 0, base: 1, rc: 2, cc: 3 };
const dotv = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i], 0);

/**
 * Peças do kit que travariam os movimentos livres da parte, em ordem: cada uma tira o máximo do que sobrou.
 * `inv` = estoque. As candidatas são geradas sem conferir as regras; só as escolhidas passam pela conferência de
 * encaixe (as que não cabem são puladas), cada uma sobre a montagem com as anteriores.
 */
export function lockSuggestions(cat: Catalog, inv: InventoryConfig, model: Model, part: PartStatics, max = 6): LockSuggestion[] {
  return lockPlan(cat, inv, model, part, max).list;
}

/** As sugestões e quantos movimentos livres ainda sobram depois delas (`left`). */
export function lockPlan(cat: Catalog, inv: InventoryConfig, model: Model, part: PartStatics, max = 6): { list: LockSuggestion[]; left: number } {
  // iso e hiperestática: só se sobrarem movimentos de primeira ordem (forma plana), que com carga não seguram
  if (part.kind === "solta" || ((part.kind === "isostatica" || part.kind === "hiperestatica") && !part.firstOrder)) return { list: [], left: 0 };
  const mech = part.mech;
  const topo = topologyOf(cat, model);
  const tol = cat.settings.tolerancia_encaixe_mm / cat.settings.modulo_mm;
  const P = (id: string) => model.nodes[id].pos;
  // colunas livres e a base dos movimentos livres, por coluna (para projetar as linhas esparsas)
  const colOf = new Array(mech.ids.length).fill(-1);
  let C = 0;
  mech.fixed.forEach((f, i) => !f && ((colOf[i] = C), (C += 3)));
  const K0 = part.kernel;
  const k0 = K0.length;
  type Row = { j: number[]; v: number[] };
  const sparse = (m: Mech): Row[] =>
    compatibility(m, part.x, { ties: true }).rows.map((r) => {
      const j: number[] = [];
      const v: number[] = [];
      r.forEach((x, c) => x !== 0 && (j.push(c), v.push(x)));
      return { j, v };
    });
  const bare: Mech = { ...mech, dists: [], lerps: [], rigids: [], planes: [], ties: [], conns: [] };
  const I = (id: string) => mech.index.get(id);
  type Cand = { cand: Candidate; code: string; what: LockWhat; rows: Row[]; proj: number[][]; key: string; mid?: Vec3 };
  const cands: Cand[] = [];
  const add = (cand: Candidate, code: string, what: LockWhat, m: Mech, key: string, mid?: Vec3) => {
    const rows = sparse(m);
    if (!rows.length) return;
    // projeção de cada linha nos movimentos livres: zero = a peça não trava nada
    const proj = rows.map((r) => K0.map((kv) => r.j.reduce((s, c, t) => s + r.v[t] * kv[c], 0)));
    if (k0 && proj.every((p) => p.every((x) => Math.abs(x) < 1e-9)) && !part.modes.some((md) => md.oneSide)) return;
    cands.push({ cand, code, what, rows, proj, key, mid });
  };
  // diagonais do kit entre esferas da parte que já existem, à distância do vão
  const linked = new Set(Object.values(model.members).map((m) => [m.a, m.b].sort().join("|")));
  const ties = Object.values(cat.pieces).filter((p) => p.origin !== "user" && p.type === "cable" && p.spanM?.length);
  for (const t of ties) {
    const L = Math.hypot(t.spanM![0], t.spanM![1] ?? 0);
    for (const a of mech.ids) {
      for (const b of topo.grid.near(P(a), L + tol)) {
        if (b.id <= a || I(b.id) === undefined || (mech.fixed[I(a)!] && mech.fixed[I(b.id)!])) continue;
        if (Math.abs(len(sub(b.pos, P(a))) - L) > tol || linked.has([a, b.id].sort().join("|"))) continue;
        const m: Mech = { ...bare, dists: [{ a: I(a)!, b: I(b.id)!, L }] };
        const cand: Candidate = { kind: "member", code: t.code, fromId: a, toPos: b.pos, check: { ok: true, errors: [], warnings: [] } };
        add(cand, t.code, "diagonal", m, `${t.code}:${a}|${b.id}`, scale(add3(P(a), b.pos), 0.5));
      }
    }
  }
  // ligações do kit nas esferas e GC da parte
  for (const code of ["RC90", "CC", "CC90"].filter((c) => cat.pieces[c])) {
    for (const node of mech.ids) {
      for (const spec of connectorSpecs(cat, model, code, node)) {
        const cond = connCondition(cat, model, { id: "_sugestao", ...spec } as Connector);
        if (!cond) continue;
        let m: Mech | null = null;
        if (cond.kind === "rcBase" && cond.plane && I(cond.top) !== undefined) m = { ...bare, planes: [{ i: I(cond.top)!, p: cond.plane.p, n: cond.plane.n }] };
        else if (cond.kind === "rc" && I(cond.ends[0]) !== undefined && I(cond.ends[1]) !== undefined) m = { ...bare, dists: [{ a: I(cond.ends[0])!, b: I(cond.ends[1])!, L: cond.L }] };
        else if (cond.kind === "cc" && I(cond.ends[0]) !== undefined && I(cond.ends[1]) !== undefined) {
          const a = I(cond.ends[0])!;
          const x = cond.cross && I(cond.cross.ends[1]);
          m = { ...bare, lerps: [{ n: I(cond.node)!, a, b: I(cond.ends[1])!, wa: cond.wa, wb: cond.wb }], dists: cond.cross && x !== undefined ? [{ a, b: x, L: cond.cross.L }] : [] };
        }
        if (!m) continue;
        const what: LockWhat = spec.base ? "base" : code === "RC90" ? "rc" : "cc";
        add({ kind: "connector", spec, check: { ok: true, errors: [], warnings: [] } }, code, what, m, `${code}:${node}:${JSON.stringify(spec.dirs)}:${JSON.stringify(spec.side ?? null)}`);
      }
    }
  }
  // conferência de encaixe (regras e estoque) sobre a montagem com as escolhidas antes
  let cur = model;
  const dropped = new Set<Cand>();
  const fits = (c: Cand): Candidate | null => {
    const check = c.cand.kind === "member" ? validateMember(cat, inv, cur, c.code, c.cand.fromId, c.cand.toPos) : c.cand.kind === "connector" ? validateConnector(cat, inv, cur, c.cand.spec) : null;
    if (!check?.ok) return dropped.add(c), null;
    return { ...c.cand, check } as Candidate;
  };
  const out: LockSuggestion[] = [];
  const taken = new Set<string>();
  const take = (c: Cand, cand: Candidate, s: Omit<LockSuggestion, "cand" | "code" | "what">) => {
    out.push({ cand, code: c.code, what: c.what, ...s });
    taken.add(c.key);
    cur = applyCandidate(cur, cand);
  };
  // movimentos nos dois sentidos: uma peça de cada vez, a que mais tira (Q = combinações da base que ainda sobram)
  let Q: number[][] = K0.map((_, i) => K0.map((__, j) => (i === j ? 1 : 0)));
  while (Q.length && out.length < max) {
    let pick: { c: Cand; M: number[][]; gain: number } | null = null;
    for (const c of cands) {
      if (taken.has(c.key) || dropped.has(c)) continue;
      const M = c.proj.map((p) => Q.map((q) => dotv(p, q)));
      if (M.every((r) => r.every((x) => Math.abs(x) < 1e-9))) continue;
      const gain = rowRank(M);
      if (!gain) continue;
      if (!pick || gain > pick.gain || (gain === pick.gain && ORDER[c.what] < ORDER[pick.c.what])) pick = { c, M, gain };
    }
    if (!pick) break;
    const cand = fits(pick.c);
    if (!cand) continue; // não cabe: tenta a próxima
    take(pick.c, cand, { gain: pick.gain, oneSide: pick.c.what === "diagonal" });
    // a diagonal segura um lado só: logo depois dela, a outra do mesmo vão (o X), se couber
    if (pick.c.what === "diagonal" && out.length < max) {
      const m0 = pick.c.mid!;
      const partner = cands.find((c) => c.what === "diagonal" && c.code === pick!.c.code && !taken.has(c.key) && len(sub(c.mid!, m0)) < 1e-6);
      const pc = partner && fits(partner);
      if (partner && pc) {
        out[out.length - 1].oneSide = false;
        take(partner, pc, { gain: 0, oneSide: false, cross: true });
      }
    }
    // o que sobra: combinações dos movimentos que a peça escolhida não trava
    const rest = nullSpace(pick.M, Q.length).basis;
    Q = rest.map((b) => Q[0].map((_, i) => Q.reduce((acc, q, j) => acc + b[j] * q[i], 0)));
  }
  // estável só para um lado: a diagonal que esticaria no movimento que hoje só afrouxa (fecha o X)
  const motion = part.modes.find((m) => m.oneSide)?.v;
  if (motion && out.length < max) {
    const free = new Array(C).fill(0);
    mech.ids.forEach((_, i) => colOf[i] >= 0 && [0, 1, 2].forEach((k) => (free[colOf[i] + k] = motion[3 * i + k])));
    const ranked = cands
      .filter((c) => c.what === "diagonal" && !taken.has(c.key))
      .map((c) => {
        const r = c.rows[0];
        return { c, rate: r.j.reduce((s, col, t) => s + r.v[t] * free[col], 0) / (Math.hypot(...r.v) || 1) };
      })
      .filter((x) => x.rate > 1e-6)
      .sort((a, b) => b.rate - a.rate);
    for (const { c } of ranked) {
      const cand = fits(c);
      if (!cand) continue;
      take(c, cand, { gain: 1, oneSide: true });
      break;
    }
  }
  return { list: out, left: Q.length };
}

/**
 * O que segura um modo de flambagem do cálculo (3.1.0, regra M3): travada nos vínculos não quer dizer que fica de pé;
 * se as ligações (molas de rotação) não seguram o peso, o modo mostra para onde a estrutura tomba. Entre as diagonais
 * do kit (nos dois sentidos, em X) e as RC90 (na base e nos cantos), as que esse movimento mais estica ou dobra são
 * as que o seguram; a diagonal vem antes da RC90 quando seguram parecido (a diagonal é mais rígida que a mola da RC).
 * `motion`: deslocamento de cada esfera no modo (mundo; só a direção importa).
 */
export function modeLocks(cat: Catalog, inv: InventoryConfig, model: Model, motion: Map<string, Vec3>, max = 4): LockSuggestion[] {
  const topo = topologyOf(cat, model);
  const tol = cat.settings.tolerancia_encaixe_mm / cat.settings.modulo_mm;
  const linked = new Set(Object.values(model.members).map((m) => [m.a, m.b].sort().join("|")));
  const big = Math.max(1e-12, ...[...motion.values()].map((v) => Math.hypot(v[0], v[1], v[2])));
  const zero: Vec3 = [0, 0, 0];
  const mv = (id: string) => motion.get(id) ?? zero;
  const stretch = (a: string, b: string) => {
    const d = sub(model.nodes[b].pos, model.nodes[a].pos);
    const va = mv(a);
    const vb = mv(b);
    return Math.abs(d[0] * (vb[0] - va[0]) + d[1] * (vb[1] - va[1]) + d[2] * (vb[2] - va[2])) / (len(d) * big);
  };
  type C = { code: string; what: LockWhat; rate: number; key: string; mid?: Vec3; member?: { from: string; to: string; toPos: Vec3 }; spec?: ConnectorSpecOf; same?: string };
  const cands: C[] = [];
  const ties = Object.values(cat.pieces).filter((p) => p.origin !== "user" && p.type === "cable" && p.spanM?.length);
  for (const t of ties) {
    const L = Math.hypot(t.spanM![0], t.spanM![1] ?? 0);
    for (const n of Object.values(model.nodes)) {
      if (n.kind === "clip" || n.kind === "ring") continue;
      for (const o of topo.grid.near(n.pos, L + tol)) {
        if (o.id <= n.id) continue;
        const other = model.nodes[o.id];
        if (!other || other.kind === "clip" || other.kind === "ring" || (n.kind === "support" && other.kind === "support")) continue;
        if (Math.abs(len(sub(o.pos, n.pos)) - L) > tol || linked.has([n.id, o.id].sort().join("|"))) continue;
        const rate = stretch(n.id, o.id);
        if (rate < 0.02) continue;
        // a ferramenta põe a diagonal a partir de uma esfera (não da GC)
        const [from, to] = n.kind === "support" ? [o.id, n.id] : [n.id, o.id];
        cands.push({ code: t.code, what: "diagonal", rate, key: `${t.code}:${[from, to].sort().join("|")}`, mid: scale(add3(n.pos, o.pos), 0.5), member: { from, to, toPos: model.nodes[to].pos } });
      }
    }
  }
  // RC90: na base, segura a esfera de cima no plano dela; no canto, a distância entre as pontas das duas molas
  if (cat.pieces.RC90) {
    for (const n of Object.values(model.nodes)) {
      if (n.kind !== "sphere" && n.kind !== "support") continue;
      for (const spec of connectorSpecs(cat, model, "RC90", n.id)) {
        const cond = connCondition(cat, model, { id: "_sugestao", ...spec } as Connector);
        if (!cond) continue;
        let rate = 0;
        // a mesma RC dos dois lados do mesmo plano trava a mesma coisa: uma só (`same`)
        let same = "";
        if (cond.kind === "rcBase" && cond.plane) {
          const v = mv(cond.top);
          rate = Math.abs(v[0] * cond.plane.n[0] + v[1] * cond.plane.n[1] + v[2] * cond.plane.n[2]) / big;
          same = `${n.id}|${cond.top}|${cond.plane.n.map((x) => Math.abs(x).toFixed(3)).join(",")}`;
        } else if (cond.kind === "rc") {
          rate = stretch(cond.ends[0], cond.ends[1]);
          same = `${n.id}|${[...cond.ends].sort().join("|")}`;
        }
        if (rate < 0.02) continue;
        cands.push({ code: "RC90", what: spec.base ? "base" : "rc", rate: 0.8 * rate, key: `RC90:${n.id}:${JSON.stringify(spec.dirs)}`, spec, same });
      }
    }
  }
  // CC (3.2.4): a esfera do meio de duas molas alinhadas que sai da reta (o pilar emendado); trava os dois planos
  if (cat.pieces.CC) {
    for (const n of Object.values(model.nodes)) {
      if (n.kind !== "sphere") continue;
      for (const spec of connectorSpecs(cat, model, "CC", n.id)) {
        const cond = connCondition(cat, model, { id: "_sugestao", ...spec } as Connector);
        if (cond?.kind !== "cc") continue;
        const [va, vb, v] = [mv(cond.ends[0]), mv(cond.ends[1]), mv(n.id)];
        const rate = Math.hypot(...[0, 1, 2].map((k) => v[k] - cond.wa * va[k] - cond.wb * vb[k])) / big;
        if (rate < 0.02) continue;
        cands.push({ code: "CC", what: "cc", rate, key: `CC:${n.id}:${JSON.stringify(spec.dirs)}:${JSON.stringify(spec.side ?? null)}`, spec, same: `${n.id}|${[...cond.ends].sort().join("|")}` });
      }
    }
  }
  cands.sort((x, y) => y.rate - x.rate);
  const out: LockSuggestion[] = [];
  let cur = model;
  const free = { ...inv, unlimited: true };
  const tryPut = (c: C, cross: boolean): boolean => {
    let cand: Candidate;
    // cabe na montagem? (o estoque não decide: a sugestão aparece e o clique diz que falta peça)
    if (c.member) {
      if (!cur.nodes[c.member.from] || !validateMember(cat, free, cur, c.code, c.member.from, c.member.toPos).ok) return false;
      cand = { kind: "member", code: c.code, fromId: c.member.from, toPos: c.member.toPos, check: validateMember(cat, inv, cur, c.code, c.member.from, c.member.toPos) };
    } else if (c.spec) {
      if (!validateConnector(cat, free, cur, c.spec).ok) return false;
      cand = { kind: "connector", spec: c.spec, check: validateConnector(cat, inv, cur, c.spec) };
    } else return false;
    out.push({ cand, code: c.code, what: c.what, gain: 0, oneSide: c.what === "diagonal" && !cross, ...(cross ? { cross: true } : {}) });
    cur = applyCandidate(cur, cand);
    return true;
  };
  const midsDone: Vec3[] = [];
  const sameDone = new Set<string>();
  for (const c of cands) {
    if (out.length >= max) break;
    if (c.mid && midsDone.some((m) => len(sub(m, c.mid!)) < 1e-6)) continue;
    if (c.same && sameDone.has(c.same)) continue;
    if (!tryPut(c, false)) continue;
    if (c.same) sameDone.add(c.same);
    if (!c.mid) continue;
    midsDone.push(c.mid);
    // a outra diagonal do mesmo vão (o X): uma segura cada sentido do movimento
    const partner = cands.find((p) => p !== c && p.mid && p.code === c.code && len(sub(p.mid, c.mid!)) < 1e-6);
    if (partner && out.length < max && tryPut(partner, true)) out[out.length - 2].oneSide = false;
  }
  return out;
}
type ConnectorSpecOf = ReturnType<typeof connectorSpecs>[number];
