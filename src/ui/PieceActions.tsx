// Botões flutuantes da peça criada escolhida na paleta (2.0.0-beta.17), como a lixeira do corte nas pranchas: ícones
// pequenos ao lado da linha, fora da paleta, só enquanto a peça está escolhida. Imprimir em 3D (placas, P8) e apagar
// do catálogo (A13; desde a 2.0.0-beta.18 toda peça criada fica na paleta até ser apagada aqui).
import { useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { catalog } from "../core/catalog";
import { pieceLocations } from "../core/userPieces";
import { tr } from "./i18n";
import { exportPlateStl, printable } from "./PrintPlate";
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
/** lixeira (a mesma do corte nas pranchas) */
const TrashIcon = () => (
  <Svg>
    <path d="M2.5 4.5h11M6.5 4.5V3h3v1.5M4 4.5l.7 9h6.6l.7-9M6.7 7v4.5M9.3 7v4.5" />
  </Svg>
);

/** Apaga a peça criada do catálogo: pede confirmação; se ela está na montagem, não apaga e marca onde (X5). */
function deletePiece(code: string) {
  const st = useApp.getState();
  if (pieceLocations(st.history.present, code).length) return st.deletePiece(code);
  if (window.confirm(tr(`Apagar a ${code}? Ela sai da paleta e do .kit.`))) st.deletePiece(code);
}

export function PieceActions({ code }: { code: string }) {
  useApp((s) => s.colorRev); // peça mudou (cor, catálogo): refaz a conferência do ímã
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
  // placa e RC criadas se imprimem; se o ímã não cabe, o ícone fica apagado e diz por quê (o clique repete no rodapé)
  const print = printable(code);
  const stl = !!print;
  return createPortal(
    <div className="piece-acts" style={{ left: pos.x, top: pos.y }} onPointerDown={stop}>
      {stl && (
        <button
          data-act="stl"
          className={print?.error ? "off" : undefined}
          disabled={busy}
          onClick={async () => {
            if (print?.error) return useApp.setState({ hint: print.error });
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
          title={print?.error ?? `Imprimir em 3D: baixa a ${code} em STL, com ${p.type === "connector" ? "o furo do ímã no chanfro da esfera" : "os furos dos ímãs nos cantos chanfrados"}`}
          aria-label={`Imprimir a ${code} em 3D (STL)`}
        >
          <PrintIcon />
        </button>
      )}
      <button data-act="delete" className="trash" onClick={() => deletePiece(code)} title={`Apagar a ${code} da paleta e do .kit (só se ela não estiver na montagem)`} aria-label={`Apagar a ${code}`}>
        <TrashIcon />
      </button>
    </div>,
    document.body,
  );
}
