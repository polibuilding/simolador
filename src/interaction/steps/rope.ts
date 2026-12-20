// Kit 3: cabo (esferas e bolinhas de outros cabos) e enrijecedor.
import { catalog } from "../../core/catalog";
import { addRing, len, sub, toDisp, type Model, type Vec3 } from "../../core/model";
import { validateRing } from "../../core/rulesCable";
import { validateStiffener } from "../../core/rulesCable";
import { validateRope } from "../../core/rulesCable";
import { airCode, moveRingTo, ropeBalls, ropeChainOf, ropeEndAt, ropeInfo, ropeLink, ropeText, type RopeBall, type RopeEnd, type RopePick, type RopeRef } from "../../core/rope";
import { type Candidate } from "../../core/snapping";
import { useApp } from "../../ui/store";
import { BASE_Y, M, toWorld } from "../../render/units";
import type { Ctx } from "../ctx";
import * as Q from "../queries";
import { sphereUnder } from "./bars";

// cabo (Kit 3): a bolinha de um cabo sob o cursor (K7); as referências (K8) puxam quando estão perto
export function ballUnder(ctx: Ctx, ev: PointerEvent, rect: DOMRect, model: Model, from?: Vec3): { ball: RopeBall; ref?: RopeRef } | null {
  const dpx = (p: Vec3) => {
    const q = ctx.toScreen(toWorld(p), rect);
    return q.z > 1 ? Infinity : Math.hypot(q.x - ev.clientX, q.y - ev.clientY);
  };
  let ref: { r: RopeRef; d: number } | null = null;
  for (const r of Q.ropeRefsFor(model, from)) {
    const d = dpx(r.pos);
    if (d < 14 && (!ref || d < ref.d)) ref = { r, d };
  }
  if (ref) return { ball: ref.r, ref: ref.r };
  let seg: { id: string; d: number } | null = null;
  for (const m of Object.values(model.members)) {
    if (catalog.pieces[m.code]?.type !== "rope") continue;
    const p = ctx.toScreen(toWorld(model.nodes[m.a].pos), rect);
    const q = ctx.toScreen(toWorld(model.nodes[m.b].pos), rect);
    if (p.z > 1 || q.z > 1) continue;
    const [dx, dy] = [q.x - p.x, q.y - p.y];
    const t = Math.max(0, Math.min(1, ((ev.clientX - p.x) * dx + (ev.clientY - p.y) * dy) / (dx * dx + dy * dy || 1)));
    const d = Math.hypot(p.x + t * dx - ev.clientX, p.y + t * dy - ev.clientY);
    if (d < 10 && (!seg || d < seg.d)) seg = { id: m.id, d };
  }
  if (!seg) return null;
  const balls = ropeBalls(catalog, model, seg.id);
  if (!balls.length) return null;
  return { ball: balls.reduce((x, y) => (dpx(x.pos) <= dpx(y.pos) ? x : y)) };
}

export function markBall(_ctx: Ctx, p: Vec3 | null) {
  const cur = useApp.getState().ballHover;
  if (cur !== p && !(cur && p && len(sub(cur, p)) < 1e-9)) useApp.setState({ ballHover: p });
}

// cabo (Kit 3): primeira ponta (linkFrom numa esfera, ropeBall numa bolinha de cabo, ropeAir num ponto no ar) e a
// outra; o pedaço sai da distância entre elas, esticado. Ponta numa bolinha: o cabo novo é um pendural preso ali (K7).
// Ponta no vazio: um ponto no ar, num plano horizontal na altura escolhida (↑/↓); o anel ou o clip que ele usa sai do
// que chegar nele (K10).
export function ropeStep(ctx: Ctx, ev: PointerEvent, rect: DOMRect, model: Model, code: string, inv: ReturnType<typeof useApp.getState>["inventory"]): boolean {
  const cmd = ctx.cmd;
  const st = useApp.getState();
  cmd.linkPick = null;
  cmd.linkGhost = null;
  cmd.ballPick = null;
  cmd.airPick = null;
  const fromNode = st.linkFrom && model.nodes[st.linkFrom] ? st.linkFrom : null;
  const fromBall = !fromNode && st.ropeBall && model.members[st.ropeBall.member] ? st.ropeBall : null;
  const fromAir = !fromNode && !fromBall ? st.ropeAir : null;
  const fromPos = fromNode ? model.nodes[fromNode].pos : (fromBall?.pos ?? fromAir ?? undefined);
  const on = sphereUnder(ctx, ev, rect, model, true);
  const hit = on ? null : ballUnder(ctx, ev, rect, model, fromPos);
  ctx.markHover(on); // a esfera sob o cursor fica destacada antes do clique
  markBall(ctx, hit?.ball.pos ?? null); // e a bolinha do cabo
  const started = !!(fromNode || fromBall || fromAir);
  // longe de esferas e de cabos: um ponto no ar, na altura escolhida
  const y = st.ringY;
  const plane = !on && !hit ? ctx.planeHit(ev, rect, BASE_Y + y * M) : null;
  const r2 = (v: number) => (st.snap ? Math.round(v) : Math.round(v * 100) / 100);
  const air: Vec3 | null = plane ? [r2(plane.x / M), y, r2(plane.z / M)] : null;
  const airText = (p: Vec3) => `ponto no ar (${toDisp(p).map((v) => +v.toFixed(2)).join("; ")}), altura ${y} M (↑/↓ mudam)`;
  if (!on && !hit && !air) {
    st.setGhost(null, started ? "Clique na outra ponta: uma esfera, uma bolinha de outro cabo ou um ponto no ar. Esc cancela." : "Clique numa esfera, numa bolinha de um cabo ou no ar, e depois na outra ponta.");
    return true;
  }
  const chainOfBall = (b: RopeBall) => ropeChainOf(catalog, model, b.member);
  const ballText = (h: { ball: RopeBall; ref?: RopeRef }) => {
    const n = chainOfBall(h.ball)?.balls ?? 0;
    return `${h.ref ? `${h.ref.kind === "green" ? "Verde" : "Amarelo"}: ${h.ref.text} · ` : ""}bolinha ${h.ball.ball} de ${n} do cabo`;
  };
  const same = on ? on === fromNode : hit ? !!fromBall && len(sub(fromBall.pos, hit.ball.pos)) < 1e-6 : !!fromAir && len(sub(fromAir, air!)) < 1e-6;
  if (!started || same) {
    if (on) cmd.linkPick = on;
    else if (hit) cmd.ballPick = hit.ball;
    else cmd.airPick = air;
    if (air && !on && !hit) {
      // mostra o ponto no ar antes do clique
      const check = validateRing(catalog, { ...inv, unlimited: true }, model, air, "RING-P");
      const { model: next, id } = addRing(model, air, "RING-P");
      st.setGhost({ kind: "group", model: next, ids: new Set([id]), keep: true, check }, check.ok ? (started ? "Clique de novo neste ponto (ou Esc) cancela." : `Clique para começar o cabo neste ${airText(air)}.`) : `${check.errors[0]} ↑/↓ mudam a altura.`);
      if (!check.ok) cmd.airPick = null;
      return true;
    }
    const what = on ? "nesta esfera" : `aqui (${ballText(hit!)})`;
    st.setGhost(null, started ? "Clique na outra ponta. Clique de novo nesta (ou Esc) cancela." : `Clique para prender o cabo ${what}; depois clique na outra ponta.`);
    return true;
  }
  const a: RopePick = fromNode ? { node: fromNode } : fromBall ? fromBall : { air: fromAir! };
  const b: RopePick = on ? { node: on } : hit ? hit.ball : { air: air! };
  const r = ropeLink(model, code, a, b);
  const base: Model = { ...r.model, members: Object.fromEntries(Object.entries(r.model.members).filter(([k]) => k !== r.id)) };
  const check = validateRope(catalog, inv, base, r.a, r.b);
  // pontos no ar novos: no ar e sem encostar em nada
  for (const id of r.clips) {
    if (r.model.nodes[id]?.kind !== "ring") continue;
    const ck = validateRing(catalog, { ...inv, unlimited: true }, model, r.model.nodes[id].pos, "RING-P");
    if (!ck.ok) Object.assign(check, { ok: false, errors: [...ck.errors, ...check.errors] });
  }
  const mDeg = Number(catalog.settings.cabo_angulo_minimo_graus ?? 20);
  const member = r.model.members[r.id];
  const ends = [ropeEndAt(r.model, member, r.a, mDeg), ropeEndAt(r.model, member, r.b, mDeg)] as const;
  const info = ropeInfo(catalog, r.model.nodes[r.a].pos, r.model.nodes[r.b].pos, [ends[0], ends[1]]);
  cmd.linkGhost = { moved: 0 };
  const where = hit ? ` preso na ${ballText(hit)}` : fromBall ? " preso no outro cabo" : "";
  const parts = [r.a, r.b].map((id, k) => endPartsText(r.model, id, ends[k])).filter(Boolean);
  const text = check.ok && info ? `${hit || fromBall ? "Pendural" : "Cabo"} de ${ropeText(info.balls, info.cutMm)}${where}${parts.length ? ` · ${parts.join(" · ")}` : ""}. Clique para colocar.` : check.errors[0];
  if (!r.clips.length) {
    const cand: Candidate = { kind: "member", code, fromId: r.a, toPos: model.nodes[r.b].pos, check };
    st.setGhost({ kind: "cand", cand }, text);
  } else st.setGhost({ kind: "group", model: r.model, ids: new Set(r.clips), keep: true, check }, text);
  return true;
}

/** Peças que a ponta pede, quando não é a de sempre (CABLE C + clip): clip múltiplo, anel ou clip no ar (K10, K11). */
function endPartsText(model: Model, nodeId: string, e: RopeEnd): string {
  const n = model.nodes[nodeId];
  if (!n) return "";
  const k = Object.values(model.members).filter((m) => m.code === "CABLE" && (m.a === nodeId || m.b === nodeId)).length;
  if (e === "multi") return `clip múltiplo (M CABLE CLIP C) na esfera: os cabos ficam a menos de ${Number(catalog.settings.cabo_angulo_minimo_graus ?? 20)}° um do outro`;
  if (e === "join") return k >= 2 ? "no ar: um CABLE CLIP C une as duas pontas" : "ponto no ar (com outro cabo, um clip une os dois; com 3 ou mais, um anel)";
  if (e === "ring-p" || e === "ring-m") return `no ar: ${airCode(k) === "RING-M" ? "anel médio" : "anel pequeno"} (${airCode(k)}) com ${k} cabos`;
  return "";
}

// enrijecedor (Kit 3): a mola mais perto do cursor; clicar põe (ou tira, se já tem)
export function stiffStep(ctx: Ctx, ev: PointerEvent, rect: DOMRect, model: Model, inv: ReturnType<typeof useApp.getState>["inventory"]) {
  const cmd = ctx.cmd;
  const st = useApp.getState();
  cmd.linkPick = null;
  cmd.linkGhost = null;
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
  ctx.markHover(best?.id ?? null); // a mola sob o cursor fica destacada antes do clique
  if (!best) return st.setGhost(null, "Clique numa mola B6 ou B12 para pôr o enrijecedor (numa mola enrijecida, tira).");
  const m = model.members[best.id];
  const r = validateStiffener(catalog, inv, model, m.id);
  const next: Model = { ...model, members: { ...model.members, [m.id]: { ...m, stiff: !m.stiff || undefined } } };
  if (!next.members[m.id].stiff) delete next.members[m.id].stiff;
  const part: Model = { ...next, nodes: { [m.a]: model.nodes[m.a], [m.b]: model.nodes[m.b] }, members: { [m.id]: next.members[m.id] }, plates: {}, connectors: {} };
  st.setGhost(
    { kind: "group", model: next, ids: new Set(), part, keep: true, check: { ok: r.ok, errors: r.errors, warnings: [] } },
    r.ok ? (r.remove ? `Clique para tirar o enrijecedor desta ${m.code}.` : `Clique para pôr o enrijecedor ${r.code} nesta ${m.code}.`) : r.errors[0],
  );
}

/** Anel de cabo (CABLE R): fica no ar, na altura escolhida (↑/↓), seguindo o cursor na grade; depois recebe cabos. */
export function ringStep(ctx: Ctx, ev: PointerEvent, rect: DOMRect, model: Model, code: string, inv: ReturnType<typeof useApp.getState>["inventory"]) {
  const st = useApp.getState();
  const y = st.ringY;
  const hit = ctx.planeHit(ev, rect, BASE_Y + y * M);
  if (!hit) return st.setGhost(null, "Aponte para onde vai o anel (↑/↓ mudam a altura).");
  const r = (v: number) => (st.snap ? Math.round(v) : Math.round(v * 100) / 100);
  const pos: Vec3 = [r(hit.x / M), y, r(hit.z / M)];
  const ringId = st.tool.kind === "place" ? st.tool.moving?.ringId : undefined;
  if (ringId && model.nodes[ringId]) {
    // mover um anel: os cabos presos nele acompanham (cada um conferido sem ele mesmo no modelo)
    const next = moveRingTo(model, ringId, pos);
    const errors = [...validateRing(catalog, inv, next, pos, code, ringId).errors];
    for (const m of Object.values(next.members)) {
      if (catalog.pieces[m.code]?.type !== "rope" || (m.a !== ringId && m.b !== ringId)) continue;
      const others: Model = { ...next, members: Object.fromEntries(Object.entries(next.members).filter(([k]) => k !== m.id)) };
      const ck = validateRope(catalog, { ...inv, unlimited: true }, others, m.a, m.b);
      if (!ck.ok) {
        errors.push(ck.errors[0]);
        break;
      }
    }
    const check = { ok: !errors.length, errors, warnings: [] };
    return st.setGhost({ kind: "group", model: next, ids: new Set([ringId]), check }, check.ok ? `Clique para deixar o anel aqui (altura ${y} M; ↑/↓ mudam). Os cabos acompanham.` : `${errors[0]} ↑/↓ mudam a altura.`);
  }
  const check = validateRing(catalog, inv, model, pos, code);
  const { model: next, id } = addRing(model, pos, code);
  const where = `(${toDisp(pos).map((v) => +v.toFixed(2)).join("; ")})`;
  st.setGhost(
    { kind: "group", model: next, ids: new Set([id]), keep: true, check },
    check.ok
      ? `Anel ${code === "RING-M" ? "médio" : "pequeno"} em ${where}. ↑/↓ muda a altura (Shift: 6 M). Depois, ligue cabos nele com o CABLE.`
      : `${check.errors[0]} ↑/↓ muda a altura.`,
  );
}
