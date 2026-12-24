import { lazy, Suspense, useEffect } from "react";
import { Scene } from "./render/Scene";
import { Palette } from "./ui/Palette";
import { PropertiesPanel, SelectionTag, SummaryTab } from "./ui/PropertiesPanel";
import { HintLine, VersionTag } from "./ui/StatusBar";
import { FlatAxes } from "./ui/FlatAxes";
import { Dock } from "./ui/Dock";
import { Toolbar } from "./ui/Toolbar";
import { Shortcuts } from "./ui/Shortcuts";
import { AdvancedConfig } from "./ui/Config";
import { AppNotices } from "./ui/AppNotices";
import { GROUPS, PaletteMini } from "./ui/Palette";
import { flatOn, panelOpen, useApp } from "./ui/store";
import { catalog, configState, markConfigBootOk } from "./core/catalog";

// as pranchas (desenhos, PDF, DXF) só carregam quando são abertas: o programa abre mais rápido
const SheetsView = lazy(() => import("./ui/SheetsView").then((m) => ({ default: m.SheetsView })));
// ambiente de ensaios do Simolar (2.0.0-beta.27): carrega só quando aberto, como as pranchas
const SimolarView = lazy(() => import("./ui/SimolarView").then((m) => ({ default: m.SimolarView })));
import { openProject, saveProject } from "./ui/files";
import { logError } from "./ui/errorlog";
import { available } from "./core/inventory";
import { viewArrows } from "./core/boards";
import { LINK_MODES } from "./core/nodeMove";
import { view } from "./interaction/ctx";

/** Retângulo de seleção: azul = só o que está inteiro dentro; verde tracejado = o que tocar. */
function SelectBox() {
  const box = useApp((s) => s.box);
  if (!box) return null;
  const crossing = box.x1 < box.x0;
  return (
    <div
      className={`select-box${crossing ? " crossing" : ""}`}
      style={{
        left: Math.min(box.x0, box.x1),
        top: Math.min(box.y0, box.y1),
        width: Math.abs(box.x1 - box.x0),
        height: Math.abs(box.y1 - box.y0),
      }}
    />
  );
}

function useShortcuts() {
  useEffect(() => {
    const onShift = (e: KeyboardEvent) => useApp.getState().setShiftHeld(e.shiftKey);
    const onBlur = () => useApp.getState().setShiftHeld(false);
    const onKey = (e: KeyboardEvent) => {
      onShift(e);
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT") return;
      const st = useApp.getState();
      if (st.settingsOpen) return; // janela de configurações aberta: as teclas são dela
      if (st.simOpen) return; // ambiente do Simolar: as teclas são dele (SimolarView)
      if (st.sheetsOpen) {
        // o Esc não sai das pranchas (equipe 21/12): volta-se à montagem pelo botão Montagem
        // nas pranchas, Ctrl+Z / Ctrl+Y desfazem e refazem as mudanças das pranchas (não as da montagem)
        const k = e.key.toLowerCase();
        if ((e.ctrlKey || e.metaKey) && (k === "z" || k === "y")) {
          e.preventDefault();
          if (k === "y" || e.shiftKey) st.redoSheet();
          else st.undoSheet();
        }
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      // C abre e fecha o resumo, em qualquer momento (até no meio de um comando)
      if (!mod && !e.altKey && k === "c" && st.tool.kind !== "paste") {
        const open = st.propsOpen || st.propsPeek;
        st.setPropsOpen(!open);
        useApp.setState({ propsPeek: false });
        return;
      }
      if (e.key === "Escape" && st.dropper) {
        st.setDropper(null);
        useApp.setState({ hint: "Conta-gotas cancelado." });
      } else if (e.key === "Escape" && st.helpOpen) {
        st.setHelpOpen(false);
      } else if (e.key === "Escape" && (st.rcFrom || st.rcGc)) {
        useApp.setState({ rcFrom: null, rcGc: null, hint: "RC cancelada." });
      } else if (e.key === "Escape" && st.plateFrom.length) {
        // placa ajustável começada: o primeiro Esc só desfaz o contorno
        useApp.setState({ plateFrom: [], hint: "Contorno da placa cancelado." });
      } else if (e.key === "Backspace" && st.plateFrom.length && !st.selection && !st.multi.length) {
        // tira a última esfera do contorno
        e.preventDefault();
        useApp.setState({ plateFrom: st.plateFrom.slice(0, -1) });
      } else if (e.key === "Escape" && (st.linkFrom || st.ropeBall || st.ropeAir)) {
        // primeiro Esc: só cancela a ligação começada
        useApp.setState({ linkFrom: null, ropeBall: null, ropeAir: null, hint: "Ligação cancelada." });
      } else if (e.key === "Escape") {
        // E18: Esc cancela primeiro o que está em andamento (comando, depois a seleção); só sem nada para cancelar
        // ele recolhe o painel lateral. O resumo aberto pelo duplo clique fecha junto com o movimento.
        if (st.tool.kind !== "select") {
          st.disarm();
          if (st.propsPeek) useApp.setState({ propsPeek: false });
        } else if (st.selection || st.multi.length || st.selectedBoard) st.select(null); // limpa também a seleção múltipla
        else if (st.propsOpen || st.propsPeek) {
          st.setPropsOpen(false);
          useApp.setState({ propsPeek: false });
        }
      } else if ((e.key === "Delete" || e.key === "Backspace") && (st.selection || st.multi.length)) {
        e.preventDefault();
        st.removeSelected();
      } else if ((e.key === "Delete" || e.key === "Backspace") && st.selectedBoard) {
        e.preventDefault();
        st.removeSelectedBoard();
      } else if (mod && k === "s") {
        e.preventDefault();
        void saveProject(e.shiftKey);
      } else if (mod && k === "o") {
        e.preventDefault();
        void openProject();
      } else if (mod && k === "c") {
        st.copySelection();
      } else if (mod && k === "x" && (st.selection || st.multi.length)) {
        e.preventDefault();
        st.startMoveSelection();
      } else if (mod && k === "v") {
        e.preventDefault();
        st.startPaste();
      } else if (st.tool.kind === "select" && st.selectedBoard && e.key.startsWith("Arrow")) {
        // chapa selecionada (1.10.7): as setas seguem o que se vê na tela, no eixo da grade mais próximo
        // (1 M; Ctrl: 6 M; Alt: 1/4 M); Shift + ← / → gira 15° (→ horário, ← anti-horário, vistos de cima)
        e.preventDefault();
        const key = e.key as "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown";
        if (e.shiftKey && flatOn(st)) useApp.setState({ hint: "No modo 2D a chapa não gira." });
        else if (e.shiftKey) {
          if (key === "ArrowLeft" || key === "ArrowRight") st.turnSelectedBoard(key === "ArrowRight" ? -15 : 15);
          else useApp.setState({ hint: "Shift + ← / → gira a chapa 15°. Setas movem; Ctrl + setas: 6 módulos; Alt + setas: 1/4." });
        } else {
          const step = mod ? 6 : e.altKey ? 0.25 : 1;
          const d = viewArrows(view.right())[key];
          if (d && flatOn(st) && d[1]) useApp.setState({ hint: "No modo 2D a chapa só anda para os lados (← / →)." });
          else if (d) st.nudgeBoards([d[0] * step, d[1] * step]);
        }
      } else if (st.tool.kind === "place" && (st.tool.code === "RING-P" || st.tool.code === "RING-M" || st.tool.code === "CABLE") && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
        // ponto no ar do cabo (e mover um anel): ↑/↓ mudam a altura (1 módulo; Shift: 6), de 1 a 60
        e.preventDefault();
        const dy = (e.key === "ArrowUp" ? 1 : -1) * (e.shiftKey ? 6 : 1);
        useApp.setState({ ringY: Math.max(1, Math.min(60, st.ringY + dy)) });
      } else if (st.tool.kind === "paste" && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
        e.preventDefault();
        st.pasteAdjust({ dy: (e.key === "ArrowUp" ? 1 : -1) * (e.shiftKey ? 6 : 1) });
      } else if (st.tool.kind === "paste" && !mod && (k === "x" || k === "y" || k === "z")) {
        // na tela Z é a altura: Y espelha no eixo y da tela (o z do modelo); Z continua valendo como antes
        st.pasteAdjust({ flip: k === "x" ? "x" : "z" });
      } else if (mod && k === "z" && !e.shiftKey) {
        e.preventDefault();
        st.undo();
      } else if (mod && (k === "y" || (k === "z" && e.shiftKey))) {
        e.preventDefault();
        st.redo();
      } else if (!mod && k === "r") {
        st.rotate();
      } else if (!mod && k === "g" && st.tool.kind === "moveBody") {
        // G: no arraste livre, segue um modo (uma liberdade) por vez; no fim, volta ao livre
        st.cycleDofMode();
      } else if (!mod && k === "n" && st.selection?.kind === "node") {
        st.startMoveNode(false);
      } else if (!mod && k === "m" && st.multi.length) {
        st.startMoveSelection();
      } else if (!mod && k === "m" && st.selection) {
        st.startMove(false);
      } else if (e.key === " " && !mod && (st.tool.kind === "moveNode" || st.tool.kind === "moveBody")) {
        // mexendo uma peça: Espaço passa para a próxima etapa (a forma desta fica travada); Shift+Espaço volta
        e.preventDefault();
        st.cycleScope(e.shiftKey ? -1 : 1);
      } else if ((e.key === "Tab" || e.key === "ArrowRight" || e.key === "ArrowLeft") && !mod && (st.tool.kind === "moveNode" || st.tool.kind === "moveBody")) {
        // Tab (ou → / ←): percorre as referências do caminho: limites azul ↔ vermelho, posições na horizontal/vertical
        // e, na esfera de uma mola, as circunferências; Shift+Tab volta
        e.preventDefault();
        const back = e.key === "ArrowLeft" || (e.key === "Tab" && e.shiftKey);
        const next = st.snapCycle + (back ? -1 : 1);
        useApp.setState({ snapCycle: next || (back ? -1 : 1) });
      } else if (e.key === "Tab" && !mod && (st.tool.kind === "moveGroup" || (st.tool.kind === "place" && st.tool.code === "GC"))) {
        // pontos de encaixe sobrepostos perto do cursor: Tab escolhe o próximo
        e.preventDefault();
        useApp.setState({ snapCycle: st.snapCycle + 1 });
      } else if (e.key === "Tab" && !mod && st.tool.kind === "place" && st.linkFrom && ["bar", "cable"].includes(catalog.pieces[st.tool.code]?.type ?? "")) {
        // ligação de duas esferas começada: Tab troca quem anda (só a segunda → as duas por igual → só a primeira)
        e.preventDefault();
        const i = LINK_MODES.indexOf(st.linkMode);
        useApp.setState({ linkMode: LINK_MODES[(i + (e.shiftKey ? 2 : 1)) % 3] });
      } else if (e.key === "Tab" && !mod && st.tool.kind === "place" && catalog.pieces[st.tool.code]?.type === "bar" && (st.guides.yellow || st.guides.dome) && st.triAnchor) {
        // barras sobre uma esfera: Tab percorre os pontos amarelos, laranja e roxos dela (Shift+Tab volta)
        e.preventDefault();
        useApp.setState({ snapCycle: st.snapCycle + (e.shiftKey ? -1 : 1) });
      } else if (e.key === "Tab" && !mod && (st.tool.kind === "place" || st.tool.kind === "paste")) {
        // colocando uma peça: Tab dá a próxima opção (o mesmo que R)
        e.preventDefault();
        st.rotate();
      } else if (!mod && e.key === " ") {
        e.preventDefault();
        // P7: com placa selecionada, Espaço vira a placa; sem, repete a última peça (E10)
        if (!(st.tool.kind === "select" && st.flipPlates())) st.repeatLast();
      } else if (!mod && k === "i") {
        // I: eixos → 15° → livre → eixos
        st.setBarMode(st.barMode === "eixos" ? "passo" : st.barMode === "passo" ? "livre" : "eixos");
      } else if (!mod && k === "f") {
        st.setCamera("fit");
      } else if (mod && k === "a") {
        e.preventDefault();
        st.selectAll();
      } else if (!mod && !e.altKey && (k === "5" || k === "6" || k === "7")) {
        // 5 / 6 / 7: direção das barras (eixos, passo, livre); até a 2.0.0-beta.24 eram 4 / 5 / 6
        st.setBarMode(k === "5" ? "eixos" : k === "6" ? "passo" : "livre");
      } else if (!mod && (k === "q" || k === "e")) {
        // Q / E: peça vizinha do mesmo grupo (B4 ⇄ B6 ⇄ B12…), só as que existem nos kits
        const groups = GROUPS.map((g) => g.codes.filter((c) => available(catalog, st.inventory, c) > 0));
        st.cyclePiece(k === "e" ? 1 : -1, groups);
      } else if (!mod && !e.altKey && k === "1") {
        // 1 / 2 / 3: as bolinhas do encaixe (verde, azul, amarela), na ordem da barra de baixo
        st.setSnap(!st.snap);
        useApp.setState({ hint: `Grade (pontos verdes) ${!st.snap ? "ligada" : "desligada"} (1).` });
      } else if (!mod && !e.altKey && k === "2") {
        st.setGuides({ ...st.guides, blue: !st.guides.blue });
        useApp.setState({ hint: `Pontos azuis (vão) ${!st.guides.blue ? "ligados" : "desligados"} (2).` });
      } else if (!mod && !e.altKey && k === "3") {
        st.setGuides({ ...st.guides, yellow: !st.guides.yellow });
        useApp.setState({ hint: `Pontos amarelos e laranja (triângulos) ${!st.guides.yellow ? "ligados" : "desligados"} (3).` });
      } else if (!mod && !e.altKey && k === "4") {
        st.setGuides({ ...st.guides, dome: !st.guides.dome });
        useApp.setState({ hint: flatOn(st) ? "Os pontos de cúpula são do modo 3D." : `Pontos roxos (cúpula) ${!st.guides.dome ? "ligados" : "desligados"} (4).` });
      } else if (!mod && k === "p") {
        st.setOrtho(!st.ortho);
      } else if (!mod && k === "b") {
        st.setInertia(!st.inertia);
      } else if (!mod && (e.key === "?" || k === "h")) {
        st.setHelpOpen(!st.helpOpen);
      }
    };
    // um erro num atalho não trava o programa: o rodapé avisa e o comando em andamento é solto
    const onKeySafe = (e: KeyboardEvent) => {
      try {
        onKey(e);
      } catch (err) {
        console.error("[siMOLAdor] erro no atalho", e.key, err);
        logError(`atalho ${e.key}`, err);
        useApp.getState().disarm();
        useApp.setState({ hint: `O atalho ${e.key} deu erro e o comando foi cancelado (nada foi perdido).` });
      }
    };
    window.addEventListener("keydown", onKeySafe);
    window.addEventListener("keyup", onShift);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeySafe);
      window.removeEventListener("keyup", onShift);
      window.removeEventListener("blur", onBlur);
    };
  }, []);
}

/** Configurações: a abertura deu certo (o teste passa) e os avisos do que aconteceu com elas. */
function useConfigNotices() {
  useEffect(() => {
    markConfigBootOk();
    const say: string[] = [];
    let applied = false;
    try {
      applied = sessionStorage.getItem("simolador:config-aplicada") === "1";
      sessionStorage.removeItem("simolador:config-aplicada");
    } catch {
      /* nada */
    }
    if (configState.safeMode) say.push("As configurações novas não abriram direito e foram desfeitas: o programa voltou ao padrão.");
    else if (configState.problems.length) say.push(`Configurações deixadas de lado: ${configState.problems[0]}`);
    else if (applied) say.push("Configurações aplicadas.");
    if (configState.rejected.length) say.push(`Valores ignorados nas configurações: ${configState.rejected.slice(0, 4).join(", ")}${configState.rejected.length > 4 ? "…" : ""}.`);
    if (say.length) useApp.setState({ hint: say.join(" ") });
  }, []);
}

export default function App() {
  useShortcuts();
  useConfigNotices();
  // conta-gotas (S5): cursor de mira sobre a cena
  const dropper = useApp((s) => !!s.dropper);
  useEffect(() => void document.body.classList.toggle("dropper", dropper), [dropper]);
  const placing = useApp((s) => s.tool.kind !== "select");
  const sheetsOpen = useApp((s) => s.sheetsOpen);
  const simOpen = useApp((s) => s.simOpen);
  // o resumo abre e fecha só pelas setas « »; selecionar não o abre (o nome da peça aparece de leve no canto)
  const propsOpen = useApp(panelOpen);
  const mini = useApp((s) => s.paletteMini);
  return (
    <div className={`app${placing ? " placing" : ""}${propsOpen ? " props-open" : ""}${mini ? " palette-mini-on" : ""}`}>
      <Toolbar />
      <Palette hidden={mini} />
      <main className="viewport" aria-label="Cena 3D">
        <Scene />
        {mini && <PaletteMini />}
        <FlatAxes />
        <HintLine />
        <Dock />
        <SummaryTab hidden={propsOpen} />
      </main>
      <PropertiesPanel hidden={!propsOpen} />
      <SelectionTag />
      <VersionTag />
      <AppNotices />
      <SelectBox />
      <Shortcuts />
      <AdvancedConfig />
      {sheetsOpen && (
        <Suspense fallback={<div className="sheets-loading">Abrindo as pranchas…</div>}>
          <SheetsView />
        </Suspense>
      )}
      {simOpen && (
        <Suspense fallback={<div className="sheets-loading">Abrindo o Simolar…</div>}>
          <SimolarView />
        </Suspense>
      )}
    </div>
  );
}
