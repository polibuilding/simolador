// Eixos do modo 2D: X para o lado e Z para cima (a altura), no canto de baixo, no lugar dos eixos clicáveis do 3D.
import { flatOn, useApp } from "./store";

export function FlatAxes() {
  const on = useApp(flatOn);
  if (!on) return null;
  return (
    <svg className="flat-axes" viewBox="0 0 64 64" width="64" height="64" aria-hidden>
      <path d="M14 50H48" stroke="#e5484d" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M14 50V16" stroke="#3d8bff" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="52" cy="50" r="8" fill="#e5484d" />
      <circle cx="14" cy="12" r="8" fill="#3d8bff" />
      <text x="52" y="53.6" textAnchor="middle" fontSize="10" fontWeight="700" fill="#fff">X</text>
      <text x="14" y="15.6" textAnchor="middle" fontSize="10" fontWeight="700" fill="#fff">Z</text>
    </svg>
  );
}
