// Catálogo de peças criadas (2.x, plano §11.2–11.4; 2.0.0-beta.17): juntar ao catálogo da sessão as peças guardadas
// no navegador ou num arquivo .kit, sem duplicar nem trocar o que já existe.
//   - Barra, tirante e RC: o código já é a medida (B5.12, T7.21, RC72.5), então o mesmo código é a mesma peça.
//   - Placa: o código só conta os lados (P5, P5-2…). Uma placa com o mesmo formato de uma que já existe é ela mesma
//     (`sameShape`); com um código já tomado por outro formato, ganha o próximo código livre (P5-3).
import type { Catalog, PieceDef } from "./catalog";
import { sameShape } from "./adjustPlate";
import { plateCode, registerUserPieces } from "./userPieces";

export interface MergeResult {
  /** código de cada peça na sessão, na ordem em que vieram (o da peça que já existia, se era a mesma) */
  codes: string[];
  /** peças que entraram agora */
  added: string[];
  /** placas que mudaram de código para não trocar outra: [código no arquivo, código na sessão] */
  renamed: [string, string][];
  /** recusadas, com o motivo (código de uma peça do kit, peça ilegível) */
  refused: string[];
}

/** Junta peças criadas ao catálogo da sessão (veja o começo do arquivo). As peças já foram limpas (`cleanUserPiece`). */
export function mergeUserPieces(cat: Catalog, pieces: PieceDef[]): MergeResult {
  const out: MergeResult = { codes: [], added: [], renamed: [], refused: [] };
  for (const p of pieces) {
    if (p.type === "plate" && p.outline) {
      const twin = Object.values(cat.pieces).find((q) => q.origin === "user" && q.type === "plate" && q.outline && sameShape(q.outline, p.outline!));
      if (twin) {
        out.codes.push(twin.code);
        continue;
      }
      const code = cat.pieces[p.code] ? plateCode(cat, p.outline.length) : p.code;
      const r = registerUserPieces(cat, [{ ...p, code }]);
      if (r.refused.length) out.refused.push(...r.refused);
      else {
        out.codes.push(code);
        out.added.push(code);
        if (code !== p.code) out.renamed.push([p.code, code]);
      }
      continue;
    }
    const cur = cat.pieces[p.code];
    if (cur && cur.origin !== "user") {
      out.refused.push(`${p.code} já é uma peça do kit`);
      continue;
    }
    if (cur) {
      out.codes.push(p.code);
      continue;
    }
    const r = registerUserPieces(cat, [p]);
    if (r.refused.length) out.refused.push(...r.refused);
    else (out.codes.push(p.code), out.added.push(p.code));
  }
  return out;
}
