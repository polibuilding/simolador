// Exportar uma placa criada para impressão 3D (2.0.0-beta.16, regra P8): botão flutuante ao lado da placa criada
// escolhida na paleta (`PieceActions`). O sólido e o STL são feitos aqui mesmo, no navegador (sem internet também), por `render/platePrint`,
// que só é carregado no primeiro clique.
import { catalog } from "../core/catalog";
import { printCheck } from "../core/printShape";
import { useApp } from "./store";

export const isCreatedPlate = (code: string) => {
  const p = catalog.pieces[code];
  return !!p && p.origin === "user" && p.type === "plate" && !!p.outline;
};

/** A peça criada se imprime (placa ou RC)? `null`: não tem impressão; `{ error }`: tem, mas o ímã não cabe. */
export const printable = (code: string) => printCheck(catalog, code);

export async function exportPlateStl(code: string): Promise<void> {
  const check = printCheck(catalog, code);
  if (check?.error) return void useApp.setState({ hint: check.error });
  const { pieceStl } = await import("../render/platePrint");
  const { data, print } = await pieceStl(catalog, code);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type: "model/stl" }));
  a.download = `${code}.stl`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  const [w, d, h] = print.size.map((v) => v.toFixed(1).replace(".", ","));
  const ima = `${String(print.magnet.d).replace(".", ",")} × ${String(print.magnet.h).replace(".", ",")} mm`;
  const rc = catalog.pieces[code]?.type === "connector";
  useApp.setState({
    hint: rc
      ? `${code}.stl baixado: ${w} × ${d} × ${h} mm, deitada na mesa, furo para superímã de ${ima} no chanfro da esfera (Configurações › Medidas gerais).`
      : `${code}.stl baixado: ${w} × ${d} × ${h} mm, frente lisa na mesa, furos para superímã de ${ima} nos cantos (Configurações › Medidas gerais).`,
  });
}
