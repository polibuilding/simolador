// Exportar uma placa criada para impressão 3D (2.0.0-beta.16, regra P8): aparece na paleta abaixo da placa criada
// escolhida. O sólido e o STL são feitos aqui mesmo, no navegador (sem internet também), por `render/platePrint`,
// que só é carregado no primeiro clique.
import { useState } from "react";
import { catalog } from "../core/catalog";
import { useApp } from "./store";

export const isCreatedPlate = (code: string) => {
  const p = catalog.pieces[code];
  return !!p && p.origin === "user" && p.type === "plate" && !!p.outline;
};

export async function exportPlateStl(code: string): Promise<void> {
  const { plateStl } = await import("../render/platePrint");
  const { data, print } = await plateStl(catalog, code);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type: "model/stl" }));
  a.download = `${code}.stl`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  const [w, d, h] = print.size.map((v) => v.toFixed(1).replace(".", ","));
  const ima = `${String(print.magnet.d).replace(".", ",")} × ${String(print.magnet.h).replace(".", ",")} mm`;
  const warn = print.warnings.length ? ` Atenção: ${print.warnings.join("; ")}.` : "";
  useApp.setState({
    hint: `${code}.stl baixado: ${w} × ${d} × ${h} mm, frente lisa na mesa, furos para superímã de ${ima} nos cantos (Configurações › Medidas gerais).${warn}`,
  });
}

/** Botão "Imprimir em 3D (STL)" da placa criada. */
export function PrintPlateButton({ code }: { code: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      className="piece-action"
      disabled={busy}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={async (e) => {
        e.stopPropagation();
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
      title={`Baixar a ${code} em STL para imprimir em 3D, com os furos dos ímãs nos cantos chanfrados`}
    >
      <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M8 2v8M4.5 6.5 8 10l3.5-3.5M2.5 12.5h11" />
      </svg>
      {busy ? "Gerando…" : "Imprimir em 3D (STL)"}
    </button>
  );
}
