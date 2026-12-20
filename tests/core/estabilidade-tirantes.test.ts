import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { buildCatalog, type Catalog } from "../../src/core/catalog";
import catalogJson from "../../data/catalog.json";
import kitsJson from "../../data/kits.json";
import { addMember, addSupport, emptyModel, findNodeAt, type Model, type Vec3 } from "../../src/core/model";
import { ADJ_TIE, adjustablePiece, ensureAdjustable } from "../../src/core/adjustable";
import { coneMin, structureStability } from "../../src/core/stability";
import { globalMoveOptions, pieceMobility } from "../../src/core/globalMove";
import { fromFile } from "../../src/core/serialization";

const cat: Catalog = buildCatalog(catalogJson as never, kitsJson as never);
const id = (m: Model, p: Vec3) => findNodeAt(m, p)!.id;
/** pórtico B6 de esferas em duas GC (V4) */
function portico(): Model {
  let m = emptyModel();
  m = addSupport(m, [3, 0, 3]).model;
  m = addSupport(m, [9, 0, 3]).model;
  m = addMember(m, "B6", id(m, [3, 0, 3]), [3, 6, 3]).model;
  m = addMember(m, "B6", id(m, [9, 0, 3]), [9, 6, 3]).model;
  m = addMember(m, "B6", id(m, [3, 6, 3]), [9, 6, 3]).model;
  return m;
}
const diag = (m: Model, a: Vec3, b: Vec3, code = "D6x6") => addMember(m, code, id(m, a), b).model;
const st = (m: Model) => structureStability(cat, m)[0];

describe("programação linear do cone (coneMin)", () => {
  it("acha a direção que afrouxa e respeita A·α ≤ 0", () => {
    // um tirante que só deixa α ≤ 0: o mínimo de α (afrouxar) é −1
    const r = coneMin([1], [[1]]);
    expect(r.value).toBeCloseTo(-1, 9);
    // dois tirantes opostos (X): só α = 0
    expect(coneMin([0], [[1], [-1]]).value).toBeCloseTo(0, 12);
  });
});

describe("estabilidade com tirantes (R1, E2i)", () => {
  it("V4: pórtico de esferas sem diagonal é mecanismo (3 graus, dos dois lados)", () => {
    const s = st(portico());
    expect(s.dof).toBe(3);
    expect(s.dofTied).toBe(3);
    expect(s.oneSided).toBe(false);
  });

  it("V5: uma diagonal trava o balanço para o lado em que ela traciona; para o outro, ela afrouxa", () => {
    const m = diag(portico(), [3, 0, 3], [9, 6, 3]);
    const s = st(m);
    expect(s.dof).toBe(3); // sem os tirantes, igual ao V4
    expect(s.dofTied).toBe(2); // sobra tombar para fora e torcer
    expect(s.oneSided).toBe(true);
    expect(s.slack.length).toBe(1);
  });

  it("X de diagonais: trava o balanço nos dois sentidos (e a torção, que esticaria as duas)", () => {
    const m = diag(diag(portico(), [3, 0, 3], [9, 6, 3]), [9, 0, 3], [3, 6, 3]);
    const s = st(m);
    expect(s.dofTied).toBe(1); // só o pórtico inteiro tombando para fora
    expect(s.oneSided).toBe(false);
  });

  it("tirante criado (TX) de qualquer comprimento conta igual", () => {
    let m = portico();
    const t = adjustablePiece(cat, ADJ_TIE, Math.hypot(6, 6));
    ensureAdjustable(cat, t);
    m = diag(m, [3, 0, 3], [9, 6, 3], t.code);
    m = diag(m, [9, 0, 3], [3, 6, 3], t.code);
    expect(st(m).oneSided).toBe(false);
    expect(st(m).dofTied).toBe(1);
  });

  it("diagonal frouxa (esferas mais perto que ela) não segura nada", () => {
    // D6x12 entre pontos a 6×6: frouxa
    const m = diag(portico(), [3, 0, 3], [9, 6, 3], "D6x12");
    const s = st(m);
    expect(s.dofTied).toBe(3);
    expect(s.oneSided).toBe(false);
    expect(s.ties).toBe(0);
  });

  it("estai: tirante até uma GC sem mola até ela também conta", () => {
    let m = emptyModel();
    m = addSupport(m, [3, 0, 3]).model;
    m = addMember(m, "B6", id(m, [3, 0, 3]), [3, 6, 3]).model; // mastro numa GC (rótula): tomba para qualquer lado
    m = addSupport(m, [9, 0, 3]).model;
    m = diag(m, [3, 6, 3], [9, 0, 3]); // estai de um lado
    const s = st(m);
    expect(s.dof).toBe(2);
    expect(s.oneSided).toBe(true); // segura para um lado, solta para o outro
    expect(s.dofTied).toBe(1); // e tomba de lado, no plano perpendicular
  });

  it("Estrutura 01 do Desafio 2022: as diagonais agora contam", () => {
    const f = fromFile(JSON.parse(readFileSync("examples/estrutura-01-desafio-2022.mola", "utf8")));
    const com = st(f.model);
    const sem = st({ ...f.model, members: Object.fromEntries(Object.entries(f.model.members).filter(([, x]) => cat.pieces[x.code]?.type !== "cable")) });
    expect(sem.dofTied).toBe(sem.dof);
    expect(com.dofTied).toBeLessThan(com.dof);
    console.log("Estrutura 01:", JSON.stringify({ sem: { dof: sem.dof }, com: { dof: com.dof, dofTied: com.dofTied, oneSided: com.oneSided, ties: com.ties } }));
  });

  it("duplo clique e painel: as diagonais travam, ou seguram um lado", () => {
    // pórtico plano travado para fora do plano por uma RC90 na base de cada pilar (no plano perpendicular)
    const top: Vec3 = [3, 6, 3];
    const x = diag(diag(portico(), [3, 0, 3], [9, 6, 3]), [9, 0, 3], [3, 6, 3]);
    // com X: sobra só tombar para fora; no plano, travada. A peça ainda mexe (tomba), então é "dois"
    expect(pieceMobility(cat, x, { kind: "node", id: id(x, top) })?.tie).toBe("dois");
    // mastro com dois estais em lados opostos e dois no outro plano: travado pelos tirantes
    let m = emptyModel();
    m = addSupport(m, [6, 0, 6]).model;
    m = addMember(m, "B6", id(m, [6, 0, 6]), [6, 6, 6]).model;
    for (const g of [[0, 0, 6], [12, 0, 6], [6, 0, 0], [6, 0, 12]] as Vec3[]) {
      m = addSupport(m, g).model;
      m = addMember(m, "D6x6", id(m, [6, 6, 6]), g).model;
    }
    const g = globalMoveOptions(cat, m, { kind: "node", id: id(m, [6, 6, 6]) });
    expect(g.mode).toBe("locked");
    expect(g.mode === "locked" && g.reason).toMatch(/diagonais/);
    expect(pieceMobility(cat, m, { kind: "node", id: id(m, [6, 6, 6]) })?.tie).toBe("nenhum");
    expect(st(m).dofTied).toBe(0);
    expect(st(m).oneSided).toBe(false);
    // só dois estais, em lados vizinhos: segura um lado
    let k = emptyModel();
    k = addSupport(k, [6, 0, 6]).model;
    k = addMember(k, "B6", id(k, [6, 0, 6]), [6, 6, 6]).model;
    for (const gp of [[0, 0, 6], [6, 0, 0]] as Vec3[]) {
      k = addSupport(k, gp).model;
      k = addMember(k, "D6x6", id(k, [6, 6, 6]), gp).model;
    }
    expect(pieceMobility(cat, k, { kind: "node", id: id(k, [6, 6, 6]) })?.tie).toBe("um");
  });
});
