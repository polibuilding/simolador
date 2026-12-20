import { catalog } from "../core/catalog";
import { available, usage, structureMass } from "../core/inventory";
import { boardsOf } from "../core/model";
import { LIGHT_BALL } from "../core/lightBalls";
import { boardName } from "../core/boards";
import { Chevrons } from "./Palette";
import { ballsPerRoll, ropeChainOf, ropePlan, ropeSpec, ropeText } from "../core/rope";
import { panelOpen, useApp, useModel } from "./store";
import { M, fmt, posText, Row, Section } from "./panelParts";
import { Selected, BoardSelected, MultiSelected } from "./PanelSelected";

function Summary() {
  const model = useModel();
  const inventory = useApp((s) => s.inventory);
  const used = usage(model);
  const nodes = Object.values(model.nodes);
  const codes = Object.keys(used).sort();
  if (!nodes.length) {
    return (
      <>
        <h2>Estrutura vazia</h2>
        <p className="lead">Arraste uma <strong>GC</strong> para a chapa e puxe as molas a partir da esfera. <strong>?</strong> mostra os atalhos.</p>
      </>
    );
  }
  const xs = nodes.map((n) => n.pos[0]);
  const ys = nodes.map((n) => n.pos[1]);
  const zs = nodes.map((n) => n.pos[2]);
  const span = (a: number[]) => (Math.max(...a) - Math.min(...a)) * M;
  const levels = new Set(ys.map((y) => Math.round(y * 100))).size;
  const mass = structureMass(model, catalog);
  return (
    <>
      <h2>Resumo da estrutura</h2>
      <dl>
        <Row k="Planta" v={`${fmt(span(xs), 0)} × ${fmt(span(zs), 0)} mm`} />
        <Row k="Altura" v={`${fmt(span(ys), 0)} mm`} />
        <Row k="Níveis" v={levels} />
        {mass.g > 0 && <Row k="Massa" v={mass.missing.length ? `≈ ${fmt(mass.g, 0)} g (sem ${mass.missing.join(", ")})` : `≈ ${fmt(mass.g, 0)} g`} />}

      </dl>
      <table className="bom">
        <thead>
          <tr>
            <th>Peça</th>
            <th>Usadas</th>
            {!inventory.unlimited && <th>Restam</th>}
          </tr>
        </thead>
        <tbody>
          {codes.map((c) => {
            const total = available(catalog, inventory, c);
            if (c === "CABLE") {
              const plan = ropePlan(catalog, model);
              const rest = Number.isFinite(total) ? total * ropeSpec(catalog).roll - plan.mm : Infinity;
              return (
                <tr key={c} className={rest < 0 ? "over" : ""}>
                  <td>{c}</td>
                  <td>{plan.cuts.length} {plan.cuts.length === 1 ? "pedaço" : "pedaços"}</td>
                  {!inventory.unlimited && <td>{Number.isFinite(rest) ? `${fmt(rest / 10, 0)} cm` : "∞"}</td>}
                </tr>
              );
            }
            return (
              <tr key={c} className={Number.isFinite(total) && total - used[c] < 0 ? "over" : ""}>
                <td>{c}</td>
                <td>{used[c]}</td>
                {!inventory.unlimited && <td>{Number.isFinite(total) ? total - used[c] : "∞"}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
      <RopeSummary />
    </>
  );
}

/** Cabo (Kit 3): quanto foi usado (cm | bolinhas) e o plano de corte de cada rolo. */
export function RopeSummary() {
  const model = useModel();
  const inventory = useApp((s) => s.inventory);
  const plan = ropePlan(catalog, model);
  if (!plan.cuts.length) return null;
  const sp = ropeSpec(catalog);
  const rolls = available(catalog, inventory, "CABLE");
  const limited = Number.isFinite(rolls);
  const cm = (mm: number) => fmt(mm / 10, 1);
  const order = new Map(plan.cuts.map((c, i) => [c.id, i + 1]));
  return (
    <Section title="Cabo">
      <p className="rope-total">
        {limited ? (
          <>
            <b>{cm(plan.mm)}</b>/{cm(rolls * sp.roll)} cm | <b>{plan.balls}</b>/{rolls * ballsPerRoll(sp)} bolinhas
          </>
        ) : (
          <>
            <b>{cm(plan.mm)}</b> cm | <b>{plan.balls}</b> bolinhas · {plan.rolls.length} {plan.rolls.length === 1 ? "rolo" : "rolos"}
          </>
        )}
      </p>
      {plan.splices > 0 && (
        <p className="rope-roll-title">
          {plan.splices} {plan.splices === 1 ? "emenda" : "emendas"}: o pedaço que não cabe inteiro numa sobra é dividido, e as partes se unem com um CABLE CLIP C.
        </p>
      )}
      {plan.rolls.map((r, i) => (
        <div key={i} className="rope-roll">
          <p className="rope-roll-title">
            Rolo {i + 1}: {r.some((c) => c.uncut) ? "sem cortar" : `cortar ${r.length} ${r.length === 1 ? "pedaço" : "pedaços"} · sobram ${ballsPerRoll(sp) - r.reduce((n, c) => n + c.balls, 0)} bolinhas`}
          </p>
          <ol>
            {r.map((c, k) => (
              <li key={`${c.id}-${c.part ?? 0}-${k}`} value={order.get(c.id)}>
                {c.uncut ? `${ropeText(c.balls, c.cutMm)} · sem cortar (o resto do rolo fica preso)` : ropeText(c.balls, c.cutMm)}
                {c.part ? ` · parte ${c.part} de ${c.of} (emenda)` : ""}
              </li>
            ))}
          </ol>
        </div>
      ))}
    </Section>
  );
}

export function PropertiesPanel({ hidden = false }: { hidden?: boolean }) {
  const sel = useApp((s) => s.selection);
  const many = useApp((s) => s.multi.length > 0);
  const board = useApp((s) => s.selectedBoard);
  // o painel só abre e fecha pelas setas (« »): selecionar uma peça não o abre; aberto, mostra a peça selecionada
  const close = () => (useApp.getState().setPropsOpen(false), useApp.setState({ propsPeek: false }));
  return (
    <aside className={`props${hidden ? " is-hidden" : ""}`} aria-hidden={hidden || undefined}>
      <button className="props-close" onClick={close} title="Recolher o resumo" aria-label="Recolher o resumo"><Chevrons dir="right" /></button>
      {many ? <MultiSelected /> : sel ? <Selected /> : board ? <BoardSelected /> : <Summary />}
    </aside>
  );
}

/** Resumo recolhido: só a seta « transparente no canto de cima, à direita (como a » da paleta). */
export function SummaryTab({ hidden = false }: { hidden?: boolean }) {
  const model = useModel();
  const n = Object.keys(model.nodes).length + Object.keys(model.members).length + Object.keys(model.plates).length + Object.keys(model.connectors).length;
  return (
    <button className={`summary-open${hidden ? " is-hidden" : ""}`} tabIndex={hidden ? -1 : undefined} onClick={() => useApp.getState().setPropsOpen(true)} title={`Abrir o resumo${n ? ` · ${n} peças` : ""}`} aria-label="Abrir o resumo">
      <Chevrons dir="left" />
    </button>
  );
}

/** Nome da peça selecionada, bem de leve no canto de baixo, à direita (sem precisar abrir o resumo). */
export function SelectionTag() {
  const model = useModel();
  const sel = useApp((s) => s.selection);
  const multi = useApp((s) => s.multi.length);
  const board = useApp((s) => s.selectedBoard);
  const extra = useApp((s) => s.boardExtra.length);
  const open = useApp(panelOpen);
  let text = "";
  if (multi) text = `${multi} peças selecionadas`;
  else if (sel?.kind === "node") {
    const n = model.nodes[sel.id];
    if (n) text = `${n.kind === "support" ? "GC" : n.kind === "clip" ? "Ponto de cabo" : n.kind === "ring" ? "Anel de cabo" : n.ball === LIGHT_BALL ? "Ligação super leve (LC)" : "Esfera (C)"} · ${posText(n.pos)}`;
  } else if (sel) {
    const code = sel.kind === "member" ? model.members[sel.id]?.code : sel.kind === "plate" ? model.plates[sel.id]?.code : model.connectors[sel.id]?.code;
    const name = code ? catalog.pieces[code]?.name : undefined;
    if (code) text = !name || name === code ? code : name.includes(code) ? name : `${code} · ${name}`;
    if (sel.kind === "member" && model.members[sel.id]) {
      const mb = model.members[sel.id];
      if (catalog.pieces[mb.code]?.type === "rope") {
        const ch = ropeChainOf(catalog, model, mb.id);
        text = `${ch?.ends.includes("tap") ? "Pendural" : "Cabo"}${ch?.balls ? ` · ${ropeText(ch.balls, ch.cutMm)}` : ""}`;
      } else if (mb.stiff) text += " · com enrijecedor";
    }
    if (sel.kind === "connector" && model.connectors[sel.id]) text += ` · ${posText(model.nodes[model.connectors[sel.id].node]?.pos ?? [0, 0, 0])}`;
  } else if (board) {
    const b = boardsOf(model).find((x) => x.id === board);
    if (b) text = extra ? `${extra + 1} chapas selecionadas` : boardName(b);
  }
  return (
    <span className={`selection-tag${text && !open ? "" : " is-hidden"}`} aria-live="polite">
      {text}
    </span>
  );
}
