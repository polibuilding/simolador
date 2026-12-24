import { catalog } from "../core/catalog";
import { flatOn, useApp } from "./store";
import { EDITION, VERSION, VERSION_SHORT } from "../version";

/** Dica da ferramenta: texto pequeno direto no fundo da cena, acima da barra de baixo. */
export function HintLine() {
  const tool = useApp((s) => s.tool);
  const ghost = useApp((s) => s.ghost);
  const hint = useApp((s) => s.hint);
  const ok = ghost ? (ghost.kind === "group" ? ghost.check.ok : ghost.cand.check.ok) : null;
  const state = ok === false ? "bad" : "info";
  const dragging = tool.kind !== "select" && tool.viaDrag;
  // poucas palavras, sempre numa linha só (equipe, 23/12): o rodapé diz o essencial
  const flat = useApp(flatOn);
  const empty = useApp((s) => Object.keys(s.history.present.nodes).length === 0);
  const bar = tool.kind === "place" && catalog.pieces[tool.code]?.type === "bar";
  const message =
    hint ??
    (tool.kind === "select"
      ? empty
        ? "Clique numa peça à esquerda para começar."
        : flat
          ? "Duplo clique numa peça para movê-la · direito arrasta a vista · ? atalhos"
          : "Duplo clique numa peça para movê-la · direito gira a vista · ? atalhos"
      : ok
        ? dragging
          ? "Solte para encaixar."
          : bar
            ? "Clique para encaixar · R gira · Shift inclina · Esc sai"
            : "Clique para encaixar · R gira · Esc sai"
        : "Leve a peça até um ponto verde ou uma esfera.");
  return (
    <p className={`hint-line ${state}`} role="status" aria-live="polite">
      {message}
    </p>
  );
}

/** Versão, bem de leve no canto inferior direito. */
export function VersionTag() {
  return (
    <span className="version-tag" title={`siMOLAdor ${VERSION}${EDITION ? ` · versão ${EDITION}` : ""}`}>
      v{VERSION_SHORT}
    </span>
  );
}
