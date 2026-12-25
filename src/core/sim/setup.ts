// Ambiente de ensaios do Simolar (2.0.0-beta.27, plano §10.8, regras M4–M9): o que o usuário escolhe para ensaiar a
// estrutura (cargas, vento, mesa, vibração) e o "contrato" dos quadros que a tela anima. Puro: sem React nem Three.
//
// Convenções (valem para todo o `core/sim`):
// - Posições e deslocamentos em **mm, no mundo da cena** (o mesmo de `render/units.ts`: origem no canto da chapa,
//   topo da chapa em y = 0, y para cima). `worldOf` converte o nó (em módulos) para cá.
// - Forças em **newtons**; na tela, em **gramas-força** (o que se pendura no kit), com `gfToN`/`nToGf`.
// - Direções de carga nos eixos que o usuário vê: X = x, Y = z, Z = y (altura), como em `toDisp`.
import type { Catalog } from "../catalog";
import type { Model, Vec3 } from "../model";

/** Aceleração da gravidade (m/s²). */
export const G = 9.80665;
export const gfToN = (g: number) => (g / 1000) * G;
export const nToGf = (n: number) => (n / G) * 1000;

/** Posição de um nó no mundo da cena (mm), igual a `toWorld` da cena. */
export function worldOf(cat: Catalog, p: Vec3): Vec3 {
  const M = cat.settings.modulo_mm as number;
  return [p[0] * M, (cat.settings.gc_centro_esfera_mm as number) + p[1] * M, p[2] * M];
}

/** Os ensaios da barra de cima do ambiente. */
export type SimTool = "estaticidade" | "forca" | "barra" | "sobrecarga" | "vento" | "mesa" | "vibracao";

/**
 * Lado da mesa (onde a bola bate) e vista lateral: os mesmos nomes das vistas das pranchas (`drawings/views.ts`).
 * A = frente (quem olha está em +z), B = esquerda (−x), C = fundos (−z), D = direita (+x).
 */
export type Side = "A" | "B" | "C" | "D";
export const SIDES: Side[] = ["A", "B", "C", "D"];
/** Direção (horizontal, no mundo) que sai da mesa para o lado de quem olha a vista. */
export const SIDE_OUT: Record<Side, Vec3> = { A: [0, 0, 1], B: [-1, 0, 0], C: [0, 0, -1], D: [1, 0, 0] };

/** Direção de uma carga, nos eixos da tela (Z = altura). */
export type AxisDir = "+X" | "-X" | "+Y" | "-Y" | "+Z" | "-Z";
export const AXIS_DIRS: AxisDir[] = ["+X", "-X", "+Y", "-Y", "+Z", "-Z"];
/** A direção da tela no mundo da cena (X = x, Y = z, Z = y). */
export function dirVector(d: AxisDir): Vec3 {
  const s = d[0] === "-" ? -1 : 1;
  return d[1] === "X" ? [s, 0, 0] : d[1] === "Y" ? [0, 0, s] : [0, s, 0];
}

/** Carga aplicada pelo usuário. Valores em gramas-força. */
export type Load =
  /** força concentrada numa esfera ("dedo virtual") */
  | { id: string; kind: "no"; node: string; dir: AxisDir; g: number }
  /** força num ponto de uma barra; `t` = posição de 0 (ponta a) a 1 (ponta b) */
  | { id: string; kind: "barra"; member: string; t: number; dir: AxisDir; g: number }
  /** carga distribuída numa barra (M5, 3.2.3), em g/cm ao longo dela: `q0` na ponta a, `q1` na ponta b, em linha reta entre as duas */
  | { id: string; kind: "linha"; member: string; q0: number; q1: number; dir: AxisDir }
  /** carga distribuída numa placa, em g/cm²: `q0` no lado `from` (entre os cantos from e from + 1), `q1` no ponto mais longe dele */
  | { id: string; kind: "placa"; plate: string; q0: number; q1: number; from: number; dir: AxisDir };

/** Carga distribuída (barra ou placa). */
export type DistLoad = Extract<Load, { q0: number }>;
export const isDist = (l: Load): l is DistLoad => l.kind === "linha" || l.kind === "placa";
/** Tamanho da carga: o valor (g) ou, na distribuída, o maior dos dois (g/cm ou g/cm²). */
export const loadPeak = (l: Load): number => (isDist(l) ? Math.max(l.q0, l.q1) : l.g);
/** A mesma carga com outro tamanho: a distribuída mantém a forma (a razão entre os dois valores). */
export function withPeak<L extends Load>(l: L, v: number): L {
  if (!isDist(l)) return { ...l, g: v };
  const p = loadPeak(l);
  return p > 0 ? { ...l, q0: (l.q0 * v) / p, q1: (l.q1 * v) / p } : { ...l, q0: v, q1: v };
}
/** A peça onde a carga está. */
export const loadTarget = (l: Load): string => (l.kind === "no" ? l.node : l.kind === "placa" ? l.plate : l.member);
export function loadExists(model: Model, l: Load): boolean {
  if (l.kind === "no") return !!model.nodes[l.node] && model.nodes[l.node].kind !== "support";
  return l.kind === "placa" ? !!model.plates[l.plate] : !!model.members[l.member];
}

/** Carga ainda sem número (o ambiente dá o id). */
export type NewLoad = Load extends infer L ? (L extends Load ? Omit<L, "id"> : never) : never;

/** O que o painel muda numa carga. */
export type LoadPatch = Partial<{ dir: AxisDir; g: number; t: number; q0: number; q1: number; from: number }>;

/** Vento uniforme e horizontal. `azimuth` em graus, na planta: 0 = sopra para +X, 90 = para +Y. */
export interface WindSetup {
  azimuth: number;
  /** velocidade (m/s) */
  speed: number;
}

/** Ensaio da mesa da competição (plano §10.0): lado onde a bola bate, massa da bola e altura de soltura. */
export interface TableSetup {
  side: Side;
  ballG: number;
  heightMm: number;
}

/** Mesa vibratória: movimento imposto à base, numa direção horizontal da tela. */
export interface ShakeSetup {
  /** direção (graus, vista de cima): 0 = X, 90 = Y */
  angle: number;
  /** seno: frequência fixa (muda ao vivo); varredura: de f0 a f1 em `sweepS` segundos */
  mode: "seno" | "varredura";
  freq: number;
  /** meia amplitude do deslocamento da mesa (mm) */
  ampMm: number;
  f0: number;
  f1: number;
  sweepS: number;
}

export interface SimSetup {
  /** peso próprio ligado (as massas da planilha) */
  selfWeight: boolean;
  loads: Load[];
  wind: WindSetup;
  table: TableSetup;
  shake: ShakeSetup;
}

/** Direção da mesa vibratória no mundo (X da tela = x, Y da tela = z). */
export function shakeDir(angle: number): Vec3 {
  const a = (angle * Math.PI) / 180;
  const clean = (v: number) => (Math.abs(v) < 1e-12 ? 0 : v);
  return [clean(Math.cos(a)), 0, clean(Math.sin(a))];
}

/** Limites da mesa vibratória (como uma mesa de ensaio pequena de laboratório). */
export const SHAKE_LIMITS = { fMin: 0.2, fMax: 20, ampMax: 25, accMaxG: 2 };

/** Ensaio novo: valores padrão da aba Física (bola e altura) e o lado menor da mesa. */
export function defaultSetup(cat: Catalog, side: Side = "D"): SimSetup {
  const s = cat.settings;
  return {
    selfWeight: true,
    loads: [],
    wind: { azimuth: 0, speed: 5 },
    table: { side, ballG: (s.bola_massa_g as number) ?? 100, heightMm: (s.bola_altura_mm as number) ?? 250 },
    shake: { angle: side === "A" || side === "C" ? 90 : 0, mode: "seno", freq: 2, ampMm: 3, f0: 0.5, f1: 8, sweepS: 30 },
  };
}

/** Tira as cargas cujas peças saíram da estrutura (a montagem mudou). Devolve o mesmo objeto se nada mudou. */
export function cleanSetup(model: Model, setup: SimSetup): SimSetup {
  const loads = setup.loads.filter((l) => loadExists(model, l));
  const kept = loads.length === setup.loads.length ? setup : { ...setup, loads };
  return model.flat === undefined ? kept : flatSetup(kept);
}

/** Direções das forças no modo 2D: para os lados e na altura (T7). */
export const FLAT_DIRS: AxisDir[] = ["+X", "-X", "+Z", "-Z"];

/** Modo 2D (T7): forças, vento, batida e vibração só no plano da estrutura. Devolve o mesmo objeto se já está assim. */
export function flatSetup(s: SimSetup): SimSetup {
  const loads = s.loads.filter((l) => l.dir !== "+Y" && l.dir !== "-Y");
  const azimuth = Math.cos((s.wind.azimuth * Math.PI) / 180) >= 0 ? 0 : 180;
  const side: Side = s.table.side === "B" ? "B" : "D";
  if (loads.length === s.loads.length && azimuth === s.wind.azimuth && side === s.table.side && s.shake.angle === 0) return s;
  return { ...s, loads, wind: { ...s.wind, azimuth }, table: { ...s.table, side }, shake: { ...s.shake, angle: 0 } };
}

/* ---------- o que a tela anima ---------- */

/** Ponto de ruptura achado pelo cálculo: o que solta, onde e quando. */
export interface Failure {
  /** tempo do ensaio (s); nos ensaios estáticos, 0 */
  t: number;
  kind: "ima" | "gc" | "flambagem" | "rc" | "cc";
  where: { kind: "node" | "member" | "plate" | "connector"; id: string };
  /** frase para o rodapé, com a regra (ex.: "o ímã da mola solta: 1,6 N > 1,5 N") */
  text: string;
}

/**
 * Um quadro do ensaio. A prévia (2.0.0-beta.27) só move a mesa e a bola, com a estrutura junto, sem deformar; o
 * cálculo da 3.1/3.4 vai preencher `disp` (deslocamento de cada nó em relação à mesa) e `failures`.
 */
export interface SimFrame {
  t: number;
  /** deslocamento da mesa (mm, mundo) */
  base: Vec3;
  /** centro da bola (mm, mundo), no ensaio da mesa */
  ball?: Vec3;
  disp?: Record<string, Vec3>;
  failures: Failure[];
}
