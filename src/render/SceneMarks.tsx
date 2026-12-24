// Cena 3D: marcadores e referências (pontos de encaixe, guias, caminhos do mover só o nó, rótulas que giram, pontos
// verdes do Kit X, bolinhas pretas, marcas de cabo e placa). (Saiu de Scene.tsx na 2.0.0-beta.24, R6.)
import { Billboard, Line } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { catalog } from "../core/catalog";
import { turningJoints } from "../core/globalMove";
import { locusCirclePoint, locusSpherePoint } from "../core/loci";
import { componentOf, type Vec3 } from "../core/model";
import { reachPoint } from "../core/reach";
import { validateSupport } from "../core/rules";
import { markerPos } from "../core/snapping";
import { barGuidesFor, candidatesFor, globalFor, guidesFor, locusStatusFor, nodeOptionsFor, pathFor, reachFor } from "../interaction/Placement";
import { kitXSpotsFor, ropeRefsFor } from "../interaction/queries";
import { inclineOn, scopesOf, useApp, workingModel } from "../ui/store";
import { COLORS, M, toWorld } from "./units";


/**
 * Conjunto escolhido com o Tab (peça andando): halos azuis leves nas esferas que podem mexer; o resto fica parado.
 * Na estrutura toda não marca nada (tudo pode).
 */
export function ScopeMark() {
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
/** Comprimento da diagonal entre os centros das esferas (mm), pelo vão nominal dela: a referência do "frouxo". */

export function diagonalMm(code: string): number | undefined {
  const span = catalog.pieces[code]?.spanM;
  return span && span.length >= 2 ? Math.hypot(span[0], span[1]) * M : undefined;
}
/** Halo azul na esfera em destaque: a primeira de uma ligação (dois cliques) ou a que está andando sozinha. */
export function LinkMark() {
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
export function KitXSpots() {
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
export function PieceDots() {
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
export function PlateMarks() {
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
export function RopeMarks() {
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



/** Pontos verdes: onde a peça escolhida pode encaixar (só com o encaixe ligado). */
export function Markers() {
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
  const domeRef = useRef<THREE.InstancedMesh>(null);
  const invalidate = useThree((st) => st.invalidate);
  const code = tool.kind === "place" ? tool.code : null;
  // GC: pontos azuis (a um vão de barra de outra GC) e amarelos (vértice de triângulo), nos dois modos de encaixe
  const present = useApp((s) => s.history.present);
  const show = useApp((s) => s.guides);
  const adjustable = useApp((s) => s.adjustable); // desligada: os pontos das barras criadas somem
  const triAnchor = useApp((s) => s.triAnchor);
  const { blue, yellow, orange = [], dome = [], guideKeys } = useMemo((): { blue: THREE.Vector3[]; yellow: THREE.Vector3[]; orange?: THREE.Vector3[]; dome?: THREE.Vector3[]; guideKeys: Set<string> } => {
    const empty = { blue: [] as THREE.Vector3[], yellow: [] as THREE.Vector3[], orange: [] as THREE.Vector3[], dome: [] as THREE.Vector3[], guideKeys: new Set<string>() };
    let guides;
    // barras: pontos amarelos da esfera de partida (vértices de triângulos com esferas vizinhas)
    if (code && catalog.pieces[code]?.type === "bar" && tool.kind === "place" && !tool.moving) {
      if (!(show.yellow || show.dome) || !triAnchor || !model.nodes[triAnchor]) return empty;
      // roxas (4): pontos de cúpula (B7); amarelas e laranja (3): os outros, e os de cúpula com o roxo desligado
      const all = barGuidesFor(model, code, inventory, triAnchor);
      const purple = show.dome ? all.filter((x) => x.dome) : [];
      const plain = show.yellow ? all.filter((x) => x.plain && !(show.dome && x.dome)) : [];
      return {
        blue: [],
        yellow: plain.filter((x) => x.closes.length < 2).map((x) => toWorld(x.pos)),
        orange: plain.filter((x) => x.closes.length >= 2).map((x) => toWorld(x.pos)),
        dome: purple.map((x) => toWorld(x.pos)),
        guideKeys: new Set([...purple, ...plain].map((x) => x.pos.join(","))),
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, model, present, inventory, tool, show, triAnchor, adjustable]);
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
    for (const [r, list] of [[blueRef, blue], [yellowRef, yellow], [orangeRef, orange], [domeRef, dome]] as const) {
      list.forEach((p, i) => r.current?.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z)));
      if (r.current) (r.current.count = list.length), (r.current.instanceMatrix.needsUpdate = true);
    }
    // a cena só desenha sob demanda: os pontos mudaram depois do quadro, então pede outro (senão os de antes ficam)
    invalidate();
  }, [dots, rings, blue, yellow, orange, dome, invalidate]);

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
      <instancedMesh ref={domeRef} args={[undefined, undefined, 400]} raycast={() => null} frustumCulled={false}>
        <sphereGeometry args={[4.2, 14, 10]} />
        <meshBasicMaterial color={COLORS.guideDome} transparent opacity={0.95} depthTest={false} />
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
export function ReachView() {
  const tool = useApp((s) => s.tool);
  const blue = useApp((s) => s.guides.blue);
  const present = useApp((s) => s.history.present);
  const inventory = useApp((s) => s.inventory);
  const adjustable = useApp((s) => s.adjustable);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, present, inventory, adjustable]);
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
 * Rótulas que giram: com uma peça andando (duplo clique), as esferas e GC em que as molas mudam de ângulo ganham um
 * anel laranja no lugar novo. Mostra o que a estrutura dobra para a peça chegar ali.
 */
export function TurningJoints() {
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


/** pedaços seguidos de uma linha com a mesma cor (azul = pode, vermelho = não pode) */
export function runs(pts: THREE.Vector3[], ok: boolean[]): { pts: THREE.Vector3[]; ok: boolean }[] {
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
export function NodeLocusView() {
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
