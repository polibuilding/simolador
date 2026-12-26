// Vizinhança (3.2.4): a parte do modelo que toca numa caixa. As conferências de encaixe (colisões, ângulos, placas e
// ligações) só dependem do que está perto da peça nova; olhar a estrutura inteira para cada direção custava quase 1 s
// por peça colocada numa torre de 140 molas.
import type { Model, Vec3 } from "./model";

export type Box = [number, number, number, number, number, number];

export function boxOf(ps: Vec3[], margin = 0): Box {
  const b: Box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const p of ps) for (let k = 0; k < 3; k++) (b[k] = Math.min(b[k], p[k] - margin)), (b[k + 3] = Math.max(b[k + 3], p[k] + margin));
  return b;
}
const meets = (a: Box, b: Box) => a[0] <= b[3] && b[0] <= a[3] && a[1] <= b[4] && b[1] <= a[4] && a[2] <= b[5] && b[2] <= a[5];

/** Prepara o modelo e devolve a função que recorta: peças que tocam a caixa, com as esferas e ligações delas. */
export function cutter(model: Model): (box: Box) => Model {
  const P = (id: string) => model.nodes[id].pos;
  const nodes = Object.values(model.nodes).map((n) => ({ n, b: boxOf([n.pos]) }));
  const members = Object.values(model.members).map((m) => ({ m, b: boxOf([P(m.a), P(m.b)]) }));
  const plates = Object.values(model.plates).map((p) => ({ p, b: boxOf(p.corners.map(P)) }));
  const connectors = Object.values(model.connectors);
  return (box) => {
    const local: Model = { ...model, nodes: {}, members: {}, plates: {}, connectors: {} };
    const keep = (id: string) => (local.nodes[id] = model.nodes[id]);
    for (const { n, b } of nodes) if (meets(b, box)) keep(n.id);
    for (const { m, b } of members) if (meets(b, box)) (local.members[m.id] = m), keep(m.a), keep(m.b);
    for (const { p, b } of plates) if (meets(b, box)) (local.plates[p.id] = p), p.corners.forEach(keep);
    for (const c of connectors) if (local.nodes[c.node]) local.connectors[c.id] = c;
    return local;
  };
}
