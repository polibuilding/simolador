// Fase R, passo R2: a camada estrutural (src/core/struct/) tem de dar exatamente o mesmo modelo cinemático que o
// código de antes. Abaixo, uma cópia do `mechComponent` e do `buildMech` da 2.0.0-beta.20, comparada com os novos.
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "fs";
import { buildCatalog, type Catalog } from "../../src/core/catalog";
import catalogJson from "../../data/catalog.json";
import kitsJson from "../../data/kits.json";
import {
  RC90_BASE_ENGASTA, addConnector, addMember, addSupport, emptyModel, findNodeAt, isRigidConn, len, memberAlong, norm, scale, sub, UP,
  type Connector, type Member, type Model, type Vec3,
} from "../../src/core/model";
import { buildMech, mechComponent, rigidOf, type Mech } from "../../src/core/mechanism";
import { fromFile } from "../../src/core/serialization";
import { structureOf } from "../../src/core/struct/elements";
import { spatialGrid, topologyOf } from "../../src/core/struct/topology";
import { compatibility, staticCount } from "../../src/core/struct/matrices";
import { ADJ_TIE, adjustablePiece, ensureAdjustable } from "../../src/core/adjustable";
import { addPolyPlate } from "../../src/core/adjustPlate";
import { rcBetween } from "../../src/core/adjustRc";

const isBar = (cat: Catalog) => (m: Member) => cat.pieces[m.code]?.type === "bar";
const isTie = (cat: Catalog, code: string) => cat.pieces[code]?.type === "cable" || cat.pieces[code]?.type === "rope";
const other = (m: Member, n: string) => (m.a === n ? m.b : m.a);

/** Nós ligados (por molas, placas e ligações) a partir de `start`, sem atravessar GC. As GC tocadas entram (fixas). */
function legacyComponent(cat: Catalog, model: Model, start: string[]): Set<string> {
  const adj = new Map<string, Set<string>>();
  const link = (a: string, b: string) => {
    (adj.get(a) ?? adj.set(a, new Set()).get(a)!).add(b);
    (adj.get(b) ?? adj.set(b, new Set()).get(b)!).add(a);
  };
  for (const m of Object.values(model.members)) if (!isTie(cat, m.code)) link(m.a, m.b);
  for (const p of Object.values(model.plates)) for (let i = 0; i < p.corners.length; i++) link(p.corners[i], p.corners[(i + 1) % p.corners.length]);
  const seen = new Set<string>();
  const stack = [...start];
  while (stack.length) {
    const k = stack.pop()!;
    if (seen.has(k) || !model.nodes[k]) continue;
    seen.add(k);
    if (model.nodes[k].kind === "support" && !start.includes(k)) continue;
    for (const nb of adj.get(k) ?? []) if (!seen.has(nb)) stack.push(nb);
  }
  // tirante (só tração) até uma GC fora do conjunto: a GC entra como ponto fixo, para o tirante contar (estai)
  for (const m of Object.values(model.members)) {
    if (!isTie(cat, m.code)) continue;
    for (const [a, b] of [[m.a, m.b], [m.b, m.a]]) if (seen.has(a) && !seen.has(b) && model.nodes[b]?.kind === "support") seen.add(b);
  }
  return seen;
}

/** Monta os vínculos dos nós `ids` (os demais ficam de fora, parados). */
function legacyBuild(cat: Catalog, model: Model, ids: Set<string>): Mech {
  const list = [...ids];
  const index = new Map(list.map((id, i) => [id, i]));
  const fixed = list.map((id) => model.nodes[id].kind === "support");
  const dists: Mech["dists"] = [];
  const lerps: Mech["lerps"] = [];
  const rigids: Mech["rigids"] = [];
  const planes: NonNullable<Mech["planes"]> = [];
  const ties: Mech["ties"] = [];
  const conns: Mech["conns"] = [];
  const locks = { rc90: 0, rc90base: 0, cc: 0, plates: 0, ties: 0, frozen: 0 };
  const P = (id: string) => model.nodes[id].pos;
  const I = (id: string) => index.get(id);
  for (const m of Object.values(model.members)) {
    const a = I(m.a);
    const b = I(m.b);
    if (a === undefined && b === undefined) continue;
    const L = len(sub(P(m.b), P(m.a)));
    if (isTie(cat, m.code)) {
      // frouxa: as esferas estão mais perto que o comprimento da peça (o cabo do Kit 3 é contado na medida: esticado)
      const span = cat.pieces[m.code]?.spanM;
      const nominal = cat.pieces[m.code]?.type === "cable" && span?.length ? Math.hypot(span[0], span[1] ?? 0) : L;
      const tol = cat.settings.tolerancia_encaixe_mm / cat.settings.modulo_mm;
      if (a !== undefined && b !== undefined) (ties.push({ a, b, L, member: m.id, taut: L >= nominal - tol }), locks.ties++);
      continue;
    }
    // barra para fora do conjunto (não deveria acontecer: o conjunto é fechado por barras)
    if (a === undefined || b === undefined) continue;
    dists.push({ a, b, L });
  }
  const bar = isBar(cat);
  for (const c of Object.values(model.connectors) as Connector[]) {
    const n = I(c.node);
    if (n === undefined) continue;
    if (isRigidConn(c.code) && c.base) {
      const col = memberAlong(model, c.node, c.dirs[0] ?? UP, bar);
      const top = col ? I(other(col, c.node)) : undefined;
      if (top === undefined) continue;
      const side = c.dirs[1];
      if (RC90_BASE_ENGASTA || !side) fixed[top] = true;
      // o topo fica no plano perpendicular ao lado da RC90 que passa por ele: não tomba para esse lado
      else planes.push({ i: top, p: P(other(col!, c.node)), n: norm(side) });
      locks.rc90base++;
      conns.push({ id: c.id, members: [col!.id] });
      continue;
    }
    if (isRigidConn(c.code) && c.dirs.length === 2) {
      const m1 = memberAlong(model, c.node, c.dirs[0], bar);
      const m2 = memberAlong(model, c.node, c.dirs[1], bar);
      if (!m1 || !m2) continue;
      const a = I(other(m1, c.node));
      const b = I(other(m2, c.node));
      if (a === undefined || b === undefined) continue;
      dists.push({ a, b, L: len(sub(P(other(m1, c.node)), P(other(m2, c.node)))) });
      conns.push({ id: c.id, members: [m1.id, m2.id] });
      locks.rc90++;
      continue;
    }
    if (c.code === "CC" || c.code === "CC90") {
      const ax = c.dirs[0];
      if (!ax) continue;
      const m1 = memberAlong(model, c.node, ax, bar);
      const m2 = memberAlong(model, c.node, scale(ax, -1), bar);
      if (!m1 || !m2) continue;
      const ia = I(other(m1, c.node));
      const ib = I(other(m2, c.node));
      if (ia === undefined || ib === undefined) continue;
      const La = len(sub(P(other(m1, c.node)), P(c.node)));
      const Lb = len(sub(P(other(m2, c.node)), P(c.node)));
      // a esfera do meio fica na reta entre as pontas, na mesma proporção
      lerps.push({ n, a: ia, b: ib, wa: Lb / (La + Lb), wb: La / (La + Lb) });
      conns.push({ id: c.id, members: [m1.id, m2.id] });
      locks.cc++;
      if (c.code === "CC90") {
        // trava também o ângulo com o par da CC de baixo (mesmo lado)
        const base = Object.values(model.connectors).find((x) => x.node === c.node && x.code === "CC" && x.side && c.side && len(sub(x.side, c.side)) < 1e-3);
        const bm = base ? memberAlong(model, c.node, base.dirs[0], bar) : undefined;
        const ib2 = bm ? I(other(bm, c.node)) : undefined;
        if (bm && ib2 !== undefined) dists.push({ a: ia, b: ib2, L: len(sub(P(other(m1, c.node)), P(other(bm, c.node)))) });
      }
    }
  }
  for (const p of Object.values(model.plates)) {
    const idx = p.corners.map(I);
    if (idx.some((i) => i === undefined)) continue;
    const r = rigidOf(idx as number[], p.corners.map(P));
    if (!r) continue;
    rigids.push(r);
    locks.plates++;
  }
  return { ids: list, index, fixed, dists, lerps, rigids, ties, conns, locks, planes };
}


const cat: Catalog = buildCatalog(catalogJson as never, kitsJson as never);
const id = (m: Model, p: Vec3) => findNodeAt(m, p)!.id;

/** forma comparável de um Mech (o mesmo conteúdo, na mesma ordem) */
const shape = (m: Mech) => JSON.stringify({
  ids: m.ids, fixed: m.fixed,
  dists: m.dists.map((d) => [d.a, d.b, +d.L.toFixed(9)]),
  lerps: m.lerps.map((l) => [l.n, l.a, l.b, +l.wa.toFixed(9), +l.wb.toFixed(9)]),
  rigids: m.rigids.map((r) => [r.idx, r.planar]),
  ties: m.ties.map((t) => [t.a, t.b, +t.L.toFixed(9), t.member, t.taut]),
  planes: (m.planes ?? []).map((p) => [p.i, p.n.map((v) => +v.toFixed(9))]),
  conns: m.conns, locks: m.locks,
});

function compare(model: Model) {
  for (const n of Object.values(model.nodes)) {
    if (n.kind === "support") continue;
    const a = legacyComponent(cat, model, [n.id]);
    const b = mechComponent(cat, model, [n.id]);
    expect([...b].sort()).toEqual([...a].sort());
    expect(shape(buildMech(cat, model, b))).toBe(shape(legacyBuild(cat, model, a)));
  }
}

/** montagem com todo tipo de peça: barras, diagonal, tirante criado, RC90, RC criada, RC na base, CC, CC90, placas */
function mixed(): Model {
  let m = emptyModel();
  for (const g of [[3, 0, 3], [9, 0, 3], [3, 0, 9], [9, 0, 9]] as Vec3[]) m = addSupport(m, g).model;
  for (const g of [[3, 0, 3], [9, 0, 3], [3, 0, 9], [9, 0, 9]] as Vec3[]) m = addMember(m, "B6", id(m, g), [g[0], 6, g[2]]).model;
  m = addMember(m, "B6", id(m, [3, 6, 3]), [9, 6, 3]).model;
  m = addMember(m, "B6", id(m, [3, 6, 9]), [9, 6, 9]).model;
  m = addMember(m, "B6", id(m, [3, 6, 3]), [3, 6, 9]).model;
  m = addMember(m, "B6", id(m, [9, 6, 3]), [9, 6, 9]).model;
  m = addMember(m, "B6", id(m, [9, 6, 3]), [15, 6, 3]).model; // balanço, para a CC
  m = addMember(m, "B6", id(m, [9, 6, 3]), [9, 6, -3]).model; // e o outro lado, para a CC90 em cruz
  m = addMember(m, "D6x6", id(m, [3, 0, 3]), [9, 6, 3]).model;
  const t = adjustablePiece(cat, ADJ_TIE, Math.hypot(6, 6));
  ensureAdjustable(cat, t);
  m = addMember(m, t.code, id(m, [3, 0, 9]), [9, 6, 9]).model;
  m = addConnector(m, { code: "RC90", node: id(m, [3, 6, 3]), dirs: [[0, -1, 0], [1, 0, 0]] }).model;
  m = addConnector(m, { code: "RC90", node: id(m, [9, 0, 9]), dirs: [[0, 1, 0], [1, 0, 0]], base: true }).model;
  m = addConnector(m, { code: "CC", node: id(m, [9, 6, 3]), dirs: [[1, 0, 0]], side: [0, 1, 0] }).model;
  m = addConnector(m, { code: "CC90", node: id(m, [9, 6, 3]), dirs: [[0, 0, 1]], side: [0, 1, 0] }).model;
  const ids = [[3, 6, 3], [9, 6, 3], [9, 6, 9], [3, 6, 9]].map((p) => id(m, p as Vec3));
  m = addPolyPlate(cat, m, ids, { kits: {}, unlimited: true }).model ?? m;
  return m;
}

describe("camada estrutural (R2): o mesmo modelo cinemático de antes", () => {
  it("exemplos que vêm com o programa", () => {
    for (const f of readdirSync("examples").filter((x) => x.endsWith(".mola"))) compare(fromFile(JSON.parse(readFileSync(`examples/${f}`, "utf8"))).model);
  });

  it("montagem com todas as peças (diagonal, tirante criado, RC90, RC na base, CC, CC90, placa)", () => {
    const m = mixed();
    expect(Object.keys(m.connectors).length).toBe(4);
    expect(Object.keys(m.plates).length).toBe(1);
    compare(m);
    // e uma RC criada entre o pilar e uma mola inclinada
    let k = m;
    const t = (120 * Math.PI) / 180;
    k = addMember(k, "B6", id(k, [3, 6, 9]), [3 + 6 * Math.sin(t), 6 - 6 * Math.cos(t), 9].map((v) => Math.round(v * 1e4) / 1e4) as Vec3).model;
    const col = Object.values(k.members).find((x) => x.a === id(k, [3, 0, 9]) || x.b === id(k, [3, 0, 9]))!;
    const r = rcBetween(cat, { kits: {}, unlimited: true }, k, col.id, Object.keys(k.members).at(-1)!);
    if (r.model) k = r.model;
    compare(k);
  });

  it("elementos e condições: contagem e cache por modelo", () => {
    const m = mixed();
    const s = structureOf(cat, m);
    expect(s.elements.filter((e) => e.kind === "bar").length).toBe(10);
    expect(s.elements.filter((e) => e.kind === "tie").length).toBe(2);
    expect(s.conditions.map((c) => c.kind).sort()).toEqual(["cc", "cc", "plate", "rc", "rcBase"]);
    expect(structureOf(cat, m)).toBe(s); // mesmo modelo: mesma leitura
    expect(topologyOf(cat, m)).toBe(s.topo);
  });
});

describe("grade espacial", () => {
  it("acha as mesmas esferas que a busca em todas", () => {
    const nodes = Array.from({ length: 400 }, (_, i) => ({ id: `n${i}`, kind: "sphere" as const, pos: [Math.sin(i * 12.9) * 30, Math.abs(Math.cos(i * 7.1)) * 20, Math.sin(i * 3.3) * 25] as Vec3 }));
    const g = spatialGrid(nodes);
    for (let t = 0; t < 30; t++) {
      const p: Vec3 = [Math.sin(t) * 20, 10 + Math.cos(t) * 8, Math.cos(t * 2) * 20];
      for (const r of [1, 6, 13.5]) {
        const brute = nodes.filter((n) => Math.hypot(n.pos[0] - p[0], n.pos[1] - p[1], n.pos[2] - p[2]) <= r).map((n) => n.id).sort();
        expect(g.near(p, r).map((n) => n.id).sort()).toEqual(brute);
      }
    }
    expect(g.at(nodes[7].pos, 1e-6)?.id).toBe("n7");
  });
});

describe("matriz B e estaticidade", () => {
  /** tripé: três GC e uma esfera no alto, molas B6 */
  function tripod(legs: number): Model {
    let m = emptyModel();
    const top: Vec3 = [0, 4.8, 0];
    for (let k = 0; k < legs; k++) {
      const a = (k * 2 * Math.PI) / 3 + (k === 3 ? Math.PI / 3 : 0);
      const g: Vec3 = [3.6 * Math.cos(a), 0, 3.6 * Math.sin(a)];
      m = addSupport(m, g).model;
      m = addMember(m, "B6", id(m, g), top).model;
    }
    return m;
  }

  it("tripé é isostático; com uma perna a mais, hiperestático; com duas, mecanismo", () => {
    expect(staticCount(cat, tripod(3))).toMatchObject({ mechanisms: 0, selfStress: 0 });
    expect(staticCount(cat, tripod(4))).toMatchObject({ mechanisms: 0, selfStress: 1 });
    expect(staticCount(cat, tripod(2))).toMatchObject({ mechanisms: 1, selfStress: 0 });
  });

  it("pórtico simples (GC = rótula, sem RC90): três mecanismos", () => {
    const m = fromFile(JSON.parse(readFileSync("examples/portico-simples.mola", "utf8"))).model;
    expect(staticCount(cat, m)).toMatchObject({ free: 6, mechanisms: 3, selfStress: 0 });
  });

  it("Estrutura 01: as diagonais tiram os mecanismos", () => {
    const m = fromFile(JSON.parse(readFileSync("examples/estrutura-01-desafio-2022.mola", "utf8"))).model;
    expect(staticCount(cat, m, { ties: false }).mechanisms).toBeGreaterThan(0);
    expect(staticCount(cat, m).mechanisms).toBe(0);
  });

  it("cada linha tem nome (mola, tirante, RC, CC, placa, base)", () => {
    const m = mixed();
    const mech = buildMech(cat, m, new Set(Object.keys(m.nodes)));
    const x = new Float64Array(3 * mech.ids.length);
    mech.ids.forEach((k, i) => m.nodes[k].pos.forEach((v, j) => (x[3 * i + j] = v)));
    const B = compatibility(mech, x, { ties: true });
    expect(B.refs.length).toBe(B.rows.length);
    expect(new Set(B.refs.map((r) => r.kind))).toEqual(new Set(["mola", "tirante", "rc", "cc", "placa", "base"]));
    for (const r of B.refs) expect(r.ref).not.toBe("");
    // uma placa sobre um quadro de molas: a placa já trava o quadro, então há vínculos a mais
    expect(staticCount(cat, m).selfStress).toBeGreaterThan(0);
  });
});
