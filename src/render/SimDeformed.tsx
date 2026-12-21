// Estrutura deformada do cálculo (2.0.0-beta.29, regras M10–M12): a vista de engenharia do Simolar. Esferas, molas
// (curvadas: 8 trechos por mola, pela forma do cálculo), tirantes, placas e GC, com a cor de cada peça pela razão de
// uso (cinza → amarelo na metade → vermelho no rompimento) e, por baixo, a estrutura sem carga em linhas finas.
// Tudo em malhas instanciadas atualizadas a cada quadro a partir de `live` (sem passar pelo React): serve para a
// estática e para a mesa e a vibração rodando.
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import type { FemFrame, FemGeometry } from "../core/fem/engine";
import { SAMPLES } from "../core/fem/solve";
import { DARK } from "./SceneModel";

/** O que o cálculo mandou por último e a escala do movimento (escrito pela tela, lido aqui a cada quadro). */
export const femLive = { frame: null as FemFrame | null, exag: 1, rev: 0 };

const C_OK = new THREE.Color(DARK ? "#aab3b9" : "#7d8a94");
const C_MID = new THREE.Color("#f2b53c");
const C_BAD = new THREE.Color("#e03131");
const C_SLACK = new THREE.Color(DARK ? "#5b6167" : "#c3c9ce");
const C_BALL = new THREE.Color(DARK ? "#d5dade" : "#b9c0c6");

/** Cor pela razão de uso: 0 cinza, 0,5 amarelo, 1 vermelho. */
export function utilColor(r: number, out = new THREE.Color()): THREE.Color {
  if (!(r > 0)) return out.copy(C_OK);
  if (r < 0.5) return out.copy(C_OK).lerp(C_MID, r / 0.5);
  if (r < 1) return out.copy(C_MID).lerp(C_BAD, (r - 0.5) / 0.5);
  return out.copy(C_BAD);
}

const UP = new THREE.Vector3(0, 1, 0);

export function DeformedView({ geo }: { geo: FemGeometry }) {
  const nBarSeg = geo.bars.length * SAMPLES;
  const nTie = geo.ties.length;
  const balls = useRef<THREE.InstancedMesh>(null);
  const gcs = useRef<THREE.InstancedMesh>(null);
  const segs = useRef<THREE.InstancedMesh>(null);
  const ties = useRef<THREE.InstancedMesh>(null);
  const plates = useRef<THREE.Mesh>(null);
  const seen = useRef(-1);
  const supportIdx = useMemo(() => [...geo.support.keys()].filter((i) => geo.support[i]), [geo]);
  const ballIdx = useMemo(() => [...geo.support.keys()].filter((i) => !geo.support[i]), [geo]);
  const triCount = useMemo(() => geo.plates.reduce((s, p) => s + Math.max(0, p.corners.length - 2), 0), [geo]);
  const plateGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(triCount * 9), 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(triCount * 9), 3));
    return g;
  }, [triCount]);
  useEffect(() => () => plateGeo.dispose(), [plateGeo]);
  // estrutura sem carga, em linhas finas
  const restLines = useMemo(() => {
    const pts: number[] = [];
    const r = geo.rest;
    for (let b = 0; b < geo.bars.length; b++)
      for (let s = 0; s < SAMPLES; s++) {
        const o = (b * (SAMPLES + 1) + s) * 3;
        pts.push(r[o], r[o + 1], r[o + 2], r[o + 3], r[o + 4], r[o + 5]);
      }
    const t0 = geo.bars.length * (SAMPLES + 1) * 3;
    for (let t = 0; t < nTie; t++) pts.push(...r.slice(t0 + t * 6, t0 + t * 6 + 6));
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, [geo, nTie]);
  useEffect(() => () => restLines.dispose(), [restLines]);

  const m = useMemo(() => new THREE.Matrix4(), []);
  const q = useMemo(() => new THREE.Quaternion(), []);
  const pa = useMemo(() => new THREE.Vector3(), []);
  const pb = useMemo(() => new THREE.Vector3(), []);
  const dv = useMemo(() => new THREE.Vector3(), []);
  const sc = useMemo(() => new THREE.Vector3(), []);
  const col = useMemo(() => new THREE.Color(), []);

  useFrame(() => {
    const f = femLive.frame;
    if (!f || seen.current === femLive.rev) return;
    seen.current = femLive.rev;
    const e = femLive.exag;
    const P = (i: number, out: THREE.Vector3) => out.set(geo.pos[3 * i] + f.node[3 * i] * e, geo.pos[3 * i + 1] + f.node[3 * i + 1] * e, geo.pos[3 * i + 2] + f.node[3 * i + 2] * e);
    const pt = (k: number, out: THREE.Vector3) => out.set(geo.rest[3 * k] + f.points[3 * k] * e, geo.rest[3 * k + 1] + f.points[3 * k + 1] * e, geo.rest[3 * k + 2] + f.points[3 * k + 2] * e);
    const cyl = (mesh: THREE.InstancedMesh, i: number, a: THREE.Vector3, b: THREE.Vector3, r: number) => {
      dv.subVectors(b, a);
      const L = dv.length();
      q.setFromUnitVectors(UP, L > 1e-9 ? dv.divideScalar(L) : UP);
      m.compose(pa.copy(a).lerp(b, 0.5), q, sc.set(r, Math.max(L, 1e-3), r));
      mesh.setMatrixAt(i, m);
    };
    if (balls.current) {
      ballIdx.forEach((n, i) => {
        P(n, pa);
        m.compose(pa, q.identity(), sc.set(1, 1, 1));
        balls.current!.setMatrixAt(i, m);
        balls.current!.setColorAt(i, f.nodeUtil[n] >= 0.5 ? utilColor(f.nodeUtil[n], col) : col.copy(C_BALL));
      });
      balls.current.instanceMatrix.needsUpdate = true;
      if (balls.current.instanceColor) balls.current.instanceColor.needsUpdate = true;
    }
    if (gcs.current) {
      supportIdx.forEach((n, i) => {
        P(n, pa);
        m.compose(pa.setY(5.25), q.identity(), sc.set(1, 1, 1));
        gcs.current!.setMatrixAt(i, m);
        gcs.current!.setColorAt(i, f.nodeUtil[n] >= 0.5 ? utilColor(f.nodeUtil[n], col) : col.copy(C_OK));
      });
      gcs.current.instanceMatrix.needsUpdate = true;
      if (gcs.current.instanceColor) gcs.current.instanceColor.needsUpdate = true;
    }
    if (segs.current) {
      for (let b = 0; b < geo.bars.length; b++) {
        utilColor(f.memberUtil[b], col);
        for (let s = 0; s < SAMPLES; s++) {
          const k = b * (SAMPLES + 1) + s;
          pt(k, pa);
          pt(k + 1, pb);
          cyl(segs.current, b * SAMPLES + s, pa, pb, geo.bars[b].stiff ? 4.5 : 2.6);
          segs.current.setColorAt(b * SAMPLES + s, col);
        }
      }
      segs.current.instanceMatrix.needsUpdate = true;
      if (segs.current.instanceColor) segs.current.instanceColor.needsUpdate = true;
    }
    if (ties.current) {
      const k0 = geo.bars.length * (SAMPLES + 1);
      const nb = geo.bars.length;
      for (let t = 0; t < nTie; t++) {
        pt(k0 + 2 * t, pa);
        pt(k0 + 2 * t + 1, pb);
        const slack = f.axial[nb + t] <= 0;
        cyl(ties.current, t, pa, pb, slack ? 0.5 : 0.9);
        ties.current.setColorAt(t, slack ? col.copy(C_SLACK) : utilColor(Math.max(0.08, f.memberUtil[nb + t]), col));
      }
      ties.current.instanceMatrix.needsUpdate = true;
      if (ties.current.instanceColor) ties.current.instanceColor.needsUpdate = true;
    }
    if (plates.current && triCount) {
      const pos = plateGeo.getAttribute("position") as THREE.BufferAttribute;
      const cols = plateGeo.getAttribute("color") as THREE.BufferAttribute;
      let o = 0;
      geo.plates.forEach((p, pi) => {
        utilColor(f.plateUtil[pi], col);
        for (let i = 1; i + 1 < p.corners.length; i++)
          for (const c of [p.corners[0], p.corners[i], p.corners[i + 1]]) {
            P(c, pa);
            pos.setXYZ(o, pa.x, pa.y, pa.z);
            cols.setXYZ(o, col.r, col.g, col.b);
            o++;
          }
      });
      pos.needsUpdate = true;
      cols.needsUpdate = true;
      plateGeo.computeVertexNormals();
      plateGeo.computeBoundingSphere();
    }
  });

  return (
    <group>
      <lineSegments geometry={restLines} raycast={() => null}>
        <lineBasicMaterial color={DARK ? "#4b5257" : "#b9c1c6"} transparent opacity={0.7} />
      </lineSegments>
      {ballIdx.length > 0 && (
        <instancedMesh key={`b${ballIdx.length}`} ref={balls} args={[undefined, undefined, ballIdx.length]} raycast={() => null}>
          <sphereGeometry args={[7.5, 20, 12]} />
          <meshLambertMaterial />
        </instancedMesh>
      )}
      {supportIdx.length > 0 && (
        <instancedMesh key={`g${supportIdx.length}`} ref={gcs} args={[undefined, undefined, supportIdx.length]} raycast={() => null}>
          <cylinderGeometry args={[22, 22, 10.5, 28]} />
          <meshLambertMaterial />
        </instancedMesh>
      )}
      {nBarSeg > 0 && (
        <instancedMesh key={`s${nBarSeg}`} ref={segs} args={[undefined, undefined, nBarSeg]} raycast={() => null}>
          <cylinderGeometry args={[1, 1, 1, 10]} />
          <meshLambertMaterial />
        </instancedMesh>
      )}
      {nTie > 0 && (
        <instancedMesh key={`t${nTie}`} ref={ties} args={[undefined, undefined, nTie]} raycast={() => null}>
          <cylinderGeometry args={[1, 1, 1, 6]} />
          <meshBasicMaterial />
        </instancedMesh>
      )}
      {triCount > 0 && (
        <mesh ref={plates} geometry={plateGeo} raycast={() => null}>
          <meshLambertMaterial vertexColors transparent opacity={0.45} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
      )}
      <FailureMark geo={geo} />
    </group>
  );
}

/** Anel vermelho pulsando onde rompe (na frente das peças). */
function FailureMark({ geo }: { geo: FemGeometry }) {
  const ref = useRef<THREE.Group>(null);
  const p = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ clock, invalidate }) => {
    const g = ref.current;
    const f = femLive.frame;
    const c = f?.failures[0];
    if (!g) return;
    if (!f || !c) return void (g.visible = false);
    const e = femLive.exag;
    const at = (i: number) => p.set(geo.pos[3 * i] + f.node[3 * i] * e, geo.pos[3 * i + 1] + f.node[3 * i + 1] * e, geo.pos[3 * i + 2] + f.node[3 * i + 2] * e);
    if (c.where.kind === "member") {
      const bi = geo.bars.findIndex((b) => b.member === c.where.id);
      const ti = geo.ties.findIndex((b) => b.member === c.where.id);
      const k = bi >= 0 ? bi * (SAMPLES + 1) + SAMPLES / 2 : geo.bars.length * (SAMPLES + 1) + 2 * ti;
      if (bi < 0 && ti < 0) return void (g.visible = false);
      p.set(geo.rest[3 * k] + f.points[3 * k] * e, geo.rest[3 * k + 1] + f.points[3 * k + 1] * e, geo.rest[3 * k + 2] + f.points[3 * k + 2] * e);
    } else if (c.where.kind === "plate") {
      const pl = geo.plates.find((x) => x.id === c.where.id);
      if (!pl) return void (g.visible = false);
      const sum = new THREE.Vector3();
      for (const i of pl.corners) sum.add(at(i));
      p.copy(sum.divideScalar(pl.corners.length));
    } else {
      // nó (GC) ou ligação (no nó dela)
      const i = geo.nodes.indexOf(c.where.kind === "node" ? c.where.id : c.node ?? "");
      if (i < 0) return void (g.visible = false);
      at(i);
    }
    g.visible = true;
    g.position.copy(p);
    const s = 1 + 0.25 * Math.sin(clock.elapsedTime * 6);
    g.scale.setScalar(s);
    invalidate();
  });
  return (
    <group ref={ref} visible={false}>
      <mesh renderOrder={20} raycast={() => null}>
        <torusGeometry args={[16, 1.6, 10, 40]} />
        <meshBasicMaterial color="#e03131" depthTest={false} transparent opacity={0.9} />
      </mesh>
      <mesh renderOrder={20} rotation={[Math.PI / 2, 0, 0]} raycast={() => null}>
        <torusGeometry args={[16, 1.6, 10, 40]} />
        <meshBasicMaterial color="#e03131" depthTest={false} transparent opacity={0.9} />
      </mesh>
    </group>
  );
}
