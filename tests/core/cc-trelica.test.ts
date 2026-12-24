// L6 (3.1.3): a CC não cruza as molas inclinadas das treliças, em qualquer plano (equipe 23/12).
import { describe, expect, it } from "vitest";
import { catalog } from "../../src/core/catalog";
import { emptyModel, type Model, type Vec3 } from "../../src/core/model";
import { validateConnector, validateMember } from "../../src/core/rules";
import { ccCrossings } from "../../src/core/rulesGeom";
import { connectorCandidates } from "../../src/core/snapping";

const inv = { kits: {}, unlimited: true };
const S3 = 3 * Math.sqrt(3);
/** nó do meio do banzo inferior de uma treliça de triângulos de B6: banzo em x, duas molas a 60° subindo */
function warren(webs: Vec3[] = [[-3, S3, 0], [3, S3, 0]], code = "B6"): Model {
  const m = emptyModel();
  const o: Vec3 = [9, 6, 6];
  m.nodes.o = { id: "o", kind: "sphere", pos: o };
  const put = (id: string, d: Vec3, c: string) => {
    m.nodes[id] = { id, kind: "sphere", pos: [o[0] + d[0], o[1] + d[1], o[2] + d[2]] };
    m.members[`m${id}`] = { id: `m${id}`, code: c, a: "o", b: id };
  };
  put("l", [-6, 0, 0], "B6");
  put("r", [6, 0, 0], "B6");
  webs.forEach((d, i) => put(`w${i}`, d, code));
  return m;
}
const cc = (m: Model, side: Vec3, code = "CC") => validateConnector(catalog, inv, m, { code, node: "o", dirs: [[1, 0, 0]], side });

describe("CC nas treliças", () => {
  it("não cabe do lado das molas inclinadas; cabe embaixo e dos lados", () => {
    const m = warren();
    for (const code of ["CC", "CC90"]) {
      expect(cc(m, [0, 1, 0], code).errors.join()).toMatch(/inclinada passa por esse lado/);
      for (const side of [[0, -1, 0], [0, 0, 1], [0, 0, -1]] as Vec3[]) expect(cc(m, side, code).ok).toBe(true);
    }
    const ok = connectorCandidates(catalog, inv, m, "CC", "o").filter((c) => c.check.ok);
    expect(ok.length).toBe(3);
  });
  it("uma só mola inclinada, ou uma diagonal, já basta", () => {
    expect(cc(warren([[3, S3, 0]]), [0, 1, 0]).ok).toBe(false);
    expect(cc(warren([[6, 6, 0]], "D6x6"), [0, 1, 0]).errors.join()).toMatch(/diagonal passa por esse lado/);
  });
  it("mola bem fora do plano da CC não a cruza", () => {
    const k = Math.SQRT1_2 * 6;
    expect(cc(warren([[0, k, k]]), [0, 1, 0]).ok).toBe(true);
  });
  it("com a CC posta, a mola inclinada não entra por ela", () => {
    const m = warren([]);
    m.connectors.c = { id: "c", code: "CC", node: "o", dirs: [[1, 0, 0]], side: [0, 1, 0] };
    expect(validateMember(catalog, inv, m, "B6", "o", [12, 6 + S3, 6], { free: true }).errors.join()).toMatch(/por dentro de uma CC/);
    expect(validateMember(catalog, inv, m, "B6", "o", [12, 6, 6 + S3], { free: true }).ok).toBe(true);
    const old = warren();
    old.connectors.c = m.connectors.c;
    expect(ccCrossings(catalog, old).length).toBe(1);
  });
});
