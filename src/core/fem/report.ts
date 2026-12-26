// Esforços, conferências de rompimento e forma deformada (3.1 e 3.4; regras M10–M16).
import type { Vec3 } from "../model";
import { G } from "../sim/setup";
import { barShift, buckling, type Buckling } from "./buckling";
import { fixedFixedDeflection, mat12Tvec, mat12vec } from "./beam";
import { cross, dot, nodeDisp, REG_T, type Fem } from "./build";
import { clampedLoad, columnLoadShift, columnShapes } from "./column";
import type { Loads } from "./loads";
import { freshState, legForce, legGap, legShearCap, pcrOf, postOf, tieStretch, type FemState } from "./solve";

export type FailKind = "ima" | "gc" | "flambagem" | "rc" | "cc" | "placa" | "mecanismo";

export interface Check {
  kind: FailKind;
  where: { kind: "node" | "member" | "plate" | "connector"; id: string };
  /** razão de uso: ≥ 1 rompe */
  ratio: number;
  /** nó onde acontece (ligações: o nó delas) */
  node?: string;
  text: string;
}

export interface Report {
  /** maior razão de uso em cada barra/tirante (pela ordem de fem.bars e depois fem.ties) */
  memberUtil: Float32Array;
  /** maior razão em cada nó (GC e ligações) */
  nodeUtil: Float32Array;
  plateUtil: Float32Array;
  /** razão de uso de cada ligação rígida (pela ordem de fem.conns) */
  connUtil: Float32Array;
  /** força normal (N; + tração) em cada barra e tirante */
  axial: Float32Array;
  /** a conferência mais carregada e as que rompem (razão ≥ 1), da maior para a menor */
  worst: Check | null;
  failures: Check[];
  /** maior deslocamento (mm) e o nó */
  maxDisp: number;
  maxNode: string | null;
  /** reações nas GC (N, mundo): soma */
  reaction: Vec3;
  /** flambagem do conjunto: quantas vezes as cargas de agora a estrutura aguenta (null = não conferida ou nada comprime) */
  lambda: number | null;
  /** molas flambadas (M15) e pontas que giram na esfera porque o atrito não segurou (M14) */
  buckled: number;
  slipped: number;
  /** modo da flambagem do conjunto (graus de fem; o maior vale 1), quando conferida */
  mode: Float64Array | null;
  /** a flambagem do conjunto, como saiu da conta (para não refazer) */
  bk: Buckling | null;
}

/** número com d casas; o que arredonda a zero sai "0,00" (e não "-0,00") */
const f1 = (x: number, d = 2) => (Math.abs(x) < 0.5 * 10 ** -d ? 0 : x).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
const nameOf = (fem: Fem, code: string) => {
  const t = fem.cat.pieces[code]?.type;
  return t === "bar" ? `mola ${code}` : t === "rope" ? "cabo" : code.startsWith("T") ? `tirante ${code}` : `diagonal ${code}`;
};

export interface ReportOptions {
  /** calcula a flambagem do conjunto (λ) */
  buckling?: boolean;
  /** λ já calculado */
  known?: Buckling | null;
  /** o equilíbrio de segunda ordem não existe com estas cargas: λ não passa de 1 */
  falls?: boolean;
  /** segunda ordem: a força normal usada em cada barra (as forças das pontas saem do equilíbrio na forma deformada) */
  second?: Float64Array | null;
}

/**
 * Esforços e conferências na solução u (com as cargas que a geraram):
 * - ímã da ponta da mola: tração/cap + cortante/cap_lateral ≥ 1 solta; comprimida, a cortante vence cap_lateral + μ·N;
 * - mola comprimida: N ≥ Pcr flamba (Euler, comprimento do trecho flexível e das pontas);
 * - tirante: tração ≥ ímã da ponta;
 * - RC e CC: momento na ligação ≥ momento que solta;
 * - GC: levanta (tração ≥ `gc_chapa_arrancar_N`, junto com a força de lado) ou escorrega (lado ≥ `gc_chapa_escorregar_N`
 *   + μ·compressão);
 * - canto de placa: o ímã solta (tração e cortante, como na mola);
 * - deslocamento maior que um quarto da estrutura: mecanismo (a conta linear perdeu o sentido: a estrutura não segura).
 */
export function report(fem: Fem, u: Float64Array, loads: Loads, state?: FemState | Uint8Array, opts?: ReportOptions): Report {
  const P = fem.P;
  const st = state && !(state instanceof Uint8Array) ? state : null;
  const taut = state instanceof Uint8Array ? state : st?.taut;
  const N2 = opts?.second ?? null;
  const nb = fem.bars.length;
  const memberUtil = new Float32Array(nb + fem.ties.length);
  const axial = new Float32Array(nb + fem.ties.length);
  const nodeUtil = new Float32Array(fem.nodes.length);
  const plateUtil = new Float32Array(fem.plates.length);
  // o texto só é montado para o que aparece (a pior e as que rompem): a conferência roda a cada passo da dinâmica
  type Draft = Omit<Check, "text"> & { text: () => string };
  const checks: Draft[] = [];
  const push = (c: Draft) => checks.push(c);
  // força que cada peça faz em cada nó (para as reações das GC)
  const onNode = new Float64Array(fem.pos.length);
  const ue = new Float64Array(12);
  fem.bars.forEach((b, bi) => {
    for (let k = 0; k < 12; k++) ue[k] = b.dofs[k] >= 0 ? u[b.dofs[k]] : 0;
    const f = mat12vec(b.K, ue);
    const feq = loads.bar[bi].feq;
    for (let k = 0; k < 12; k++) f[k] -= feq[k];
    const bent = !!st?.buckled[bi];
    // segunda ordem: a compressão P na mola inclinada empurra de lado P·Δ/L (sem isto, a reação de lado nas GC saía
    // multiplicada por 1/(1 − 1/λ), maior que a força aplicada; corrigido na 3.2.4)
    if (N2) {
      const fs = shiftForces(fem, bi, N2, bent, ue, loads);
      for (let k = 0; k < 12; k++) f[k] += fs[k];
    }
    const Pcr = pcrOf(fem, st, bi);
    if (bent) {
      // mola flambada (M15): sem a rigidez no eixo, com a carga de flambagem constante
      const fa = mat12vec(b.Kax, ue);
      const post = postOf(fem, st, bi);
      const N0 = -(1 - post) * Pcr;
      for (let k = 0; k < 12; k++) f[k] -= (1 - post) * fa[k];
      for (let k = 0; k < 3; k++) (f[k] -= N0 * b.d[k]), (f[6 + k] += N0 * b.d[k]);
    }
    // f[0..2]: força do nó a na barra; f[6..8]: do nó b
    const fa: Vec3 = [f[0], f[1], f[2]];
    const fb: Vec3 = [f[6], f[7], f[8]];
    for (let k = 0; k < 3; k++) (onNode[3 * b.a + k] += fa[k]), (onNode[3 * b.b + k] += fb[k]);
    // tração e cortante no ímã: na direção da ponta (em segunda ordem, já girada)
    const da = N2 ? turned(b.d, ue, 3) : b.d;
    const db = N2 ? turned(b.d, ue, 9) : b.d;
    const Ta = -dot(fa, da);
    const Tb = dot(fb, db);
    const Va = Math.hypot(...cross(fa, da));
    const Vb = Math.hypot(...cross(fb, db));
    const end = (T: number, V: number) => (T >= 0 ? T / P.capBar + V / P.capBarShear : V / (P.capBarShear + P.mu * -T));
    const ra = end(Ta, Va);
    const rb = end(Tb, Vb);
    const N = (Ta + Tb) / 2;
    axial[bi] = N;
    // flambada: não rompe por isso (ela fica curva e o resto da carga vai para as outras peças)
    const rbk = bent ? 0.9 : N < 0 ? -N / Pcr : 0;
    memberUtil[bi] = Math.max(ra, rb, rbk);
    const nm = nameOf(fem, b.code);
    const worstEnd = ra >= rb ? { T: Ta, V: Va, r: ra, node: fem.nodes[b.a] } : { T: Tb, V: Vb, r: rb, node: fem.nodes[b.b] };
    push({
      kind: "ima", where: { kind: "member", id: b.member }, ratio: worstEnd.r,
      // tração pesando mais que a cortante: o ímã descola; senão, a ponta escorrega de lado
      text: () => worstEnd.T >= 0 && worstEnd.T / P.capBar >= worstEnd.V / P.capBarShear
        ? `o ímã da ${nm} solta da esfera (tração ${f1(worstEnd.T)} N, cortante ${f1(worstEnd.V)} N; solta com ${f1(P.capBar)} N / ${f1(P.capBarShear)} N de lado)`
        : worstEnd.T >= 0
          ? `a ponta da ${nm} escorrega na esfera (cortante ${f1(worstEnd.V)} N, tração ${f1(worstEnd.T)} N; escorrega com ${f1(P.capBarShear)} N de lado)`
          : `a ponta da ${nm} escorrega na esfera (cortante ${f1(worstEnd.V)} N; segura ${f1(P.capBarShear + P.mu * -worstEnd.T)} N)`,
    });
    if (rbk > 0)
      push({
        kind: "flambagem", where: { kind: "member", id: b.member }, ratio: rbk,
        text: () => bent ? `a ${nm} flambou: fica curva com ${f1(Pcr)} N (≈ ${f1((Pcr / G) * 1000, 0)} g) e passa o resto para as outras peças` : `a ${nm} flamba (compressão ${f1(-N)} N; flamba com ${f1(Pcr)} N ≈ ${f1((Pcr / G) * 1000, 0)} g)`,
      });
  });
  const s = tieStretch(fem, u);
  fem.ties.forEach((t, i) => {
    const on = taut ? taut[i] : s[i] > t.gap ? 1 : 0;
    const N = on ? t.k * Math.max(0, s[i] - t.gap) : 0;
    axial[nb + i] = N;
    for (let k = 0; k < 3; k++) (onNode[3 * t.a + k] -= N * t.d[k]), (onNode[3 * t.b + k] += N * t.d[k]);
    if (N2 && N > 0) {
      // na forma deformada, o tirante puxa na direção em que ele está agora
      const L = Math.hypot(...[0, 1, 2].map((k) => fem.pos[3 * t.b + k] - fem.pos[3 * t.a + k]));
      const dl = [0, 1, 2].map((k) => (t.dofs[3 + k] >= 0 ? u[t.dofs[3 + k]] : 0) - (t.dofs[k] >= 0 ? u[t.dofs[k]] : 0));
      for (let k = 0; k < 3; k++) {
        const v = (N / L) * (dl[k] - s[i] * t.d[k]);
        onNode[3 * t.a + k] -= v;
        onNode[3 * t.b + k] += v;
      }
    }
    const r = N / t.cap;
    memberUtil[nb + i] = r;
    push({ kind: "ima", where: { kind: "member", id: t.member }, ratio: r, text: () => `a ${nameOf(fem, t.code)} solta da esfera (tração ${f1(N)} N; solta com ${f1(t.cap)} N)` });
  });
  // ligações
  const M = new Map<string, { m: number; cap: number; code: string; node: number }>();
  for (const sp of fem.springs) {
    if (!sp.cap) continue;
    let m2 = 0;
    for (const a of sp.axes) {
      let dth = 0;
      for (let k = 0; k < 3; k++) dth += a[k] * ((sp.da[k] >= 0 ? u[sp.da[k]] : 0) - (sp.db && sp.db[k] >= 0 ? u[sp.db[k]] : 0));
      m2 += (sp.k * dth) ** 2;
    }
    const key = `${sp.conn}:${sp.da[0]}:${sp.db?.[0] ?? -1}`;
    const cur = M.get(key);
    const m = Math.sqrt(m2);
    if (!cur || m > cur.m) M.set(key, { m, cap: sp.cap, code: sp.code, node: sp.node });
  }
  const connAt = new Map(fem.conns.map((c, i) => [c.id, i]));
  const connUtil = new Float32Array(fem.conns.length);
  for (const [key, v] of M) {
    const r = v.m / v.cap;
    const conn = key.split(":")[0];
    const ci = connAt.get(conn);
    if (ci !== undefined) connUtil[ci] = Math.max(connUtil[ci], r);
    nodeUtil[v.node] = Math.max(nodeUtil[v.node], r);
    const isCc = v.code === "CC" || v.code === "CC90";
    push({ kind: isCc ? "cc" : "rc", where: { kind: "connector", id: conn }, node: fem.nodes[v.node], ratio: r, text: () => `a ${v.code} escorrega (momento ${f1(v.m, 1)} N·mm; solta com ${f1(v.cap, 0)} N·mm)` });
  }
  // placas: o canto que escorrega de lado vira estado (segura com o atrito); rompe o ímã que descola e a placa que
  // escorrega inteira (o canto saiu da esfera: mais de um raio de escorregamento)
  const away = new Float64Array(fem.plates.length);
  const held = new Float64Array(fem.plates.length);
  fem.legs.forEach((l, li) => {
    const f = legForce(fem, st, li, u);
    if (st?.legSlip[li]) away[l.plate] = Math.max(away[l.plate], Math.hypot(...cross(legGap(l, u), l.inward)));
    for (let k = 0; k < 3; k++) onNode[3 * l.node + k] -= f[k];
    const T = dot(f, l.inward);
    const S = Math.hypot(...cross(f, l.inward));
    const capS = legShearCap(fem, T);
    held[l.plate] += capS;
    const slid = !!st?.legSlip[li];
    const r = slid ? Math.max(T > 0 ? T / P.capPlate : 0, 0.9) : T >= 0 ? T / P.capPlate + S / capS : S / capS;
    plateUtil[l.plate] = Math.max(plateUtil[l.plate], r);
    push({
      kind: "placa", where: { kind: "plate", id: fem.plates[l.plate].id }, ratio: r,
      text: () =>
        slid && !(T > P.capPlate)
          ? `um canto da placa escorregou de lado na esfera (segura ${f1(capS)} N com o atrito)`
          : T > 0 && T / P.capPlate >= S / capS
            ? `o ímã de um canto da placa solta (puxa ${f1(T)} N; segura ${f1(P.capPlate)} N)`
            : `um canto da placa escorrega na esfera (de lado ${f1(S)} N; segura ${f1(capS)} N)`,
    });
  });
  fem.plates.forEach((p, i) => {
    if (away[i] <= P.ballR) return;
    // o que sobra sem apoio é o que a regularização (quase nada de rigidez) está segurando
    const loose = REG_T * Math.hypot(...[0, 1, 2].map((k) => (p.dofs[k] >= 0 ? u[p.dofs[k]] : 0)));
    const r = 1 + loose / Math.max(held[i], 1e-9);
    plateUtil[i] = Math.max(plateUtil[i], r);
    push({ kind: "placa", where: { kind: "plate", id: p.id }, ratio: r, text: () => `a placa solta: os cantos escorregam das esferas (juntos seguram ${f1(held[i])} N de lado)` });
  });
  // GC: a chapa segura o que as peças fazem nela, menos o que está aplicado direto na GC (o peso dela)
  const reaction: Vec3 = [0, 0, 0];
  fem.nodes.forEach((id, i) => {
    if (!fem.support[i]) return;
    const R: Vec3 = [onNode[3 * i] - loads.node[3 * i], onNode[3 * i + 1] - loads.node[3 * i + 1], onNode[3 * i + 2] - loads.node[3 * i + 2]];
    for (let k = 0; k < 3; k++) reaction[k] += R[k];
    // R = força da chapa na GC; puxar para baixo (R_y < 0) = a estrutura quer arrancar a GC
    const H = Math.hypot(R[0], R[2]);
    const up = -R[1];
    const r = up > 0 ? up / P.capGcUp + H / P.capGcSlide : H / (P.capGcSlide + P.mu * R[1]);
    nodeUtil[i] = Math.max(nodeUtil[i], r);
    push({
      kind: "gc", where: { kind: "node", id }, ratio: r,
      text: () => up > 0 && up / P.capGcUp >= H / P.capGcSlide ? `a GC levanta da chapa (puxa ${f1(up)} N; segura ${f1(P.capGcUp)} N)` : `a GC escorrega na chapa (força de lado ${f1(H)} N)`,
    });
  });
  // deslocamentos
  let maxDisp = 0;
  let maxNode: string | null = null;
  fem.nodes.forEach((id, i) => {
    if (fem.support[i]) return;
    const d = nodeDisp(fem, u, i);
    const v = Math.hypot(d[0], d[1], d[2]);
    if (v > maxDisp) (maxDisp = v), (maxNode = id);
  });
  if (maxDisp > Math.max(40, 0.25 * fem.size) && maxNode)
    push({ kind: "mecanismo", where: { kind: "node", id: maxNode }, ratio: maxDisp / (0.25 * fem.size), text: () => "a estrutura não segura esta carga: vira mecanismo (falta travar; veja a Estaticidade)" });
  // flambagem do conjunto (só na estática: na dinâmica seria caro a cada passo)
  let lambda: number | null = null;
  let mode: Float64Array | null = null;
  let bkOut: Buckling | null = null;
  if (opts?.buckling || opts?.known) {
    const bk = opts.known ?? buckling(fem, N2 ?? axial, st ?? { ...freshState(fem), taut: taut ?? new Uint8Array(fem.ties.length).fill(1) }, u);
    if (bk && opts.falls) bk.lambda = Math.min(bk.lambda, 0.99);
    bkOut = bk;
    if (bk && Number.isFinite(bk.lambda)) {
      lambda = bk.lambda;
      // uma mola que flamba sozinha não tem modo para mostrar nas esferas
      mode = bk.bar < 0 ? (bk.mode ?? null) : null;
      const id = bk.node >= 0 ? fem.nodes[bk.node] : (maxNode ?? fem.nodes[0]);
      const lam = bk.lambda;
      if (bk.bar >= 0) {
        const b = fem.bars[bk.bar];
        push({
          kind: "flambagem", where: { kind: "member", id: b.member }, ratio: lam > 1e-3 ? 1 / lam : 1000,
          text: () => `a ${nameOf(fem, b.code)} flamba com ${f1(lam)}× as cargas de agora`,
        });
      } else push({
        kind: "flambagem", where: { kind: "node", id }, ratio: lam > 1e-3 ? 1 / lam : 1000,
        text: () =>
          lam < 0.05
            ? "a estrutura não fica de pé: tomba de lado com estas cargas (falta travar; veja a Estaticidade)"
            : lam < 1
              ? `a estrutura não fica de pé: tomba de lado com ${f1(lam)}× estas cargas (falta travar; veja a Estaticidade)`
              : `o conjunto flamba com ${f1(lam)}× as cargas de agora (carga crítica da estrutura)`,
      });
    }
  }
  checks.sort((a, b) => b.ratio - a.ratio);
  const done = (c: Draft): Check => ({ kind: c.kind, where: c.where, node: c.node, ratio: c.ratio, text: c.text() });
  return {
    memberUtil, nodeUtil, plateUtil, connUtil, axial,
    worst: checks[0] ? done(checks[0]) : null,
    failures: checks.filter((c) => c.ratio >= 1).map(done),
    maxDisp, maxNode, reaction, lambda,
    buckled: st ? st.buckled.reduce((a, b) => a + b, 0) : 0,
    slipped: st ? st.slip.reduce((a, b) => a + b, 0) : 0,
    mode,
    bk: bkOut,
  };
}

const shiftCache = new WeakMap<Float64Array, { M: Float64Array; f: Float64Array | null }[]>();

/** Forças a mais nas pontas de uma barra pela força normal N na forma deformada (12, graus do nó). */
function shiftForces(fem: Fem, bi: number, all: Float64Array, bent: boolean, ue: Float64Array, loads: Loads): Float64Array {
  const b = fem.bars[bi];
  const N = all[bi];
  if (bent) {
    const o = new Float64Array(12);
    const dl: Vec3 = [ue[6] - ue[0], ue[7] - ue[1], ue[8] - ue[2]];
    const al = dot(dl, b.d);
    for (let k = 0; k < 3; k++) (o[6 + k] = (N / b.L) * (dl[k] - al * b.d[k])), (o[k] = -o[6 + k]);
    return o;
  }
  // no ensaio no tempo, a força normal das cargas fixas é a mesma do começo ao fim: monta uma vez
  let list = shiftCache.get(all);
  if (!list) shiftCache.set(all, (list = []));
  let c = list[bi];
  if (!c) {
    const sh = columnLoadShift(b.EI, N, b.Lf, loads.bar[bi].loads);
    c = list[bi] = { M: barShift(fem, bi, N), f: sh ? mat12Tvec(b.A, sh) : null };
  }
  const o = mat12vec(c.M, ue);
  if (c.f) for (let k = 0; k < 12; k++) o[k] -= c.f[k];
  return o;
}

/** Direção da ponta da mola depois do giro dela (θ nos graus `r`…`r`+2). */
function turned(d: Vec3, ue: Float64Array, r: number): Vec3 {
  const t = cross([ue[r], ue[r + 1], ue[r + 2]], d);
  const v: Vec3 = [d[0] + t[0], d[1] + t[1], d[2] + t[2]];
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
}

/* ---------- forma deformada ---------- */

/** Pontos ao longo de cada barra (mm, mundo) para desenhar: S+1 por barra, nas pontas e no meio. */
export const SAMPLES = 8;

/** Posição sem deformação dos pontos de cada barra (S+1 por barra) e de cada tirante (2). */
export function restPoints(fem: Fem): Float32Array {
  const out = new Float32Array((fem.bars.length * (SAMPLES + 1) + fem.ties.length * 2) * 3);
  let o = 0;
  for (const b of fem.bars)
    for (let s = 0; s <= SAMPLES; s++) {
      const x = (s / SAMPLES) * b.L;
      for (let k = 0; k < 3; k++) out[o++] = fem.pos[3 * b.a + k] + b.d[k] * x;
    }
  for (const t of fem.ties) for (const i of [t.a, t.b]) for (let k = 0; k < 3; k++) out[o++] = fem.pos[3 * i + k];
  return out;
}

/**
 * Deslocamento (mm) dos mesmos pontos: braços rígidos giram com a ponta; o trecho flexível pela forma de Hermite das
 * pontas mais a flecha de engastamento das cargas dentro da barra (sem ela, a flecha de uma força no meio sairia 3/4
 * da certa). `base` é descontado (deslocamento da mesa).
 */
export function dispPoints(fem: Fem, u: Float64Array, loads: Loads, base: Vec3 = [0, 0, 0], N: ArrayLike<number> | null = null): Float32Array {
  const res = new Float32Array((fem.bars.length * (SAMPLES + 1) + fem.ties.length * 2) * 3);
  let o = 0;
  const ue = new Float64Array(12);
  const ul = new Float64Array(12);
  fem.bars.forEach((b, bi) => {
    for (let k = 0; k < 12; k++) ue[k] = b.dofs[k] >= 0 ? u[b.dofs[k]] : 0;
    mat12vec(b.A, ue, ul);
    // em segunda ordem, as formas exatas da viga-coluna; a flecha das cargas cresce por 1/(1 − P/P de pontas presas)
    const n = N ? Math.max(N[bi], -0.999 * clampedLoad(b.EI, b.Lf)) : 0;
    const more = 1 / (1 + n / clampedLoad(b.EI, b.Lf));
    const R = b.R;
    const toGlobal = (lx: number, ly: number, lz: number): Vec3 => [
      R[0] * lx + R[3] * ly + R[6] * lz,
      R[1] * lx + R[4] * ly + R[7] * lz,
      R[2] * lx + R[5] * ly + R[8] * lz,
    ];
    for (let s = 0; s <= SAMPLES; s++) {
      const x = (s / SAMPLES) * b.L;
      let d: Vec3;
      if (x <= b.oa) {
        const th: Vec3 = [ue[3], ue[4], ue[5]];
        const r = cross(th, [b.d[0] * x, b.d[1] * x, b.d[2] * x]);
        d = [ue[0] + r[0], ue[1] + r[1], ue[2] + r[2]];
      } else if (x >= b.L - b.ob) {
        const th: Vec3 = [ue[9], ue[10], ue[11]];
        const back = b.L - x;
        const r = cross(th, [-b.d[0] * back, -b.d[1] * back, -b.d[2] * back]);
        d = [ue[6] + r[0], ue[7] + r[1], ue[8] + r[2]];
      } else {
        const L = b.Lf;
        const xi = x - b.oa;
        const e = xi / L;
        const [N1, N2, N3, N4] = columnShapes(b.EI, n, L, xi);
        const ux = ul[0] * (1 - e) + ul[6] * e;
        let v = ul[1] * N1 + ul[5] * N2 + ul[7] * N3 + ul[11] * N4;
        let w = ul[2] * N1 - ul[4] * N2 + ul[8] * N3 - ul[10] * N4;
        if (loads.bar[bi].loads.length) {
          const [pv, pw] = fixedFixedDeflection(b.EI, L, loads.bar[bi].loads, xi);
          v += pv * more;
          w += pw * more;
        }
        d = toGlobal(ux, v, w);
      }
      for (let k = 0; k < 3; k++) res[o++] = d[k] - base[k];
    }
  });
  for (const t of fem.ties)
    for (const i of [t.a, t.b]) {
      const d = nodeDisp(fem, u, i);
      for (let k = 0; k < 3; k++) res[o++] = d[k] - base[k];
    }
  return res;
}
