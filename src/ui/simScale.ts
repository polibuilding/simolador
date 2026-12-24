// Escala automática da deformada (Simolar e Estaticidade). Fica sozinha para a Estaticidade da montagem não puxar
// a cena do Simolar para o pacote inicial.
const NICE = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];

/** Escala automática: o maior deslocamento aparece com ~6 % do tamanho da estrutura. */
export function autoScale(size: number, maxDisp: number): number {
  // sem deslocamento que se veja (estrutura só comprimida), fica em 1×: ampliar ruído de conta não mostra nada
  if (maxDisp < 1e-3) return 1;
  const target = (0.06 * size) / maxDisp;
  let s = 1;
  for (const v of NICE) if (v <= target) s = v;
  return s;
}

/** Pontas da barra de cores (N) escolhidas pela pessoa: compressão e tração; null = automática. */
export type AxialLim = [number | null, number | null];

/** Pontas que valem: as escolhidas ou, no automático, a maior força do ensaio (a mesma dos dois lados). */
export const axialLimits = (lim: AxialLim, top: number): [number, number] => [lim[0] ?? top, lim[1] ?? top];
