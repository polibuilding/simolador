import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { kitXSpotsFor } from "../interaction/queries";
import { Billboard, Environment, GizmoHelper, GizmoViewport, Lightformer, Line, OrbitControls } from "@react-three/drei";
import { GizmoHelper as CubeHelperRaw } from "./gizmo/CubeHelper";
import { GizmoViewcube as ViewCubeRaw } from "./gizmo/ViewCube";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { catalog, LIGHT_BALL_COLOR } from "../core/catalog";
import { boardsOf, componentOf, isRigidConn, nodeCode, type Model, type Vec3 } from "../core/model";
import { markerPos, type Candidate } from "../core/snapping";
import { boardCorners } from "../core/boards";
import { barGuidesFor, candidatesFor, globalFor, guidesFor, locusStatusFor, nodeOptionsFor, pathFor, Placement, reachFor, ropeRefsFor } from "../interaction/Placement";
import { airPiece, mclipGroups, ropeEndAt, ropeSpec } from "../core/rope";
import { reachPoint } from "../core/reach";
import { turningJoints } from "../core/globalMove";
import { validateSupport } from "../core/rules";
import { locusCirclePoint, locusSpherePoint } from "../core/edit";
import { panelOpen, scopesOf, useApp, useDisplayModel, useModel, inclineOn, workingModel } from "../ui/store";
import type { Sel } from "../core/edit";
import { Bar, GroundConnection, Sphere, type Look } from "./pieces/pieces";
import { Cable, ContinuousConnector, PlateMesh, RigidConnector, Rope, RopeClip, RopeRing } from "./pieces/more";
import { COLORS, M, PLATE_D, PLATE_W, toWorld } from "./units";
import { Boards } from "./Boards";
import { SnapshotHook } from "./snapshot";
import { readAppearance, resolvedTheme, sceneBackground } from "../ui/prefs";
import { tr, useLang } from "../ui/i18n";

/** aparência escolhida nas configurações (lida na abertura; Aplicar recarrega) */
const APPEARANCE = readAppearance();
const DARK = resolvedTheme(APPEARANCE) === "dark";

const typeOf = (code: string) => catalog.pieces[code]?.type;

/** Desenha um modelo. `lookOf` decide a aparência de cada peça; `interactive` liga seleção e arraste. */
/** A cor com que a peça aparece na cena (para o conta-gotas): a própria, se for criada; senão, a do material. */
function shownColor(model: Model, kind: Sel["kind"], id: string): { color: string; code: string } | null {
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

function ModelGroup({
  model, lookOf, interactive, hidden, context = model,
}: { model: Model; lookOf: (id: string) => Look; interactive: boolean; hidden?: Set<string>; context?: Model }) {
  const { select, toggleMulti, setHover, setPendingDrag } = useApp.getState();
  const selection = useApp((s) => s.selection);
  useApp((s) => s.colorRev); // cor de peça criada trocada (S5): redesenha com a cor nova
  // cabos (K11): os que dividem um clip múltiplo desenham a CABLE C e o clip uma vez só (no de menor número)
  const mDeg = ropeSpec(catalog).mclipDeg;
  const leadAt = (m: { id: string }, nodeId: string) => {
    const g = mclipGroups(context, nodeId, mDeg).find((x) => x.some((o) => o.id === m.id));
    return !g || g.every((o) => o.id >= m.id);
  };
  const userColor = (code: string) => (catalog.pieces[code]?.origin === "user" ? catalog.pieces[code]?.color : undefined);
  const handlers = (kind: Sel["kind"], id: string) =>
    interactive
      ? {
          onPick: (e: { delta: number; stopPropagation: () => void; nativeEvent: MouseEvent }) => {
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
          onDown: (e: { button: number; stopPropagation: () => void; nativeEvent: PointerEvent }) => {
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
          onDouble: (e: { stopPropagation: () => void }) => {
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
      {Object.values(model.nodes).filter((n) => !hidden?.has(n.id)).map((n) =>
        n.kind === "support" ? (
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
        ),
      )}
      {Object.values(model.members).map((m) =>
        typeOf(m.code) === "cable" ? (
          <Cable key={m.id} a={pos[m.a]} b={pos[m.b]} nominal={diagonalMm(m.code)} color={userColor(m.code)} look={lookOf(m.id)} {...handlers("member", m.id)} />
        ) : typeOf(m.code) === "rope" ? (
          <Rope key={m.id} a={pos[m.a]} b={pos[m.b]} ends={[ropeEndAt(context, m, m.a, mDeg), ropeEndAt(context, m, m.b, mDeg)]} lead={[leadAt(m, m.a), leadAt(m, m.b)]} look={lookOf(m.id)} {...handlers("member", m.id)} />
        ) : (
          <Bar key={m.id} a={pos[m.a]} b={pos[m.b]} code={m.code} stiff={!!m.stiff} look={lookOf(m.id)} {...handlers("member", m.id)} />
        ),
      )}
      {Object.values(model.plates).map((p) => (
        <PlateMesh key={p.id} corners={p.corners.map((c) => pos[c])} code={p.code} flip={!!p.flip} look={lookOf(p.id)} {...handlers("plate", p.id)} />
      ))}
      {Object.values(model.connectors).map((c) =>
        isRigidConn(c.code) ? (
          <RigidConnector key={c.id} at={pos[c.node]} dirs={c.dirs} base={c.base} color={catalog.pieces[c.code]?.origin === "user" ? (userColor(c.code) ?? "#2b2f33") : undefined} look={lookOf(c.id)} {...handlers("connector", c.id)} />
        ) : (
          <ContinuousConnector key={c.id} at={pos[c.node]} axis={c.dirs[0]} side={c.side} code={c.code} look={lookOf(c.id)} {...handlers("connector", c.id)} />
        ),
      )}
    </group>
  );
}

function ModelView() {
  const model = useDisplayModel();
  const selection = useApp((s) => s.selection);
  const multi = useApp((s) => s.multi);
  const hoverId = useApp((s) => s.hoverId);
  const toolHover = useApp((s) => s.toolHover);
  const selecting = useApp((s) => s.tool.kind === "select" || !!s.dropper);
  // a peça andando (fantasma) ou o movimento livre do Simolar (M2): a estrutura original some ali
  const groupGhost = useApp((s) => (s.ghost?.kind === "group" ? s.ghost : s.simShow));
  const multiIds = useMemo(() => new Set(multi.map((x) => x.id)), [multi]);
  const lookOf = (id: string): Look =>
    groupGhost?.ids.has(id)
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

function candidateModel(base: Model, c: Candidate): { model: Model } {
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
function MovingPart({ model: g, ids, look }: { model: Model; ids: Set<string>; look: Look }) {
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
function SimShowView() {
  const show = useApp((s) => (s.ghost?.kind === "group" ? null : s.simShow));
  if (!show) return null;
  return <MovingPart model={show.model} ids={show.ids} look="normal" />;
}

function GhostView() {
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

/** Pontos verdes: onde a peça escolhida pode encaixar (só com o encaixe ligado). */
function Markers() {
  const tool = useApp((s) => s.tool);
  const snap = useApp((s) => s.snap);
  const inventory = useApp((s) => s.inventory);
  const inclined = useApp(inclineOn);
  const model = useApp((s) => workingModel(s));
  const ref = useRef<THREE.InstancedMesh>(null);
  const ringRef = useRef<THREE.InstancedMesh>(null);
  const blueRef = useRef<THREE.InstancedMesh>(null);
  const yellowRef = useRef<THREE.InstancedMesh>(null);
  const orangeRef = useRef<THREE.InstancedMesh>(null);
  const invalidate = useThree((st) => st.invalidate);
  const code = tool.kind === "place" ? tool.code : null;
  // GC: pontos azuis (a um vão de barra de outra GC) e amarelos (vértice de triângulo), nos dois modos de encaixe
  const present = useApp((s) => s.history.present);
  const show = useApp((s) => s.guides);
  const triAnchor = useApp((s) => s.triAnchor);
  const { blue, yellow, orange = [], guideKeys } = useMemo((): { blue: THREE.Vector3[]; yellow: THREE.Vector3[]; orange?: THREE.Vector3[]; guideKeys: Set<string> } => {
    const empty = { blue: [] as THREE.Vector3[], yellow: [] as THREE.Vector3[], orange: [] as THREE.Vector3[], guideKeys: new Set<string>() };
    let guides;
    // barras: pontos amarelos da esfera de partida (vértices de triângulos com esferas vizinhas)
    if (code && catalog.pieces[code]?.type === "bar" && tool.kind === "place" && !tool.moving) {
      if (!show.yellow || !triAnchor || !model.nodes[triAnchor]) return empty;
      const g = barGuidesFor(model, code, inventory, triAnchor);
      return {
        blue: [],
        yellow: g.filter((x) => x.closes.length < 2).map((x) => toWorld(x.pos)),
        orange: g.filter((x) => x.closes.length >= 2).map((x) => toWorld(x.pos)),
        guideKeys: new Set(g.map((x) => x.pos.join(","))),
      };
    }
    if (code && catalog.pieces[code]?.type === "support") {
      const inv = tool.kind === "place" && tool.moving ? { ...inventory, unlimited: true } : inventory;
      guides = guidesFor(model, inv);
    } else if (tool.kind === "moveGroup" && present.nodes[tool.nodeId]?.kind === "support" && !tool.turns) {
      guides = guidesFor(present, inventory, componentOf(present, tool.nodeId));
    } else return empty;
    const lift = (p: Vec3) => {
      const w = toWorld(p);
      w.y = 0.6;
      return w;
    };
    const on = guides.filter((g) => show[g.kind]);
    return {
      // ponto que é azul e amarelo ao mesmo tempo: desenha só o amarelo
      blue: on.filter((g) => g.kind === "blue" && !(show.yellow && guides!.some((y) => y.kind === "yellow" && y.pos.join() === g.pos.join()))).map((g) => lift(g.pos)),
      yellow: on.filter((g) => g.kind === "yellow").map((g) => lift(g.pos)),
      guideKeys: new Set(on.map((g) => g.pos.join(","))),
    };
  }, [code, model, present, inventory, tool, show, triAnchor]);
  const { dots, rings } = useMemo(() => {
    if (tool.kind === "moveNode") {
      // mover só o nó: o caminho azul já mostra onde ela pode ir; com caminho contínuo, as posições "redondas"
      // continuam valendo como encaixe, mas sem pontos verdes; só sem caminho (travada em pontos) eles aparecem
      if (nodeOptionsFor(present, tool.nodeId).locus?.kind !== "points") return { dots: [] as THREE.Vector3[], rings: [] as THREE.Vector3[] };
      const node = present.nodes[tool.nodeId];
      const { options } = nodeOptionsFor(present, tool.nodeId);
      const dots = options.filter((o) => o.check.ok).map((o) => {
        const w = toWorld(o.pos);
        if (node?.kind === "support") w.y = 0.4;
        return w;
      });
      return { dots, rings: [] as THREE.Vector3[] };
    }
    if (!code || !snap) return { dots: [] as THREE.Vector3[], rings: [] as THREE.Vector3[] };
    // placa e RC criadas: os pontos verdes do Kit X (KitXSpots) mostram onde cabem
    const pc = catalog.pieces[code];
    if (pc?.origin === "user" && (pc.type === "plate" || pc.type === "connector") && !(tool.kind === "place" && tool.moving)) return { dots: [] as THREE.Vector3[], rings: [] as THREE.Vector3[] };
    const inv = tool.kind === "place" && tool.moving ? { ...inventory, unlimited: true } : inventory;
    const { cands } = candidatesFor(model, code, inv, inclined);
    const occupied = new Set(Object.values(model.nodes).map((n) => n.pos.join(",")));
    const seen = new Set<string>();
    const dots: THREE.Vector3[] = [];
    const rings: THREE.Vector3[] = [];
    for (const c of cands) {
      if (!c.check.ok) continue;
      if (c.kind === "member" && c.inclined && !occupied.has(c.toPos.join(","))) continue; // inclinadas livres: sem ponto
      const p = markerPos(model, c);
      const k = p.join(",");
      if (seen.has(k) || guideKeys.has(k)) continue;
      seen.add(k);
      const w = toWorld(p);
      if (c.kind === "support") w.y = 0.4;
      (occupied.has(k) ? rings : dots).push(w);
    }
    return { dots, rings };
  }, [code, snap, model, inventory, tool, inclined, guideKeys, present]);

  useEffect(() => {
    const m = new THREE.Matrix4();
    dots.forEach((p, i) => ref.current?.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z)));
    if (ref.current) (ref.current.count = dots.length), (ref.current.instanceMatrix.needsUpdate = true);
    rings.forEach((p, i) => ringRef.current?.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z)));
    if (ringRef.current) (ringRef.current.count = rings.length), (ringRef.current.instanceMatrix.needsUpdate = true);
    for (const [r, list] of [[blueRef, blue], [yellowRef, yellow], [orangeRef, orange]] as const) {
      list.forEach((p, i) => r.current?.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z)));
      if (r.current) (r.current.count = list.length), (r.current.instanceMatrix.needsUpdate = true);
    }
    // a cena só desenha sob demanda: os pontos mudaram depois do quadro, então pede outro (senão os de antes ficam)
    invalidate();
  }, [dots, rings, blue, yellow, orange, invalidate]);

  const max = 2000;
  return (
    <group raycast={() => null}>
      <instancedMesh ref={ref} args={[undefined, undefined, max]} raycast={() => null} frustumCulled={false}>
        <sphereGeometry args={[2.6, 12, 8]} />
        <meshBasicMaterial color={COLORS.valid} transparent opacity={0.85} depthTest={false} />
      </instancedMesh>
      <instancedMesh ref={blueRef} args={[undefined, undefined, 400]} raycast={() => null} frustumCulled={false}>
        <sphereGeometry args={[3.6, 14, 10]} />
        <meshBasicMaterial color={COLORS.guideBlue} transparent opacity={0.95} depthTest={false} />
      </instancedMesh>
      <instancedMesh ref={yellowRef} args={[undefined, undefined, 400]} raycast={() => null} frustumCulled={false}>
        <sphereGeometry args={[3.6, 14, 10]} />
        <meshBasicMaterial color={COLORS.guideYellow} transparent opacity={0.95} depthTest={false} />
      </instancedMesh>
      <instancedMesh ref={orangeRef} args={[undefined, undefined, 400]} raycast={() => null} frustumCulled={false}>
        <sphereGeometry args={[4.2, 14, 10]} />
        <meshBasicMaterial color={COLORS.guideOrange} transparent opacity={0.95} depthTest={false} />
      </instancedMesh>
      <instancedMesh ref={ringRef} args={[undefined, undefined, max]} raycast={() => null} frustumCulled={false}>
        <sphereGeometry args={[10.5, 20, 14]} />
        <meshBasicMaterial color={COLORS.valid} transparent opacity={0.28} depthWrite={false} />
      </instancedMesh>
    </group>
  );
}

/**
 * GC perto da estrutura: círculos azuis na chapa onde uma mola chega até a GC (nova, até uma esfera baixa; ou a
 * pendurada, que desce girando) e um anel no ponto logo abaixo da esfera quando a mola fica em pé. Vermelho: fora da
 * chapa ou encostando em outra GC.
 */
function ReachView() {
  const tool = useApp((s) => s.tool);
  const blue = useApp((s) => s.guides.blue);
  const present = useApp((s) => s.history.present);
  const inventory = useApp((s) => s.inventory);
  const on = tool.kind === "place" && !tool.moving && catalog.pieces[tool.code]?.type === "support" && blue;
  const shapes = useMemo(() => {
    if (!on) return null;
    const lift = (p: Vec3) => new THREE.Vector3(p[0] * M, 0.6, p[2] * M);
    const okAt = (p: Vec3) => validateSupport(catalog, { kits: {}, unlimited: true }, present, p).ok;
    const seen = new Set<string>();
    const rings: { pts: THREE.Vector3[]; ok: boolean; swing: boolean }[] = [];
    const dots: { p: THREE.Vector3; ok: boolean }[] = [];
    for (const g of reachFor(present, inventory)) {
      const k = `${g.center.join(",")}|${g.r.toFixed(3)}`;
      if (seen.has(k)) continue;
      seen.add(k);
      if (g.r === 0) {
        // ponto logo abaixo da esfera: só quando cabe a GC (o vermelho ali só atrapalharia)
        if (okAt(g.center)) dots.push({ p: lift(g.center), ok: true });
        continue;
      }
      const n = 72;
      const pts = Array.from({ length: n + 1 }, (_, i) => reachPoint(g, (i * 2 * Math.PI) / n));
      const ok = pts.map(okAt);
      runs(pts.map(lift), ok).forEach((r) => rings.push({ ...r, swing: g.kind === "swing" }));
    }
    return { rings, dots };
  }, [on, present, inventory]);
  if (!shapes) return null;
  return (
    <group raycast={() => null}>
      {shapes.rings.map((r, i) => (
        <Line key={i} points={r.pts} color={r.ok ? COLORS.guideBlue : COLORS.invalid} lineWidth={r.ok ? (r.swing ? 2.6 : 2.2) : 1} dashed dashSize={r.swing ? 6 : 4} gapSize={3} transparent opacity={r.ok ? 1 : 0.25} />
      ))}
      {shapes.dots.map((d, i) => (
        <mesh key={`d${i}`} position={d.p} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null} renderOrder={5}>
          <ringGeometry args={[5, 7.5, 24]} />
          <meshBasicMaterial color={d.ok ? COLORS.guideBlue : COLORS.invalid} transparent opacity={0.85} depthTest={false} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </group>
  );
}

/**
 * Conjunto escolhido com o Tab (peça andando): halos azuis leves nas esferas que podem mexer; o resto fica parado.
 * Na estrutura toda não marca nada (tudo pode).
 */
function ScopeMark() {
  const tool = useApp((s) => s.tool);
  const present = useApp((s) => s.history.present);
  const nodes = useMemo(() => {
    if (tool.kind !== "moveBody") return [];
    const sc = scopesOf(present, tool.ref)[tool.level];
    if (!sc?.free || sc.kind !== "set") return [];
    return [...sc.free].map((id) => present.nodes[id]).filter((n) => n && n.kind !== "support");
  }, [tool, present]);
  if (!nodes.length) return null;
  return (
    <group raycast={() => null}>
      {nodes.map((n) => (
        <mesh key={n.id} position={toWorld(n.pos)} raycast={() => null} renderOrder={5}>
          <sphereGeometry args={[9, 20, 14]} />
          <meshBasicMaterial color={COLORS.select} transparent opacity={0.22} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

/**
 * Rótulas que giram: com uma peça andando (duplo clique), as esferas e GC em que as molas mudam de ângulo ganham um
 * anel laranja no lugar novo. Mostra o que a estrutura dobra para a peça chegar ali.
 */
function TurningJoints() {
  const tool = useApp((s) => s.tool);
  const ghost = useApp((s) => s.ghost);
  const present = useApp((s) => s.history.present);
  const sim = useApp((s) => s.simShow);
  const pts = useMemo(() => {
    const g = (tool.kind === "moveNode" || tool.kind === "moveBody") && ghost?.kind === "group" ? ghost : ghost?.kind !== "group" ? sim : null;
    if (!g) return [];
    return turningJoints(catalog, present, g.model, g.ids).map((id) => toWorld(g.model.nodes[id].pos));
  }, [tool, ghost, present, sim]);
  if (!pts.length) return null;
  return (
    <group raycast={() => null}>
      {pts.map((p, i) => (
        <Billboard key={i} position={p}>
          <mesh raycast={() => null} renderOrder={6}>
            <ringGeometry args={[8.5, 10.5, 32]} />
            <meshBasicMaterial color={COLORS.guideOrange} transparent opacity={0.95} depthTest={false} side={THREE.DoubleSide} />
          </mesh>
        </Billboard>
      ))}
    </group>
  );
}

/** Comprimento da diagonal entre os centros das esferas (mm), pelo vão nominal dela: a referência do "frouxo". */
function diagonalMm(code: string): number | undefined {
  const span = catalog.pieces[code]?.spanM;
  return span && span.length >= 2 ? Math.hypot(span[0], span[1]) * M : undefined;
}

/** Halo azul na esfera em destaque: a primeira de uma ligação (dois cliques) ou a que está andando sozinha. */
function LinkMark() {
  const from = useApp((s) => s.linkFrom ?? (s.tool.kind === "moveNode" ? s.tool.nodeId : null));
  const model = useApp((s) => workingModel(s));
  const n = from ? model.nodes[from] : null;
  if (!n) return null;
  return (
    <mesh position={toWorld(n.pos)} raycast={() => null} renderOrder={5}>
      <sphereGeometry args={[12, 24, 16]} />
      <meshBasicMaterial color={COLORS.select} transparent opacity={0.35} depthWrite={false} />
    </mesh>
  );
}

/**
 * Kit X (2.0.0-beta.8): com a placa ajustável ou a RC ajustável na mão, pontos verdes onde elas cabem (centro dos vãos
 * fechados de molas; cantos livres entre molas e na base). Com uma placa ou RC criada (2.0.0-beta.10), só onde ela cabe
 * de novo. Somem quando a escolha manual começa.
 */
function KitXSpots() {
  const tool = useApp((s) => s.tool);
  const inv = useApp((s) => s.inventory);
  const model = useApp((s) => s.history.present);
  const busy = useApp((s) => s.plateFrom.length > 0 || !!s.rcFrom || !!s.rcGc);
  const code = tool.kind === "place" && !tool.moving ? tool.code : null;
  const pts = useMemo(() => (busy || !code ? [] : kitXSpotsFor(model, inv, code)), [busy, code, model, inv]);
  if (!pts.length) return null;
  return (
    <group raycast={() => null}>
      {pts.map((p, i) => (
        <mesh key={i} position={toWorld(p.at)} renderOrder={6}>
          <sphereGeometry args={[p.big ? 3.2 : 2.4, 12, 8]} />
          <meshBasicMaterial color={COLORS.valid} transparent opacity={0.85} depthTest={false} />
        </mesh>
      ))}
    </group>
  );
}

/** X5: bolinhas pretas onde está a peça criada que não pôde sair do catálogo (somem na próxima ação). */
function PieceDots() {
  const dots = useApp((s) => s.pieceDots);
  useEffect(() => {
    if (!dots) return;
    const t = window.setTimeout(() => useApp.setState({ pieceDots: null }), 8000);
    return () => window.clearTimeout(t);
  }, [dots]);
  if (!dots?.length) return null;
  return (
    <group raycast={() => null}>
      {dots.map((p, i) => (
        <mesh key={i} position={toWorld(p)} renderOrder={7}>
          <sphereGeometry args={[4.5, 16, 10]} />
          <meshBasicMaterial color="#000000" depthTest={false} />
        </mesh>
      ))}
    </group>
  );
}

/** Placa ajustável começada (2.x): halo nas esferas do contorno e a linha que as une, na ordem dos cliques. */
function PlateMarks() {
  const ids = useApp((s) => s.plateFrom);
  const model = useApp((s) => workingModel(s));
  const pts = ids.map((id) => model.nodes[id]?.pos).filter((p): p is Vec3 => !!p);
  if (!pts.length) return null;
  return (
    <group raycast={() => null}>
      {pts.map((p, i) => (
        <mesh key={i} position={toWorld(p)} renderOrder={5}>
          <sphereGeometry args={[i === 0 ? 13 : 11, 20, 14]} />
          <meshBasicMaterial color={COLORS.select} transparent opacity={i === 0 ? 0.45 : 0.3} depthWrite={false} />
        </mesh>
      ))}
      {pts.length > 1 && <Line points={pts.map((p) => toWorld(p))} color={COLORS.select} lineWidth={2} dashed dashSize={5} gapSize={3} depthTest={false} />}
    </group>
  );
}

/**
 * Cabo na mão (K7, K8): a bolinha sob o cursor acesa, a primeira ponta escolhida numa bolinha (halo) e as
 * referências nos cabos: verdes (na vertical de uma esfera) e amarelas (meio do cabo, pendural perpendicular).
 */
function RopeMarks() {
  const tool = useApp((s) => s.tool);
  const ball = useApp((s) => s.ballHover);
  const start = useApp((s) => s.ropeBall);
  const linkFrom = useApp((s) => s.linkFrom);
  const model = useApp((s) => workingModel(s));
  const on = tool.kind === "place" && catalog.pieces[tool.code]?.type === "rope";
  const from = start?.pos ?? (linkFrom ? model.nodes[linkFrom]?.pos : undefined);
  const refs = useMemo(() => (on ? ropeRefsFor(model, from) : []), [on, model, from]);
  if (!on) return null;
  const dot = (p: Vec3, r: number, color: string, opacity: number, key: string) => (
    <mesh key={key} position={toWorld(p)} raycast={() => null} renderOrder={6}>
      <sphereGeometry args={[r, 14, 10]} />
      <meshBasicMaterial color={color} transparent opacity={opacity} depthTest={false} />
    </mesh>
  );
  return (
    <group raycast={() => null}>
      {refs.map((r, i) => dot(r.pos, 2.4, r.kind === "green" ? COLORS.valid : COLORS.guideYellow, 0.95, `r${i}`))}
      {start && dot(start.pos, 6, COLORS.select, 0.4, "start")}
      {ball && dot(ball, 2.2, COLORS.select, 1, "ball")}
    </group>
  );
}

/** pedaços seguidos de uma linha com a mesma cor (azul = pode, vermelho = não pode) */
function runs(pts: THREE.Vector3[], ok: boolean[]): { pts: THREE.Vector3[]; ok: boolean }[] {
  const out: { pts: THREE.Vector3[]; ok: boolean }[] = [];
  for (let i = 0; i < pts.length; i++) {
    const last = out[out.length - 1];
    if (last && last.ok === ok[i]) last.pts.push(pts[i]);
    else {
      // emenda: o pedaço novo começa no meio do caminho entre os dois pontos
      if (last) {
        const mid = pts[i - 1].clone().lerp(pts[i], 0.5);
        last.pts.push(mid);
        out.push({ pts: [mid, pts[i]], ok: ok[i] });
      } else out.push({ pts: [pts[i]], ok: ok[i] });
    }
  }
  return out.filter((r) => r.pts.length > 1);
}

/**
 * Caminho possível da esfera que anda sozinha: esfera (uma mola), círculo tracejado (duas) ou pontos.
 * Azul onde ela pode ficar; vermelho onde alguma regra não deixa (ângulo, cruzamento, chapa...).
 * Os limites entre os dois são os pontos para onde o Tab pula.
 */
function NodeLocusView() {
  const tool = useApp((s) => s.tool);
  const present = useApp((s) => s.history.present);
  const tabbed = useApp((s) => s.nodeLimits);
  const path = useMemo(() => pathFor(present, tool), [present, tool]);
  const set = path?.set ?? null;
  const status = useMemo(() => (path && !path.set.locked ? locusStatusFor(present, path.key, path.set) : null), [path, present]);
  const loc = set && !set.locked ? set.locus : undefined;
  const lift = !!path?.lift;
  // conjunto andando num caminho: o rastro das esferas da peça (bem de leve; mostra o "cilindro" que ela varre)
  const trails = useMemo(() => {
    if (tool.kind !== "moveBody") return null;
    const g = globalFor(present, tool);
    return g.mode === "path" ? g.trails.map((t) => t.map(toWorld)) : null;
  }, [tool, present]);
  const w = (p: Vec3) => {
    const v = toWorld(p);
    if (lift) v.y = 0.6;
    return v;
  };
  const circle = useMemo(() => {
    if (loc?.kind !== "circle" || !status?.arcs) return null;
    return status.arcs.map((a) => {
      const n = Math.max(2, Math.ceil(((a.t1 - a.t0) * 180) / Math.PI / 2));
      return { ok: a.ok, pts: Array.from({ length: n + 1 }, (_, k) => w(locusCirclePoint(loc, a.t0 + ((a.t1 - a.t0) * k) / n))) };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loc, status, lift]);
  const sphere = useMemo(() => {
    if (loc?.kind !== "sphere" || !status?.grid) return null;
    const { rows, cols, ok } = status.grid;
    const pos: number[] = [];
    const col: number[] = [];
    const blue = new THREE.Color(COLORS.select);
    const red = new THREE.Color(COLORS.invalid);
    const vtx: THREE.Vector3[] = [];
    for (let i = 0; i <= rows; i++) {
      for (let j = 0; j <= cols; j++) {
        const v = toWorld(locusSpherePoint(loc, (i * Math.PI) / rows, (j * 2 * Math.PI) / cols));
        vtx.push(v);
        pos.push(v.x, v.y, v.z);
        const good = ok[i * (cols + 1) + j];
        const c = good ? blue : red;
        col.push(c.r, c.g, c.b, good ? 0.07 : 0.2);
      }
    }
    const idx: number[] = [];
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        const a = i * (cols + 1) + j;
        const b = a + cols + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 4)); // com transparência: o vermelho aparece mais
    geo.setIndex(idx);
    // três anéis: o do meio (horizontal) e dois verticais, pintados pelos mesmos pontos da grade
    const at = (i: number, j: number) => ({ p: vtx[i * (cols + 1) + j], ok: ok[i * (cols + 1) + j] });
    const ringOf = (list: { p: THREE.Vector3; ok: boolean }[]) => runs(list.map((x) => x.p), list.map((x) => x.ok));
    const eq = Array.from({ length: cols + 1 }, (_, j) => at(rows / 2, j));
    const mer = (j1: number, j2: number) => [...Array.from({ length: rows + 1 }, (_, i) => at(i, j1)), ...Array.from({ length: rows }, (_, i) => at(rows - 1 - i, j2))];
    return { geo, rings: [...ringOf(eq), ...ringOf(mer(0, cols / 2)), ...ringOf(mer(cols / 4, (3 * cols) / 4))] };
  }, [loc, status]);
  useEffect(() => () => sphere?.geo.dispose(), [sphere]);
  if (!loc || !status) return null;
  // pontos-limite (para onde o Tab pula): os do círculo sempre; os da esfera, quando o Tab está em uso
  const limits = tabbed?.pts ?? (loc.kind === "circle" || loc.kind === "path" ? status.limits : []);
  const limitDots = limits.map((p, i) =>
    tabbed?.rings?.[i] ? null : (
      <mesh key={`l${i}`} position={w(p)} raycast={() => null} renderOrder={6}>
        <sphereGeometry args={[tabbed && tabbed.i === i ? 4.6 : 3, 16, 12]} />
        <meshBasicMaterial color={COLORS.select} transparent opacity={tabbed && tabbed.i !== i ? 0.55 : 0.95} depthTest={false} />
      </mesh>
    ),
  );
  // circunferência escolhida pelo Tab (na esfera de uma mola): a esfera desliza nela
  const ring = tabbed?.rings?.[tabbed.i];
  if (ring) {
    limitDots.push(
      <Line key="ring" points={Array.from({ length: 121 }, (_, k) => w(locusCirclePoint(ring, (k * Math.PI) / 60)))} color={COLORS.select} lineWidth={2.4} transparent opacity={0.95} depthTest={false} />,
    );
  }
  if (loc.kind === "sphere" && sphere) {
    return (
      <group raycast={() => null}>
        <mesh geometry={sphere.geo} raycast={() => null} renderOrder={4}>
          <meshBasicMaterial vertexColors transparent depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
        {sphere.rings.map((r, i) => (
          <Line key={i} points={r.pts} color={r.ok ? COLORS.select : COLORS.invalid} lineWidth={1.2} dashed dashSize={4} gapSize={3} transparent opacity={r.ok ? 0.6 : 0.7} />
        ))}
        {limitDots}
      </group>
    );
  }
  if (loc.kind === "circle" && circle) {
    return (
      <group raycast={() => null}>
        {circle.map((a, i) => (
          <Line key={i} points={a.pts} color={a.ok ? COLORS.select : COLORS.invalid} lineWidth={2} dashed dashSize={5} gapSize={3.5} transparent opacity={a.ok ? 1 : 0.75} />
        ))}
        {limitDots}
      </group>
    );
  }
  if (loc.kind === "path" && status.pathOk) {
    const pts = loc.pts.map(w);
    const segs = runs(loc.closed ? [...pts, pts[0]] : pts, loc.closed ? [...status.pathOk, status.pathOk[0]] : status.pathOk);
    return (
      <group raycast={() => null}>
        {trails?.map((t, i) => t.length > 1 && <Line key={`t${i}`} points={t} color={COLORS.select} lineWidth={1} dashed dashSize={3} gapSize={4} transparent opacity={0.3} />)}
        {segs.map((r, i) => (
          <Line key={i} points={r.pts} color={r.ok ? COLORS.select : COLORS.invalid} lineWidth={2} dashed dashSize={5} gapSize={3.5} transparent opacity={r.ok ? 1 : 0.75} />
        ))}
        {limitDots}
      </group>
    );
  }
  if (loc.kind === "points") {
    return (
      <group raycast={() => null}>
        {loc.pts.map((p, i) => (
          <mesh key={i} position={w(p)} raycast={() => null}>
            <sphereGeometry args={[4, 16, 12]} />
            <meshBasicMaterial color={status.pointsOk?.[i] === false ? COLORS.invalid : COLORS.select} transparent opacity={0.8} depthTest={false} />
          </mesh>
        ))}
      </group>
    );
  }
  return null;
}

/** Chapas (nas pranchas de algumas chapas, só elas aparecem, para a foto da capa). */
function BoardsView() {
  const model = useDisplayModel();
  return <Boards model={model} />;
}

/** Câmera: enquadrar a estrutura e vistas prontas (A = frente, B = esquerda, topo). */
function CameraRig() {
  const cmd = useApp((s) => s.camera);
  const { camera, controls, size } = useThree();
  useEffect(() => {
    if (!controls) return;
    const ctl = controls as unknown as { target: THREE.Vector3; update: () => void };
    const model = useApp.getState().history.present;
    const box = new THREE.Box3();
    for (const b of boardsOf(model)) {
      for (const [x, z] of boardCorners(catalog, b)) {
        box.expandByPoint(new THREE.Vector3(x * M, -3, z * M));
        box.expandByPoint(new THREE.Vector3(x * M, 20, z * M));
      }
    }
    for (const n of Object.values(model.nodes)) box.expandByPoint(toWorld(n.pos));
    box.expandByScalar(25);
    const center = box.getCenter(new THREE.Vector3());
    const radius = box.getSize(new THREE.Vector3()).length() / 2;
    const fov = (FOV * Math.PI) / 180;
    const dist = radius / Math.sin(fov / 2);
    const ortho = (camera as THREE.OrthographicCamera).isOrthographicCamera === true;
    const dirs: Record<string, THREE.Vector3> = {
      iso: new THREE.Vector3(0.62, 0.62, 0.9),
      fit: camera.position.clone().sub(ctl.target),
      front: new THREE.Vector3(0, 0.05, 1),
      side: new THREE.Vector3(-1, 0.05, 0),
      top: new THREE.Vector3(0, 1, 0.0001),
    };
    const dir = dirs[cmd.view].normalize();
    ctl.target.copy(center);
    camera.position.copy(center.clone().add(dir.multiplyScalar(dist)));
    if (ortho) {
      // paralela: o zoom faz a esfera que envolve a estrutura caber na tela
      const c = camera as THREE.OrthographicCamera;
      c.zoom = Math.min(size.width, size.height) / (2 * radius);
    }
    camera.updateProjectionMatrix();
    ctl.update();
  }, [cmd, camera, controls]);
  return null;
}

// cópias do drei sem tipos: props livres
const CubeHelper = CubeHelperRaw as unknown as React.FC<Record<string, unknown> & { children?: React.ReactNode }>;
const ViewCube = ViewCubeRaw as unknown as React.FC<Record<string, unknown>>;

/** largura do painel da direita (por cima da cena), em px: o cubo de vistas se afasta dele */
export const PROPS_W = 272;

/** largura da paleta de peças (por cima da cena, à esquerda), em px */
export const PALETTE_W = 210;
/** duração da troca paleta ⇄ menu pequeno (igual à transição do CSS) */
const SLIDE_MS = APPEARANCE.motion ? 260 : 0;

/** Número que vai até o alvo suavemente (ease-out), para acompanhar a paleta abrindo e fechando. */
function useEased(target: number, ms = SLIDE_MS) {
  const [v, setV] = useState(target);
  const cur = useRef(target);
  useEffect(() => {
    const from = cur.current;
    if (from === target) return;
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      cur.current = from + (target - from) * (1 - (1 - k) ** 3);
      setV(cur.current);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

/** quanto da esquerda da cena a paleta cobre agora (anima junto com ela) */
function usePaletteInset() {
  const mini = useApp((s) => s.paletteMini);
  return useEased(mini ? 0 : PALETTE_W);
}

/** quanto da direita da cena o resumo cobre agora (anima junto com ele) */
function usePropsInset() {
  const open = useApp(panelOpen);
  return useEased(open ? PROPS_W : 0);
}

/**
 * A paleta e o resumo ficam por cima da cena (a cena não muda de tamanho ao abrir/fechar). Para a estrutura
 * continuar no meio da parte visível, a imagem desliza meia largura para o lado (view offset da câmera),
 * acompanhando a animação.
 */
function PaletteShift() {
  const left = usePaletteInset();
  const right = usePropsInset();
  const inset = left - right;
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera | THREE.OrthographicCamera;
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  // a cena só desenha quando algo muda (frameloop "demand"): cada passo da animação pede um quadro
  useEffect(() => invalidate(), [inset, size, invalidate]);
  useFrame(() => {
    const off = -inset / 2;
    const v = camera.view;
    if (v && v.enabled && v.offsetX === off && v.fullWidth === size.width && v.fullHeight === size.height && v.width === size.width) return;
    if (inset === 0 && (!v || !v.enabled)) return;
    if (inset === 0) camera.clearViewOffset();
    else camera.setViewOffset(size.width, size.height, off, 0, size.width, size.height);
  }, -1);
  return null;
}

/** Eixos X, Y, Z no canto de baixo, à esquerda, fora da paleta. */
function AxisGizmo() {
  const inset = usePaletteInset();
  return (
    <GizmoHelper alignment="bottom-left" margin={[62 + inset, 62]} renderPriority={2}>
      {/* Z é a altura: o eixo vertical da cena se chama Z (azul) e o de profundidade, Y (verde) */}
      <GizmoViewport axisColors={["#e5484d", "#3d8bff", "#19a974"]} labels={["X", "Z", "Y"]} labelColor="#ffffff" axisHeadScale={0.95} font="bold 17px Arial" />
    </GizmoHelper>
  );
}

/** abertura da câmera em perspectiva (graus) */
const FOV = 35;

/**
 * Vista paralela × perspectiva: troca a câmera da cena mantendo a direção, o alvo e o tamanho aparente
 * (a altura visível no alvo é a mesma nas duas).
 */
function Projection() {
  const ortho = useApp((s) => s.ortho);
  const set = useThree((s) => s.set);
  const get = useThree((s) => s.get);
  const controls = useThree((s) => s.controls);
  const pending = useRef<THREE.Vector3 | null>(null);
  useEffect(() => {
    const { camera: prev, size } = get();
    const ctl = get().controls as unknown as { target: THREE.Vector3 } | null;
    const target = ctl ? ctl.target.clone() : new THREE.Vector3(PLATE_W / 2, 40, PLATE_D / 2);
    const isOrtho = (prev as THREE.OrthographicCamera).isOrthographicCamera === true;
    if (ortho === isOrtho) return;
    const tanHalf = Math.tan(((FOV / 2) * Math.PI) / 180);
    const dir = prev.position.clone().sub(target);
    let cam: THREE.Camera;
    if (ortho) {
      const visH = 2 * dir.length() * tanHalf;
      const c = new THREE.OrthographicCamera(-size.width / 2, size.width / 2, size.height / 2, -size.height / 2, -60000, 60000);
      c.zoom = size.height / Math.max(1, visH);
      c.position.copy(prev.position);
      cam = c;
    } else {
      const visH = size.height / Math.max(1e-6, (prev as THREE.OrthographicCamera).zoom);
      const d = Math.min(12000, Math.max(40, visH / (2 * tanHalf)));
      const c = new THREE.PerspectiveCamera(FOV, size.width / size.height, 1, 60000);
      c.position.copy(target.clone().add(dir.setLength(d)));
      cam = c;
    }
    cam.up.copy(prev.up);
    cam.lookAt(target);
    (cam as THREE.PerspectiveCamera).updateProjectionMatrix();
    pending.current = target; // os controles nascem de novo com a câmera: o alvo volta no efeito abaixo
    set({ camera: cam as THREE.PerspectiveCamera });
  }, [ortho, get, set]);
  useEffect(() => {
    const ctl = controls as unknown as { target: THREE.Vector3; update: () => void } | null;
    if (!ctl || !pending.current) return;
    ctl.target.copy(pending.current);
    pending.current = null;
    ctl.update();
  }, [controls]);
  return null;
}

/**
 * A cena só desenha quando algo muda (frameloop "demand"), em vez de 60 vezes por segundo parada: o programa fica
 * leve e o computador não esquenta. Os componentes do React pedem quadro sozinhos quando mudam; isto cobre o resto
 * (pontos e cabos atualizados em efeitos, fantasma, destaque): qualquer mudança no estado pede um quadro novo.
 */
function Invalidator() {
  const invalidate = useThree((s) => s.invalidate);
  // dois quadros: o segundo pega o que os efeitos (useEffect) atualizam logo depois da mudança
  useEffect(() => useApp.subscribe(() => invalidate(2)), [invalidate]);
  return null;
}

/** W A S D giram a vista (15° por toque); com Shift, arrastam. */
function KeyCamera() {
  const { camera, controls } = useThree();
  useEffect(() => {
    const STEP = (15 * Math.PI) / 180;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT") return;
      const st = useApp.getState();
      if (st.sheetsOpen || st.helpOpen) return;
      const k = e.key.toLowerCase();
      if (k !== "w" && k !== "a" && k !== "s" && k !== "d") return;
      const ctl = controls as unknown as { target: THREE.Vector3; update: () => void } | null;
      if (!ctl) return;
      e.preventDefault();
      const off = camera.position.clone().sub(ctl.target);
      if (e.shiftKey) {
        const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
        const up = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1);
        const oc = camera as THREE.OrthographicCamera;
        const step = oc.isOrthographicCamera ? ((oc.top - oc.bottom) / oc.zoom) * 0.08 : off.length() * 0.08;
        const d = k === "a" ? right.multiplyScalar(-step) : k === "d" ? right.multiplyScalar(step) : k === "w" ? up.multiplyScalar(step) : up.multiplyScalar(-step);
        camera.position.add(d);
        ctl.target.add(d);
      } else {
        const sph = new THREE.Spherical().setFromVector3(off);
        if (k === "a") sph.theta -= STEP;
        if (k === "d") sph.theta += STEP;
        if (k === "w") sph.phi = Math.max(0.01, sph.phi - STEP);
        if (k === "s") sph.phi = Math.min(Math.PI - 0.01, sph.phi + STEP);
        off.setFromSpherical(sph);
        camera.position.copy(ctl.target).add(off);
      }
      camera.lookAt(ctl.target);
      ctl.update();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [camera, controls]);
  return null;
}

export function Scene() {
  // nomes das faces do cubo de vistas no idioma escolhido (o cubo é desenhado na cena, fora do alcance do tradutor da página)
  const lang = useLang();
  const select = useApp((s) => s.select);
  const inertia = useApp((s) => s.inertia);
  const render = useApp((s) => s.render);
  const shadows = useApp((s) => s.shadows);
  const ortho = useApp((s) => s.ortho);
  const propsInset = usePropsInset();
  return (
    <Canvas
      frameloop="demand"
      shadows
      dpr={[1, 2]}
      camera={{ position: [PLATE_W / 2 + 230, 260, PLATE_D / 2 + 330], fov: FOV, near: 1, far: 60000 }}
      onPointerMissed={(e) => {
        // o clique que encerra um retângulo de seleção não apaga a seleção
        if (performance.now() - useApp.getState().boxEndedAt < 250) return;
        // colocando peças, o clique é da colocação: não mexe na seleção nem apaga a dica
        if (useApp.getState().tool.kind !== "select") return;
        if (!(e.shiftKey || e.ctrlKey || e.metaKey)) select(null);
      }}
      gl={{ preserveDrawingBuffer: true }}
    >
      <color attach="background" args={[sceneBackground(APPEARANCE)]} />
      <SnapshotHook />
      <ambientLight intensity={render ? 0.35 : 0.55} />
      {/* modo simples: sem reflexos do estúdio; uma luz de céu/chão deixa as peças legíveis */}
      {!render && <hemisphereLight args={["#ffffff", "#9aa3a0", 0.9]} />}
      <directionalLight
        position={[PLATE_W / 2 + 150, 520, PLATE_D / 2 + 220]}
        intensity={render ? 1.6 : 1.1}
        castShadow={shadows}
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-500}
        shadow-camera-right={500}
        shadow-camera-top={800}
        shadow-camera-bottom={-500}
        shadow-camera-far={3000}
        shadow-bias={-0.0004}
      />
      {render && <Environment resolution={256}>
        {/* fundo claro do "estúdio": dá o tom prateado ao aço */}
        <mesh scale={100} raycast={() => null}>
          <sphereGeometry args={[1, 32, 16]} />
          <meshBasicMaterial color="#9ea6aa" side={THREE.BackSide} />
        </mesh>
        <Lightformer intensity={2} position={[0, 5, -9]} scale={[10, 10, 1]} />
        <Lightformer intensity={1.2} position={[-5, 1, -1]} rotation-y={Math.PI / 2} scale={[20, 1, 1]} />
        <Lightformer intensity={1.2} position={[10, 1, 0]} rotation-y={-Math.PI / 2} scale={[20, 1, 1]} />
      </Environment>}
      <mesh visible={shadows} rotation={[-Math.PI / 2, 0, 0]} position={[PLATE_W / 2, -3.01, PLATE_D / 2]} receiveShadow raycast={() => null}>
        <planeGeometry args={[8000, 8000]} />
        <shadowMaterial opacity={0.12} />
      </mesh>
      <BoardsView />
      <ModelView />
      <GhostView />
      <SimShowView />
      <Markers />
      <LinkMark />
      <PlateMarks />
      <KitXSpots />
      <PieceDots />
      <RopeMarks />
      <ScopeMark />
      <TurningJoints />
      <ReachView />
      <NodeLocusView />
      <Placement />
      <Invalidator />
      <CameraRig />
      {/* cubo de vistas: segue a projeção da cena (paralela ou perspectiva) */}
      <CubeHelper alignment="top-right" margin={[84 + propsInset, 84]} perspective={!ortho}>
        <group scale={1.35}>
          <ViewCube
            key={lang}
            faces={["DIREITA", "ESQUERDA", "TOPO", "BASE", "FRENTE", "TRÁS"].map(tr)}
            font="600 18px Arial"
            color={DARK ? "#353d40" : "#e4e8e6"}
            textColor={DARK ? "#dfe5e3" : "#3c4644"}
            strokeColor={DARK ? "#56606a" : "#a9b2af"}
            hoverColor={DARK ? "#2f6b55" : "#bfe3d3"}
            opacity={1}
          />
        </group>
      </CubeHelper>
      {/* referência de eixos no canto inferior esquerdo; clicar num eixo olha por ele */}
      {APPEARANCE.axes && <AxisGizmo />}
      <PaletteShift />
      <Projection />
      <KeyCamera />
      <OrbitControls
        makeDefault
        enableDamping={inertia}
        // esquerdo = selecionar (clique ou retângulo); direito = girar; Shift+direito ou meio = mover; roda = zoom
        mouseButtons={{ LEFT: undefined as unknown as THREE.MOUSE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE }}
        target={[PLATE_W / 2, 40, PLATE_D / 2]}
        // sem limite de ângulo: dá para olhar a estrutura por baixo (face BASE do cubo)
        maxPolarAngle={Math.PI - 0.01}
        minPolarAngle={0.01}
        minDistance={40}
        maxDistance={12000}
        screenSpacePanning
      />
    </Canvas>
  );
}
