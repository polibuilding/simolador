// Estrutura deformada do cálculo (2.0.0-beta.29, regras M10–M12): a vista de engenharia do Simolar. Esferas, molas
// (curvadas: 8 trechos por mola, pela forma do cálculo), tirantes, placas e GC. Desde a 3.1.2, molas e tirantes têm a cor
// da força normal (vermelho = compressão, cinza = nada, azul = tração); o que solta fica vermelho com o anel. E, por baixo, a estrutura sem carga em linhas finas.
// Tudo em malhas instanciadas atualizadas a cada quadro a partir de `live` (sem passar pelo React): serve para a
// estática e para a mesa e a vibração rodando.
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import type { FemFrame, FemGeometry } from "../core/fem/engine";
import { SAMPLES } from "../core/fem/solve";
import { DARK } from "./SceneModel";
import { connectorShape } from "./pieces/more";

/** O que o cálculo mandou por último, a escala do movimento, a maior força normal do ensaio e as
 * pontas da barra de cores: compressão e tração (escrito pela tela, lido aqui a cada quadro). */
export const femLive = { frame: null as FemFrame | null, exag: 1, rev: 0, axialMax: 0, lim: [0, 0] as [number, number] };

const C_OK = new THREE.Color(DARK ? "#aab3b9" : "#7d8a94");
const C_BAD = new THREE.Color("#e03131");
const C_SLACK = new THREE.Color(DARK ? "#5b6167" : "#c3c9ce");
const C_BALL = new THREE.Color(DARK ? "#d5dade" : "#b9c0c6");
/** modelo de barras: nós e apoios em tinta, como num desenho de análise estrutural */
const C_INK = new THREE.Color(DARK ? "#d5dade" : "#333c3a");
/** força normal: vermelho = compressão, azul = tração (3.1.2). As mesmas da barra de cores (`--sim-axial`) */
const C_COMP = new THREE.Color("#d6352b");
const C_TENS = new THREE.Color(DARK ? "#4a90f0" : "#1f63cf");
/** ligações rígidas (RC, CC): cinza, como as peças de verdade (equipe 23/12); a que solta fica vermelha */
export const CONN_HEX = DARK ? "#d3d8db" : "#a7b0b5";
const C_CONN = new THREE.Color(CONN_HEX);

/** Cor pela força normal `n` (N; + tração), entre as pontas da barra de cores (compressão, tração). */
function axialColor(n: number, lim: [number, number], out: THREE.Color): THREE.Color {
  const max = lim[n < 0 ? 0 : 1];
  const r = max > 0 ? Math.max(-1, Math.min(1, n / max)) : 0;
  return out.copy(C_OK).lerp(r < 0 ? C_COMP : C_TENS, Math.abs(r));
}

const UP = new THREE.Vector3(0, 1, 0);

/**
 * `bars`: modelo de barras (equipe 23/12), como num programa de análise estrutural: molas em linhas finas, esferas
 * em pontinhos (rótulas), GC como triângulo de apoio, RC/CC como o canto cheio do nó rígido, placas bem claras.
 */
export function DeformedView({ geo, bars = false }: { geo: FemGeometry; bars?: boolean }) {
  const nBarSeg = geo.bars.length * SAMPLES;
  const nTie = geo.ties.length;
  const balls = useRef<THREE.InstancedMesh>(null);
  const gcs = useRef<THREE.InstancedMesh>(null);
  const segs = useRef<THREE.InstancedMesh>(null);
  const ties = useRef<THREE.InstancedMesh>(null);
  const plates = useRef<THREE.Mesh>(null);
  const seen = useRef(-1);
  const invalidate = useThree((s) => s.invalidate);
  // trocar entre peças e barras: redesenha com o mesmo resultado
  useEffect(() => {
    seen.current = -1;
    invalidate();
  }, [bars, invalidate]);
  const supportIdx = useMemo(() => [...geo.support.keys()].filter((i) => geo.support[i]), [geo]);
  const ballIdx = useMemo(() => [...geo.support.keys()].filter((i) => !geo.support[i]), [geo]);
  const triCount = useMemo(() => geo.plates.reduce((s, p) => s + Math.max(0, p.corners.length - 2), 0), [geo]);
  // ligações rígidas: RC = 1 triângulo, CC = trapézio (2 triângulos); só as que pegam nas molas certas
  const connList = useMemo(() => geo.conns.map((c, i) => ({ ...c, i })).filter((c) => c.ends.length === (c.kind === "base" ? 1 : 2)), [geo]);
  const connTris = useMemo(() => (bars ? connList.reduce((s, c) => s + (c.kind === "cc" ? 2 : 1), 0) : 0), [connList, bars]);
  const conns = useRef<THREE.Mesh>(null);
  const connGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(connTris * 9), 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(connTris * 9), 3));
    return g;
  }, [connTris]);
  useEffect(() => () => connGeo.dispose(), [connGeo]);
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
  const cv = useMemo(() => Array.from({ length: 8 }, () => new THREE.Vector3()), []);
  // modo peças: a RC e a CC de verdade (a forma da montagem), giradas com a ponta da mola
  const pieces = useMemo(() => {
    if (bars) return [];
    const rest = (e: { bar: number; atA: boolean }) => {
      const k = e.bar * (SAMPLES + 1) + (e.atA ? 0 : SAMPLES);
      const k2 = e.atA ? k + 1 : k - 1;
      return new THREE.Vector3(geo.rest[3 * k2] - geo.rest[3 * k], geo.rest[3 * k2 + 1] - geo.rest[3 * k + 1], geo.rest[3 * k2 + 2] - geo.rest[3 * k + 2]).normalize();
    };
    return connList
      .filter((c) => c.dirs.length)
      .map((c) => {
        const { matrix, geom } = connectorShape({ code: c.code, dirs: c.dirs, base: c.base, side: c.side });
        const mat = new THREE.MeshStandardMaterial({ color: C_CONN, metalness: 0.05, roughness: 0.55 });
        return { c, rot: matrix, geom, mat, restDir: rest(c.ends[0]) };
      });
  }, [connList, bars, geo]);
  useEffect(() => () => pieces.forEach((p) => (p.geom.dispose(), p.mat.dispose())), [pieces]);
  const pieceRefs = useRef<(THREE.Mesh | null)[]>([]);
  const qd = useMemo(() => new THREE.Quaternion(), []);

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
        balls.current!.setColorAt(i, f.nodeUtil[n] >= 1 ? col.copy(C_BAD) : col.copy(bars ? C_INK : C_BALL));
      });
      balls.current.instanceMatrix.needsUpdate = true;
      if (balls.current.instanceColor) balls.current.instanceColor.needsUpdate = true;
    }
    if (gcs.current) {
      supportIdx.forEach((n, i) => {
        P(n, pa);
        // barras: o triângulo de apoio com a ponta no centro da esfera; peças: a GC na chapa
        m.compose(bars ? pa.setY(pa.y - 6) : pa.setY(5.25), q.identity(), sc.set(1, 1, 1));
        gcs.current!.setMatrixAt(i, m);
        gcs.current!.setColorAt(i, f.nodeUtil[n] >= 1 ? col.copy(C_BAD) : col.copy(bars ? C_INK : C_OK));
      });
      gcs.current.instanceMatrix.needsUpdate = true;
      if (gcs.current.instanceColor) gcs.current.instanceColor.needsUpdate = true;
    }
    if (segs.current) {
      for (let b = 0; b < geo.bars.length; b++) {
        axialColor(f.axial[b], femLive.lim, col);
        for (let s = 0; s < SAMPLES; s++) {
          const k = b * (SAMPLES + 1) + s;
          pt(k, pa);
          pt(k + 1, pb);
          cyl(segs.current, b * SAMPLES + s, pa, pb, bars ? (geo.bars[b].stiff ? 1.8 : 1.1) : geo.bars[b].stiff ? 4.5 : 2.6);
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
        cyl(ties.current, t, pa, pb, bars ? (slack ? 0.3 : 0.55) : slack ? 0.5 : 0.9);
        ties.current.setColorAt(t, slack ? col.copy(C_SLACK) : axialColor(f.axial[nb + t], femLive.lim, col));
      }
      ties.current.instanceMatrix.needsUpdate = true;
      if (ties.current.instanceColor) ties.current.instanceColor.needsUpdate = true;
    }
    if (pieces.length) {
      pieces.forEach((pc, i) => {
        const mesh = pieceRefs.current[i];
        if (!mesh) return;
        const e = pc.c.ends[0];
        const k = e.bar * (SAMPLES + 1) + (e.atA ? 0 : SAMPLES);
        pt(k, pa);
        pt(e.atA ? k + 1 : k - 1, pb);
        dv.subVectors(pb, pa).normalize();
        qd.setFromUnitVectors(pc.restDir, dv);
        P(pc.c.node, pa);
        mesh.matrix.compose(pa, qd, sc.set(1, 1, 1)).multiply(pc.rot);
        pc.mat.color.copy((f.connUtil?.[pc.c.i] ?? 0) >= 1 ? C_BAD : C_CONN);
      });
    }
    if (conns.current && connTris) {
      const pos = connGeo.getAttribute("position") as THREE.BufferAttribute;
      const cols = connGeo.getAttribute("color") as THREE.BufferAttribute;
      const [c, d1, d2, s1, v0, v1, v2, v3] = cv;
      const R = geo.ballR;
      let o = 0;
      const put = (v: THREE.Vector3) => {
        pos.setXYZ(o, v.x, v.y, v.z);
        cols.setXYZ(o, col.r, col.g, col.b);
        o++;
      };
      // direção da ponta da mola depois de deformar: do nó ao ponto seguinte (dentro do trecho rígido da ligação)
      const endDir = (e: { bar: number; atA: boolean }, out: THREE.Vector3) => {
        const k = e.bar * (SAMPLES + 1) + (e.atA ? 0 : SAMPLES);
        pt(k, pa);
        pt(e.atA ? k + 1 : k - 1, pb);
        return out.subVectors(pb, pa).normalize();
      };
      connList.forEach((cn) => {
        col.copy((f.connUtil?.[cn.i] ?? 0) >= 1 ? C_BAD : C_CONN);
        P(cn.node, c);
        endDir(cn.ends[0], d1);
        if (cn.kind === "base") d2.set(...((cn.side ?? [1, 0, 0]) as [number, number, number])).normalize();
        else endDir(cn.ends[1], d2);
        if (bars) {
          // nó rígido: o canto cheio entre as duas barras (ou a barra e a chapa), junto ao nó
          const a = 9;
          if (cn.kind === "cc") {
            s1.set(...((cn.side ?? [0, 1, 0]) as [number, number, number]));
            s1.addScaledVector(d1, -s1.dot(d1)).normalize();
            v0.copy(c).addScaledVector(d1, a);
            v1.copy(c).addScaledVector(d2, a);
            v2.copy(c).addScaledVector(s1, 3).addScaledVector(d2, a);
            v3.copy(c).addScaledVector(s1, 3).addScaledVector(d1, a);
            put(v0); put(v1); put(v2);
            put(v0); put(v2); put(v3);
          } else {
            v1.copy(c).addScaledVector(d1, a);
            v2.copy(c).addScaledVector(d2, a);
            put(c); put(v1); put(v2);
          }
        } else if (cn.kind === "cc") {
          // trapézio do lado da peça: borda de dentro junto à esfera, de fora com o comprimento dela (≈ 44 mm)
          s1.set(...((cn.side ?? [0, 1, 0]) as [number, number, number]));
          s1.addScaledVector(d1, -s1.dot(d1)).normalize();
          const a = R * 0.55, w = 9.6, h = R * 0.9, H = 22;
          v0.copy(c).addScaledVector(s1, a).addScaledVector(d1, h);
          v1.copy(c).addScaledVector(s1, a + w).addScaledVector(d1, H);
          v2.copy(c).addScaledVector(s1, a + w).addScaledVector(d2, H);
          v3.copy(c).addScaledVector(s1, a).addScaledVector(d2, h);
          put(v0); put(v1); put(v2);
          put(v0); put(v2); put(v3);
        } else {
          // RC: triângulo no canto entre as duas molas (ou a mola e a chapa), ao lado delas
          const L = R + geo.rcLeg, off = 3;
          v0.copy(d1).add(d2).normalize().multiplyScalar(R * 0.8).add(c);
          v1.copy(c).addScaledVector(d1, L).addScaledVector(d2, off);
          v2.copy(c).addScaledVector(d2, L).addScaledVector(d1, off);
          put(v0); put(v1); put(v2);
        }
      });
      pos.needsUpdate = true;
      cols.needsUpdate = true;
      connGeo.computeVertexNormals();
      connGeo.computeBoundingSphere();
    }
    if (plates.current && triCount) {
      const pos = plateGeo.getAttribute("position") as THREE.BufferAttribute;
      const cols = plateGeo.getAttribute("color") as THREE.BufferAttribute;
      let o = 0;
      geo.plates.forEach((p, pi) => {
        col.copy(f.plateUtil[pi] >= 1 ? C_BAD : C_OK);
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
          <sphereGeometry args={[bars ? 2.6 : 7.5, 20, 12]} />
          <meshLambertMaterial />
        </instancedMesh>
      )}
      {supportIdx.length > 0 && (
        <instancedMesh key={`g${supportIdx.length}${bars}`} ref={gcs} args={[undefined, undefined, supportIdx.length]} raycast={() => null}>
          {bars ? <coneGeometry args={[7, 12, 3]} /> : <cylinderGeometry args={[22, 22, 10.5, 28]} />}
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
          <meshLambertMaterial vertexColors transparent opacity={bars ? 0.18 : 0.45} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
      )}
      {pieces.map((pc, i) => (
        <mesh key={pc.c.id} ref={(m) => (pieceRefs.current[i] = m)} geometry={pc.geom} material={pc.mat} matrixAutoUpdate={false} raycast={() => null} />
      ))}
      {connTris > 0 && (
        <mesh ref={conns} geometry={connGeo} renderOrder={2} raycast={() => null}>
          <meshLambertMaterial vertexColors side={THREE.DoubleSide} polygonOffset polygonOffsetFactor={-1} />
        </mesh>
      )}
      <FailureMark geo={geo} />
    </group>
  );
}

/** Anel vermelho pulsando onde rompe (na frente das peças). Pulsa a ~8 quadros por segundo nos primeiros segundos e
 * depois fica parado: redesenhar a cena inteira a cada quadro só para o anel pesava em estrutura grande. */
function FailureMark({ geo }: { geo: FemGeometry }) {
  const ref = useRef<THREE.Group>(null);
  const p = useMemo(() => new THREE.Vector3(), []);
  const invalidate = useThree((s) => s.invalidate);
  const since = useRef(0);
  useEffect(() => {
    const id = setInterval(() => {
      const c = femLive.frame?.failures[0];
      if (!c) return void (since.current = 0);
      since.current ||= performance.now();
      if (performance.now() - since.current < 4000) invalidate();
    }, 125);
    return () => clearInterval(id);
  }, [invalidate]);
  useFrame(({ clock }) => {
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
    const pulsing = since.current > 0 && performance.now() - since.current < 4000;
    g.scale.setScalar(pulsing ? 1 + 0.25 * Math.sin(clock.elapsedTime * 6) : 1.15);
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
