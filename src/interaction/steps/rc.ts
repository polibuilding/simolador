// RC de qualquer ângulo (2.x): clique numa mola e depois em outra que sai da mesma esfera; a ligação rígida nasce no
// ângulo das duas (a 90°, é a RC90 do kit). A primeira mola fica na store (`rcFrom`); a sob o cursor, no comando.
import { catalog } from "../../core/catalog";
import { rcBetween } from "../../core/adjustRc";
import type { InventoryConfig } from "../../core/inventory";
import type { Model } from "../../core/model";
import { useApp } from "../../ui/store";
import { toWorld } from "../../render/units";
import type { Ctx } from "../ctx";

/** A mola (barra) sob o cursor, perto do meio dela (como o enrijecedor). */
function barUnder(ctx: Ctx, ev: PointerEvent, rect: DOMRect, model: Model): string | null {
  let best: { id: string; d: number } | null = null;
  for (const m of Object.values(model.members)) {
    if (catalog.pieces[m.code]?.type !== "bar") continue;
    const p = ctx.toScreen(toWorld(model.nodes[m.a].pos), rect);
    const q = ctx.toScreen(toWorld(model.nodes[m.b].pos), rect);
    if (p.z > 1 || q.z > 1) continue;
    const [dx, dy] = [q.x - p.x, q.y - p.y];
    const t = Math.max(0.12, Math.min(0.88, ((ev.clientX - p.x) * dx + (ev.clientY - p.y) * dy) / (dx * dx + dy * dy || 1)));
    const d = Math.hypot(p.x + t * dx - ev.clientX, p.y + t * dy - ev.clientY);
    if (d < 14 && (!best || d < best.d)) best = { id: m.id, d };
  }
  return best?.id ?? null;
}

export function rcStep(ctx: Ctx, ev: PointerEvent, rect: DOMRect, model: Model, inv: InventoryConfig) {
  const st = useApp.getState();
  const on = barUnder(ctx, ev, rect, model);
  ctx.markHover(on);
  const from = st.rcFrom && model.members[st.rcFrom] ? st.rcFrom : null;
  if (!from) {
    if (on) ctx.cmd.rcPick = on;
    return st.setGhost(null, on ? "Clique para escolher esta mola; depois, outra mola da mesma esfera." : "RC ajustável: clique numa mola e depois em outra que sai da mesma esfera.");
  }
  if (!on || on === from) {
    if (on) ctx.cmd.rcPick = on; // de novo na primeira: cancela
    return st.setGhost(null, "Agora clique na outra mola, da mesma esfera: a RC fica no ângulo das duas (na mesma mola, cancela).");
  }
  const r = rcBetween(catalog, inv, model, from, on);
  if (!r.model) return st.setGhost(null, r.check.errors[0]);
  const id = Object.keys(r.model.connectors).find((k) => !model.connectors[k])!;
  const c = r.model.connectors[id];
  const ms = [model.members[from], model.members[on]];
  const part: Model = {
    ...r.model,
    nodes: Object.fromEntries([...new Set(ms.flatMap((m) => [m.a, m.b]))].map((k) => [k, r.model!.nodes[k]])),
    members: Object.fromEntries(ms.map((m) => [m.id, m])),
    plates: {},
    connectors: { [id]: c },
  };
  const deg = String(r.angle).replace(".", ",");
  st.setGhost(
    { kind: "group", model: r.model, ids: new Set(), part, keep: true, check: { ok: true, errors: [], warnings: [] } },
    r.piece!.code === "RC90" ? "As molas estão a 90°: vai a RC90 do kit. Clique para pôr." : `${r.piece!.code}: RC de ${deg}° · fabricar. Clique para pôr.`,
  );
}
