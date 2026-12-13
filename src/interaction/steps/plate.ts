// Placa ajustável (2.x, plano §11.1, X7): clique nas esferas do contorno, em ordem; para fechar, clique de novo na
// primeira (ou Enter, ou clique fora de uma esfera). Clicar na última de novo (ou Backspace) a tira do contorno.
// As esferas escolhidas ficam na store (`plateFrom`); a esfera sob o cursor, no comando (`platePick`).
import { catalog } from "../../core/catalog";
import { addPolyPlate } from "../../core/adjustPlate";
import type { Model } from "../../core/model";
import { useApp } from "../../ui/store";
import type { Ctx } from "../ctx";
import { sphereUnder } from "./bars";

export function plateStep(ctx: Ctx, ev: PointerEvent, rect: DOMRect, model: Model) {
  const cmd = ctx.cmd;
  const st = useApp.getState();
  let on = sphereUnder(ctx, ev, rect, model, true);
  if (on && (model.nodes[on].kind === "ring" || model.nodes[on].kind === "clip")) on = null; // só esferas
  ctx.markHover(on);
  const chosen = st.plateFrom.filter((id) => model.nodes[id]);
  const n = chosen.length;
  if (!n) {
    if (on) cmd.platePick = on;
    return st.setGhost(null, on ? "Clique para começar a placa nesta esfera." : "Placa ajustável: clique nas esferas do contorno, em ordem; para fechar, clique de novo na primeira.");
  }
  // fechar: de novo na primeira, ou fora de uma esfera (e Enter), com 3 ou mais
  if (n >= 3 && (on === chosen[0] || !on)) {
    const r = addPolyPlate(catalog, model, chosen);
    if (!r.model) return st.setGhost(null, `${r.check.errors[0]} · Backspace tira a última esfera; Esc recomeça.`);
    const id = Object.keys(r.model.plates).find((k) => !model.plates[k])!;
    const part: Model = { ...r.model, nodes: Object.fromEntries(chosen.map((k) => [k, r.model!.nodes[k]])), members: {}, plates: { [id]: r.model.plates[id] }, connectors: {} };
    const warn = r.check.warnings[0] ? ` (${r.check.warnings[0].replace(/\.$/, "").toLowerCase()})` : "";
    return st.setGhost(
      { kind: "group", model: r.model, ids: new Set(), part, keep: true, check: { ok: true, errors: [], warnings: r.check.warnings } },
      `${r.piece!.code}: placa de ${n} lados · fabricar${warn}. Clique para pôr.`,
    );
  }
  if (on && chosen.includes(on)) {
    if (on === chosen[n - 1]) cmd.platePick = on; // clicar na última de novo a tira
    return st.setGhost(null, on === chosen[n - 1] ? "Clique para tirar esta esfera do contorno." : n < 3 ? "Essa esfera já está no contorno." : "Essa esfera já está no contorno: para fechar, clique na primeira.");
  }
  if (on) {
    cmd.platePick = on;
    return st.setGhost(null, `Clique para pôr a ${n + 1}ª esfera no contorno.`);
  }
  st.setGhost(null, `${n} ${n === 1 ? "esfera" : "esferas"} no contorno: clique na próxima${n >= 2 ? "" : ""}.`);
}
