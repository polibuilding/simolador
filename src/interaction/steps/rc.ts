// RC de qualquer ângulo (2.x, L11). Entre duas molas: clique numa mola e depois em outra que sai da mesma esfera.
// Na base: clique na GC e depois na mola que sai dela (ou na mola e depois na GC); o lado da RC é o mais perto do
// cursor. A ligação nasce no ângulo das peças (a 90°, é a RC90 do kit). As escolhas ficam na store (`rcFrom`, `rcGc`);
// o que está sob o cursor, no comando (`rcPick`, `rcGcPick`).
import { catalog } from "../../core/catalog";
import { baseSides, rcAtBase, rcBetween } from "../../core/adjustRc";
import type { InventoryConfig } from "../../core/inventory";
import { add, scale, type Model } from "../../core/model";
import { useApp } from "../../ui/store";
import { toWorld } from "../../render/units";
import type { Ctx } from "../ctx";
import { rcSpotsFor } from "../queries";
import { sphereUnder } from "./bars";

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

/** Fantasma da RC posta (só as peças em volta dela). */
function showRc(model: Model, next: Model, barIds: string[], hint: string) {
  const id = Object.keys(next.connectors).find((k) => !model.connectors[k])!;
  const ms = barIds.map((b) => model.members[b]);
  const part: Model = {
    ...next,
    nodes: Object.fromEntries([...new Set(ms.flatMap((m) => [m.a, m.b]))].map((k) => [k, next.nodes[k]])),
    members: Object.fromEntries(ms.map((m) => [m.id, m])),
    plates: {},
    connectors: { [id]: next.connectors[id] },
  };
  useApp.getState().setGhost({ kind: "group", model: next, ids: new Set(), part, keep: true, check: { ok: true, errors: [], warnings: [] } }, hint);
}

const label = (code: string, angle?: number, base = false) =>
  code === "RC90"
    ? `${base ? "Pilar em pé" : "As molas estão a 90°"}: vai a RC90 do kit. Clique para pôr.`
    : `${code}: RC de ${String(angle).replace(".", ",")}°${base ? " na base" : ""} · fabricar. Clique para pôr.`;

/** RC na base entre a GC e a mola, no lado mais perto do cursor. */
function baseGhost(ctx: Ctx, ev: PointerEvent, rect: DOMRect, model: Model, inv: InventoryConfig, gc: string, bar: string) {
  const sides = baseSides(catalog, model, gc, bar);
  if (!sides.length) return useApp.getState().setGhost(null, "Essa mola não sai dessa GC.");
  const at = model.nodes[gc].pos;
  const o = ctx.toScreen(toWorld(at), rect);
  const best = sides
    .map((s) => {
      const q = ctx.toScreen(toWorld(add(at, scale(s.side, 3))), rect);
      const len = Math.hypot(q.x - o.x, q.y - o.y) || 1;
      // o lado cuja direção na tela aponta mais para o cursor
      return { s, score: ((q.x - o.x) * (ev.clientX - o.x) + (q.y - o.y) * (ev.clientY - o.y)) / len };
    })
    .sort((a, b) => b.score - a.score)[0].s;
  const r = rcAtBase(catalog, inv, model, gc, bar, best.side);
  if (!r.model) return useApp.getState().setGhost(null, r.check.errors[0]);
  showRc(model, r.model, [bar], `${label(r.piece!.code, r.angle, true)}${sides.length > 1 ? " Leve o cursor para o outro lado para trocar o lado." : ""}`);
}

export function rcStep(ctx: Ctx, ev: PointerEvent, rect: DOMRect, model: Model, inv: InventoryConfig) {
  const st = useApp.getState();
  const cmd = ctx.cmd;
  const onBar = barUnder(ctx, ev, rect, model);
  const n = sphereUnder(ctx, ev, rect, model, true);
  const onGc = n && model.nodes[n].kind === "support" ? n : null;
  ctx.markHover(onGc ?? onBar);
  const gc = st.rcGc && model.nodes[st.rcGc] ? st.rcGc : null;
  const from = st.rcFrom && model.members[st.rcFrom] ? st.rcFrom : null;
  // nada escolhido ainda: perto de um ponto verde (canto livre), a RC já pronta (2.0.0-beta.8)
  if (!gc && !from) {
    let best: { s: ReturnType<typeof rcSpotsFor>[number]; d: number } | null = null;
    for (const s of rcSpotsFor(model, inv)) {
      const c = ctx.toScreen(toWorld(s.at), rect);
      if (c.z > 1) continue;
      const d = Math.hypot(c.x - ev.clientX, c.y - ev.clientY);
      if (d < 12 && (!best || d < best.d)) best = { s, d };
    }
    if (best) {
      const s = best.s;
      const r = s.kind === "pair" ? rcBetween(catalog, inv, model, s.a, s.b) : rcAtBase(catalog, inv, model, s.node, s.bar, s.side);
      if (!r.model) return st.setGhost(null, r.check.errors[0]);
      return showRc(model, r.model, s.kind === "pair" ? [s.a, s.b] : [s.bar], label(r.piece!.code, r.angle, s.kind === "base"));
    }
  }
  if (gc) {
    if (onGc === gc) {
      cmd.rcGcPick = gc; // de novo na GC: cancela
      return st.setGhost(null, "Clique de novo na GC para cancelar.");
    }
    if (!onBar) return st.setGhost(null, "Agora clique na mola que sai dessa GC: a RC fica entre a chapa e a mola.");
    return baseGhost(ctx, ev, rect, model, inv, gc, onBar);
  }
  if (!from) {
    if (onGc) {
      cmd.rcGcPick = onGc;
      return st.setGhost(null, "Clique para escolher esta GC; depois, a mola que sai dela.");
    }
    if (onBar) cmd.rcPick = onBar;
    return st.setGhost(null, onBar ? "Clique para escolher esta mola; depois, outra da mesma esfera (ou a GC dela)." : "RC ajustável: leve o cursor a um ponto verde (cantos onde ela cabe), ou clique numa mola e em outra da mesma esfera, ou numa GC e na mola dela.");
  }
  if (onGc) {
    const m = model.members[from];
    if (m.a === onGc || m.b === onGc) return baseGhost(ctx, ev, rect, model, inv, onGc, from);
    return st.setGhost(null, "Essa mola não sai dessa GC.");
  }
  if (!onBar || onBar === from) {
    if (onBar) cmd.rcPick = onBar; // de novo na primeira: cancela
    return st.setGhost(null, "Agora clique na outra mola, da mesma esfera (ou na GC dela): a RC fica no ângulo das duas.");
  }
  const r = rcBetween(catalog, inv, model, from, onBar);
  if (!r.model) return st.setGhost(null, r.check.errors[0]);
  showRc(model, r.model, [from, onBar], label(r.piece!.code, r.angle));
}
