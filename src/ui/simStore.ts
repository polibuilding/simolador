// Estado do ambiente de ensaios do Simolar (2.0.0-beta.27). Fica fora da store da montagem: mexer nos ensaios não
// redesenha a cena da montagem (que continua montada por baixo) nem entra no desfazer da montagem.
import { create } from "zustand";
import { catalog } from "../core/catalog";
import type { FemGeometry } from "../core/fem/engine";
import type { Check } from "../core/fem/solve";
import type { Vec3 } from "../core/model";
import { cleanSetup, defaultSetup, type AxisDir, type Load, type NewLoad, type Side, type SimSetup, type SimTool } from "../core/sim/setup";
import { smallSide, tableRect } from "../core/sim/table";
import type { AxialLim } from "./simScale";
import { workingModel, useApp } from "./store";

const LOOK_KEY = "simolador:simolar-vista";
function readLook(): "pecas" | "barras" {
  try {
    return localStorage.getItem(LOOK_KEY) === "barras" ? "barras" : "pecas";
  } catch {
    return "pecas";
  }
}
/** Peças ou barras (guardado neste navegador). */
export function setLook(look: "pecas" | "barras"): void {
  try {
    localStorage.setItem(LOOK_KEY, look);
  } catch {
    /* armazenamento indisponível: ignora */
  }
  useSim.setState({ look });
}

const SIGN_KEY = "simolador:simolar-duas-cores";
const readSign = () => {
  try {
    return localStorage.getItem(SIGN_KEY) === "1";
  } catch {
    return false;
  }
};
/** Guarda neste navegador o modo de duas cores (trocar por `setAxialSign`, simRun). */
export const keepSign = (on: boolean) => {
  try {
    localStorage.setItem(SIGN_KEY, on ? "1" : "0");
  } catch {
    /* armazenamento indisponível: ignora */
  }
};

export interface SimState {
  /** ensaio aberto na barra (null = só olhando) */
  tool: SimTool | null;
  setup: SimSetup;
  /** carga escolhida (para editar) */
  picked: string | null;
  /** vista lateral da direita (A–D) */
  side: Side;
  /** ensaio rodando (mesa ou vibração) */
  playing: boolean;
  /** tempo do ensaio (s), atualizado algumas vezes por segundo para a tela (o desenho usa `live`) */
  t: number;
  /** velocidade: 1 = tempo real; 0,25 = câmera lenta */
  speed: number;
  /** escala do movimento na tela (0 = automática; 1 = real) */
  exag: number;
  /** como desenhar a estrutura calculada: as peças do kit ou só as barras (modelo de barras, como num programa de
   * análise estrutural; equipe 23/12). Fica lembrado neste navegador. */
  look: "pecas" | "barras";
  /** pontas da barra de cores escolhidas (N); null = automática. Trocar por `setAxialLim` (simRun) */
  axialLim: AxialLim;
  /** duas cores: compressão toda vermelha e tração toda azul, sem o valor (M18). Trocar por `setAxialSign` (simRun) */
  axialSign: boolean;
  /** escala que está valendo (a automática muda com o resultado) */
  exagNow: number;
  /** geometria do cálculo (com ela, a cena mostra a estrutura deformada) */
  geom: FemGeometry | null;
  /** resumo do último resultado */
  res: {
    worst: Check | null; failures: Check[]; maxDisp: number; maxNode: string | null; reaction: Vec3;
    /** maior força normal do ensaio (N): a ponta automática da barra de cores */
    axialMax: number;
    /** maior compressão e maior tração do quadro (N) */
    axialNow: [number, number]; lambda: number | null;
    /** molas flambadas (curvas) e pontas que giram na esfera (3.1.0) */
    buckled: number; slipped: number;
    /** a tela mostra a forma de como ela tomba (modo da flambagem), e não a deformada */
    showsMode: boolean;
  } | null;
  /** mesa e vibração: a estrutura não fica de pé parada (flambagem do conjunto < 1): o ensaio não começa */
  noStand: number | null;
  /** mesa e vibração: frequências e a batida */
  dynInfo: { f1: number; f1Fixed: number; tImpact?: number; v0?: number } | null;
  /** o ensaio no tempo parou porque rompeu */
  failure: { check: Check; t: number } | null;
  /** "até romper": a carga que rompe */
  until: { loadId: string; g: number; text: string } | null;
  busy: boolean;
  /** janela de exportar o ensaio aberta */
  exporting: boolean;
  /** pedido de recomeçar o ensaio (o laço zera o tempo) */
  resetRev: number;
  /** dica do rodapé do ambiente */
  hint: string;
  /** peça sob o mouse na isométrica (escolhendo onde pôr a carga) */
  hover: string | null;
  /** pedido de enquadrar a isométrica de novo */
  fitRev: number;
  setTool: (t: SimTool | null) => void;
  patch: (p: Partial<SimSetup>) => void;
  addLoad: (l: NewLoad) => void;
  updateLoad: (id: string, p: Partial<{ dir: AxisDir; g: number; t: number }>) => void;
  removeLoad: (id: string) => void;
  play: (on: boolean) => void;
  reset: () => void;
}

let seq = 1;
const fresh = (): SimSetup => {
  const m = workingModel(useApp.getState());
  return defaultSetup(catalog, smallSide(tableRect(catalog, m)));
};

export const useSim = create<SimState>((set, get) => ({
  tool: null,
  setup: defaultSetup(catalog),
  picked: null,
  side: "A",
  playing: false,
  t: 0,
  speed: 1,
  exag: 0,
  look: readLook(),
  axialLim: [null, null],
  axialSign: readSign(),
  exagNow: 1,
  geom: null,
  res: null,
  dynInfo: null,
  noStand: null,
  failure: null,
  until: null,
  busy: false,
  exporting: false,
  resetRev: 0,
  hint: "",
  hover: null,
  fitRev: 0,
  setTool: (tool) => {
    const prev = get().tool;
    // trocar de ensaio dinâmico para outro recomeça a mesa parada
    const dyn = (x: SimTool | null) => x === "mesa" || x === "vibracao";
    set({ tool, hover: null, picked: tool === "forca" || tool === "barra" || tool === "sobrecarga" ? get().picked : null });
    if (dyn(prev) && prev !== tool) get().reset();
    // câmera lenta por padrão na mesa (a batida dura menos de um segundo)
    if (tool === "mesa" && prev !== "mesa") set({ speed: 0.25 });
    if (tool === "vibracao" && prev !== "vibracao") set({ speed: 1 });
  },
  patch: (p) => set((s) => ({ setup: { ...s.setup, ...p } })),
  addLoad: (l) => {
    const id = `L${seq++}`;
    set((s) => ({ setup: { ...s.setup, loads: [...s.setup.loads, { ...l, id } as Load] }, picked: id }));
  },
  updateLoad: (id, p) =>
    set((s) => ({ setup: { ...s.setup, loads: s.setup.loads.map((l) => (l.id === id ? ({ ...l, ...p } as Load) : l)) } })),
  removeLoad: (id) => set((s) => ({ setup: { ...s.setup, loads: s.setup.loads.filter((l) => l.id !== id) }, picked: s.picked === id ? null : s.picked })),
  play: (playing) => set({ playing }),
  reset: () => set((s) => ({ playing: false, t: 0, resetRev: s.resetRev + 1, failure: null, noStand: null })),
}));

/** Ao abrir o ambiente: lado da mesa = lado menor das chapas de agora, se ninguém escolheu outro ainda. */
export function openSim() {
  const s = useSim.getState();
  const m = workingModel(useApp.getState());
  if (!s.setup.loads.length && s.tool === null) useSim.setState({ setup: { ...fresh(), selfWeight: s.setup.selfWeight } });
  useSim.setState({ setup: cleanSetup(m, useSim.getState().setup), playing: false, t: 0, resetRev: s.resetRev + 1 });
}

/** A cena mostra o cálculo (estrutura deformada e cores de esforço) nos ensaios, e com carga aplicada; na estaticidade, as peças. */
export const analysisOn = (s: SimState) => s.tool !== "estaticidade" && (s.tool !== null || s.setup.loads.length > 0);
