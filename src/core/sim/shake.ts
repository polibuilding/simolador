// Mesa vibratória (plano §10.8, regra M8): a base anda num eixo, u(t) = A·sen φ(t), como numa mesa de ensaio de
// laboratório (controle de deslocamento). A frequência pode mudar com o ensaio rodando: a fase é integrada
// (φ += 2π·f·dt), assim o movimento não dá saltos quando o slider anda. A amplitude também muda devagar (constante de
// tempo de 0,3 s), como o atuador de uma mesa de verdade. Aceleração de pico: a = A·(2π·f)².
import { G, SHAKE_LIMITS, type ShakeSetup } from "./setup";

export interface ShakeState {
  t: number;
  phase: number;
  /** amplitude atual (mm), indo para a pedida */
  amp: number;
  /** frequência atual (Hz) */
  freq: number;
}

export const shakeStart = (): ShakeState => ({ t: 0, phase: 0, amp: 0, freq: 0 });

/** Frequência pedida no instante t: fixa (seno) ou varredura linear de f0 a f1 e depois parada em f1. */
export function shakeFreq(s: ShakeSetup, t: number): number {
  const clamp = (f: number) => Math.min(SHAKE_LIMITS.fMax, Math.max(SHAKE_LIMITS.fMin, f));
  if (s.mode === "seno") return clamp(s.freq);
  const x = s.sweepS > 0 ? Math.min(1, t / s.sweepS) : 1;
  return clamp(s.f0 + (s.f1 - s.f0) * x);
}

/** Aceleração de pico (em g) de uma amplitude (mm) numa frequência (Hz). */
export const peakAccelG = (freq: number, ampMm: number) => ((ampMm / 1000) * (2 * Math.PI * freq) ** 2) / G;

/**
 * Maior amplitude (mm) que a mesa aceita nessa frequência: o curso (`ampMax`) nas baixas e a aceleração máxima
 * (`accMaxG`) nas altas, como nas mesas de laboratório.
 */
export function maxAmp(freq: number): number {
  const byAcc = ((SHAKE_LIMITS.accMaxG * G) / (2 * Math.PI * freq) ** 2) * 1000;
  return Math.min(SHAKE_LIMITS.ampMax, byAcc);
}

/** Avança dt segundos. Devolve o novo estado e o deslocamento da mesa (mm). */
export function shakeStep(st: ShakeState, s: ShakeSetup, dt: number): { state: ShakeState; u: number } {
  const t = st.t + dt;
  const freq = shakeFreq(s, t);
  const target = Math.min(Math.max(0, s.ampMm), maxAmp(freq));
  const amp = st.amp + (target - st.amp) * (1 - Math.exp(-dt / 0.3));
  const phase = (st.phase + 2 * Math.PI * freq * dt) % (2 * Math.PI);
  return { state: { t, phase, amp, freq }, u: amp * Math.sin(phase) };
}
