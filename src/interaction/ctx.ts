// Contexto do posicionamento: câmera, tela e o estado de UM comando (Tab, ligação começada, barra livre, ponto da GC,
// retângulo). Todo estado de comando mora em `Cmd`: `freshCmd()` é o "zerar" que roda a cada troca de comando, então
// um campo novo aqui já nasce zerado na troca (era a sobra de estado que deixava o clique sem colocar a peça).
import * as THREE from "three";
import type { LocusCircle } from "../core/loci";
import type { RopeBall } from "../core/rope";
import type { Vec3 } from "../core/model";
import { BASE_Y, M } from "../render/units";
import { useApp } from "../ui/store";

export interface Cmd {
  /** GC: pontos disputados perto do cursor (o Tab recomeça quando mudam) */
  lastChoiceKey: string;
  /** GC perto da estrutura: o ponto do círculo (as opções do R recomeçam quando muda) */
  reachSpot: string;
  /** barra livre: esfera de partida e a esfera recém-criada que não vira partida até o cursor sair dela */
  freeAnchor: string | null;
  freeHold: { x: number; y: number } | null;
  /** Tab nos pontos amarelos e nas referências do caminho */
  triTab: { x: number; y: number; anchor: string | null } | null;
  nodeTab: { x: number; y: number; nodeId: string; pts: Vec3[]; labels: string[]; rings: (LocusCircle | null)[]; start: number } | null;
  /** só no movimento atual do cursor: esfera ou bolinha clicada para começar a ligação, e se o fantasma é uma ligação */
  linkPick: string | null;
  linkGhost: { moved: number; movedA?: number } | null;
  ballPick: RopeBall | null;
  /** cabo: ponto no ar sob o cursor (o clique o escolhe como primeira ponta, K10) */
  airPick: Vec3 | null;
  /** placa ajustável: a esfera sob o cursor entra (ou sai, se for a última) no contorno ao clicar */
  platePick: string | null;
  /** RC de qualquer ângulo: a mola sob o cursor vira a primeira ao clicar */
  rcPick: string | null;
  /** RC na base: a GC sob o cursor vira a escolhida ao clicar */
  rcGcPick: string | null;
  /** retângulo de seleção começado */
  boxStart: { x: number; y: number; shift: boolean } | null;
  /** ponto de encaixe atual (o R recomeça quando muda) */
  lastSpot: string | null;
}

export const freshCmd = (): Cmd => ({
  lastChoiceKey: "", reachSpot: "", freeAnchor: null, freeHold: null, triTab: null, nodeTab: null,
  linkPick: null, linkGhost: null, ballPick: null, airPick: null, platePick: null, rcPick: null, rcGcPick: null, boxStart: null, lastSpot: null,
});

/**
 * Direção da direita da tela no plano do chão (x, z do modelo), para as setas referidas a quem olha (chapas, 1.10.7).
 * A cena registra a câmera aqui; sem cena, vale o eixo x.
 */
export const view = { right: (): [number, number] => [1, 0] };

export interface Ctx {
  camera: THREE.Camera;
  el: HTMLCanvasElement;
  cmd: Cmd;
  toScreen: (v: THREE.Vector3, rect: DOMRect) => { x: number; y: number; z: number };
  insideOf: (ev: PointerEvent, rect: DOMRect) => boolean;
  /** ponto do cursor no plano horizontal da altura `yMm`; no modo 2D, no plano da estrutura (de frente), em qualquer altura */
  planeHit: (ev: PointerEvent, rect: DOMRect, yMm: number) => THREE.Vector3 | null;
  /** ponto no ar do cabo (e do anel), em módulos: na altura `y`; no modo 2D, na altura do cursor (1 M ou mais) */
  airPoint: (ev: PointerEvent, rect: DOMRect, y: number, snap: boolean) => Vec3 | null;
  rayAt: (ev: PointerEvent, rect: DOMRect) => THREE.Ray;
  toModule: (w: THREE.Vector3) => Vec3;
  markHover: (id: string | null) => void;
}

export function makeCtx(camera: THREE.Camera, el: HTMLCanvasElement): Ctx {
  const raycaster = new THREE.Raycaster();
  const ndc = (ev: PointerEvent, rect: DOMRect) =>
    new THREE.Vector2(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
  const planeHit: Ctx["planeHit"] = (ev, rect, yMm) => ctx.planeHit(ev, rect, yMm);
  const ctx: Ctx = {
    camera,
    el,
    cmd: freshCmd(),
    toScreen: (v, rect) => {
      const p = v.clone().project(camera);
      return { x: rect.left + ((p.x + 1) / 2) * rect.width, y: rect.top + ((1 - p.y) / 2) * rect.height, z: p.z };
    },
    insideOf: (ev, rect) => ev.clientX >= rect.left && ev.clientX <= rect.right && ev.clientY >= rect.top && ev.clientY <= rect.bottom,
    planeHit: (ev, rect, yMm) => {
      raycaster.setFromCamera(ndc(ev, rect), camera);
      const flat = useApp.getState().history.present.flat;
      const plane = flat === undefined ? new THREE.Plane(new THREE.Vector3(0, 1, 0), -yMm) : new THREE.Plane(new THREE.Vector3(0, 0, 1), -flat * M);
      return raycaster.ray.intersectPlane(plane, new THREE.Vector3());
    },
    airPoint: (ev, rect, y, snap) => {
      const hit = planeHit(ev, rect, BASE_Y + y * M);
      if (!hit) return null;
      const r = (v: number) => (snap ? Math.round(v) : Math.round(v * 100) / 100);
      const flat = useApp.getState().history.present.flat;
      return flat === undefined ? [r(hit.x / M), y, r(hit.z / M)] : [r(hit.x / M), Math.max(1, r((hit.y - BASE_Y) / M)), flat];
    },
    rayAt: (ev, rect) => {
      raycaster.setFromCamera(ndc(ev, rect), camera);
      return raycaster.ray.clone();
    },
    toModule: (w) => [w.x / M, (w.y - BASE_Y) / M, w.z / M],
    markHover: (id) => {
      if (useApp.getState().toolHover !== id) useApp.setState({ toolHover: id });
    },
  };
  return ctx;
}
