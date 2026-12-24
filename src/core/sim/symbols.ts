// Símbolos do modelo de barras (Simolar, vista Barras; equipe 23/12, regra M19), pelas convenções da resistência dos
// materiais: apoio fixo (triângulo), engaste (linha de chão com hachura), rótula (círculo) e nó rígido (sem círculo).
// Só decide o que vai em cada nó; o desenho fica em render/BarSymbols.tsx.
import type { FemGeometry } from "../fem/engine";

/** Símbolo de apoio num plano vertical (`yaw`: ângulo do plano com o eixo x, em torno da vertical). */
export interface SupportSymbol {
  node: number;
  kind: "fixo" | "engaste";
  yaw: number;
}
/** Rótula: no centro do nó, ou na ponta de uma barra que chega articulada num nó rígido. */
export interface HingeSymbol {
  node: number;
  end?: { bar: number; atA: boolean };
}

export function barSymbols(geo: Pick<FemGeometry, "nodes" | "support" | "bars" | "conns" | "flat">): { supports: SupportSymbol[]; hinges: HingeSymbol[] } {
  const supports: SupportSymbol[] = [];
  const hinges: HingeSymbol[] = [];
  const endsAt = geo.nodes.map(() => [] as { bar: number; atA: boolean }[]);
  geo.bars.forEach((b, i) => (endsAt[b.a].push({ bar: i, atA: true }), endsAt[b.b].push({ bar: i, atA: false })));
  const connsAt = geo.nodes.map(() => [] as FemGeometry["conns"]);
  for (const c of geo.conns) connsAt[c.node].push(c);

  geo.nodes.forEach((_, n) => {
    const ends = endsAt[n];
    const conns = connsAt[n];
    if (geo.support[n]) {
      // GC sozinha: rótula nas duas direções. A RC na base engasta só no plano dela (L10); na outra direção, segue rótula
      const base = conns.filter((c) => c.kind === "base" && c.ends.length);
      const yaws: number[] = [];
      for (const c of base) {
        const s = c.side ?? [1, 0, 0];
        // o plano não tem frente nem costas: yaw entre −90° e 90°
        let y = Math.atan2(-s[2], s[0]);
        if (y > Math.PI / 2 + 1e-6) y -= Math.PI;
        if (y <= -Math.PI / 2 + 1e-6) y += Math.PI;
        if (!yaws.some((v) => Math.abs(Math.sin(v - y)) < 0.1)) yaws.push(y);
      }
      for (const yaw of yaws) supports.push({ node: n, kind: "engaste", yaw });
      if (!yaws.length) supports.push({ node: n, kind: "fixo", yaw: 0 });
      if (!geo.flat && yaws.length < 2) supports.push({ node: n, kind: "fixo", yaw: (yaws[0] ?? 0) + Math.PI / 2 });
      // o círculo: no vértice do triângulo; ou, na GC engastada, nas outras barras que chegam nela
      const held = new Set(base.flatMap((c) => c.ends.map((e) => e.bar)));
      if (!held.size) hinges.push({ node: n });
      else for (const e of ends) if (!held.has(e.bar)) hinges.push({ node: n, end: e });
      return;
    }
    if (ends.length < 2) return; // ponta livre: sem símbolo
    // barras unidas por RC ou CC formam um grupo rígido; entre grupos, rótula
    const group = new Map(ends.map((e) => [e.bar, e.bar]));
    const root = (b: number): number => (group.get(b) === b ? b : root(group.get(b)!));
    for (const c of conns) for (let i = 1; i < c.ends.length; i++) if (group.has(c.ends[0].bar) && group.has(c.ends[i].bar)) group.set(root(c.ends[i].bar), root(c.ends[0].bar));
    const sizes = new Map<number, number>();
    for (const e of ends) sizes.set(root(e.bar), (sizes.get(root(e.bar)) ?? 0) + 1);
    if (sizes.size === 1) return; // nó rígido
    const rigid = [...sizes].filter(([, k]) => k > 1);
    // nenhuma ligação, ou duas barras contínuas que se cruzam: a rótula é no próprio nó
    if (rigid.length !== 1) return void hinges.push({ node: n });
    for (const e of ends) if (root(e.bar) !== rigid[0][0]) hinges.push({ node: n, end: e });
  });
  return { supports, hinges };
}
