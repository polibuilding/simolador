import { Environment, GizmoHelper, GizmoViewport, Lightformer, OrbitControls } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { boardCorners } from "../core/boards";
import { catalog } from "../core/catalog";
import { boardsOf } from "../core/model";
import { Placement } from "../interaction/Placement";
import { tr, useLang } from "../ui/i18n";
import { sceneBackground } from "../ui/prefs";
import { flatOn, panelOpen, useApp, useDisplayModel } from "../ui/store";
import { Boards } from "./Boards";
import { GizmoHelper as CubeHelperRaw } from "./gizmo/CubeHelper";
import { GizmoViewcube as ViewCubeRaw } from "./gizmo/ViewCube";
import { KitXSpots, LinkMark, Markers, NodeLocusView, PieceDots, PlateMarks, ReachView, RopeMarks, ScopeMark, TurningJoints } from "./SceneMarks";
import { APPEARANCE, DARK, GhostView, ModelView, SimShowView } from "./SceneModel";
import { SnapshotHook } from "./snapshot";
import { M, PLATE_D, PLATE_W, toWorld } from "./units";

/** Chapas (nas pranchas de algumas chapas, só elas aparecem, para a foto da capa). */
function BoardsView() {
  const model = useDisplayModel();
  return <Boards model={model} />;
}

/** Câmera: enquadrar a estrutura e vistas prontas (A = frente, B = esquerda, topo). */
function CameraRig() {
  const cmd = useApp((s) => s.camera);
  const flat = useApp(flatOn);
  const wasFlat = useRef(flat);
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
    // 2D: altura para começar a montar, mesmo com a chapa vazia
    if (flat) box.expandByPoint(new THREE.Vector3(box.min.x, 13 * M, box.min.z));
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
    // modo 2D: sempre exatamente de frente (vista A); de volta ao 3D, a isométrica
    const dir = flat ? new THREE.Vector3(0, 0, 1) : dirs[wasFlat.current ? "iso" : cmd.view].normalize();
    wasFlat.current = flat;
    ctl.target.copy(center);
    camera.position.copy(center.clone().add(dir.multiplyScalar(dist)));
    if (ortho) {
      // paralela: o zoom faz a esfera que envolve a estrutura caber na tela
      const c = camera as THREE.OrthographicCamera;
      c.zoom = Math.min(size.width, size.height) / (2 * radius);
      if (flat) {
        // 2D: a estrutura enche a parte livre da tela (entre a paleta e o resumo, acima da barra de baixo)
        const st = useApp.getState();
        const s = box.getSize(new THREE.Vector3());
        const w = Math.max(200, size.width - (st.paletteMini ? 0 : PALETTE_W) - (panelOpen(st) ? PROPS_W : 0) - 60);
        c.zoom = Math.min(w / s.x, Math.max(160, size.height - 170) / s.y);
        const down = 25 / c.zoom;
        ctl.target.y -= down;
        camera.position.y -= down;
      }
    }
    camera.updateProjectionMatrix();
    ctl.update();
  }, [cmd, camera, controls, flat]);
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
  const ortho = useApp((s) => s.ortho || flatOn(s));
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
    // no 2D quem posiciona a vista é o CameraRig (exatamente de frente)
    if (flatOn(useApp.getState())) return void (pending.current = null);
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
      if (st.sheetsOpen || st.simOpen || st.helpOpen) return;
      const k = e.key.toLowerCase();
      if (k !== "w" && k !== "a" && k !== "s" && k !== "d") return;
      const ctl = controls as unknown as { target: THREE.Vector3; update: () => void } | null;
      if (!ctl) return;
      e.preventDefault();
      const off = camera.position.clone().sub(ctl.target);
      if (e.shiftKey || flatOn(st)) {
        // no 2D não há giro: WASD arrasta a vista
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
  const flat = useApp(flatOn);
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
      {!flat && <CubeHelper alignment="top-right" margin={[84 + propsInset, 84]} perspective={!ortho}>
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
      </CubeHelper>}
      {/* referência de eixos no canto inferior esquerdo; clicar num eixo olha por ele */}
      {APPEARANCE.axes && !flat && <AxisGizmo />}
      <PaletteShift />
      <Projection />
      <KeyCamera />
      <OrbitControls
        makeDefault
        enableDamping={inertia}
        // esquerdo = selecionar (clique ou retângulo); direito = girar; Shift+direito ou meio = mover; roda = zoom
        mouseButtons={{ LEFT: undefined as unknown as THREE.MOUSE, MIDDLE: THREE.MOUSE.PAN, RIGHT: flat ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE }}
        enableRotate={!flat}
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
