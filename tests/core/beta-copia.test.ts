import { beforeEach, describe, expect, it } from "vitest";
import { rememberBalls, restoreBalls, stamp } from "../../src/ui/betaCopy";
import { addMember, addSupport, emptyModel, findNodeAt, type Model, type Vec3 } from "../../src/core/model";
import { catalog } from "../../src/core/catalog";
import { rcBetween } from "../../src/core/adjustRc";

// navegador de mentira: só o que a cópia da BETA usa
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
};

function portico(): Model {
  let m = emptyModel();
  m = addSupport(m, [3, 0, 3]).model;
  m = addMember(m, "B6", findNodeAt(m, [3, 0, 3])!.id, [3, 6, 3]).model;
  return m;
}

describe("cópia própria da BETA: as ligações super leves voltam depois da oficial", () => {
  beforeEach(() => mem.clear());

  it("texto igual ao que a BETA gravou: nada muda", () => {
    const m = portico();
    const top = findNodeAt(m, [3, 6, 3])!.id;
    const withLc: Model = { ...m, nodes: { ...m.nodes, [top]: { ...m.nodes[top], ball: "LC" } } };
    rememberBalls("texto", withLc);
    expect(restoreBalls("texto", m).restored).toBe(0);
  });

  it("editada na oficial (texto mudou): a LC volta na esfera que ficou no lugar", () => {
    const m = portico();
    const top = findNodeAt(m, [3, 6, 3])!.id;
    const withLc: Model = { ...m, nodes: { ...m.nodes, [top]: { ...m.nodes[top], ball: "LC" } } };
    rememberBalls("texto da beta", withLc);
    const r = restoreBalls("texto da oficial", m);
    expect(r.restored).toBe(1);
    expect(r.model.nodes[top].ball).toBe("LC");
  });

  it("esfera que mudou de lugar na oficial não recebe a LC", () => {
    const m = portico();
    const top = findNodeAt(m, [3, 6, 3])!.id;
    rememberBalls("a", { ...m, nodes: { ...m.nodes, [top]: { ...m.nodes[top], ball: "LC" } } });
    const moved: Model = { ...m, nodes: { ...m.nodes, [top]: { ...m.nodes[top], pos: [4, 6, 3] } } };
    expect(restoreBalls("b", moved).restored).toBe(0);
  });

  it("carimbo estável e diferente para textos diferentes", () => {
    expect(stamp("abc")).toBe(stamp("abc"));
    expect(stamp("abc")).not.toBe(stamp("abd"));
  });

  it("a RC ajustável que sumiu na oficial volta (com a peça)", () => {
    let m = portico();
    const t = (120 * Math.PI) / 180;
    const tip = [3 + 6 * Math.sin(t), 6 - 6 * Math.cos(t), 3].map((v) => Math.round(v * 1e4) / 1e4) as Vec3;
    m = addMember(m, "B6", findNodeAt(m, [3, 6, 3])!.id, tip).model;
    const [col, beam] = Object.keys(m.members);
    const withRc = rcBetween(catalog, { kits: {}, unlimited: true }, m, col, beam).model!;
    rememberBalls("beta", withRc);
    const r = restoreBalls("oficial", m); // a oficial apagou a RC
    expect(r.restored).toBe(1);
    expect(Object.values(r.model.connectors).map((c) => c.code)).toEqual(["RC120"]);
  });
});
