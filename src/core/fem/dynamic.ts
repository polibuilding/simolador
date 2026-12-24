// Dinâmica (3.4, plano §10.0 e §10.8; regras M7, M8, M12): integração no tempo por Newmark (aceleração média:
// estável para qualquer passo, sem amortecimento numérico), a partir do equilíbrio estático (peso próprio e cargas).
//
//   M·ü + C·u̇ + K·u = F + c(u) − M·ι·ü_base
//
// - M: massa concentrada nos nós (a do resumo); as rotações não têm massa (ficam em equilíbrio a cada passo).
// - C: Rayleigh (α·M + β·K) com `amortecimento_fracao` no 1º modo e em 5× ele; no ensaio da mesa, mais o amortecedor
//   do tampo (`mesa_amortecimento_fracao`).
// - Atrito nas esferas e molas flambadas (3.1.0, M14 e M15): o estado da estática é o de partida; quando uma mola
//   flamba ou volta a ficar reta, ou um atrito escorrega, K muda: refatora e refaz o passo. O atrito que escorrega na
//   dinâmica solta de vez (rótula, sem momento: do lado seguro).
// - Tirantes só à tração: K tem todos eles como molas dos dois lados; a correção c(u) tira deles o que não existe
//   (o empurrão de um tirante frouxo, a folga): "pseudoforças", iteradas em cada passo com a mesma fatoração.
// - Mesa da competição: o tampo é um grau com massa, mola e amortecedor; as GC andam com ele; a batida da bola é uma
//   velocidade inicial do tampo (impulso). Mesa vibratória: a base anda imposta (coordenadas relativas, −M·ι·ü_base).
import type { Vec3 } from "../model";
import { buildFem, nodeDisp, type Fem } from "./build";
import { addTieForce, assembleLoads, cloneState, report, solveStatic, stateForces, tieStretch, updateState, withState, type FemState, type LoadCase, type Loads, type Report } from "./solve";
import type { Skyline } from "./skyline";

export interface DynOptions {
  /** passo de tempo (s) */
  dt?: number;
  /** passo depois da batida da bola (s): a batida pede passos curtos; depois, a estrutura vibra a poucos Hz */
  dtAfter?: number;
  /** mesa: velocidade do tampo logo depois da batida (mm/s), como se a batida fosse instantânea (testes) */
  tableV0?: number;
  /** mesa: a batida da bola como um pulso de força meia-senoide no tampo: impulso J (N·s) em `tau` segundos */
  tableImpulse?: { J: number; tau: number };
  /** vibração: eixo da base (mundo) */
  shakeAxis?: Vec3 | null;
}

/** 1ª frequência (Hz) por iteração inversa: K·x = λ·M·x, λ mínimo. `K` já fatorado. */
export function firstFrequency(K: Skyline, M: Float64Array, iters = 60): number {
  const n = M.length;
  let x = Float64Array.from({ length: n }, (_, i) => (M[i] > 0 ? 1 + ((i * 7919) % 13) / 13 : 0));
  let lam = 0;
  for (let it = 0; it < iters; it++) {
    const b = Float64Array.from(x, (v, i) => v * M[i]);
    const y = K.solve(b);
    let num = 0;
    let den = 0;
    for (let i = 0; i < n; i++) (num += x[i] * M[i] * x[i]), (den += y[i] * M[i] * x[i]);
    const next = den > 0 ? num / den : 0;
    let s = 0;
    for (let i = 0; i < n; i++) s += y[i] * M[i] * y[i];
    s = Math.sqrt(s) || 1;
    x = Float64Array.from(y, (v) => v / s);
    if (it > 5 && Math.abs(next - lam) < 1e-7 * next) {
      lam = next;
      break;
    }
    lam = next;
  }
  return Math.sqrt(Math.max(0, lam)) / (2 * Math.PI);
}

/** Quadro do ensaio no tempo. */
export interface DynFrame {
  t: number;
  /** deslocamento da base no eixo (mm) */
  base: number;
  u: Float64Array;
  report: Report;
}

export class DynSession {
  readonly fem: Fem;
  readonly loads: Loads;
  readonly axis: Vec3;
  dt: number;
  private dtAfter: number;
  /** 1ª frequência do conjunto (Hz) */
  readonly f1: number;
  private Klin!: Skyline;
  private Keff!: Skyline;
  /** cargas com as forças constantes do estado (momento do atrito, carga da mola flambada) */
  private Fc!: Float64Array;
  /** estado não linear agora (atrito, molas flambadas; os tirantes vão pelas pseudoforças) */
  state: FemState;
  /** quantas vezes K mudou no ensaio, e soluções no total (para medir) */
  rebuilds = 0;
  iters = 0;
  private a0: number;
  private a1: number;
  private alpha: number;
  private beta: number;
  private cTable: number;
  private iota: Float64Array;
  private shake: boolean;
  private pulse: { J: number; tau: number } | null;
  t = 0;
  u: Float64Array;
  v: Float64Array;
  a: Float64Array;
  /** deslocamento, velocidade e aceleração impostos à base (vibração) */
  ug = 0;
  /** o grau do tampo anda no sentido +X (ou +Z) do mundo; o empurrão pode ser no sentido contrário (lados A e D):
   * +1 ou −1 passa de um para o outro (3.1.2: sem isso, as GC andavam ao contrário da mesa) */
  private tableSign = 1;
  failed: Report["failures"][number] | null = null;

  constructor(fem: Fem, lc: LoadCase, opts: DynOptions = {}) {
    this.fem = fem;
    this.dt = opts.dt ?? 0.001;
    this.dtAfter = opts.dtAfter ?? this.dt;
    this.shake = !!opts.shakeAxis;
    this.pulse = opts.tableImpulse ?? null;
    this.axis = fem.tableAxis ?? opts.shakeAxis ?? [1, 0, 0];
    if (fem.tableAxis) this.tableSign = fem.tableAxis.reduce((m, v) => (Math.abs(v) > Math.abs(m) ? v : m), 0) < 0 ? -1 : 1;
    this.loads = assembleLoads(fem, lc);
    // equilíbrio estático de partida
    const st = solveStatic(fem, this.loads.F);
    this.u = st.u;
    this.state = cloneState(st.state);
    const n = fem.n;
    this.v = new Float64Array(n);
    this.a = new Float64Array(n);
    // K com os tirantes nos dois sentidos (as pseudoforças corrigem)
    this.Klin = withState(fem, this.state, (i) => fem.ties[i].k);
    // 1ª frequência e Rayleigh
    const Kf = this.Klin.clone();
    this.f1 = Kf.factor() ? firstFrequency(Kf, fem.M) : 0;
    const w1 = 2 * Math.PI * Math.max(0.2, this.f1);
    const w2 = 5 * w1;
    const z = fem.P.zeta;
    this.alpha = (2 * z * w1 * w2) / (w1 + w2);
    this.beta = (2 * z) / (w1 + w2);
    // amortecedor do tampo: c = 2·ζ·√(k·M), com a massa da medição (tampo + torre do vídeo ≈ 0,4 kg)
    this.cTable = fem.tableDof >= 0 ? 2 * fem.P.tableZeta * Math.sqrt((fem.P.tableK / 1000) * ((fem.P.tableMass + 400) * 1e-6)) : 0;
    const dt = this.dt;
    this.a0 = 4 / (dt * dt);
    this.a1 = 2 / dt;
    this.rebuild();
    // ι: 1 nas translações no eixo da base (vibração)
    this.iota = new Float64Array(n);
    if (this.shake)
      for (let i = 0; i < fem.nodes.length; i++)
        for (let k = 0; k < 3; k++) {
          const d = fem.nd[3 * i + k];
          if (d >= 0) this.iota[d] = this.axis[k];
        }
    if (fem.tableDof >= 0 && opts.tableV0) this.v[fem.tableDof] = this.tableSign * opts.tableV0;
    // aceleração inicial: M·a = −C·v (o resto está em equilíbrio); rotações sem massa: 0
    const Cv = this.dampingTimes(this.v);
    for (let i = 0; i < n; i++) this.a[i] = fem.M[i] > 0 ? -Cv[i] / fem.M[i] : 0;
  }

  /** K, K_eff e as forças constantes já montadas, por estado (uma mola que flamba e volta a cada ciclo reaproveita). */
  private cache = new Map<string, { Klin: Skyline; Keff: Skyline; Fc: Float64Array }>();

  /** K, K_eff e as forças constantes para o estado de agora. */
  private rebuild() {
    const { fem } = this;
    const key = `${this.dt}|${this.state.buckled.join("")}|${this.state.slip.join("")}|${this.state.legSlip.join("")}`;
    const hit = this.cache.get(key);
    if (hit) {
      ({ Klin: this.Klin, Keff: this.Keff, Fc: this.Fc } = hit);
      return;
    }
    this.Klin = withState(fem, this.state, (i) => fem.ties[i].k);
    // K_eff = K + a0·M + a1·C = (1 + a1·β)·K + (a0 + a1·α)·M + a1·c_mesa
    const Ke = this.Klin.clone();
    const sK = 1 + this.a1 * this.beta;
    for (let i = 0; i < Ke.val.length; i++) Ke.val[i] *= sK;
    for (let i = 0; i < fem.n; i++) if (fem.M[i] > 0) Ke.add(i, i, (this.a0 + this.a1 * this.alpha) * fem.M[i]);
    if (fem.tableDof >= 0) Ke.add(fem.tableDof, fem.tableDof, this.a1 * this.cTable);
    if (!Ke.factor()) throw new Error("a estrutura não fatorou (mecanismo)");
    this.Keff = Ke;
    this.Fc = Float64Array.from(this.loads.F);
    stateForces(fem, this.state, this.Fc, false);
    if (this.cache.size >= 8) this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(key, { Klin: this.Klin, Keff: this.Keff, Fc: this.Fc });
  }

  private dampingTimes(x: Float64Array): Float64Array {
    const y = this.Klin.mul(x);
    for (let i = 0; i < y.length; i++) y[i] = this.beta * y[i] + this.alpha * this.fem.M[i] * x[i];
    if (this.fem.tableDof >= 0) y[this.fem.tableDof] += this.cTable * x[this.fem.tableDof];
    return y;
  }

  /** c(u): o que os tirantes de K não fazem de verdade (k·δ − N(δ)), como forças nos graus. */
  private tieCorrection(u: Float64Array, out: Float64Array) {
    const s = tieStretch(this.fem, u);
    this.fem.ties.forEach((t, i) => {
      const real = t.k * Math.max(0, s[i] - t.gap);
      const excess = t.k * s[i] - real;
      // excess > 0: K puxa mais do que o tirante puxa → devolve (+Bᵀ·excesso, o mesmo sinal da folga na estática)
      if (excess !== 0) addTieForce(this.fem, i, excess, out, -1);
    });
  }

  /** Um passo. `ugAcc`: aceleração da base (mm/s²), na vibração. Se o estado muda no passo, refaz com o novo K. */
  step(ugAcc = 0) {
    // passou a batida: passo maior (refatora uma vez)
    if (this.dtAfter !== this.dt && (!this.pulse || this.t >= 2 * this.pulse.tau)) {
      this.dt = this.dtAfter;
      this.a0 = 4 / (this.dt * this.dt);
      this.a1 = 2 / this.dt;
      this.rebuild();
    }
    for (let tries = 0; tries < 4; tries++) {
      const un = this.trial(ugAcc);
      const ch = updateState(this.fem, this.state, un, false);
      if (ch.stiff) {
        this.rebuilds++;
        this.rebuild();
        if (tries < 3) continue;
      }
      this.commit(un);
      return;
    }
  }

  /** u do fim do passo (sem mexer no estado da sessão). */
  private trial(ugAcc: number): Float64Array {
    const { fem, dt, a0, a1 } = this;
    const n = fem.n;
    // rhs = F − M·ι·üg + M·(a0·u + a2·v + a3·a) + C·(a1·u + v)
    const rhs = Float64Array.from(this.Fc);
    // batida da bola: F(t) = π·J/(2τ)·sen(π·t/τ) no tampo, durante o contato (a integral é o impulso J)
    const tn = this.t + dt;
    if (this.pulse && fem.tableDof >= 0 && tn < this.pulse.tau) rhs[fem.tableDof] += this.tableSign * ((Math.PI * this.pulse.J) / (2 * this.pulse.tau)) * Math.sin((Math.PI * tn) / this.pulse.tau);
    const tmp = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const m = fem.M[i];
      if (m > 0) rhs[i] += m * (a0 * this.u[i] + (4 / dt) * this.v[i] + this.a[i]) - m * this.iota[i] * ugAcc;
      tmp[i] = a1 * this.u[i] + this.v[i];
    }
    const Ct = this.dampingTimes(tmp);
    for (let i = 0; i < n; i++) rhs[i] += Ct[i];
    // pseudoforças dos tirantes, iteradas
    let un = Float64Array.from(this.u);
    const corr = new Float64Array(n);
    for (let it = 0; it < 12; it++) {
      this.iters++;
      corr.fill(0);
      this.tieCorrection(un, corr);
      const b = Float64Array.from(rhs, (v, i) => v + corr[i]);
      const next = this.Keff.solve(b);
      let dmax = 0;
      let umax = 1e-9;
      for (let i = 0; i < n; i++) (dmax = Math.max(dmax, Math.abs(next[i] - un[i]))), (umax = Math.max(umax, Math.abs(next[i])));
      un = next;
      if (dmax < 1e-6 * umax + 1e-9) break;
    }
    return un;
  }

  private commit(un: Float64Array) {
    const { fem, dt, a0 } = this;
    const n = fem.n;
    const an = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      an[i] = a0 * (un[i] - this.u[i]) - (4 / dt) * this.v[i] - this.a[i];
      this.v[i] += (dt / 2) * (this.a[i] + an[i]);
    }
    this.u = un;
    this.a = an;
    this.t += dt;
  }

  /** Deslocamento da base no eixo (mm). */
  base(): number {
    return this.fem.tableDof >= 0 ? this.tableSign * this.u[this.fem.tableDof] : this.ug;
  }

  /** Esforços e conferências agora. */
  frame(): DynFrame {
    // tirantes: pelo alongamento de agora (na dinâmica, eles vão pelas pseudoforças)
    const s = tieStretch(this.fem, this.u);
    const st = { ...this.state, taut: Uint8Array.from(s, (x, i) => (x > this.fem.ties[i].gap ? 1 : 0)) };
    return { t: this.t, base: this.base(), u: this.u, report: report(this.fem, this.u, this.loads, st) };
  }
}

/** Monta e começa um ensaio dinâmico. */
export function startDyn(fem: Fem, lc: LoadCase, opts: DynOptions = {}): DynSession {
  return new DynSession(fem, lc, opts);
}

export { buildFem, nodeDisp };
