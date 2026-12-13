// Seleção por retângulo.
import { type Vec3 } from "../../core/model";
import type { Sel } from "../../core/edit";
import { useApp } from "../../ui/store";
import { toWorld } from "../../render/units";
import type { Ctx } from "../ctx";

// ---- seleção por retângulo ----
export function boxSelect(ctx: Ctx, b: { x0: number; y0: number; x1: number; y1: number }, add: boolean) {
  const rect = ctx.el.getBoundingClientRect();
  const model = useApp.getState().history.present;
  const crossing = b.x1 < b.x0; // da direita para a esquerda: o que tocar; da esquerda para a direita: só o que está inteiro dentro
  const [x0, x1] = [Math.min(b.x0, b.x1), Math.max(b.x0, b.x1)];
  const [y0, y1] = [Math.min(b.y0, b.y1), Math.max(b.y0, b.y1)];
  const inside = (p: Vec3) => {
    const s = ctx.toScreen(toWorld(p), rect);
    return s.z < 1 && s.x >= x0 && s.x <= x1 && s.y >= y0 && s.y <= y1;
  };
  const along = (a: Vec3, c: Vec3, n = 8) => Array.from({ length: n + 1 }, (_, i) => [0, 1, 2].map((k) => a[k] + ((c[k] - a[k]) * i) / n) as Vec3);
  const test = (pts: Vec3[]) => (crossing ? pts.some(inside) : pts.every(inside));
  const out: Sel[] = [];
  const at = (id: string) => model.nodes[id]?.pos;
  for (const n of Object.values(model.nodes)) if (test([n.pos])) out.push({ kind: "node", id: n.id });
  for (const m of Object.values(model.members)) {
    const a = at(m.a);
    const b = at(m.b);
    if (a && b && test(along(a, b))) out.push({ kind: "member", id: m.id });
  }
  for (const p of Object.values(model.plates)) {
    // placa de qualquer número de lados (a de 3 lados, P3, não tem 4º canto): cantos e linhas do centro a cada canto
    const c = p.corners.map(at).filter((v): v is Vec3 => !!v);
    if (c.length < 3) continue;
    const mid = [0, 1, 2].map((k) => c.reduce((t, q) => t + q[k], 0) / c.length) as Vec3;
    if (test([...c, ...c.flatMap((q) => along(mid, q, 3))])) out.push({ kind: "plate", id: p.id });
  }
  for (const c of Object.values(model.connectors)) {
    const n = at(c.node);
    if (n && test([n])) out.push({ kind: "connector", id: c.id });
  }
  useApp.getState().setMulti(out, add);
  useApp.setState({ hint: out.length ? `${out.length} peças selecionadas.` : "Nenhuma peça no retângulo." });
}
