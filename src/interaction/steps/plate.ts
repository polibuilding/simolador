// Placa ajustável (2.x, plano §11.1, X7): clique nas esferas do contorno, em ordem; para fechar, clique de novo na
// primeira (ou Enter, ou clique fora de uma esfera). Clicar na última de novo (ou Backspace) a tira do contorno.
// Desde 2.0.0-beta.8 o programa também mostra os vãos fechados de molas onde a placa cabe (pontos verdes no centro):
// passar o cursor perto de um mostra a placa, e o clique a põe, sem clicar esfera por esfera.
// As esferas escolhidas ficam na store (`plateFrom`); a esfera sob o cursor, no comando (`platePick`).
import { catalog } from "../../core/catalog";
import { addPolyPlate } from "../../core/adjustPlate";
import type { InventoryConfig } from "../../core/inventory";
import type { Model } from "../../core/model";
import { useApp } from "../../ui/store";
import { toWorld } from "../../render/units";
import type { Ctx } from "../ctx";
import { plateSpotsFor } from "../queries";
import { sphereUnder } from "./bars";

/** Fantasma da placa nas esferas `ids` (ou o motivo de não caber). */
function showPlate(model: Model, ids: string[], inv: InventoryConfig, tail = "") {
  const st = useApp.getState();
  const r = addPolyPlate(catalog, model, ids, inv);
  if (!r.model) return st.setGhost(null, `${r.check.errors[0]}${tail}`);
  const id = Object.keys(r.model.plates).find((k) => !model.plates[k])!;
  const part: Model = { ...r.model, nodes: Object.fromEntries(ids.map((k) => [k, r.model!.nodes[k]])), members: {}, plates: { [id]: r.model.plates[id] }, connectors: {} };
  const warn = r.check.warnings[0] ? ` (${r.check.warnings[0].replace(/\.$/, "").toLowerCase()})` : "";
  const what = r.piece!.origin === "user" ? `${r.piece!.code}: placa de ${ids.length} lados · fabricar${warn}` : `${r.piece!.code}: a placa do kit cabe aqui${warn}`;
  st.setGhost({ kind: "group", model: r.model, ids: new Set(), part, keep: true, check: { ok: true, errors: [], warnings: r.check.warnings } }, `${what}. Clique para pôr.`);
}

export function plateStep(ctx: Ctx, ev: PointerEvent, rect: DOMRect, model: Model, inv: InventoryConfig) {
  const cmd = ctx.cmd;
  const st = useApp.getState();
  let on = sphereUnder(ctx, ev, rect, model, true);
  if (on && (model.nodes[on].kind === "ring" || model.nodes[on].kind === "clip")) on = null; // só esferas
  ctx.markHover(on);
  const chosen = st.plateFrom.filter((id) => model.nodes[id]);
  const n = chosen.length;
  if (!n) {
    if (on) {
      cmd.platePick = on;
      return st.setGhost(null, "Clique para começar a placa nesta esfera.");
    }
    // perto do centro de um vão fechado: a placa já pronta
    let best: { ids: string[]; d: number } | null = null;
    for (const f of plateSpotsFor(model, inv)) {
      const c = ctx.toScreen(toWorld(f.at), rect);
      if (c.z > 1) continue;
      const d = Math.hypot(c.x - ev.clientX, c.y - ev.clientY);
      if (d < 30 && (!best || d < best.d)) best = { ids: f.ids, d };
    }
    if (best) return showPlate(model, best.ids, inv);
    const k = plateSpotsFor(model, inv).length;
    return st.setGhost(null, k ? `Placa ajustável: leve o cursor a um dos ${k} pontos verdes (vãos onde ela cabe), ou clique nas esferas do contorno e feche na primeira.` : "Placa ajustável: clique nas esferas do contorno, em ordem; para fechar, clique de novo na primeira.");
  }
  // fechar: de novo na primeira, ou fora de uma esfera (e Enter), com 3 ou mais
  if (n >= 3 && (on === chosen[0] || !on)) return showPlate(model, chosen, inv, " · Backspace tira a última esfera; Esc recomeça.");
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
