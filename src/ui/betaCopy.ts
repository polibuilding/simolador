// Cópia própria da BETA (revisão de 13/12/2026; desde a 2.0.0 só a recuperação, uma vez, ao abrir). A oficial e a BETA dividem a estrutura guardada no navegador
// (simolador:autosave), e a oficial (1.10.9) não conhece as ligações super leves nem a RC de qualquer ângulo: ao editar
// lá, as LC viram C e as RC criadas somem. A BETA guarda à parte onde estavam e um carimbo do texto que ela mesma
// gravou; se, ao abrir, o texto guardado mudou (alguém editou na oficial), elas voltam onde ainda cabem.
import { catalog, LIGHT_BALL, type PieceDef } from "../core/catalog";
import { connectorSupported, isRigidConn, type Connector, type Model, type Vec3 } from "../core/model";
import { registerUserPieces } from "../core/userPieces";

const KEY = "simolador:beta:ligacoes-leves";

/** Carimbo curto de um texto (FNV-1a, 32 bits). */
export function stamp(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}

interface Record {
  stamp: string;
  balls: [string, Vec3][];
  /** RC de qualquer ângulo (peças criadas) e a definição delas */
  rcs?: Connector[];
  pieces?: PieceDef[];
}

/** Depois de gravar a estrutura compartilhada: guarda o carimbo e onde estão as LC. */
export function rememberBalls(text: string, model: Model): void {
  const balls = Object.values(model.nodes).filter((n) => n.ball === LIGHT_BALL).map((n) => [n.id, n.pos] as [string, Vec3]);
  const rcs = Object.values(model.connectors).filter((c) => isRigidConn(c.code) && catalog.pieces[c.code]?.origin === "user");
  const pieces = [...new Set(rcs.map((c) => c.code))].map((c) => catalog.pieces[c]);
  try {
    if (!balls.length && !rcs.length) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify({ stamp: stamp(text), balls, rcs, pieces } satisfies Record));
  } catch {
    /* armazenamento indisponível: ignora */
  }
}

/** Ao abrir: se a estrutura compartilhada mudou fora da BETA, devolve as LC às esferas que continuam no lugar. */
export function restoreBalls(text: string, model: Model): { model: Model; restored: number } {
  let rec: Record | null = null;
  try {
    rec = JSON.parse(localStorage.getItem(KEY) ?? "null");
  } catch {
    rec = null;
  }
  if ((!rec?.balls?.length && !rec?.rcs?.length) || !rec || rec.stamp === stamp(text)) return { model, restored: 0 };
  const same = (a: Vec3, b: Vec3) => a.every((v, i) => Math.abs(v - b[i]) < 1e-6);
  const nodes = { ...model.nodes };
  let restored = 0;
  for (const [id, pos] of rec.balls ?? []) {
    const n = nodes[id];
    if (!n || n.kind !== "sphere" || n.ball || !same(n.pos, pos)) continue;
    nodes[id] = { ...n, ball: LIGHT_BALL };
    restored++;
  }
  // RC de qualquer ângulo: a peça volta ao catálogo e a ligação volta onde as duas molas ainda estão
  let connectors = model.connectors;
  if (rec.rcs?.length) {
    registerUserPieces(catalog, rec.pieces ?? []);
    for (const c of rec.rcs) {
      if (connectors[c.id] || !catalog.pieces[c.code]) continue;
      if (!connectorSupported({ ...model, nodes, connectors }, c)) continue;
      connectors = { ...connectors, [c.id]: c };
      restored++;
    }
  }
  return { model: restored ? { ...model, nodes, connectors } : model, restored };
}

/** Apaga a cópia à parte (2.0.0: a BETA acabou; a recuperação acontece uma vez só). */
export function forgetBalls(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* armazenamento indisponível: ignora */
  }
}
