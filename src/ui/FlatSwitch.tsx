// Chave 2D / 3D (3.2.0, regra T1), ao lado da Ajustável. O programa abre em 3D; em 2D a montagem fica no plano da
// frente, sem o cubo de vistas. O estado não é uma preferência: é a marca `flat` do modelo (core/flat.ts).
import { flatOn, useApp } from "./store";

export function FlatSwitch() {
  const on = useApp(flatOn);
  const set = useApp((s) => s.setFlat);
  return (
    <div className="adjust-switch" onPointerDown={(e) => e.stopPropagation()}>
      <button
        className={`adjust-btn flat-btn${on ? " on" : ""}`}
        role="switch"
        aria-checked={on}
        aria-label="Modo 2D"
        onClick={() => set(!on)}
        title={on ? "Modo 2D ligado: a estrutura fica no plano da frente. Clique para voltar ao 3D." : "Modo 2D: montar, calcular e desenhar a estrutura num plano só, de frente."}
      >
        <span className={`flat-opt${on ? "" : " cur"}`}>3D</span>
        <span className="adjust-track" aria-hidden><span className="adjust-knob" /></span>
        <span className={`flat-opt${on ? " cur" : ""}`}>2D</span>
      </button>
    </div>
  );
}
