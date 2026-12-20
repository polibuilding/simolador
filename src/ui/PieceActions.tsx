// Botões flutuantes da peça criada escolhida na paleta (2.0.0-beta.17), como a lixeira do corte nas pranchas: ícones
// pequenos ao lado da linha, fora da paleta, só enquanto a peça está escolhida. Imprimir em 3D (placas, P8) e guardar
// no catálogo (§11.2). O × para apagar do catálogo fica na própria linha (ao passar o mouse).
import { useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { catalog } from "../core/catalog";
import { exportPlateStl, isCreatedPlate } from "./PrintPlate";
import { useApp } from "./store";

const Svg = ({ children }: { children: React.ReactNode }) => (
  <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {children}
  </svg>
);
/** impressão 3D: a peça sobre a mesa da impressora, com o bico em cima */
const PrintIcon = () => (
  <Svg>
    <path d="M6.5 2h3v2.2L8 6 6.5 4.2z" />
    <path d="M4 9.5h8l1.5 3H2.5z" />
    <path d="M1.5 14.5h13" />
  </Svg>
);
/** catálogo: marcador de página */
const SaveIcon = () => (
  <Svg>
    <path d="M4 2h8v12l-4-3-4 3z" />
    <path d="M8 4.8v3.6M6.2 6.6h3.6" />
  </Svg>
);

export function PieceActions({ code }: { code: string }) {
  const saved = useApp((s) => s.savedPieces.includes(code));
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [busy, setBusy] = useState(false);
  useLayoutEffect(() => {
    const place = () => {
      const row = document.querySelector<HTMLElement>(`.palette .piece[data-code="${CSS.escape(code)}"]`);
      const pal = row?.closest<HTMLElement>(".palette");
      if (!row || !pal) return setPos(null);
      const r = row.getBoundingClientRect();
      const p = pal.getBoundingClientRect();
      // fora da paleta: a linha rolou para fora da vista, os botões somem
      if (r.bottom < p.top || r.top > p.bottom) return setPos(null);
      setPos({ x: p.right + 8, y: r.top + r.height / 2 });
    };
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    const t = window.setInterval(place, 400); // a paleta muda de tamanho (resumo, paleta recolhida)
    return () => (window.removeEventListener("scroll", place, true), window.removeEventListener("resize", place), window.clearInterval(t));
  }, [code]);
  const p = catalog.pieces[code];
  if (!pos || p?.origin !== "user") return null;
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  const stl = isCreatedPlate(code);
  if (!stl && saved) return null;
  return createPortal(
    <div className="piece-acts" style={{ left: pos.x, top: pos.y }} onPointerDown={stop}>
      {stl && (
        <button
          data-act="stl"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await exportPlateStl(code);
            } catch (err) {
              console.error(err);
              useApp.setState({ hint: `Não deu para gerar o STL da ${code}: ${(err as Error)?.message ?? err}` });
            } finally {
              setBusy(false);
            }
          }}
          title={`Imprimir em 3D: baixa a ${code} em STL, com os furos dos ímãs nos cantos chanfrados`}
          aria-label={`Imprimir a ${code} em 3D (STL)`}
        >
          <PrintIcon />
        </button>
      )}
      {!saved && (
        <button data-act="save" onClick={() => useApp.getState().savePiece(code)} title={`Guardar a ${code} no catálogo: fica na paleta, mesmo sem estar na montagem`} aria-label={`Guardar a ${code} no catálogo`}>
          <SaveIcon />
        </button>
      )}
    </div>,
    document.body,
  );
}
