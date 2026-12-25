// Cenas do ambiente de ensaios do Simolar (2.0.0-beta.27): isométrica no centro (gira, mostra e recebe as cargas) e
// duas vistas travadas ao lado (planta e uma lateral A–D). As três desenham a mesma coisa: a estrutura, as chapas,
// o tampo tracejado, a rampa e a bola, as cargas e o vento.
//
// Movimento: um laço só (SimolarView) escreve em `live` e chama `redrawAll()`; cada cena lê `live` no próprio quadro
// (frameloop "demand": só desenha quando pedido). Assim a montagem por baixo não é redesenhada a cada quadro.
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree, type RootState, type ThreeEvent } from "@react-three/fiber";
import { Html, Line, OrbitControls, OrthographicCamera } from "@react-three/drei";
import { catalog } from "../core/catalog";
import type { Model, Vec3 } from "../core/model";
import { defaultDistDir, loadTotal, lumpedMasses, memberPoint, plateLoad, windForces } from "../core/sim/forces";
import { dirVector, isDist, loadTarget, nToGf, shakeDir, SIDE_OUT, worldOf, type DistLoad, type Load, type Side } from "../core/sim/setup";
import { TABLE_THICK_MM, tableRect, tableRun, type TableRun } from "../core/sim/table";
import { structureMass } from "../core/inventory";
import { sceneBackground } from "../ui/prefs";
import { useApp, workingModel } from "../ui/store";
import { analysisOn, useSim } from "../ui/simStore";
import { loadText, loadUnit } from "../ui/simLoads";
import { DeformedView } from "./SimDeformed";
import { Boards } from "./Boards";
import { APPEARANCE, DARK, GhostView, ModelGroup, SimShowView } from "./SceneModel";
import type { Look } from "./pieces/pieces";
import { toWorld } from "./units";

/* ---------- movimento compartilhado ---------- */

/** O que anda no ensaio: deslocamento da mesa (mm, mundo, já com a escala do movimento) e o centro da bola. */
export const live = { base: new THREE.Vector3(), ball: null as THREE.Vector3 | null };
const redraws = new Set<() => void>();
/** Pede um quadro novo às três cenas. */
export const redrawAll = () => redraws.forEach((f) => f());

function Redraw() {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    redraws.add(invalidate);
    return () => void redraws.delete(invalidate);
  }, [invalidate]);
  return null;
}

/** O que vai junto com a mesa: tampo, chapas, estrutura e cargas. */
function MovingRoot({ children }: { children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => ref.current?.position.copy(live.base));
  return <group ref={ref}>{children}</group>;
}

/* ---------- dados da cena ---------- */

export const useSimModel = () => useApp((s) => workingModel(s));

/** Ensaio da mesa preparado para o modelo e as escolhas de agora. */
export function useTableRun(): TableRun {
  const model = useSimModel();
  const table = useSim((s) => s.setup.table);
  return useMemo(() => tableRun(catalog, model, table, structureMass(model, catalog).g), [model, table]);
}

/** Caixa (mm, mundo) do que as vistas travadas precisam enquadrar. */
function useFrameBox(): THREE.Box3 {
  const model = useSimModel();
  const tool = useSim((s) => s.tool);
  const run = useTableRun();
  return useMemo(() => {
    const b = new THREE.Box3();
    for (const n of Object.values(model.nodes)) b.expandByPoint(toWorld(n.pos));
    const r = tableRect(catalog, model, tool === "mesa" || tool === "vibracao" ? 40 : 0);
    b.expandByPoint(new THREE.Vector3(r.x0, -3, r.z0)).expandByPoint(new THREE.Vector3(r.x1, -3, r.z1));
    if (tool === "mesa") b.expandByPoint(new THREE.Vector3(...run.top));
    if (b.isEmpty()) b.set(new THREE.Vector3(0, 0, 0), new THREE.Vector3(200, 100, 200));
    b.expandByScalar(15);
    return b;
  }, [model, tool, run]);
}

/* ---------- peças ---------- */

const LOAD_COLOR = { no: "#d6336c", barra: "#e8590c", linha: "#7048e8", placa: "#7048e8" } as const;
const WIND_COLOR = "#1c7ed6";
const SELF_COLOR = DARK ? "#9aa3a0" : "#5c6663";

/** Seta com a ponta em `at`, apontando na direção `dir` (unitária). */
function Arrow({ at, dir, len, color, width = 1.4, front = false }: { at: THREE.Vector3; dir: THREE.Vector3; len: number; color: string; width?: number; front?: boolean }) {
  const head = Math.min(len * 0.4, 4 + width * 3);
  const shaft = Math.max(0.1, len - head);
  const q = useMemo(() => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()), [dir]);
  const tail = at.clone().addScaledVector(dir, -len);
  return (
    <group position={tail} quaternion={q}>
      {/* as cargas do usuário ficam na frente das peças (como nos programas de cálculo): nunca somem atrás de uma mola */}
      <mesh position={[0, shaft / 2, 0]} raycast={() => null} renderOrder={front ? 10 : 0}>
        <cylinderGeometry args={[width, width, shaft, 8]} />
        <meshBasicMaterial color={color} depthTest={!front} />
      </mesh>
      <mesh position={[0, shaft + head / 2, 0]} raycast={() => null} renderOrder={front ? 10 : 0}>
        <coneGeometry args={[width * 2.6, head, 12]} />
        <meshBasicMaterial color={color} depthTest={!front} />
      </mesh>
    </group>
  );
}

/** Comprimento da seta (mm) para uma força em gramas-força: cresce devagar (log) para caber 1 g e 1 kg. */
const arrowLen = (g: number) => 20 + 30 * Math.log10(1 + Math.max(0, g) / 4);

const V = (v: Vec3) => new THREE.Vector3(v[0], v[1], v[2]);

/** Onde a força aparece: ponto, direção e tamanho da seta. */
function loadMarks(model: Model, l: Exclude<Load, DistLoad>): { at: THREE.Vector3; dir: THREE.Vector3; len: number }[] {
  if (l.kind === "no") {
    const n = model.nodes[l.node];
    if (!n) return [];
    const at = V(worldOf(catalog, n.pos));
    const dir = V(dirVector(l.dir));
    // a seta encosta na superfície da esfera
    return [{ at: at.addScaledVector(dir, -8), dir, len: arrowLen(l.g) }];
  }
  const p = memberPoint(catalog, model, l.member, l.t);
  if (!p) return [];
  const dir = V(dirVector(l.dir));
  return [{ at: V(p).addScaledVector(dir, -4), dir, len: arrowLen(l.g) }];
}

interface DistShape {
  dir: THREE.Vector3;
  arrows: { at: THREE.Vector3; len: number }[];
  /** contorno da carga (mm, mundo): as pontas das setas, as caudas e o preenchimento; vazio quando a carga corre ao longo da peça */
  lines: THREE.Vector3[][];
  fill: number[];
  labels: { at: THREE.Vector3; q: number }[];
}

/**
 * Desenho da carga distribuída, como nos livros: setas ao longo da peça com o tamanho pelo valor em cada ponto e as
 * caudas ligadas por uma reta (na placa, por um plano): retângulo, triângulo ou trapézio.
 */
function distShape(model: Model, l: DistLoad): DistShape | null {
  const dir = V(dirVector(l.dir));
  const peak = Math.max(l.q0, l.q1);
  const H = peak > 0 ? Math.min(60, Math.max(22, arrowLen(loadTotal(catalog, model, l)) * 0.7)) : 0;
  const up = (p: THREE.Vector3, h: number) => p.clone().addScaledVector(dir, -h);
  const tris = (...t: THREE.Vector3[]) => t.flatMap((p) => [p.x, p.y, p.z]);
  if (l.kind === "linha") {
    const p0 = memberPoint(catalog, model, l.member, 0);
    const p1 = memberPoint(catalog, model, l.member, 1);
    if (!p0 || !p1) return null;
    const [a, b] = [V(p0), V(p1)];
    const axis = b.clone().sub(a);
    const L = axis.length();
    axis.divideScalar(L);
    const n = Math.max(4, Math.min(14, Math.round(L / 13)));
    const along = Math.abs(axis.dot(dir)) > 0.95;
    // as setas param logo acima da mola; ao longo do eixo, correm ao lado dela
    const off = along ? new THREE.Vector3(0, 0, 1).cross(axis).setLength(11) : dir.clone().multiplyScalar(-9);
    const at = (t: number) => a.clone().lerp(b, t).add(off);
    const q = (t: number) => (peak > 0 ? (l.q0 + (l.q1 - l.q0) * t) / peak : 0);
    const arrows = Array.from({ length: n + (along ? 0 : 1) }, (_, i) => {
      const t = along ? (i + 0.5) / n : i / n;
      return along ? { at: at(t).addScaledVector(dir, (0.4 * L * q(t)) / n), len: (0.8 * L * q(t)) / n } : { at: at(t), len: H * q(t) };
    });
    const [A, B] = [at(0), at(1)];
    const [A2, B2] = [up(A, H * q(0)), up(B, H * q(1))];
    const tip = along ? off.clone().setLength(9) : dir.clone().multiplyScalar(-8);
    return {
      dir, arrows,
      lines: along ? [] : [[A, B, B2, A2, A]],
      fill: along ? [] : tris(A, B, B2, A, B2, A2),
      labels: l.q0 === l.q1 ? [{ at: A2.clone().lerp(B2, 0.5).add(tip), q: l.q0 }] : [{ at: A2.clone().add(tip), q: l.q0 }, { at: B2.clone().add(tip), q: l.q1 }],
    };
  }
  const w = plateLoad(catalog, model, l.plate, l.q0, l.q1, l.from);
  if (!w) return null;
  const N = V(w.normal);
  const along = Math.abs(N.dot(dir)) < 0.2;
  const off = along ? N.clone().multiplyScalar(5) : dir.clone().multiplyScalar(-4);
  const h = (q: number) => (peak > 0 ? ((along ? 14 : H) * q) / peak : 0);
  const P = w.pts.map((x) => ({ p: V(x.p).add(off), q: x.q }));
  const n = P.length;
  const mix = (s: { p: THREE.Vector3; q: number }[], k: number[]) => ({
    p: s.reduce((t, x, i) => t.addScaledVector(x.p, k[i]), new THREE.Vector3()),
    q: s.reduce((t, x, i) => t + x.q * k[i], 0),
  });
  const grid: { p: THREE.Vector3; q: number }[] = [];
  if (n === 4) {
    // malha pelos dois sentidos, com uma seta a cada 2 cm, mais ou menos
    const nu = Math.max(3, Math.min(6, Math.round(P[0].p.distanceTo(P[1].p) / 26)));
    const nv = Math.max(3, Math.min(6, Math.round(P[1].p.distanceTo(P[2].p) / 26)));
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const [u, v] = [i / nu, j / nv];
      grid.push(mix(P, [(1 - u) * (1 - v), u * (1 - v), u * v, (1 - u) * v]));
    }
  } else {
    const c = mix(P, P.map(() => 1 / n));
    grid.push(c);
    for (const r of [0.5, 1]) P.forEach((x, i) => grid.push(mix([c, x], [1 - r, r]), mix([c, x, P[(i + 1) % n]], [1 - r, r / 2, r / 2])));
  }
  const top = P.map((x) => up(x.p, h(x.q)));
  const fill: number[] = [];
  if (!along) for (let i = 1; i + 1 < n; i++) fill.push(...tris(top[0], top[i], top[i + 1]));
  // rótulos no meio do lado do início e no ponto mais longe dele
  const ends = [l.q0, l.q1].map((q) => {
    const e = P.map((x, i) => ({ x, t: top[i] })).filter(({ x }) => Math.abs(x.q - q) < 1e-6 * Math.max(1, peak));
    return e.reduce((t, x) => t.addScaledVector(x.t, 1 / e.length), new THREE.Vector3()).addScaledVector(dir, -8);
  });
  return {
    dir,
    arrows: grid.map((x) => ({ at: along ? x.p.clone().addScaledVector(dir, h(x.q) / 2) : x.p, len: h(x.q) })),
    lines: along ? [] : [[...top, top[0]], ...P.map((x, i) => [x.p, top[i]])],
    fill,
    labels: l.q0 === l.q1 ? [{ at: mix(P, P.map(() => 1 / n)).p.addScaledVector(dir, -h(l.q0) - 8), q: l.q0 }] : [{ at: ends[0], q: l.q0 }, { at: ends[1], q: l.q1 }],
  };
}

function DistMark({ l, on, labels }: { l: DistLoad; on: boolean; labels: boolean }) {
  const model = useSimModel();
  const s = useMemo(() => distShape(model, l), [model, l]);
  const geo = useMemo(() => {
    if (!s?.fill.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(s.fill, 3));
    return g;
  }, [s]);
  useEffect(() => () => geo?.dispose(), [geo]);
  if (!s) return null;
  const color = LOAD_COLOR[l.kind];
  return (
    <group>
      {geo && (
        <mesh geometry={geo} raycast={() => null} renderOrder={9}>
          <meshBasicMaterial color={color} transparent opacity={on ? 0.24 : 0.15} depthTest={false} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
      )}
      {s.lines.map((p, i) => <Line key={`${i}:${p.length}`} points={p} color={color} lineWidth={on ? 1.8 : 1.2} depthTest={false} renderOrder={10} raycast={() => null} />)}
      {s.arrows.map((a, i) => (a.len < 3 ? null : <Arrow key={i} at={a.at} dir={s.dir} len={a.len} color={color} width={on ? 1.1 : 0.8} front />))}
      {labels && s.labels.map((k, i) => (
        <Html key={i} position={k.at} center zIndexRange={[5, 0]} style={{ pointerEvents: "none" }}>
          <span className={`sim-tag${on ? " on" : ""}`} style={{ borderColor: color }}>{k.q === 0 && l.q0 !== l.q1 ? "0" : `${k.q.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} ${loadUnit(l)}`}</span>
        </Html>
      ))}
    </group>
  );
}

function LoadArrows({ labels }: { labels: boolean }) {
  const model = useSimModel();
  const loads = useSim((s) => s.setup.loads);
  const picked = useSim((s) => s.picked);
  return (
    <>
      {loads.map((l) => {
        const on = l.id === picked;
        if (isDist(l)) return <DistMark key={l.id} l={l} on={on} labels={labels} />;
        const marks = loadMarks(model, l);
        return (
          <group key={l.id}>
            {marks.map((k, i) => (
              <Arrow key={i} at={k.at} dir={k.dir} len={k.len} color={LOAD_COLOR[l.kind]} width={on ? 1.9 : 1.3} front />
            ))}
            {labels && marks[0] && (
              <Html position={marks[0].at.clone().addScaledVector(marks[0].dir, -marks[0].len - 6)} center zIndexRange={[5, 0]} style={{ pointerEvents: "none" }}>
                <span className={`sim-tag${on ? " on" : ""}`} style={{ borderColor: LOAD_COLOR[l.kind] }}>{loadText(l)}</span>
              </Html>
            )}
          </group>
        );
      })}
    </>
  );
}

/** Peso próprio: uma seta cinza em cima de cada esfera que carrega massa (as GC levam direto para a chapa). */
function SelfWeight() {
  const model = useSimModel();
  const on = useSim((s) => s.setup.selfWeight);
  const marks = useMemo(() => {
    const ms = lumpedMasses(catalog, model);
    return Object.entries(ms.node)
      .filter(([id, g]) => g > 0 && model.nodes[id]?.kind !== "support")
      .map(([id, g]) => ({ id, at: V(worldOf(catalog, model.nodes[id].pos)).add(new THREE.Vector3(0, 8.5, 0)), len: 6 + 3 * Math.sqrt(g) }));
  }, [model]);
  if (!on) return null;
  const down = new THREE.Vector3(0, -1, 0);
  return (
    <>
      {marks.map((k) => (
        <Arrow key={k.id} at={k.at} dir={down} len={k.len} color={SELF_COLOR} width={0.8} />
      ))}
    </>
  );
}

/** Vento: setas azuis em cada peça (mola, placa, esfera), na direção dele, e três setas grandes do lado de onde ele vem. */
function Wind() {
  const model = useSimModel();
  const wind = useSim((s) => s.setup.wind);
  const box = useFrameBox();
  const res = useMemo(() => windForces(catalog, model, wind.azimuth, wind.speed), [model, wind]);
  if (wind.speed <= 0) return null;
  const dir = V(res.dir);
  const c = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const reach = Math.abs(size.x * dir.x) / 2 + Math.abs(size.z * dir.z) / 2;
  const side = new THREE.Vector3(-dir.z, 0, dir.x);
  const big = 20 + wind.speed * 4;
  const span = Math.max(size.x, size.z) * 0.3;
  return (
    <>
      {[-1, 0, 1].map((k) => (
        <Arrow key={k} at={c.clone().addScaledVector(dir, -reach - 12).addScaledVector(side, k * span).setY(Math.max(20, c.y + k * size.y * 0.2))} dir={dir} len={big} color={WIND_COLOR} width={2.2} />
      ))}
      {/* o vento em cada peça (equipe 21/12): no meio de cada mola, no centro de cada placa e em cada esfera */}
      {res.parts.bars.map(({ member, f }) => {
        const m = model.members[member];
        const a = m && model.nodes[m.a];
        const b = m && model.nodes[m.b];
        const g = nToGf(Math.hypot(...f));
        if (!a || !b || g < 0.05) return null;
        const at = V(worldOf(catalog, a.pos)).lerp(V(worldOf(catalog, b.pos)), 0.5).addScaledVector(dir, -3);
        return <Arrow key={member} at={at} dir={dir} len={arrowLen(g) * 0.8} color={WIND_COLOR} width={0.9} />;
      })}
      {res.parts.plates.map(({ plate, f, at }) => {
        const g = nToGf(Math.hypot(...f));
        if (g < 0.05) return null;
        return <Arrow key={plate} at={V(at).addScaledVector(dir, -2)} dir={dir} len={arrowLen(g)} color={WIND_COLOR} width={1.3} />;
      })}
      {res.parts.spheres.map(({ node, f }) => {
        const g = nToGf(Math.hypot(...f));
        if (g < 0.05 || !model.nodes[node]) return null;
        return <Arrow key={node} at={V(worldOf(catalog, model.nodes[node].pos)).addScaledVector(dir, -8)} dir={dir} len={arrowLen(g) * 0.6} color={WIND_COLOR} width={0.7} />;
      })}
    </>
  );
}

/** Tampo da mesa: só o "tabuleiro" tracejado em volta das chapas (não é o tamanho da mesa de verdade). */
function TableOutline() {
  const model = useSimModel();
  const r = useMemo(() => tableRect(catalog, model), [model]);
  const y0 = -3.2;
  const y1 = -3 - TABLE_THICK_MM;
  const ring = (y: number): [number, number, number][] => [[r.x0, y, r.z0], [r.x1, y, r.z0], [r.x1, y, r.z1], [r.x0, y, r.z1], [r.x0, y, r.z0]];
  const color = DARK ? "#c9d1ce" : "#3c4644";
  return (
    <>
      <Line points={ring(y0)} color={color} lineWidth={1.6} dashed dashSize={10} gapSize={6} />
      <Line points={ring(y1)} color={color} lineWidth={1} dashed dashSize={6} gapSize={6} transparent opacity={0.5} />
      {[[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1]].map(([x, z], i) => (
        <Line key={i} points={[[x, y0, z], [x, y1, z]]} color={color} lineWidth={1} transparent opacity={0.5} />
      ))}
    </>
  );
}

/** Mesa vibratória: duas setas nas bordas da mesa, na direção em que ela vai e volta. */
function ShakeArrows() {
  const model = useSimModel();
  const angle = useSim((s) => s.setup.shake.angle);
  const r = useMemo(() => tableRect(catalog, model), [model]);
  const d = V(shakeDir(angle));
  const c = new THREE.Vector3((r.x0 + r.x1) / 2, -4, (r.z0 + r.z1) / 2);
  // até a borda do tampo, na direção
  const reach = Math.min(Math.abs(d.x) > 1e-6 ? (r.x1 - r.x0) / 2 / Math.abs(d.x) : Infinity, Math.abs(d.z) > 1e-6 ? (r.z1 - r.z0) / 2 / Math.abs(d.z) : Infinity);
  return (
    <>
      {[1, -1].map((k) => {
        const dir = d.clone().multiplyScalar(k);
        return <Arrow key={k} at={c.clone().addScaledVector(dir, reach - 4)} dir={dir} len={32} color={WIND_COLOR} width={2} front />;
      })}
    </>
  );
}

/** Rampa (cantoneira) e bola; a rampa fica parada no chão, a bola anda pelo `live`. */
function RampAndBall() {
  const run = useTableRun();
  const ball = useRef<THREE.Mesh>(null);
  useFrame(() => ball.current?.position.copy(live.ball ?? V(run.top)));
  const seg = (a: Vec3, b: Vec3, key: string) => {
    // a cantoneira fica um raio abaixo do centro da bola
    const pa = V(a).add(new THREE.Vector3(0, -run.ballR, 0));
    const pb = V(b).add(new THREE.Vector3(0, -run.ballR, 0));
    const d = pb.clone().sub(pa);
    const L = d.length();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.normalize());
    return (
      <mesh key={key} position={pa.clone().lerp(pb, 0.5)} quaternion={q} raycast={() => null}>
        <boxGeometry args={[L, 3, Math.max(14, run.ballR * 1.3)]} />
        <meshStandardMaterial color="#2b2f33" metalness={0.4} roughness={0.5} />
      </mesh>
    );
  };
  // só a forma da rampa (sem apoio, equipe 21/12); a bola prateada, com brilho de metal mesmo sem reflexos na cena
  return (
    <>
      {seg(run.top, run.bend, "s")}
      {seg(run.bend, run.contact, "f")}
      <mesh ref={ball} position={run.top} raycast={() => null}>
        <sphereGeometry args={[run.ballR, 40, 20]} />
        <meshPhongMaterial color="#c9cfd5" specular="#ffffff" shininess={110} />
      </mesh>
    </>
  );
}

/** A estrutura, sem os toques da montagem; o alvo da carga escolhida e o que está sob o mouse ficam marcados. */
function SimModelView() {
  const model = useSimModel();
  const moving = useApp((s) => (s.ghost?.kind === "group" ? s.ghost : s.simShow));
  const hover = useSim((s) => s.hover);
  const picked = useSim((s) => s.setup.loads.find((l) => l.id === s.picked));
  const target = picked ? loadTarget(picked) : null;
  const shown = useMemo(() => {
    if (!moving) return model;
    const keep = (id: string) => !moving.ids.has(id);
    return {
      ...model,
      nodes: Object.fromEntries(Object.entries(model.nodes).filter(([k]) => keep(k))),
      members: Object.fromEntries(Object.entries(model.members).filter(([, m]) => keep(m.a) && keep(m.b))),
      plates: Object.fromEntries(Object.entries(model.plates).filter(([, p]) => p.corners.every(keep))),
      connectors: Object.fromEntries(Object.entries(model.connectors).filter(([, c]) => keep(c.node))),
    };
  }, [model, moving]);
  const lookOf = (id: string): Look => (id === target ? "selected" : id === hover ? "hover" : "normal");
  return <ModelGroup model={shown} lookOf={lookOf} interactive={false} context={model} />;
}

/* ---------- escolher onde pôr a carga (só na isométrica) ---------- */

/** Marca a peça sob o mouse (azul) e a da carga escolhida (laranja) quando a cena mostra o cálculo. */
function TargetMarks() {
  const model = useSimModel();
  const hover = useSim((s) => s.hover);
  const picked = useSim((s) => s.setup.loads.find((l) => l.id === s.picked));
  const target = picked ? loadTarget(picked) : null;
  const where = (id: string | null): THREE.Vector3 | null => {
    if (!id) return null;
    if (model.nodes[id]) return toWorld(model.nodes[id].pos);
    const m = model.members[id];
    if (m && model.nodes[m.a] && model.nodes[m.b]) return toWorld(model.nodes[m.a].pos).lerp(toWorld(model.nodes[m.b].pos), 0.5);
    const p = model.plates[id];
    if (p) {
      const c = new THREE.Vector3();
      for (const k of p.corners) c.add(toWorld(model.nodes[k].pos));
      return c.divideScalar(p.corners.length);
    }
    return null;
  };
  const marks: [THREE.Vector3 | null, string][] = [[where(hover), "#1c7ed6"], [where(target), "#e8590c"]];
  return (
    <>
      {marks.map(([p, color], i) =>
        p ? (
          <mesh key={i} position={p} renderOrder={15} raycast={() => null}>
            <sphereGeometry args={[11, 20, 12]} />
            <meshBasicMaterial color={color} transparent opacity={0.35} depthTest={false} />
          </mesh>
        ) : null,
      )}
    </>
  );
}

const invisible = <meshBasicMaterial visible={false} />;

function PickLayer() {
  const model = useSimModel();
  const tool = useSim((s) => s.tool);
  const set = (hover: string | null) => useSim.getState().hover !== hover && useSim.setState({ hover });
  if (tool !== "forca" && tool !== "barra" && tool !== "sobrecarga") return null;
  const over = (id: string) => (e: ThreeEvent<PointerEvent>) => (e.stopPropagation(), set(id));
  const out = () => set(null);
  const add = useSim.getState().addLoad;
  const g0 = 20;
  if (tool === "forca")
    return (
      <>
        {Object.values(model.nodes).filter((n) => n.kind !== "support").map((n) => (
          <mesh key={n.id} position={toWorld(n.pos)} onPointerMove={over(n.id)} onPointerOut={out}
            onClick={(e) => (e.stopPropagation(), e.delta < 5 && add({ kind: "no", node: n.id, dir: "-Z", g: g0 }))}>
            <sphereGeometry args={[11, 12, 8]} />
            {invisible}
          </mesh>
        ))}
      </>
    );
  const bars = Object.values(model.members).filter((m) => catalog.pieces[m.code]?.type === "bar").map((m) => {
    const a = toWorld(model.nodes[m.a].pos);
    const b = toWorld(model.nodes[m.b].pos);
    const d = b.clone().sub(a);
    const L = d.length();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
    return (
      <mesh key={m.id} position={a.clone().lerp(b, 0.5)} quaternion={q} onPointerMove={over(m.id)} onPointerOut={out}
        onClick={(e) => {
          e.stopPropagation();
          if (e.delta >= 5) return;
          if (tool === "sobrecarga") return add({ kind: "linha", member: m.id, q0: 5, q1: 5, dir: defaultDistDir(catalog, model, "linha", m.id) });
          // posição do clique ao longo da barra, de 5 em 5 %
          const t = Math.round((e.point.clone().sub(a).dot(d) / (L * L)) * 20) / 20;
          add({ kind: "barra", member: m.id, t: Math.min(0.95, Math.max(0.05, t)), dir: "-Z", g: g0 });
        }}>
        <cylinderGeometry args={[6, 6, Math.max(1, L - 16), 8]} />
        {invisible}
      </mesh>
    );
  });
  if (tool === "barra") return <>{bars}</>;
  // carga distribuída: molas e placas
  return (
    <>
      {bars}
      {Object.values(model.plates).map((p) => (
        <PlatePick key={p.id} model={model} id={p.id} onOver={over(p.id)} onOut={out}
          onPick={() => add({ kind: "placa", plate: p.id, q0: 0.5, q1: 0.5, from: 0, dir: defaultDistDir(catalog, model, "placa", p.id) })} />
      ))}
    </>
  );
}

/** Placa invisível para o clique da carga distribuída (leque de triângulos pelos cantos). */
function PlatePick({ model, id, onOver, onOut, onPick }: { model: Model; id: string; onOver: (e: ThreeEvent<PointerEvent>) => void; onOut: () => void; onPick: () => void }) {
  const p = model.plates[id];
  const geo = useMemo(() => {
    const pts = p.corners.map((c) => toWorld(model.nodes[c].pos));
    const pos: number[] = [];
    for (let i = 1; i + 1 < pts.length; i++) for (const v of [pts[0], pts[i], pts[i + 1]]) pos.push(v.x, v.y, v.z);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    return g;
  }, [model, p]);
  useEffect(() => () => geo.dispose(), [geo]);
  return (
    <mesh geometry={geo} onPointerMove={onOver} onPointerOut={onOut} onClick={(e) => (e.stopPropagation(), e.delta < 5 && onPick())}>
      <meshBasicMaterial visible={false} side={THREE.DoubleSide} />
    </mesh>
  );
}

/* ---------- câmeras ---------- */

/** Vista travada (planta ou lateral): câmera paralela enquadrando a caixa; acompanha o tamanho da janela. */
function LockedCamera({ view }: { view: "plan" | Side }) {
  const frame = useFrameBox();
  // com carga, uma folga em cima para as setas não saírem cortadas na elevação
  const loaded = useSim((s) => s.setup.loads.length > 0);
  const box = useMemo(() => {
    const b = frame.clone();
    if (loaded && view !== "plan") b.max.y += 55;
    return b;
  }, [frame, loaded, view]);
  const ref = useRef<THREE.OrthographicCamera>(null);
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    const cam = ref.current;
    if (!cam) return;
    const c = box.getCenter(new THREE.Vector3());
    const s = box.getSize(new THREE.Vector3());
    const dist = 4000;
    let w: number;
    let h: number;
    if (view === "plan") {
      // de cima, com a frente (A, +z) para baixo, como nas plantas
      cam.position.set(c.x, c.y + dist, c.z);
      cam.up.set(0, 0, -1);
      w = s.x;
      h = s.z;
    } else {
      const d = SIDE_OUT[view];
      cam.position.set(c.x + d[0] * dist, c.y, c.z + d[2] * dist);
      cam.up.set(0, 1, 0);
      w = Math.abs(d[0]) > 0 ? s.z : s.x;
      h = s.y;
    }
    cam.lookAt(c);
    cam.zoom = Math.min(size.width / Math.max(w, 1), size.height / Math.max(h, 1)) * 0.86;
    cam.near = 1;
    cam.far = 20000;
    cam.updateProjectionMatrix();
    invalidate();
  }, [box, view, size, invalidate]);
  return <OrthographicCamera ref={ref} makeDefault position={[0, 4000, 0]} />;
}

/** Isométrica: enquadra ao abrir (e quando pedido) e gira com o botão direito, como na montagem. */
function IsoCamera() {
  const box = useFrameBox();
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as unknown as { target: THREE.Vector3; update: () => void } | null;
  const fitRev = useSim((s) => s.fitRev);
  // a mesa (com a rampa) e a vibração mudam o que precisa caber: reenquadra ao entrar e ao sair delas
  const frame = useSim((s) => (s.tool === "mesa" ? "mesa" : s.tool === "vibracao" ? "mesa-v" : "estrutura"));
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    if (!controls) return;
    const c = box.getCenter(new THREE.Vector3());
    const r = box.getSize(new THREE.Vector3()).length() / 2;
    const dist = r / Math.sin(((35 / 2) * Math.PI) / 180) * 1.05;
    const dir = new THREE.Vector3(1, 0.85, 1.25).normalize();
    camera.position.copy(c).addScaledVector(dir, dist);
    controls.target.copy(c);
    controls.update();
    invalidate();
    // reenquadra ao abrir, ao entrar e sair da mesa e pelo botão; mudar a estrutura não mexe na câmera
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controls, fitRev, frame]);
  return null;
}

/** Modo 2D (T7): a vista principal é a elevação de frente, paralela; o direito arrasta e a roda aproxima. */
function FlatCamera() {
  const box = useFrameBox();
  const ref = useRef<THREE.OrthographicCamera>(null);
  const controls = useThree((s) => s.controls) as unknown as { target: THREE.Vector3; update: () => void } | null;
  const size = useThree((s) => s.size);
  const fitRev = useSim((s) => s.fitRev);
  const frame = useSim((s) => (s.tool === "mesa" ? "mesa" : s.tool === "vibracao" ? "mesa-v" : "estrutura"));
  const side = useSim((s) => s.setup.table.side); // a rampa muda de lado
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    const cam = ref.current;
    if (!controls || !cam) return;
    const c = box.getCenter(new THREE.Vector3());
    const s = box.getSize(new THREE.Vector3());
    cam.position.set(c.x, c.y, c.z + 4000);
    cam.zoom = Math.min((size.width * 0.8) / Math.max(s.x, 1), (size.height * 0.62) / Math.max(s.y, 1));
    cam.updateProjectionMatrix();
    controls.target.copy(c);
    controls.update();
    invalidate();
    // como na isométrica: mudar a estrutura não mexe na câmera
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controls, fitRev, frame, side, size.width, size.height]);
  return <OrthographicCamera ref={ref} makeDefault position={[0, 0, 4000]} near={1} far={20000} />;
}

/** Gancho de teste: projeta um ponto do modelo (módulos) na tela da isométrica. */
function TestHook() {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    const w = window as unknown as { __simolador?: Record<string, unknown> };
    const project = (p: Vec3) => {
      const v = toWorld(p).add(live.base).project(camera);
      const r = gl.domElement.getBoundingClientRect();
      return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
    };
    w.__simolador = { ...(w.__simolador ?? {}), sim: { store: useSim, project } };
  }, [camera, gl]);
  return null;
}

/* ---------- a cena ---------- */

/** `capture`: a cena para exportar o ensaio (fora da tela, sem mouse): só desenha quando mandam (`advance`). */
export function SimCanvas({ view, capture }: { view: "iso" | "plan" | Side; capture?: (s: RootState) => void }) {
  const tool = useSim((s) => s.tool);
  const model = useSimModel();
  const iso = view === "iso";
  const flat = iso && model.flat !== undefined;
  const table = tool === "mesa" || tool === "vibracao";
  const analysis = useSim(analysisOn);
  const geom = useSim((s) => s.geom);
  // modelo de barras: só na estrutura calculada (na estaticidade, as peças mostram o movimento)
  const bars = useSim((s) => s.look === "barras") && analysis && !!geom;
  return (
    <Canvas
      frameloop={capture ? "never" : "demand"}
      dpr={capture ? 1 : [1, 2]}
      onCreated={capture}
      camera={iso && !flat ? { position: [400, 300, 500], fov: 35, near: 1, far: 60000 } : undefined}
      onPointerMissed={() => iso && !capture && useSim.setState({ picked: null })}
    >
      <color attach="background" args={[sceneBackground(APPEARANCE)]} />
      <ambientLight intensity={0.55} />
      <hemisphereLight args={["#ffffff", "#9aa3a0", 0.9]} />
      <directionalLight position={[300, 600, 400]} intensity={1.1} />
      {!capture && <Redraw />}
      {flat ? <FlatCamera /> : iso ? <IsoCamera /> : <LockedCamera view={view} />}
      {iso && !capture && <TestHook />}
      <MovingRoot>
        {!bars && <Boards model={model} passive />}
        {table && <TableOutline />}
        {tool === "vibracao" && <ShakeArrows />}
        {/* nos ensaios, a estrutura calculada (deformada, com as cores do esforço); na estaticidade, as peças */}
        {analysis && geom ? <DeformedView geo={geom} bars={bars} face={view === "A" || view === "C" ? "x" : view === "B" || view === "D" ? "z" : undefined} /> : <SimModelView />}
        {iso && !capture && <GhostView />}
        <SimShowView />
        <SelfWeight />
        <LoadArrows labels={iso && !capture} />
        {iso && !capture && <PickLayer />}
        {iso && !capture && analysis && <TargetMarks />}
      </MovingRoot>
      {tool === "mesa" && <RampAndBall />}
      {tool === "vento" && <Wind />}
      {iso && (
        <OrbitControls
          makeDefault
          enableDamping={false}
          mouseButtons={{ LEFT: undefined as unknown as THREE.MOUSE, MIDDLE: THREE.MOUSE.PAN, RIGHT: flat ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE }}
          enableRotate={!flat}
          maxPolarAngle={Math.PI - 0.01}
          minDistance={40}
          maxDistance={12000}
          screenSpacePanning
        />
      )}
    </Canvas>
  );
}
