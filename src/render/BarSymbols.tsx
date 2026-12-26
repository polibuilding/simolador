// Vista Barras do Simolar: os símbolos da resistência dos materiais (M19). Apoio fixo = triângulo; engaste = linha de
// chão com hachura; apoio móvel = triângulo sobre roletes (só a GC que o cálculo diz que escorrega); rótula = círculo
// vazado. Cada apoio é desenhado no plano vertical em que vale: a elevação de frente mostra o do plano dela.
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { FemGeometry } from "../core/fem/engine";
import { SAMPLES } from "../core/fem/report";
import { barSymbols } from "../core/sim/symbols";
import { sceneBackground } from "../ui/prefs";
import { APPEARANCE, DARK } from "./SceneModel";
import { femLive } from "./SimDeformed";

const INK = new THREE.Color(DARK ? "#d5dade" : "#333c3a");
const BAD = new THREE.Color("#e03131");
/** traço dos símbolos e raio da rótula (mm) */
const T = 0.75;
const R = 2.3;

/** Traços (no plano XY) como barrinhas finas: aparecem de frente e, de cima, viram uma linha. */
function strokes(segs: [number, number, number, number][], discs: [number, number, number][] = []): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = segs.map(([x0, y0, x1, y1]) => {
    const g = new THREE.BoxGeometry(Math.hypot(x1 - x0, y1 - y0) + T, T, T).toNonIndexed();
    g.rotateZ(Math.atan2(y1 - y0, x1 - x0));
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, 0);
    return g;
  });
  for (const [x, y, r] of discs) parts.push(new THREE.TorusGeometry(r, T / 2, 6, 20).toNonIndexed().translate(x, y, 0) as THREE.BufferGeometry);
  return mergeGeometries(parts)!;
}
/** linha de chão com a hachura embaixo */
const ground = (y: number, half: number): [number, number, number, number][] => [
  [-half, y, half, y],
  ...Array.from({ length: 6 }, (_, i): [number, number, number, number] => {
    const x = -half + ((i + 0.9) * 2 * half) / 6;
    return [x, y, x - 3, y - 3.4];
  }),
];
/** triângulo com o vértice no centro da esfera (a rótula o cobre) */
const triangle = (h: number): [number, number, number, number][] => [[0, 0, -7, -h], [0, 0, 7, -h], [-7, -h, 7, -h]];
const shapes = () => ({
  fixo: strokes([...triangle(11.5), ...ground(-11.5, 10)]),
  movel: strokes([...triangle(9.5), ...ground(-13.4, 10)], [[-4, -11.4, 1.6], [4, -11.4, 1.6]]),
  engaste: strokes([...ground(0, 10), [-10, -T * 0.6, 10, -T * 0.6]]),
});

/** `face`: elevação travada (olhando ao longo de z ou de x): só os apoios do plano que ela mostra de frente. */
export function BarSymbols({ geo, face }: { geo: FemGeometry; face?: "x" | "z" }) {
  const { supports, hinges } = useMemo(() => {
    const s = barSymbols(geo);
    return face ? { ...s, supports: s.supports.filter((p) => Math.abs(face === "x" ? Math.cos(p.yaw) : Math.sin(p.yaw)) > 0.3) } : s;
  }, [geo, face]);
  const geoms = useMemo(shapes, []);
  useEffect(() => () => Object.values(geoms).forEach((g) => g.dispose()), [geoms]);
  const refs = useRef<Record<"fixo" | "movel" | "engaste" | "ring" | "hole", THREE.InstancedMesh | null>>({ fixo: null, movel: null, engaste: null, ring: null, hole: null });
  const seen = useRef(-1);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    seen.current = -1;
    invalidate();
  }, [geo, invalidate]);
  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion(), p: new THREE.Vector3(), a: new THREE.Vector3(), b: new THREE.Vector3(), s: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0) }), []);

  useFrame(() => {
    const f = femLive.frame;
    if (!f || seen.current === femLive.rev) return;
    seen.current = femLive.rev;
    const e = femLive.exag;
    const { m, q, p, a, b, s, up } = tmp;
    const at = (i: number, out: THREE.Vector3) => out.set(geo.pos[3 * i] + f.node[3 * i] * e, geo.pos[3 * i + 1] + f.node[3 * i + 1] * e, geo.pos[3 * i + 2] + f.node[3 * i + 2] * e);
    const pt = (k: number, out: THREE.Vector3) => out.set(geo.rest[3 * k] + f.points[3 * k] * e, geo.rest[3 * k + 1] + f.points[3 * k + 1] * e, geo.rest[3 * k + 2] + f.points[3 * k + 2] * e);
    // a GC que escorrega na chapa deixa de segurar o lado: vira apoio móvel
    const slides = new Set(f.failures.filter((c) => c.kind === "gc" && /escorrega/.test(c.text)).map((c) => c.where.id));
    supports.forEach((sp, i) => {
      at(sp.node, p);
      q.setFromAxisAngle(up, sp.yaw);
      const now = slides.has(geo.nodes[sp.node]) ? "movel" : sp.kind;
      const color = f.nodeUtil[sp.node] >= 1 ? BAD : INK;
      for (const k of ["fixo", "movel", "engaste"] as const) {
        const mesh = refs.current[k];
        if (!mesh) continue;
        mesh.setMatrixAt(i, m.compose(p, q, s.setScalar(k === now ? 1 : 0)));
        mesh.setColorAt(i, color);
      }
    });
    hinges.forEach((h, i) => {
      at(h.node, p);
      if (h.end) {
        // na barra, logo ao lado do nó rígido
        const k = h.end.bar * (SAMPLES + 1) + (h.end.atA ? 0 : SAMPLES);
        p.addScaledVector(pt(h.end.atA ? k + 1 : k - 1, b).sub(pt(k, a)).normalize(), 6);
      }
      m.compose(p, q.identity(), s.setScalar(1));
      refs.current.ring?.setMatrixAt(i, m);
      refs.current.hole?.setMatrixAt(i, m);
      refs.current.ring?.setColorAt(i, f.nodeUtil[h.node] >= 1 ? BAD : INK);
    });
    for (const mesh of Object.values(refs.current)) {
      if (!mesh) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  });

  const nS = supports.length;
  const nH = hinges.length;
  return (
    <group>
      {nS > 0 && (["fixo", "movel", "engaste"] as const).map((k) => (
        <instancedMesh key={`${k}${nS}`} ref={(r) => void (refs.current[k] = r)} args={[geoms[k], undefined, nS]} frustumCulled={false} raycast={() => null}>
          <meshBasicMaterial />
        </instancedMesh>
      ))}
      {/* rótula: um disco vazado visto de qualquer lado (esfera clara dentro da casca de uma esfera de tinta) */}
      {nH > 0 && (
        <>
          <instancedMesh key={`r${nH}`} ref={(r) => void (refs.current.ring = r)} args={[undefined, undefined, nH]} frustumCulled={false} raycast={() => null}>
            <sphereGeometry args={[R + T, 24, 16]} />
            <meshBasicMaterial side={THREE.BackSide} />
          </instancedMesh>
          <instancedMesh key={`h${nH}`} ref={(r) => void (refs.current.hole = r)} args={[undefined, undefined, nH]} frustumCulled={false} raycast={() => null}>
            <sphereGeometry args={[R, 24, 16]} />
            <meshBasicMaterial color={sceneBackground(APPEARANCE)} />
          </instancedMesh>
        </>
      )}
    </group>
  );
}
