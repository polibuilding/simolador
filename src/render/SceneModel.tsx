// Cena 3D: o desenho da montagem (peças, cor das criadas), o fantasma da peça na mão, a parte que anda e o movimento
// do Simolar (M2). (Saiu de Scene.tsx na 2.0.0-beta.24, R6.)
import { useMemo } from "react";
import { catalog, LIGHT_BALL_COLOR } from "../core/catalog";
import type { Sel } from "../core/edit";
import { isRigidConn, type Model, nodeCode, type Vec3 } from "../core/model";
import { airPiece, mclipGroups, ropeEndAt, ropeSpec } from "../core/rope";
import type { Candidate } from "../core/snapping";
import { readAppearance, resolvedTheme } from "../ui/prefs";
import { useApp, useDisplayModel, useModel } from "../ui/store";
import { Cable, ContinuousConnector, PlateMesh, RigidConnector, Rope, RopeClip, RopeRing } from "./pieces/more";
import { Bar, GroundConnection, type Look, Sphere } from "./pieces/pieces";
import { diagonalMm } from "./SceneMarks";
import { COLORS, toWorld } from "./units";


/** aparência escolhida nas configurações (lida na abertura; Aplicar recarrega) */
export const APPEARANCE = readAppearance();
export const DARK = resolvedTheme(APPEARANCE) === "dark";
export const typeOf = (code: string) => catalog.pieces[code]?.type;
/** Desenha um modelo. `lookOf` decide a aparência de cada peça; `interactive` liga seleção e arraste. */
/** A cor com que a peça aparece na cena (para o conta-gotas): a própria, se for criada; senão, a do material. */
export function shownColor(model: Model, kind: Sel["kind"], id: string): { color: string; code: string; } | null {
  if (kind === "node") {
    const n = model.nodes[id];
    if (!n) return null;
    return { color: n.kind === "support" ? COLORS.plastic : n.ball ? LIGHT_BALL_COLOR : COLORS.steel, code: nodeCode(n) };
  }
  const code = kind === "member" ? model.members[id]?.code : kind === "plate" ? model.plates[id]?.code : model.connectors[id]?.code;
  const p = code ? catalog.pieces[code] : undefined;
  if (!code || !p) return null;
  if (p.color) return { color: p.color, code };
  const base = p.type === "bar" ? COLORS.springSteel : p.type === "cable" ? "#3b4146" : p.type === "rope" ? "#aeb5bb" : p.type === "plate" ? "#e4e7e9" : COLORS.plastic;
  return { color: base, code };
}
export function ModelGroup({
  model, lookOf, interactive, hidden, context = model,
}: { model: Model; lookOf: (id: string) => Look; interactive: boolean; hidden?: Set<string>; context?: Model; }) {
  const { select, toggleMulti, setHover, setPendingDrag } = useApp.getState();
  const selection = useApp((s) => s.selection);
  useApp((s) => s.colorRev); // cor de peça criada trocada (S5): redesenha com a cor nova

  // cabos (K11): os que dividem um clip múltiplo desenham a CABLE C e o clip uma vez só (no de menor número)
  const mDeg = ropeSpec(catalog).mclipDeg;
  const leadAt = (m: { id: string; }, nodeId: string) => {
    const g = mclipGroups(context, nodeId, mDeg).find((x) => x.some((o) => o.id === m.id));
    return !g || g.every((o) => o.id >= m.id);
  };
  const userColor = (code: string) => (catalog.pieces[code]?.origin === "user" ? catalog.pieces[code]?.color : undefined);
  const handlers = (kind: Sel["kind"], id: string) => interactive
    ? {
      onPick: (e: { delta: number; stopPropagation: () => void; nativeEvent: MouseEvent; }) => {
        if (e.delta > 4) return;
        // conta-gotas (S5): o clique copia a cor desta peça para as peças criadas escolhidas
        const dropper = useApp.getState().dropper;
        if (dropper) {
          e.stopPropagation();
          const hit = shownColor(context, kind, id);
          if (hit) useApp.getState().pickColorFrom(hit.color, hit.code);
          return;
        }
        // colocando peças: o clique é da colocação (ligar esferas, pontos), não seleciona
        if (useApp.getState().tool.kind !== "select") return;
        e.stopPropagation();
        if (e.nativeEvent.shiftKey || e.nativeEvent.ctrlKey || e.nativeEvent.metaKey) toggleMulti({ kind, id });
        else select({ kind, id });
      },
      onHover: (over: boolean) => setHover(over ? id : null),
      onDown: (e: { button: number; stopPropagation: () => void; nativeEvent: PointerEvent; }) => {
        // segurar e arrastar uma peça = mover a estrutura dela (a peça já fica selecionada)
        const st = useApp.getState();
        if (e.button !== 0 || st.tool.kind !== "select") return;
        const n = e.nativeEvent;
        if (n.shiftKey || n.ctrlKey || n.metaKey) return;
        e.stopPropagation();
        const inMulti = st.multi.some((x) => x.id === id);
        if (!inMulti && selection?.id !== id) select({ kind, id });
        setPendingDrag({ x: n.clientX, y: n.clientY });
      },
      onDouble: (e: { stopPropagation: () => void; }) => {
        // duplo clique: move só esta peça (esfera: pelo caminho possível; barra, placa, ligação: para outro lugar)
        const st = useApp.getState();
        if (st.tool.kind !== "select") return;
        e.stopPropagation();
        st.setPendingDrag(null);
        select({ kind, id });
        // esfera: só ela anda; mola, diagonal ou placa: o conjunto gira em torno das GC; ligação: vai para outro lugar
        // ligação: vai para outro lugar; o resto: a peça anda e a estrutura acompanha (ou trava)
        if (kind === "connector") useApp.getState().startMove(false);
        else useApp.getState().startMoveBody();
      },
    }
    : {};

  const pos = useMemo(() => Object.fromEntries(Object.values(model.nodes).map((n) => [n.id, toWorld(n.pos)])), [model.nodes]);

  return (
    <group>
      {Object.values(model.nodes).filter((n) => !hidden?.has(n.id)).map((n) => n.kind === "support" ? (
        <GroundConnection key={n.id} position={pos[n.id]} look={lookOf(n.id)} {...handlers("node", n.id)} />
      ) : n.kind === "clip" ? (
        <RopeClip key={n.id} position={pos[n.id]} look={lookOf(n.id)} {...handlers("node", n.id)} />
      ) : n.kind === "ring" ? (
        airPiece(context, n.id) === "CLIP-C" ? (
          <RopeClip key={n.id} position={pos[n.id]} look={lookOf(n.id)} {...handlers("node", n.id)} />
        ) : (
          <RopeRing key={n.id} position={pos[n.id]} code={airPiece(context, n.id)} look={lookOf(n.id)} {...handlers("node", n.id)} />
        )
      ) : (
        <Sphere key={n.id} position={pos[n.id]} light={!!n.ball} look={lookOf(n.id)} {...handlers("node", n.id)} />
      )
      )}
      {Object.values(model.members).map((m) => typeOf(m.code) === "cable" ? (
        <Cable key={m.id} a={pos[m.a]} b={pos[m.b]} nominal={diagonalMm(m.code)} color={userColor(m.code)} look={lookOf(m.id)} {...handlers("member", m.id)} />
      ) : typeOf(m.code) === "rope" ? (
        <Rope key={m.id} a={pos[m.a]} b={pos[m.b]} ends={[ropeEndAt(context, m, m.a, mDeg), ropeEndAt(context, m, m.b, mDeg)]} lead={[leadAt(m, m.a), leadAt(m, m.b)]} look={lookOf(m.id)} {...handlers("member", m.id)} />
      ) : (
        <Bar key={m.id} a={pos[m.a]} b={pos[m.b]} code={m.code} stiff={!!m.stiff} look={lookOf(m.id)} {...handlers("member", m.id)} />
      )
      )}
      {Object.values(model.plates).map((p) => (
        <PlateMesh key={p.id} corners={p.corners.map((c) => pos[c])} code={p.code} flip={!!p.flip} look={lookOf(p.id)} {...handlers("plate", p.id)} />
      ))}
      {Object.values(model.connectors).map((c) => isRigidConn(c.code) ? (
        <RigidConnector key={c.id} at={pos[c.node]} dirs={c.dirs} base={c.base} color={catalog.pieces[c.code]?.origin === "user" ? (userColor(c.code) ?? "#2b2f33") : undefined} look={lookOf(c.id)} {...handlers("connector", c.id)} />
      ) : (
        <ContinuousConnector key={c.id} at={pos[c.node]} axis={c.dirs[0]} side={c.side} code={c.code} look={lookOf(c.id)} {...handlers("connector", c.id)} />
      )
      )}
    </group>
  );
}
export function ModelView() {
  const model = useDisplayModel();
  const selection = useApp((s) => s.selection);
  const multi = useApp((s) => s.multi);
  const hoverId = useApp((s) => s.hoverId);
  const toolHover = useApp((s) => s.toolHover);
  const selecting = useApp((s) => s.tool.kind === "select" || !!s.dropper);
  // a peça andando (fantasma) ou o movimento livre do Simolar (M2): a estrutura original some ali
  const groupGhost = useApp((s) => (s.ghost?.kind === "group" ? s.ghost : s.simShow));
  const multiIds = useMemo(() => new Set(multi.map((x) => x.id)), [multi]);
  const lookOf = (id: string): Look => groupGhost?.ids.has(id)
    ? "normal"
    : selection?.id === id || multiIds.has(id)
      ? "selected"
      : (selecting && hoverId === id) || toolHover === id
        ? "hover"
        : "normal";
  // durante "mover estrutura", a estrutura original some e aparece o fantasma
  const shown = useMemo(() => {
    if (!groupGhost) return model;
    const keep = (nid: string) => !groupGhost.ids.has(nid);
    return {
      ...model,
      nodes: Object.fromEntries(Object.entries(model.nodes).filter(([k]) => keep(k))),
      members: Object.fromEntries(Object.entries(model.members).filter(([, m]) => keep(m.a) && keep(m.b))),
      plates: Object.fromEntries(Object.entries(model.plates).filter(([, p]) => p.corners.every(keep))),
      connectors: Object.fromEntries(Object.entries(model.connectors).filter(([, c]) => keep(c.node))),
    };
  }, [model, groupGhost]);
  return <ModelGroup model={shown} lookOf={lookOf} interactive={selecting} context={model} />;
}
export function candidateModel(base: Model, c: Candidate): { model: Model; } {
  // modelo mínimo só com a peça fantasma (e os nós que ela usa)
  const m: Model = { nodes: {}, members: {}, plates: {}, connectors: {}, nextId: 1 };
  const node = (p: Vec3, id: string) => (m.nodes[id] = { id, kind: "sphere", pos: p });
  if (c.kind === "support") m.nodes.g = { id: "g", kind: "support", pos: c.pos };
  if (c.kind === "member") {
    node(base.nodes[c.fromId].pos, "ga");
    node(c.toPos, "gb");
    m.members.g = { id: "g", code: c.code, a: "ga", b: "gb" };
  }
  if (c.kind === "plate") {
    c.geom.corners.forEach((p, i) => node(p, `g${i}`));
    m.plates.g = { id: "g", code: c.code, corners: c.geom.corners.map((_, i) => `g${i}`) };
  }
  if (c.kind === "connector") {
    node(base.nodes[c.spec.node].pos, "gn");
    m.connectors.g = { id: "g", code: c.spec.code, node: "gn", dirs: c.spec.dirs, base: c.spec.base, side: c.spec.side };
  }
  return { model: m };
}
/** Só o que se move (e as barras presas a ele); as esferas fixas nas pontas já estão na cena. */
export function MovingPart({ model: g, ids, look }: { model: Model; ids: Set<string>; look: Look; }) {
  const members = Object.fromEntries(Object.entries(g.members).filter(([, m]) => ids.has(m.a) || ids.has(m.b)));
  // placas que se mexem (algum canto anda): por exemplo, a placa apoiada em duas GC girando junto com o pórtico
  const plates = Object.fromEntries(Object.entries(g.plates).filter(([, p]) => p.corners.some((c) => ids.has(c))));
  const used = new Set<string>([...ids]);
  for (const m of Object.values(members)) (used.add(m.a), used.add(m.b));
  for (const p of Object.values(plates)) p.corners.forEach((c) => used.add(c));
  const part: Model = {
    ...g,
    nodes: Object.fromEntries(Object.entries(g.nodes).filter(([k]) => used.has(k))),
    members,
    plates,
    connectors: Object.fromEntries(Object.entries(g.connectors).filter(([, c]) => ids.has(c.node))),
  };
  const fixedEnds = new Set([...used].filter((k) => !ids.has(k)));
  return <ModelGroup model={part} lookOf={() => look} interactive={false} hidden={fixedEnds} context={g} />;
}
/** Simolar (M2): a estrutura num movimento livre, com as peças de verdade (não fantasma). */
export function SimShowView() {
  const show = useApp((s) => (s.ghost?.kind === "group" ? null : s.simShow));
  if (!show) return null;
  return <MovingPart model={show.model} ids={show.ids} look="normal" />;
}
export function GhostView() {
  const ghost = useApp((s) => s.ghost);
  const base = useModel();
  if (!ghost) return null;
  if (ghost.kind === "group" && ghost.part) {
    // colar: só as peças novas; esferas que já existem não são redesenhadas
    const look: Look = ghost.check.ok ? "valid" : "invalid";
    const old = new Set(Object.keys(ghost.part.nodes).filter((k) => !ghost.ids.has(k)));
    return <ModelGroup model={ghost.part} lookOf={() => look} interactive={false} hidden={old} context={ghost.model} />;
  }
  if (ghost.kind === "group") return <MovingPart model={ghost.model} ids={ghost.ids} look={ghost.check.ok ? "valid" : "invalid"} />;
  const look: Look = ghost.cand.check.ok ? "valid" : "invalid";
  const { model } = candidateModel(base, ghost.cand);
  // esferas que já existem não são redesenhadas: só a peça nova (e a esfera nova da ponta)
  const existing = new Set(Object.values(base.nodes).map((n) => n.pos.join(",")));
  const hidden = new Set(Object.values(model.nodes).filter((n) => n.id !== "g" && existing.has(n.pos.join(","))).map((n) => n.id));
  return <ModelGroup model={model} lookOf={() => look} interactive={false} hidden={hidden} />;
}
