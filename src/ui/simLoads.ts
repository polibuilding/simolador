// Nome e valor das cargas do Simolar (M5), para a lista, o painel, o rodapé e a exportação.
import { isDist, type AxisDir, type Load } from "../core/sim/setup";

export const DIR_LABEL: Record<AxisDir, string> = { "+X": "+X", "-X": "−X", "+Y": "+Y", "-Y": "−Y", "+Z": "+Z ↑", "-Z": "−Z ↓" };
const num = (x: number, d: number) => x.toLocaleString("pt-BR", { maximumFractionDigits: d });

export function loadName(l: Load): string {
  if (l.kind === "no") return "Força · esfera";
  if (l.kind === "barra") return `Força · mola, a ${Math.round(l.t * 100)} %`;
  return l.kind === "linha" ? "Distribuída · mola" : "Distribuída · placa";
}

/** Unidade da carga: g; na distribuída, por cm de mola ou por cm² de placa. */
export const loadUnit = (l: Load) => (l.kind === "linha" ? "g/cm" : l.kind === "placa" ? "g/cm²" : "g");

/** O valor, sem a direção: "50 g", "5 g/cm" ou, do início ao fim, "0 → 5 g/cm". */
export function loadText(l: Load): string {
  if (!isDist(l)) return l.g >= 1000 ? `${num(l.g / 1000, 2)} kg` : `${num(l.g, l.g < 10 ? 1 : 0)} g`;
  const [a, b] = [num(l.q0, 2), num(l.q1, 2)];
  return `${a === b ? a : `${a} → ${b}`} ${loadUnit(l)}`;
}
