// Ângulo entre duas peças selecionadas (2.x, regra E20; equipe 20/12/2026), respeitando a rigidez das ligações.
// - Duas molas com uma esfera em comum: o ângulo entre elas.
// - Uma GC e uma mola presa nela: a inclinação da mola com a chapa.
// Primeiro tenta o jeito simples (a segunda mola gira com o que está pendurado só nela, `setBarAngle`). Se ela volta
// para o resto da estrutura (um anel fechado ou uma GC), quem decide é o modelo cinemático (`mechanism.ts`): o ângulo
// vira um vínculo a mais (a distância entre as pontas, pela lei dos cossenos) e a estrutura se acomoda, aos poucos,
// mexendo o mínimo. Se as ligações (RC90, CC, placas, GCs) não deixam, o rodapé diz até onde chega e o que trava.
import type { Catalog } from "./catalog";
import { buildMech, mechComponent, modelAt, newtonProject, stretchedTies, weightsFrom, type Mech } from "./mechanism";
import { cross, len, sub, type Model, type Vec3 } from "./model";
import { barPair, setBarAngle } from "./pairs";
import { validateMovedModel } from "./rules";

const DEG = Math.PI / 180;
const isBar = (cat: Catalog, code: string) => cat.pieces[code]?.type === "bar";

export type AnglePair =
  | { kind: "bars"; a: string; b: string; joint: string; farA: string; farB: string; angle: number }
  | { kind: "base"; gc: string; bar: string; farB: string; angle: number };

type Pick = { kind: string; id: string };

/** O ângulo que dá para controlar entre as duas peças (na ordem da seleção), ou null. */
export function anglePair(cat: Catalog, model: Model, a: Pick, b: Pick): AnglePair | null {
  if (a.kind === "member" && b.kind === "member") {
    const pr = barPair(cat, model, a.id, b.id);
    return pr ? { kind: "bars", a: a.id, b: b.id, joint: pr.common, farA: pr.farA, farB: pr.farB, angle: pr.angle } : null;
  }
  const gc = a.kind === "node" ? a : b.kind === "node" ? b : null;
  const mb = a.kind === "member" ? a : b.kind === "member" ? b : null;
  if (!gc || !mb || model.nodes[gc.id]?.kind !== "support") return null;
  const m = model.members[mb.id];
  if (!m || !isBar(cat, m.code) || (m.a !== gc.id && m.b !== gc.id)) return null;
  const farB = m.a === gc.id ? m.b : m.a;
  const v = sub(model.nodes[farB].pos, model.nodes[gc.id].pos);
  return { kind: "base", gc: gc.id, bar: mb.id, farB, angle: Math.asin(Math.max(-1, Math.min(1, v[1] / len(v)))) / DEG };
}

/** Muda o ângulo (graus). A primeira peça fica; a segunda (a mola, no caso da GC) gira. */
export function setPairAngle(cat: Catalog, model: Model, pr: AnglePair, deg: number): { model?: Model; error?: string } {
  if (pr.kind === "bars") {
    if (!(deg > 0 && deg <= 180)) return { error: "Use um ângulo entre 0° e 180°." };
    const simple = setBarAngle(cat, model, pr.a, pr.b, deg);
    // só cai no modelo cinemático quando a segunda mola não gira sozinha (anel fechado ou GC)
    if (simple.model || !/não gira sozinha/.test(simple.error ?? "")) return simple;
    const P = (id: string) => model.nodes[id].pos;
    const La = len(sub(P(pr.farA), P(pr.joint)));
    const Lb = len(sub(P(pr.farB), P(pr.joint)));
    const dOf = (t: number) => Math.sqrt(Math.max(0, La * La + Lb * Lb - 2 * La * Lb * Math.cos(t * DEG)));
    const tOf = (d: number) => Math.acos(Math.max(-1, Math.min(1, (La * La + Lb * Lb - d * d) / (2 * La * Lb)))) / DEG;
    return drive(cat, model, { a: pr.farA, b: pr.farB, joint: pr.joint, target: dOf(deg), toAngle: tOf, keep: [pr.farA] });
  }
  if (!(deg > 0 && deg <= 90)) return { error: "Use uma inclinação entre 0° e 90° com a chapa." };
  const g = model.nodes[pr.gc].pos;
  const L = len(sub(model.nodes[pr.farB].pos, g));
  // ponto de referência fixo, a um comprimento de mola acima da GC: a distância até ele dá o ângulo com a vertical
  const ref: Vec3 = [g[0], g[1] + L, g[2]];
  const dOf = (a: number) => L * Math.sqrt(2 * (1 - Math.cos((90 - a) * DEG)));
  const tOf = (d: number) => 90 - Math.acos(Math.max(-1, Math.min(1, 1 - (d * d) / (2 * L * L)))) / DEG;
  return drive(cat, model, { a: ref, b: pr.farB, joint: pr.gc, target: dOf(deg), toAngle: tOf, keep: [] });
}

const REF = "__ref";

/** Leva a distância entre `a` (nó ou ponto fixo) e `b` até `target`, aos poucos, pelo modelo cinemático. */
function drive(
  cat: Catalog,
  model: Model,
  o: { a: string | Vec3; b: string; joint: string; target: number; toAngle: (d: number) => number; keep: string[] },
): { model?: Model; error?: string } {
  const start = [o.b, o.joint, ...(typeof o.a === "string" ? [o.a] : [])];
  const ids = mechComponent(cat, model, start);
  const base = buildMech(cat, model, ids);
  const mech: Mech = { ...base, ids: [...base.ids], index: new Map(base.index), fixed: [...base.fixed], dists: [...base.dists] };
  const x0: number[] = mech.ids.flatMap((id) => model.nodes[id].pos);
  let ia: number;
  if (typeof o.a === "string") ia = mech.index.get(o.a)!;
  else {
    ia = mech.ids.length;
    mech.ids.push(REF);
    mech.index.set(REF, ia);
    mech.fixed.push(true);
    x0.push(...o.a);
  }
  const ib = mech.index.get(o.b);
  if (ib === undefined || ia === undefined) return { error: "Não deu para achar as duas peças." };
  if (mech.fixed[ib]) return { error: "A segunda peça está presa na chapa: ela não gira." };
  const w = weightsFrom(mech, [ib]);
  for (const k of o.keep) {
    const i = mech.index.get(k);
    if (i !== undefined) w[i] *= 0.02; // a primeira peça fica (mexe só se for preciso)
  }
  const at = (x: Float64Array) => len(sub([x[3 * ib], x[3 * ib + 1], x[3 * ib + 2]], [x[3 * ia], x[3 * ia + 1], x[3 * ia + 2]]));
  const run = (x: Float64Array): { x: Float64Array; reached: number; ok: boolean } => {
    const cur = at(x);
    const drv = { a: ia, b: ib, L: cur };
    const m2: Mech = { ...mech, dists: [...mech.dists, drv] };
    const n = Math.min(300, Math.max(8, Math.ceil(Math.abs(o.target - cur) / 0.03)));
    let good = x.slice();
    for (let s = 1; s <= n; s++) {
      drv.L = cur + ((o.target - cur) * s) / n;
      const err = newtonProject(m2, x, w, undefined, 25);
      if (!(err < 1e-7)) return { x: good, reached: at(good), ok: false };
      good = x.slice();
    }
    return { x, reached: at(x), ok: true };
  };
  let best = run(Float64Array.from(x0));
  if (!best.ok) {
    // parado num ponto morto (mola em pé, molas alinhadas): um empurrãozinho em cada direção para sair dele
    const P = (i: number): Vec3 => [x0[3 * i], x0[3 * i + 1], x0[3 * i + 2]];
    const ax = sub(P(ib), P(mech.index.get(o.joint) ?? ia));
    const dirs: Vec3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    for (const d of dirs) {
      if (len(cross(d, ax)) < 1e-6 * len(ax)) continue;
      const x = Float64Array.from(x0);
      for (let k = 0; k < 3; k++) x[3 * ib + k] += 0.05 * d[k];
      if (!(newtonProject(mech, x, w, undefined, 30) < 1e-7)) continue;
      const r = run(x);
      if (r.ok) {
        best = r;
        break;
      }
      if (Math.abs(r.reached - o.target) < Math.abs(best.reached - o.target)) best = r;
    }
  }
  if (!best.ok) {
    const l = base.locks;
    const what = [
      l.rc90 && `${l.rc90} RC`,
      l.rc90base && `${l.rc90base} RC na base`,
      l.cc && `${l.cc} CC/CC90`,
      l.plates && `${l.plates} ${l.plates > 1 ? "placas" : "placa"}`,
    ].filter(Boolean);
    const reach = Math.abs(best.reached - at(Float64Array.from(x0))) > 1e-3 ? ` (chega até ${fmt(o.toAngle(best.reached))})` : "";
    return { error: `A rigidez das ligações não deixa mudar esse ângulo${reach}: ${what.length ? `travam ${what.join(", ")}` : "as molas e as GCs travam essa forma"}.` };
  }
  const tight = stretchedTies(mech, best.x, 0.02);
  if (tight.length) return { error: `A diagonal ${model.members[tight[0]]?.code ?? ""} esticaria: diagonais e cabos não deixam (só tração).` };
  const real: Mech = { ...mech, ids: mech.ids.filter((id) => id !== REF) };
  const { model: next, moved } = modelAt(model, real, best.x);
  const ck = validateMovedModel(cat, next, moved);
  return ck.ok ? { model: next } : { error: ck.errors[0] };
}

const fmt = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}°`;

