// Motor do cálculo para a tela (2.0.0-beta.29): recebe pedidos simples (estática, até romper, começar e avançar um
// ensaio no tempo) e devolve o que a tela desenha: a geometria uma vez, e quadros com os deslocamentos, as razões de
// uso e o que rompe. Roda no Web Worker (`fem.worker.ts`); sem worker, a tela usa o mesmo motor (`ui/femClient.ts`).
import type { Catalog } from "../catalog";
import type { Model, Vec3 } from "../model";
import { SIDE_OUT, type ShakeSetup, type Side } from "../sim/setup";
import { shakeStart, shakeStep, type ShakeState } from "../sim/shake";
import { tableRun } from "../sim/table";
import { buildFem, nodeDisp, type Fem } from "./build";
import { DynSession, firstFrequency } from "./dynamic";
import { assembleLoads, dispPoints, report, restPoints, solveStatic, withTies, type Check, type LoadCase, type Report } from "./solve";
import { untilFailure } from "./until";

export interface FemGeometry {
  nodes: string[];
  pos: Float32Array;
  support: Uint8Array;
  /** pontos sem deformação das barras (S+1 cada) e dos tirantes (2 cada) */
  rest: Float32Array;
  bars: { member: string; code: string; stiff: boolean }[];
  ties: { member: string; code: string; rope: boolean }[];
  plates: { id: string; corners: number[] }[];
  /** ligações rígidas: em que nó e em que pontas de mola (barra e se é a ponta a); `side` = lado (RC na base, CC) */
  conns: { id: string; code: string; kind: "rc" | "base" | "cc"; node: number; ends: { bar: number; atA: boolean }[]; side?: Vec3; dirs: Vec3[]; base?: boolean }[];
  /** cateto da RC (mm, além da esfera) e raio da esfera */
  rcLeg: number;
  ballR: number;
  size: number;
}

export interface FemFrame {
  t: number;
  /** deslocamento da mesa (mm, mundo) */
  base: Vec3;
  /** deslocamento de cada nó em relação à mesa (mm) */
  node: Float32Array;
  /** deslocamento dos pontos das barras e tirantes, em relação à mesa (mm) */
  points: Float32Array;
  memberUtil: Float32Array;
  nodeUtil: Float32Array;
  plateUtil: Float32Array;
  /** razão de uso de cada ligação rígida (pela ordem de geometry.conns) */
  connUtil: Float32Array;
  /** força normal (N): + tração */
  axial: Float32Array;
  worst: Check | null;
  failures: Check[];
  maxDisp: number;
  maxNode: string | null;
  reaction: Vec3;
  /** flambagem do conjunto (×cargas); null na dinâmica ou sem compressão */
  lambda: number | null;
}

export interface StaticRequest { catalog: Catalog; model: Model; lc: LoadCase }
export interface StaticResult { geometry: FemGeometry; frame: FemFrame; singular: boolean; f1: number }
export interface UntilRequest extends StaticRequest { loadId: string }
export type UntilReply =
  | { kind: "rompe"; g: number; check: Check; geometry: FemGeometry; frame: FemFrame }
  | { kind: "ja"; check: Check; geometry: FemGeometry; frame: FemFrame }
  | { kind: "nao"; g: number };
export interface DynStartRequest extends StaticRequest {
  mode: "mesa" | "vibracao";
  /** mesa: lado da batida, bola e altura; vibração: eixo */
  table?: { side: Side; ballG: number; heightMm: number };
  axis?: "X" | "Y";
}
export interface DynInfo {
  geometry: FemGeometry;
  frame: FemFrame;
  /** 1ª frequência do conjunto (com a mesa, no ensaio da mesa) e da estrutura com a base parada (Hz) */
  f1: number;
  f1Fixed: number;
  /** mesa: tempo da batida (s), velocidade do tampo logo depois (mm/s) e massa do tampo com as GC (g) */
  tImpact?: number;
  v0?: number;
  tableMassG?: number;
}
export interface DynAdvanceRequest { t: number; shake?: ShakeSetup }
export interface DynAdvanceReply {
  frame: FemFrame;
  /** pontos para o gráfico: tempo, base e topo (mm, no eixo) */
  trace: number[];
  /** rompeu neste trecho (o ensaio parou) */
  failed: Check | null;
}

function geometryOf(fem: Fem): FemGeometry {
  return {
    nodes: fem.nodes,
    pos: Float32Array.from(fem.pos),
    support: fem.support,
    rest: restPoints(fem),
    bars: fem.bars.map((b) => ({ member: b.member, code: b.code, stiff: !!fem.model.members[b.member]?.stiff })),
    ties: fem.ties.map((t) => ({ member: t.member, code: t.code, rope: t.rope })),
    plates: fem.plates.map((p) => ({ id: p.id, corners: p.corners })),
    conns: fem.conns.map((c) => ({
      id: c.id, code: c.code, kind: c.kind, node: c.node, side: c.side,
      dirs: fem.model.connectors[c.id]?.dirs ?? [], base: fem.model.connectors[c.id]?.base,
      ends: c.members.flatMap((m) => {
        const bi = fem.barOf.get(m);
        return bi === undefined ? [] : [{ bar: bi, atA: fem.bars[bi].a === c.node }];
      }),
    })),
    rcLeg: Number(fem.cat.settings.rc90_cateto_mm) || 18.3,
    ballR: fem.P.ballR,
    size: fem.size,
  };
}

function frameOf(fem: Fem, u: Float64Array, r: Report, loads: ReturnType<typeof assembleLoads>, t: number, base: Vec3): FemFrame {
  const node = new Float32Array(fem.pos.length);
  fem.nodes.forEach((_, i) => {
    const d = nodeDisp(fem, u, i);
    for (let k = 0; k < 3; k++) node[3 * i + k] = d[k] - base[k];
  });
  const points = dispPoints(fem, u, loads, base);
  // o maior deslocamento conta também os pontos ao longo das molas (a flecha no meio de uma viga entre esferas é o
  // que se vê; só com os nós, a escala automática ampliava 1000× e a viga "caía" metros)
  let maxDisp = r.maxDisp;
  for (let i = 0; i < points.length; i += 3) maxDisp = Math.max(maxDisp, Math.hypot(points[i], points[i + 1], points[i + 2]));
  return {
    t, base, node, points,
    memberUtil: r.memberUtil, nodeUtil: r.nodeUtil, plateUtil: r.plateUtil, connUtil: r.connUtil, axial: r.axial,
    worst: r.worst, failures: r.failures, maxDisp, maxNode: r.maxNode, reaction: r.reaction, lambda: r.lambda,
  };
}

/** 1ª frequência da estrutura com a base parada (Hz), com os tirantes esticados pela estática. */
function fixedFrequency(fem: Fem): number {
  // tirantes pela metade, nos dois sentidos: num X, um puxa de cada lado (a frequência "das pequenas vibrações")
  const K = withTies(fem, (i) => fem.ties[i].k / 2);
  return K.factor() ? firstFrequency(K, fem.M) : 0;
}

export class FemEngine {
  private dyn: DynSession | null = null;
  private shake: ShakeState = shakeStart();
  private shakeAxis: Vec3 = [1, 0, 0];
  private top = -1;
  private stopped: Check | null = null;

  static(req: StaticRequest): StaticResult {
    const fem = buildFem(req.catalog, req.model);
    const loads = assembleLoads(fem, req.lc);
    const s = solveStatic(fem, loads.F);
    const r = report(fem, s.u, loads, s.taut, { buckling: true });
    return { geometry: geometryOf(fem), frame: frameOf(fem, s.u, r, loads, 0, [0, 0, 0]), singular: s.singular, f1: 0 };
  }

  until(req: UntilRequest): UntilReply {
    const fem = buildFem(req.catalog, req.model);
    const res = untilFailure(fem, req.lc, req.loadId);
    if (res.kind === "nao") return res;
    const g = res.kind === "rompe" ? res.g : 0;
    const loads = assembleLoads(fem, { ...req.lc, only: { id: req.loadId, g } });
    const frame = frameOf(fem, res.u, res.report, loads, 0, [0, 0, 0]);
    return res.kind === "rompe" ? { kind: "rompe", g, check: res.check, geometry: geometryOf(fem), frame } : { kind: "ja", check: res.check, geometry: geometryOf(fem), frame };
  }

  dynStart(req: DynStartRequest): DynInfo {
    this.stopped = null;
    const fixed = buildFem(req.catalog, req.model);
    const f1Fixed = fixedFrequency(fixed);
    if (req.mode === "mesa" && req.table) {
      const out = SIDE_OUT[req.table.side];
      const push: Vec3 = [-out[0], 0, -out[2]];
      const fem = buildFem(req.catalog, req.model, { tableAxis: push });
      // a bola bate no tampo com as GC (a estrutura ainda está parada nesse instante)
      const tableMassG = fem.M[fem.tableDof] * 1e6;
      const run = tableRun(req.catalog, req.model, req.table, tableMassG - fem.P.tableMass);
      const v0 = run.V0 * 1000;
      // a batida dura alguns milésimos (`bola_contato_ms`): pulso com o impulso da bola, passo de tempo menor que ele
      const tau = Math.max(0.0002, fem.P.contactMs / 1000);
      const J = (tableMassG / 1000) * run.V0;
      this.dyn = new DynSession(fem, req.lc, { tableImpulse: { J, tau }, dt: Math.min(0.0005, tau / 6) });
      this.shakeAxis = push;
      this.top = topNode(fem);
      const f = this.dyn.frame();
      return { geometry: geometryOf(fem), frame: frameOf(fem, f.u, f.report, this.dyn.loads, 0, [0, 0, 0]), f1: this.dyn.f1, f1Fixed, tImpact: run.tImpact, v0, tableMassG };
    }
    const axis: Vec3 = req.axis === "Y" ? [0, 0, 1] : [1, 0, 0];
    this.dyn = new DynSession(fixed, req.lc, { shakeAxis: axis });
    this.shakeAxis = axis;
    this.shake = shakeStart();
    this.top = topNode(fixed);
    const f = this.dyn.frame();
    return { geometry: geometryOf(fixed), frame: frameOf(fixed, f.u, f.report, this.dyn.loads, 0, [0, 0, 0]), f1: this.dyn.f1, f1Fixed };
  }

  /** Avança até o tempo `t` (s, do começo do movimento). Para no primeiro rompimento. */
  dynAdvance(req: DynAdvanceRequest): DynAdvanceReply {
    const d = this.dyn;
    if (!d) throw new Error("ensaio não começou");
    const trace: number[] = [];
    const fem = d.fem;
    const ax = this.shakeAxis;
    const topDof = (k: number) => (this.top >= 0 ? fem.nd[3 * this.top + k] : -1);
    const along = (u: Float64Array) => [0, 1, 2].reduce((s, k) => s + (topDof(k) >= 0 ? u[topDof(k)] * ax[k] : 0), 0);
    let failed: Check | null = this.stopped;
    let n = 0;
    const maxSteps = 4000;
    while (!failed && d.t < req.t - 1e-12 && n < maxSteps) {
      let acc = 0;
      if (req.shake) {
        const r = shakeStep(this.shake, req.shake, d.dt);
        this.shake = r.state;
        d.ug = r.u;
        acc = -this.shake.amp * (2 * Math.PI * this.shake.freq) ** 2 * Math.sin(this.shake.phase);
      }
      d.step(acc);
      n++;
      // confere a cada 2 passos (2 ms) e guarda o gráfico a cada 5
      if (n % 2 === 0) {
        const rep = report(fem, d.u, d.loads);
        if (rep.failures.length) failed = this.stopped = rep.failures[0];
      }
      if (n % 5 === 0) {
        const b = d.base();
        const topRel = along(d.u) - (fem.tableDof >= 0 ? b : 0);
        trace.push(d.t, b, topRel);
      }
    }
    const b = d.base();
    const base: Vec3 = [ax[0] * b, ax[1] * b, ax[2] * b];
    const f = d.frame();
    // na vibração, u já é relativo à base; na mesa, desconta o tampo
    const rel: Vec3 = fem.tableDof >= 0 ? base : [0, 0, 0];
    const frame = frameOf(fem, f.u, f.report, d.loads, d.t, rel);
    frame.base = base;
    return { frame, trace, failed };
  }

  dynStop() {
    this.dyn = null;
  }
}

/** O nó mais alto (fora as GC): o "topo" do gráfico. */
function topNode(fem: Fem): number {
  let best = -1;
  for (let i = 0; i < fem.nodes.length; i++) if (!fem.support[i] && (best < 0 || fem.pos[3 * i + 1] > fem.pos[3 * best + 1])) best = i;
  return best;
}
