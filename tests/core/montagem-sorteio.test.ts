// Montagens sorteadas, peça por peça, como na tela (3.2.4): encaixes oferecidos, girar, apagar, copiar e colar. A cada
// passo, o modelo tem de continuar coerente e valer pelas mesmas regras que conferem uma peça nova.
import { describe, expect, it } from "vitest";
import { catalog } from "../../src/core/catalog";
import { makeClip, pasteClip, transformClip } from "../../src/core/clipboard";
import { removeMany, rotateSelection, type Sel } from "../../src/core/edit";
import { defaultInventory, stockOf, usage } from "../../src/core/inventory";
import { addMember, addSupport, connectorSupported, emptyModel, len, sub, type Model, type Vec3 } from "../../src/core/model";
import { validateMember, validateMovedModel } from "../../src/core/rules";
import { fromFile, toFile } from "../../src/core/serialization";
import { allCandidates, applyCandidate, memberCandidates } from "../../src/core/snapping";
import { rng } from "./sorteio";

const inv = defaultInventory(catalog);
for (const k of Object.keys(inv.kits)) inv.kits[k] = 4;

function problem(m: Model): string | null {
  const ns = Object.values(m.nodes);
  for (const n of ns) if (n.pos[1] < -1e-3 || (n.kind === "support" && n.pos[1] > 1e-3)) return `altura errada em ${n.id}`;
  for (const b of Object.values(m.members)) {
    if (!m.nodes[b.a] || !m.nodes[b.b]) return `peça sem esfera ${b.id}`;
    const p = catalog.pieces[b.code];
    if (p.type === "bar" && Math.abs(len(sub(m.nodes[b.a].pos, m.nodes[b.b].pos)) - p.spanM![0]) > 1e-3) return `comprimento errado ${b.code}`;
  }
  for (const p of Object.values(m.plates)) if (p.corners.some((c) => !m.nodes[c])) return "placa sem esfera";
  for (const c of Object.values(m.connectors)) if (!m.nodes[c.node] || !connectorSupported(m, c)) return `ligação solta ${c.code}`;
  for (const [c, u] of Object.entries(usage(m, catalog))) if (catalog.pieces[c] && stockOf(catalog, inv, m, c).total < u) return `estoque ${c}`;
  const v = validateMovedModel(catalog, m, new Set(Object.keys(m.nodes)));
  return v.ok ? null : v.errors[0];
}

describe("montagens sorteadas", () => {
  it("nenhuma operação oferecida deixa a montagem fora das regras", () => {
    let done = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const r = rng(seed * 104729);
      for (let i = 0; i < 7; i++) r();
      const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
      let m = emptyModel();
      for (const p of [[6, 0, 6], [12, 0, 6], [12, 0, 12]] as Vec3[]) m = addSupport(m, p).model;
      const all = (): Sel[] => [
        ...Object.keys(m.members).map((id) => ({ kind: "member", id }) as Sel),
        ...Object.keys(m.plates).map((id) => ({ kind: "plate", id }) as Sel),
        ...Object.keys(m.connectors).map((id) => ({ kind: "connector", id }) as Sel),
      ];
      for (let step = 0; step < 35; step++) {
        const x = r();
        let next: Model | undefined;
        let what = "pôr";
        if (x < 0.75) {
          const cs = allCandidates(catalog, inv, m, pick(["B6", "B6", "B12", "B4", "D6x6", "D4x6", "D6x12", "P6x6", "P6x12", "RC90", "RC90", "CC", "CC90"]), { inclined: x < 0.15 }).filter((c) => c.check.ok);
          if (cs.length) next = applyCandidate(m, pick(cs));
        } else if (x < 0.85) (what = "girar"), all().length && (next = rotateSelection(catalog, inv, m, pick(all())).model);
        else if (x < 0.9) (what = "apagar"), all().length > 6 && (next = removeMany(m, [pick(all())]));
        else {
          what = "colar";
          const clip = makeClip(m, all().filter(() => r() < 0.6));
          const at = pick(Object.values(m.nodes)).pos;
          const p = clip && pasteClip(catalog, inv, m, transformClip(clip, Math.floor(r() * 4), r() < 0.5, r() < 0.5), [at[0] + 6 * Math.floor(r() * 5 - 2), at[1], at[2] + 6 * Math.floor(r() * 5 - 2)]);
          if (p?.check.ok) next = p.model;
        }
        if (!next || !Object.keys(next.nodes).length) continue;
        expect(problem(next), `semente ${seed}, passo ${step}: ${what}`).toBeNull();
        m = next;
        done++;
      }
      const back = fromFile(JSON.parse(JSON.stringify(toFile(m, inv, "x", 14.87)))).model;
      expect(back.members).toEqual(m.members);
      expect(back.plates).toEqual(m.plates);
    }
    expect(done).toBeGreaterThan(100);
  }, 60000);

  it("C7: a cópia não põe uma esfera em cima de uma mola que já existia", () => {
    let m = addSupport(emptyModel(), [0, 0, 0]).model;
    m = addSupport(m, [3, 0, 6]).model;
    const id = (p: Vec3) => Object.values(m.nodes).find((n) => len(sub(n.pos, p)) < 1e-6)!.id;
    m = addMember(m, "B6", id([0, 0, 0]), [0, 6, 0]).model;
    m = addMember(m, "B6", id([0, 6, 0]), [6, 6, 0]).model;
    m = addMember(m, "B6", id([3, 0, 6]), [3, 6, 6]).model;
    const top = Object.values(m.members).find((b) => b.b === id([3, 6, 6]))!;
    const clip = makeClip(m, [{ kind: "member", id: top.id }])!;
    const r = pasteClip(catalog, inv, m, clip, [3, 0, 0]);
    expect(r.check.errors.some((e) => e.includes("em cima de uma barra"))).toBe(true);
  });

  it("as candidatas conferidas só com a vizinhança são iguais às conferidas com a estrutura inteira", () => {
    const r = rng(77);
    let m = emptyModel();
    for (const p of [[0, 0, 0], [6, 0, 0], [6, 0, 6], [18, 0, 6]] as Vec3[]) m = addSupport(m, p).model;
    for (let i = 0; i < 45; i++) {
      const cs = allCandidates(catalog, inv, m, ["B6", "D6x6", "P6x6", "RC90", "CC", "B12"][i % 6], { inclined: false }).filter((c) => c.check.ok);
      if (cs.length) m = applyCandidate(m, cs[Math.floor(r() * cs.length)]);
    }
    for (const code of ["B6", "B12", "D6x12"]) {
      const near = allCandidates(catalog, inv, m, code);
      const whole = Object.keys(m.nodes).flatMap((id) => memberCandidates(catalog, inv, m, code, id));
      expect(near).toEqual(whole);
      for (const c of near) if (c.kind === "member") expect(c.check).toEqual(validateMember(catalog, inv, m, code, c.fromId, c.toPos));
    }
  });
});
