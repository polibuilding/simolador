import { useThree } from "@react-three/fiber";
// Diagonais, placas e ligações em 3D. Medidas do catálogo (CC e CC90: estimadas pelas fotos da equipe, 13/11/2026).
import { useMemo } from "react";
import * as THREE from "three";
import { catalog } from "../../core/catalog";
import { continuousOutline, continuousSize } from "../../core/shapes";
import { polyTo2D, rcBaseFrame, rcBasePoints2, rcFrame, rcPoints2 } from "../../core/geom";
import type { Vec3 } from "../../core/model";
import { plateShape, type P2, type PlateShape } from "../../core/plateShape";
import { KIT_X_COLOR } from "../../core/userPieces";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { COLORS } from "../units";
import { resolvedTheme } from "../../ui/prefs";

/** tema escuro: cabos e diagonais (finos e escuros) clareiam para não sumir no fundo grafite */
const DARK = resolvedTheme() === "dark";
import { pickProps, SPHERE_R, useMaterial, type Look, type Pickable } from "./pieces";
import { ropeSpec, segmentBallOffsets, sphereEnd, type RopeEnd } from "../../core/rope";
import { useEffect, useRef } from "react";

const s = catalog.settings;
const BAR_R = s.barra_diametro_mm / 2;
const Y = new THREE.Vector3(0, 1, 0);
const v3 = (d: Vec3) => new THREE.Vector3(d[0], d[1], d[2]);

/** Matriz com eixos locais x→u, y→v, z→u×v, origem em `at`. */
function basis(at: THREE.Vector3, u: THREE.Vector3, v: THREE.Vector3) {
  const w = new THREE.Vector3().crossVectors(u, v);
  return new THREE.Matrix4().makeBasis(u, v, w).setPosition(at);
}

// ---------- Diagonal (cabo fino com terminais) ----------

/**
 * Barriga de um cabo frouxo: o cabo (comprimento `nominal`, mm, entre os centros) com as pontas mais perto que isso pende
 * numa parábola. Flecha f tal que o comprimento do arco ≈ d + 8f²/(3d) = nominal. Devolve os pontos no sistema local do
 * cabo (eixo Y = da ponta a para a b, origem no meio), já com o lado "para baixo" do mundo; null se estiver esticado.
 */
export function sagCurve(a: THREE.Vector3, b: THREE.Vector3, nominal: number, inset: number): THREE.Vector3[] | null {
  const d = a.distanceTo(b);
  const slack = nominal - d;
  if (!(slack > Math.max(0.5, 0.004 * nominal))) return null;
  const di = Math.max(1, d - 2 * inset);
  const f = Math.sqrt((3 * di * Math.min(slack, 0.5 * nominal)) / 8);
  const dir = new THREE.Vector3().subVectors(b, a).normalize();
  // "para baixo" perpendicular à corda (cabo em pé: para o lado)
  const down = new THREE.Vector3(0, -1, 0).addScaledVector(dir, dir.y);
  if (down.lengthSq() < 1e-6) down.set(1, 0, 0).addScaledVector(dir, -dir.x);
  down.normalize();
  // para o sistema local do grupo (quaternion que leva Y em `dir`)
  const inv = new THREE.Quaternion().setFromUnitVectors(Y, dir).invert();
  const dl = down.applyQuaternion(inv);
  const pts: THREE.Vector3[] = [];
  const n = 24;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const y = -di / 2 + di * t;
    pts.push(new THREE.Vector3(0, y, 0).addScaledVector(dl, 4 * f * t * (1 - t)));
  }
  return pts;
}

export function Cable({ a, b, look = "normal", nominal, color, ...p }: { a: THREE.Vector3; b: THREE.Vector3; look?: Look; nominal?: number; color?: string } & Pickable) {
  const term = s.diagonal_terminal_mm;
  const r = Math.max(0.5, s.cabo_diametro_mm / 2);
  const { mid, quat, len } = useMemo(() => {
    const dir = new THREE.Vector3().subVectors(b, a);
    return {
      mid: new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5),
      quat: new THREE.Quaternion().setFromUnitVectors(Y, dir.clone().normalize()),
      len: dir.length(),
    };
  }, [a, b]);
  // tirante criado (2.x): a cor dele (S5); preto, o padrão do Kit X, segue com a cor do cabo para não sumir no escuro
  const cable = useMaterial(look, color && color !== "#000000" ? color : DARK ? "#b4bcc1" : "#3b4146", 0.6, 0.4);
  const cap = useMaterial(look, COLORS.cap, 0.8, 0.3);
  const hit = useMemo(() => new THREE.MeshBasicMaterial({ visible: false }), []);
  const inner = len - 2 * (SPHERE_R + term);
  // frouxo (as pontas ficaram mais perto que o comprimento da diagonal): pende com barriga
  const sag = useMemo(() => {
    const pts = nominal ? sagCurve(a, b, nominal, SPHERE_R + term) : null;
    return pts ? new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, r, 6, false) : null;
  }, [a, b, nominal, r, term]);
  useEffect(() => () => sag?.dispose(), [sag]);
  return (
    <group position={mid} quaternion={quat} {...pickProps(p)}>
      {sag ? (
        <mesh material={cable} geometry={sag} />
      ) : (
        <mesh material={cable}>
          <cylinderGeometry args={[r, r, Math.max(1, inner), 8]} />
        </mesh>
      )}
      {[-1, 1].map((sg) => (
        <mesh key={sg} position={[0, sg * (len / 2 - SPHERE_R - term / 2), 0]} rotation={[0, Math.PI / 4, 0]} material={cap}>
          <boxGeometry args={[term, term, term]} />
        </mesh>
      ))}
      <mesh material={hit}>
        <cylinderGeometry args={[3.5, 3.5, Math.max(1, len - 2 * SPHERE_R), 6]} />
      </mesh>
    </group>
  );
}

// ---------- Cabo do Kit 3 (corrente de bolinhas) ----------

/**
 * Cabo entre dois centros de esfera (mm): em cada ponta a ligação de cabo (mola curta com ímã + anel) e o clip;
 * no meio, as bolinhas no passo do cabo. A sobra de menos de uma bolinha fica no esticador (dividida nas pontas).
 */
export function Rope({ a, b, ends = ["sphere", "sphere"], lead = [true, true], look = "normal", ...p }: { a: THREE.Vector3; b: THREE.Vector3; ends?: [RopeEnd, RopeEnd]; lead?: [boolean, boolean]; look?: Look } & Pickable) {
  const sp = ropeSpec(catalog);
  const conn = Number(s.cabo_ligacao_mm ?? 16);
  const clip = Number(s.cabo_clip_mm ?? 9);
  const [ea, eb] = ends;
  const { mid, quat, len, balls, first } = useMemo(() => {
    const dir = new THREE.Vector3().subVectors(b, a);
    const L = dir.length();
    const offs = segmentBallOffsets(sp, L, ea, eb);
    return {
      mid: new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5),
      quat: new THREE.Quaternion().setFromUnitVectors(Y, dir.clone().normalize()),
      len: L,
      balls: offs.length,
      first: -L / 2 + (offs[0] ?? 0),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a, b, sp.pitch, sp.end, sp.tap, sp.multi, sp.ringP, sp.ringM, ea, eb]);
  const steel = useMaterial(look, "#aeb5bb", 0.9, 0.25);
  const dark = useMaterial(look, DARK ? "#a9b2b8" : "#7c858c", 0.85, 0.3);
  const hit = useMemo(() => new THREE.MeshBasicMaterial({ visible: false }), []);
  const ref = useRef<THREE.InstancedMesh>(null);
  const invalidate = useThree((st) => st.invalidate);
  useEffect(() => {
    const m = new THREE.Matrix4();
    for (let i = 0; i < balls; i++) ref.current?.setMatrixAt(i, m.makeTranslation(0, first + i * sp.pitch, 0));
    if (ref.current) (ref.current.count = balls), (ref.current.instanceMatrix.needsUpdate = true);
    invalidate(); // desenho sob demanda: as bolinhas mudaram depois do quadro
  }, [balls, first, sp.pitch, invalidate]);
  const chainLen = Math.max(0.1, (balls - 1) * sp.pitch);
  return (
    <group position={mid} quaternion={quat} {...pickProps(p)}>
      {/* bolinhas e o arame que as une */}
      <instancedMesh ref={ref} args={[undefined, undefined, Math.max(1, balls)]} material={steel} frustumCulled={false} castShadow>
        <sphereGeometry args={[sp.ball / 2, 10, 8]} />
      </instancedMesh>
      <mesh position={[0, first + chainLen / 2, 0]} material={dark}>
        <cylinderGeometry args={[0.28, 0.28, chainLen, 5]} />
      </mesh>
      {[-1, 1].map((sg) => {
        const end = sg < 0 ? ea : eb;
        const k = sg < 0 ? 0 : 1;
        // distância `d` (mm) da ponta para dentro do cabo, na direção do meio; `from` = do centro do nó
        const fromNode = (d: number) => sg * (len / 2 - d);
        if (end === "pass" || end === "join") return null; // passa pelo ponto de cabo, ou o clip do ponto no ar une as pontas
        if (end === "tap") {
          // pendural: o clip do ponto de cabo segura a bolinha da ponta
          return <ClipBody key={sg} a={fromNode(0.6)} b={fromNode(sp.tap + 1.2)} steel={steel} dark={dark} />;
        }
        if (end === "ring-p" || end === "ring-m") {
          // anel: só o clip de cabo, preso no anel (da borda do anel até a bolinha da ponta)
          const r0 = (end === "ring-m" ? sp.ringM : sp.ringP) - clip;
          return <ClipBody key={sg} a={fromNode(r0 - 1.2)} b={fromNode(r0 + clip + 1.6)} steel={steel} dark={dark} />;
        }
        const S = SPHERE_R; // da superfície da esfera para dentro do cabo
        if (end === "multi" && !lead[k]) return null; // os cabos do mesmo clip múltiplo: CABLE C e clip desenhados uma vez só
        return (
          <group key={sg}>
            <CableConn y0={fromNode(S)} y1={fromNode(S + conn)} steel={steel} dark={dark} />
            {end === "multi" ? (
              <MultiClip y0={fromNode(S + conn - 1)} y1={fromNode(S + (sp.multi - SPHERE_R) - 0.5)} steel={steel} />
            ) : (
              <ClipBody a={fromNode(S + conn - 1.2)} b={fromNode(S + conn + clip + 1.6)} steel={steel} dark={dark} />
            )}
          </group>
        );
      })}
      <mesh material={hit}>
        <cylinderGeometry args={[3.5, 3.5, Math.max(1, len - (sphereEnd(ea) ? SPHERE_R : 0) - (sphereEnd(eb) ? SPHERE_R : 0)), 6]} />
      </mesh>
    </group>
  );
}

// ---- peças das pontas do cabo, pela forma das fotos da equipe (13/12/2026); as medidas seguem as da planilha ----

/** Mola em hélice (arame), de `r0` a `r1` de raio, ao longo de y; guardada por tamanho (muitos cabos, poucas formas). */
const coilCache = new Map<string, THREE.BufferGeometry>();
function coilGeometry(length: number, r0: number, r1: number, turns: number, wire: number): THREE.BufferGeometry {
  const key = [length, r0, r1, turns, wire].map((v) => v.toFixed(2)).join("|");
  let g = coilCache.get(key);
  if (!g) {
    class Helix extends THREE.Curve<THREE.Vector3> {
      constructor() {
        super();
      }
      getPoint(t: number, out = new THREE.Vector3()) {
        const a = t * turns * Math.PI * 2;
        const r = r0 + (r1 - r0) * t;
        return out.set(r * Math.cos(a), t * length - length / 2, r * Math.sin(a));
      }
    }
    g = new THREE.TubeGeometry(new Helix(), Math.max(24, Math.round(turns * 14)), wire, 5, false);
    coilCache.set(key, g);
  }
  return g;
}

/**
 * Ligação de cabo (CABLE C), de `y0` (encostada na esfera) a `y1`: ímã, mola cilíndrica fechada (≈ 5 mm de diâmetro)
 * e a argola na ponta, no plano do cabo.
 */
function CableConn({ y0, y1, steel, dark }: { y0: number; y1: number; steel: THREE.Material; dark: THREE.Material }) {
  const L = Math.abs(y1 - y0);
  const s = Math.sign(y1 - y0) || 1;
  const ringR = Math.min(2.2, L * 0.2);
  const magnet = 0.8;
  const springLen = Math.max(0.5, L - 2 * ringR - magnet + 0.3);
  const turns = Math.max(4, Math.round(springLen / 0.75));
  const coil = useMemo(() => coilGeometry(springLen, 2.3, 2.3, turns, 0.32), [springLen, turns]);
  return (
    <group>
      <mesh position={[0, y0 + s * (magnet / 2), 0]} material={dark}>
        <cylinderGeometry args={[2, 2, magnet, 14]} />
      </mesh>
      <mesh position={[0, y0 + s * (magnet + springLen / 2), 0]} geometry={coil} material={steel} castShadow />
      <mesh position={[0, y1 - s * ringR, 0]} rotation={[0, 0, Math.PI / 2]} material={steel}>
        <torusGeometry args={[ringR - 0.25, 0.28, 6, 18]} />
      </mesh>
    </group>
  );
}

/**
 * Clip de cabo (CABLE CLIP C), de `a` a `b`: chapa dobrada com uma janela em cada ponta (a argola passa numa; a
 * bolinha da ponta do cabo fica presa na outra), as duas ligadas por duas laterais finas.
 */
function ClipBody({ a, b, steel, dark }: { a: number; b: number; steel: THREE.Material; dark: THREE.Material }) {
  const L = Math.abs(b - a);
  const mid = (a + b) / 2;
  const sleeve = Math.min(2.4, L * 0.28);
  const s = Math.sign(b - a) || 1;
  return (
    <group position={[0, mid, 0]}>
      {[-1, 1].map((e) => (
        <mesh key={e} position={[0, e * s * (L / 2 - sleeve / 2), 0]} material={steel}>
          <boxGeometry args={[3.6, sleeve, 2.8]} />
        </mesh>
      ))}
      {[-1, 1].map((e) => (
        <mesh key={`l${e}`} position={[e * 1.6, 0, 0]} material={dark}>
          <boxGeometry args={[0.4, L, 2.8]} />
        </mesh>
      ))}
    </group>
  );
}

/**
 * Clip de múltiplos cabos (M CABLE CLIP C), de `y0` (na argola da CABLE C) a `y1`: um gancho de arame pendurado na
 * argola e uma mola cônica; as bolinhas de cada cabo ficam presas entre as espiras.
 */
function MultiClip({ y0, y1, steel }: { y0: number; y1: number; steel: THREE.Material }) {
  const L = Math.abs(y1 - y0);
  const s = Math.sign(y1 - y0) || 1;
  const hook = L * 0.35;
  const coilLen = L - hook;
  const coil = useMemo(() => coilGeometry(coilLen, 1.1, 3.1, 5, 0.3), [coilLen]);
  const hookPts = useMemo(() => [new THREE.Vector3(0, y0, 0), new THREE.Vector3(2.4, y0 + s * hook, 0), new THREE.Vector3(-2.4, y0 + s * hook, 0), new THREE.Vector3(0, y0, 0)], [y0, s, hook]);
  const hookGeom = useMemo(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hookPts, false, "catmullrom", 0), 24, 0.28, 5, false), [hookPts]);
  useEffect(() => () => hookGeom.dispose(), [hookGeom]);
  return (
    <group>
      <mesh geometry={hookGeom} material={steel} />
      <mesh position={[0, y0 + s * (hook + coilLen / 2), 0]} rotation={[s < 0 ? Math.PI : 0, 0, 0]} geometry={coil} material={steel} castShadow />
    </group>
  );
}

/** Ponto de cabo (K7): o CABLE CLIP C que prende a bolinha do cabo principal pelo furo do meio. */
/** Anel de cabo (CABLE R) no ar: um aro de aço, pequeno (RING-P) ou médio (RING-M), virado para a câmera. */
export function RopeRing({ position, code, look = "normal", ...p }: { position: THREE.Vector3; code?: string; look?: Look } & Pickable) {
  const mat = useMaterial(look, "#9aa3aa", 0.95, 0.2);
  const hit = useMemo(() => new THREE.MeshBasicMaterial({ visible: false }), []);
  const d = Number((catalog.pieces[code ?? "RING-P"]?.geometry as { lengthMm?: number } | undefined)?.lengthMm ?? 10);
  return (
    <group position={position} {...pickProps(p)}>
      <mesh material={mat} castShadow rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[d / 2, 0.9, 10, 28]} />
      </mesh>
      <mesh material={hit}>
        <sphereGeometry args={[Math.max(6, d / 2 + 2), 10, 8]} />
      </mesh>
    </group>
  );
}

export function RopeClip({ position, look = "normal", ...p }: { position: THREE.Vector3; look?: Look } & Pickable) {
  const mat = useMaterial(look, DARK ? "#a3acb2" : "#5d666d", 0.85, 0.3);
  const hit = useMemo(() => new THREE.MeshBasicMaterial({ visible: false }), []);
  return (
    <group position={position} {...pickProps(p)}>
      <mesh material={mat} castShadow>
        <boxGeometry args={[3.6, 3.6, 3.6]} />
      </mesh>
      <mesh material={hit}>
        <sphereGeometry args={[5, 10, 8]} />
      </mesh>
    </group>
  );
}

// ---------- Placa ----------

/**
 * Placa entre os cantos (centros das esferas, em mm), na ordem ao redor; do kit (retângulo) ou criada (2.x).
 * Forma pelas fotos da equipe (2.0.0-beta.14, `plateShape`): frente lisa; atrás, aba em volta, nervuras e um ímã em
 * cada canto, na face do chanfro, virado para a esfera; cantos chanfrados. Deitada, a frente lisa fica para cima.
 */
export function PlateMesh({ corners, code, flip = false, look = "normal", ...p }: { corners: THREE.Vector3[]; code: string; flip?: boolean; look?: Look } & Pickable) {
  const piece = catalog.pieces[code];
  const { body, magnets, matrix } = useMemo(() => {
    let ps = corners.map((c) => [c.x, c.y, c.z] as Vec3);
    let f = polyTo2D(ps);
    // laje: frente lisa para cima; virada (P7, Espaço): para o outro lado
    if ((f.n[1] < -0.5) !== flip) {
      ps = [...ps].reverse();
      f = polyTo2D(ps);
    }
    const shape = plateShape(catalog, code, f.pts);
    return { ...plateGeometry(shape), matrix: new THREE.Matrix4().makeBasis(new THREE.Vector3(...f.ex), new THREE.Vector3(...f.ey), new THREE.Vector3(...f.n)).setPosition(new THREE.Vector3(...f.origin)) };
  }, [corners, code, flip]);
  useEffect(() => () => (body.dispose(), magnets.dispose()), [body, magnets]);
  // placa criada no preto do Kit X: um grafite com sombra, para a aba e o miolo rebaixado aparecerem
  const color = piece?.origin === "user" && (!piece.color || piece.color === KIT_X_COLOR) ? "#454c53" : (piece?.color ?? "#e4e7e9");
  const mat = useMaterial(look, color, 0.02, 0.55);
  const magnetMat = useMaterial(look, "#4a5057", 0.5, 0.4);
  return (
    <group matrix={matrix} matrixAutoUpdate={false}>
      <mesh geometry={body} material={mat} castShadow receiveShadow {...pickProps(p)} />
      <mesh geometry={magnets} material={magnetMat} />
    </group>
  );
}

const v2 = (q: P2) => new THREE.Vector2(q[0], q[1]);

/** Junta a frente lisa, a aba, as nervuras e os blocos numa geometria só; os ímãs (nos chanfros), noutra (cor escura). */
function plateGeometry(sh: PlateShape): { body: THREE.BufferGeometry; magnets: THREE.BufferGeometry } {
  const back = Math.max(0.2, sh.t - sh.front); // altura da aba e das nervuras, atrás da frente
  const z0 = -sh.t / 2; // face de trás
  const parts: THREE.BufferGeometry[] = [];
  const front = new THREE.ExtrudeGeometry(new THREE.Shape(sh.outline.map(v2)), { depth: sh.front, bevelEnabled: false });
  front.translate(0, 0, sh.t / 2 - sh.front);
  parts.push(front);
  const rim = new THREE.Shape(sh.outline.map(v2));
  rim.holes.push(new THREE.Path(sh.inner.map(v2)));
  const rimG = new THREE.ExtrudeGeometry(rim, { depth: back, bevelEnabled: false });
  rimG.translate(0, 0, z0);
  parts.push(rimG);
  for (const [a, b] of sh.ribs) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const g = new THREE.BoxGeometry(L, sh.rib, back);
    g.rotateZ(Math.atan2(b[1] - a[1], b[0] - a[0]));
    g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z0 + back / 2);
    parts.push(g);
  }
  for (const q of sh.blocks) {
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(q.map(v2)), { depth: back, bevelEnabled: false });
    g.translate(0, 0, z0);
    parts.push(g);
  }
  const body = mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)))!;
  parts.forEach((g) => g.dispose());
  // ímãs na face do chanfro de cada canto, virados para a esfera (só a tampinha aparece, rente à lateral)
  const mags = sh.magnets.map(([x, y], i) => {
    const [dx, dy] = sh.magnetDirs[i];
    const g = new THREE.CylinderGeometry(sh.magnetD / 2, sh.magnetD / 2, 0.3, 16);
    g.rotateZ(Math.atan2(dy, dx) - Math.PI / 2); // eixo do cilindro (y) para fora do canto
    g.translate(x + dx * 0.1, y + dy * 0.1, 0);
    return g.toNonIndexed();
  });
  const magnets = mags.length ? mergeGeometries(mags)! : new THREE.BufferGeometry();
  mags.forEach((g) => g.dispose());
  return { body, magnets };
}

// ---------- Ligações ----------

function extruded(points: [number, number][], depth: number) {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  g.translate(0, 0, -depth / 2); // centrada no plano das barras
  return g;
}

/**
 * Forma e posição de uma ligação rígida (RC entre molas, RC na base, CC/CC90), com a esfera em `at`: a mesma da
 * montagem e do Simolar (lá, girada com a ponta da mola que deforma).
 */
export function connectorShape(
  c: { code: string; dirs: Vec3[]; base?: boolean; side?: Vec3 },
  at: THREE.Vector3 = new THREE.Vector3(),
): { matrix: THREE.Matrix4; geom: THREE.BufferGeometry } {
  if (c.code === "CC" || c.code === "CC90") {
    const axis = c.dirs[0];
    const u = v3(axis);
    // lado da esfera onde a peça fica (escolhido ao colocar; arquivos antigos: para cima, ou +x em pilares)
    const side = c.side ? v3(c.side) : Math.abs(axis[1]) > 0.5 ? new THREE.Vector3(1, 0, 0) : Y.clone();
    return { matrix: basis(at, u, side), geom: extruded(continuousOutline(catalog, c.code), continuousSize(catalog, c.code).thickness) };
  }
  const leg = s.rc90_cateto_mm;
  const t = s.rc90_espessura_mm;
  // base: x = lado da GC, y = para cima; entre molas: x = dirs[0], y = perpendicular no plano das duas (qualquer ângulo)
  const a = BAR_R;
  if (c.base) {
    const top = s.gc_altura_mm - s.gc_centro_esfera_mm; // topo da GC em relação ao centro da esfera
    const f = rcBaseFrame(c.dirs); // mola em pé (RC90) ou inclinada (RC de qualquer ângulo, 2.x)
    return { matrix: basis(at, v3(f.u), v3(f.v)), geom: extruded(rcBasePoints2(a, top, leg, f.c, f.s), t) };
  }
  const f = rcFrame(c.dirs[0], c.dirs[1]);
  return { matrix: basis(at, v3(f.u), v3(f.w)), geom: extruded(rcPoints2(SPHERE_R, a, leg, f.cos, f.sin), t) };
}

export function RigidConnector({
  at, dirs, base, color, look = "normal", ...p
}: { at: THREE.Vector3; dirs: Vec3[]; base?: boolean; color?: string; look?: Look } & Pickable) {
  const { matrix, geom } = useMemo(() => connectorShape({ code: "RC90", dirs, base }, at), [at, dirs, base]);
  const mat = useMaterial(look, color ?? "#cfd3d6", 0.05, 0.5);
  return <mesh geometry={geom} material={mat} matrix={matrix} matrixAutoUpdate={false} castShadow {...pickProps(p)} />;
}

/** CC / CC90: sobre a esfera, nas duas molas alinhadas; a CC90 também pode ir em cruz por cima de uma CC, nas molas do outro par (a fenda passa pela CC). */
export function ContinuousConnector({
  at, axis, side: sideIn, code, look = "normal", ...p
}: { at: THREE.Vector3; axis: Vec3; side?: Vec3; code: string; look?: Look } & Pickable) {
  const tall = code === "CC90";
  const { matrix, geom } = useMemo(() => connectorShape({ code, dirs: [axis], side: sideIn }, at), [at, axis, code, sideIn]);
  const mat = useMaterial(look, tall ? "#c4c9cd" : "#d6dadd", 0.05, 0.5);
  return <mesh geometry={geom} material={mat} matrix={matrix} matrixAutoUpdate={false} castShadow {...pickProps(p)} />;
}
