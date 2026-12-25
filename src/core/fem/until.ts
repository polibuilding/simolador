// "Até romper" (regra M11): aumenta uma carga, com o resto parado (peso próprio e as outras cargas), até a primeira
// conferência chegar a 1. Como os tirantes ligam e desligam, a resposta não é proporcional à carga: a busca é por
// dobra (até achar uma carga que rompe) e depois por bisseção, até 0,5 % (ou 0,1 g).
import { loadTotal } from "../sim/forces";
import { loadPeak, withPeak } from "../sim/setup";
import type { Fem } from "./build";
import { assembleLoads, report, solveStatic, type Check, type LoadCase, type Report } from "./solve";

export type UntilResult =
  | { kind: "rompe"; g: number; check: Check; report: Report; u: Float64Array }
  /** já rompe sem esta carga (peso próprio ou as outras) */
  | { kind: "ja"; check: Check; report: Report; u: Float64Array }
  /** não rompeu nem com 100 kg (no total) */
  | { kind: "nao"; g: number };

export function untilFailure(fem: Fem, lc: LoadCase, loadId: string, gMax = 100000): UntilResult {
  // na carga distribuída, o tamanho é o maior valor dela (g/cm ou g/cm²): `unit` = gramas no total para tamanho 1
  const load = lc.loads.find((l) => l.id === loadId);
  const unit = (load && loadTotal(fem.cat, fem.model, withPeak(load, 1))) || 1;
  const at = (g: number) => {
    const loads = assembleLoads(fem, { ...lc, only: { id: loadId, g } });
    const s = solveStatic(fem, loads.F);
    const r = report(fem, s.u, loads, s.state, { buckling: true });
    const bad = s.singular || (r.worst?.ratio ?? 0) >= 1;
    return { r, u: s.u, bad };
  };
  const zero = at(0);
  if (zero.bad && zero.r.worst) return { kind: "ja", check: zero.r.worst, report: zero.r, u: zero.u };
  let lo = 0;
  let hi = Math.max(1 / unit, load ? loadPeak(load) : 10);
  let top = at(hi);
  while (!top.bad) {
    lo = hi;
    hi *= 2;
    if (hi * unit > gMax) return { kind: "nao", g: gMax };
    top = at(hi);
  }
  for (let i = 0; i < 40 && hi - lo > Math.max(0.1 / unit, 0.005 * hi); i++) {
    const mid = (lo + hi) / 2;
    const r = at(mid);
    if (r.bad) (hi = mid), (top = r);
    else lo = mid;
  }
  return { kind: "rompe", g: hi, check: top.r.worst!, report: top.r, u: top.u };
}
