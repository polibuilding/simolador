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
import { tangent } from "./buckling";
import { subspace } from "./eigen";
import { assembleLoads, type LoadCase, type Loads } from "./loads";
import { report, type Report } from "./report";
import { barStretch, cloneState, loadShift, equilibrium, pcrOf, postOf, stateForces, tieStretch, tieStretchOne, updateState, withState, type FemState } from "./solve";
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

/** 1ª frequência (Hz): K·x = ω²·M·x, o menor ω. `K` já fatorada. */
export function firstFrequency(K: Skyline, M: Float64Array): number {
  const { mu } = subspace(K, (x) => Float64Array.from(x, (v, i) => v * M[i]));
  return mu > 0 ? 1 / Math.sqrt(mu) / (2 * Math.PI) : 0;
}

/** Peça tratada por pseudoforça: tirante (`tie`) ou mola que flamba (`bar`). */
interface Unit {
  tie: number;
  bar: number;
  k: number;
  at: number;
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
  /** rigidez no começo do ensaio (a do amortecimento e da 1ª frequência) */
  private K0: Skyline;
  private Keff!: Skyline;
  /** cargas com as forças constantes do estado (momento do atrito, carga da mola flambada) */
  private Fc!: Float64Array;
  /**
   * força normal das cargas fixas em cada barra (segunda ordem): a compressão do peso amolece a estrutura também
   * enquanto ela vibra (f = f₀·√(1 − P/Pcr)). Null: parada, ela não fica de pé, e o ensaio não vale.
   */
  N: Float64Array | null;
  /** estado não linear agora (atrito, molas flambadas; os tirantes vão pelas pseudoforças) */
  state: FemState;
  /** quantas vezes K mudou no ensaio, e sistemas resolvidos no total (para medir) */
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
    const st = equilibrium(fem, this.loads);
    this.N = st.N;
    this.u = st.u;
    this.state = cloneState(st.state);
    this.bent0 = this.state.buckled.slice();
    this.none = new Uint8Array(fem.bars.length);
    this.units = fem.ties.map((t, i) => ({ tie: i, bar: -1, k: t.k, at: t.gap }));
    this.bent0.forEach((x, i) => x && this.addUnit(i));
    const n = fem.n;
    this.v = new Float64Array(n);
    this.a = new Float64Array(n);
    // K com os tirantes nos dois sentidos (as pseudoforças corrigem)
    this.K0 = this.stiffness(false);
    // 1ª frequência e Rayleigh
    const Kf = this.K0.clone();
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
  private cache = new Map<string, { Keff: Skyline; Fc: Float64Array }>();

  /**
   * K do estado de agora, com os tirantes nos dois sentidos e a compressão das cargas fixas. `straight`: com o eixo
   * inteiro também nas molas flambadas (a carga constante delas entra por `solveUnits`).
   */
  private stiffness(straight: boolean): Skyline {
    const { fem } = this;
    const all = (i: number) => fem.ties[i].k;
    const base = straight ? { ...this.state, buckled: this.none } : this.state;
    if (!this.N) return withState(fem, base, all);
    // o atrito que escorrega no ensaio abaixa a carga de flambagem da mola: a rigidez dela para perto do limite
    // (passando dele, ela fica curva: M15)
    const N = this.N.map((v, i) => (i < fem.bars.length && v < 0 && !this.bent0[i] ? Math.max(v, -0.95 * pcrOf(fem, this.state, i)) : v));
    return tangent(fem, { ...this.state, buckled: this.bent0 }, N, all, base) ?? withState(fem, base, all);
  }

  /** K, K_eff e as forças constantes para o estado de agora. */
  private rebuild(): void {
    const { fem } = this;
    const key = `${this.dt}|${this.state.slip.join("")}|${this.state.legSlip.join("")}`;
    const hit = this.cache.get(key);
    if (hit) {
      ({ Keff: this.Keff, Fc: this.Fc } = hit);
      for (const u of this.units) if (u.bar >= 0) this.limitOf(u);
      return;
    }
    // K_eff = K + a0·M + a1·C, com C = α·M + β·K₀ (a rigidez do começo) e o amortecedor da mesa
    const Ke = this.stiffness(true);
    for (let i = 0; i < Ke.val.length; i++) Ke.val[i] += this.a1 * this.beta * this.K0.val[i];
    for (let i = 0; i < fem.n; i++) if (fem.M[i] > 0) Ke.add(i, i, (this.a0 + this.a1 * this.alpha) * fem.M[i]);
    if (fem.tableDof >= 0) Ke.add(fem.tableDof, fem.tableDof, this.a1 * this.cTable);
    if (!Ke.factor()) {
      if (!this.N) throw new Error("a estrutura não fatorou (mecanismo)");
      // no meio do ensaio, o estado novo não segura mais a compressão do peso: segue sem ela, e a conferência decide
      this.N = null;
      this.cache.clear();
      this.K0 = this.stiffness(false);
      return this.rebuild();
    }
    this.Keff = Ke;
    this.Fc = Float64Array.from(this.loads.F);
    stateForces(fem, { ...this.state, buckled: this.none }, this.Fc, false);
    if (this.N) loadShift(fem, { ...this.state, buckled: this.bent0 }, this.N, this.loads, this.Fc);
    for (const u of this.units) if (u.bar >= 0) this.limitOf(u);
    if (this.cache.size >= 16) this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(key, { Keff: this.Keff, Fc: this.Fc });
  }

  private dampingTimes(x: Float64Array): Float64Array {
    const y = this.K0.mul(x);
    for (let i = 0; i < y.length; i++) y[i] = this.beta * y[i] + this.alpha * this.fem.M[i] * x[i];
    if (this.fem.tableDof >= 0) y[this.fem.tableDof] += this.cTable * x[this.fem.tableDof];
    return y;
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
      const ch = updateState(this.fem, this.state, un, false, false);
      if (this.bend(un) && tries < 3) continue;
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
    return this.solveUnits(rhs);
  }

  /**
   * Tirantes e molas flambadas: peças que K tem inteiras no eixo e que, passando de um alongamento `at`, seguram menos.
   * A diferença vai como uma força c(s) ao longo da peça ("pseudoforça"), sem refazer K:
   * - tirante (s < folga: frouxo): c = k·mín(s, folga);
   * - mola que flamba (s < −Pcr/k: curva, M15): c = k·mín(0, s − at), com k = o que ela perde do eixo.
   */
  private units: Unit[];
  private unitC: number[] = [];
  private none: Uint8Array;
  /** molas flambadas no começo (a compressão delas em K é a da corda) */
  private bent0: Uint8Array;

  private addUnit(bar: number) {
    const u: Unit = { tie: -1, bar, k: 0, at: 0 };
    this.limitOf(u);
    this.units.push(u);
    this.zOf = new WeakMap();
  }
  private limitOf(u: Unit) {
    const { fem } = this;
    const kax = fem.P.EA / fem.bars[u.bar].Lf;
    u.k = (1 - postOf(fem, this.state, u.bar)) * kax;
    u.at = -pcrOf(fem, this.state, u.bar) / kax;
  }
  /** Molas que passaram da carga de flambagem ou voltaram a ficar retas. Devolve se alguma é nova (refaz o passo). */
  private bend(u: Float64Array): boolean {
    const { fem, state } = this;
    let fresh = false;
    for (const x of this.units) if (x.bar >= 0) state.buckled[x.bar] = barStretch(fem, u, x.bar) < x.at ? 1 : 0;
    const known = new Set(this.units.map((x) => x.bar));
    fem.bars.forEach((b, i) => {
      if (known.has(i)) return;
      const e = barStretch(fem, u, i);
      if (e >= 0 || (-e * fem.P.EA) / b.Lf <= pcrOf(fem, state, i)) return;
      this.addUnit(i);
      state.buckled[i] = 1;
      this.rebuilds++;
      fresh = true;
    });
    return fresh;
  }

  /** Alongamento de cada peça da lista. */
  private stretch(u: Float64Array): number[] {
    const { fem } = this;
    return this.units.map((x) => (x.bar >= 0 ? barStretch(fem, u, x.bar) : tieStretchOne(fem.ties[x.tie], u)));
  }
  /** Soma em `out` a pseudoforça c da peça x. */
  private push(x: Unit, c: number, out: Float64Array) {
    const p = x.bar >= 0 ? this.fem.bars[x.bar] : this.fem.ties[x.tie];
    const o = x.bar >= 0 ? 6 : 3;
    for (let k = 0; k < 3; k++) {
      if (p.dofs[k] >= 0) out[p.dofs[k]] -= c * p.d[k];
      if (p.dofs[o + k] >= 0) out[p.dofs[o + k]] += c * p.d[k];
    }
  }

  /**
   * K_eff·u = rhs + c(u). Um sistema inteiro só: a resposta a uma força em cada peça (`unitZ`) fica pronta por estado, e
   * o acerto é num sistema do tamanho do número de peças (3.2.4; antes, o sistema inteiro era resolvido 4 ou 5 vezes
   * por passo e refeito a cada mola que flambava ou voltava a ficar reta).
   */
  private solveUnits(rhs: Float64Array): Float64Array {
    this.iters++;
    const u = this.Keff.solve(rhs);
    const { units } = this;
    const m = units.length;
    if (!m) return u;
    const s0 = this.stretch(u);
    const c = (this.unitC = units.map((_, i) => this.unitC[i] ?? 0));
    if (units.every((x, i) => (x.bar >= 0 ? s0[i] >= x.at : x.at === 0 && s0[i] >= 0))) {
      // tirantes esticados e molas retas: nada a corrigir
      c.fill(0);
      return u;
    }
    const { Z, S } = this.unitZ();
    for (let it = 0; it < 300; it++) {
      let diff = 0;
      let big = 1e-9;
      for (let i = 0; i < m; i++) {
        const { k, at, bar } = units[i];
        let r = s0[i];
        for (let j = 0; j < m; j++) if (j !== i) r += S[i * m + j] * c[j];
        // passou do limite: s = r + S·k·(s − s₁), com s₁ = 0 (tirante) ou `at` (mola)
        const g = S[i * m + i] * k;
        const s1 = bar >= 0 ? at : 0;
        const s = (r - g * s1) / (1 - g);
        const next = s <= at ? k * (s - s1) : k * (at - s1);
        diff = Math.max(diff, Math.abs(next - c[i]));
        big = Math.max(big, Math.abs(next));
        c[i] = next;
      }
      if (diff < 1e-9 * big + 1e-12) break;
    }
    for (let j = 0; j < m; j++) {
      if (c[j] === 0) continue;
      const z = Z[j];
      for (let i = 0; i < u.length; i++) u[i] += c[j] * z[i];
    }
    return u;
  }

  /** Resposta (K_eff⁻¹) a uma força unitária em cada peça e o alongamento de todas nela, por estado. */
  private unitZ(): { Z: Float64Array[]; S: Float64Array } {
    let r = this.zOf.get(this.Keff);
    if (!r) {
      const m = this.units.length;
      const S = new Float64Array(m * m);
      const Z = this.units.map((x, j) => {
        const b = new Float64Array(this.fem.n);
        this.push(x, 1, b);
        const z = this.Keff.solve(b);
        this.stretch(z).forEach((v, i) => (S[i * m + j] = v));
        return z;
      });
      this.zOf.set(this.Keff, (r = { Z, S }));
    }
    return r;
  }
  private zOf = new WeakMap<Skyline, { Z: Float64Array[]; S: Float64Array }>();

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
    return { t: this.t, base: this.base(), u: this.u, report: report(this.fem, this.u, this.loads, st, { second: this.N }) };
  }
}

export { buildFem, nodeDisp };
