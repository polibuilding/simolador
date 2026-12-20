// Exportar uma placa criada para impressão 3D (2.0.0-beta.16, regra P8): botão flutuante ao lado da placa criada
// escolhida na paleta (`PieceActions`). O sólido e o STL são feitos aqui mesmo, no navegador (sem internet também), por `render/platePrint`,
// que só é carregado no primeiro clique.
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
