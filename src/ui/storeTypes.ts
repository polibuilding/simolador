// Tipos do estado da aplicação (store.ts): ferramenta, fantasma, câmera e o estado inteiro.
import type { Sel } from "../core/edit";
import type { LinkMode } from "../core/nodeMove";
import type { MoveRef } from "../core/globalMove";
import type { History } from "../core/history";
import type { InventoryConfig } from "../core/inventory";
import type { Model, Vec3 } from "../core/model";
import type { Check } from "../core/rules";
import type { RopeBall } from "../core/rope";
import type { SheetMeta } from "../core/serialization";
import type { Candidate } from "../core/snapping";
import type { Clip } from "../core/clipboard";
import type { Side } from "../core/boards";

export type Tool =
  | { kind: "select" }
  /** colocar peça nova; `moving` = peça retirada para mudar de lugar (base = modelo sem ela) */
  | { kind: "place"; code: string; viaDrag: boolean; moving?: { base: Model; ringId?: string } }
  /** mover a estrutura conectada a um nó */
  | { kind: "moveGroup"; nodeId: string; turns: number; viaDrag: boolean }
  /** mover só um nó: as barras presas a partes fixas giram em torno da ponta fixa */
  | { kind: "moveNode"; nodeId: string; viaDrag: boolean }
  /**
   * duplo clique: a peça anda e o resto da estrutura acompanha o que precisar (caminho, livre ou travado).
   * `level`: qual etapa pode mexer (Espaço amplia: só a peça → vizinhas → pavimento → estrutura toda).
   */
  | { kind: "moveBody"; ref: MoveRef; viaDrag: boolean; level: number; dofMode?: number }
  /** colar (ou mover várias peças: `moving.base` = modelo sem elas). R gira, X/Z espelha, ↑/↓ muda a altura */
  | { kind: "paste"; clip: Clip; turns: number; mirrorX: boolean; mirrorZ: boolean; dy: number; viaDrag: false; moving?: { base: Model } };

export type Ghost =
  | { kind: "cand"; cand: Candidate }
  /** `part`: só as peças novas (colar), para o fantasma */
  | { kind: "group"; model: Model; ids: Set<string>; check: Check; part?: Model; keep?: boolean };

export type CameraView = "fit" | "iso" | "front" | "side" | "top";

export interface State {
  history: History<Model>;
  inventory: InventoryConfig;
  name: string;
  /** arquivo .mola em edição (Salvar grava nele) e se há alterações que ainda não foram para ele */
  fileName: string | null;
  dirty: boolean;
  /** versão nova do programa pronta (service worker) e convite de instalação do navegador disponível */
  updateReady: boolean;
  canInstall: boolean;
  sheet: SheetMeta;
  tool: Tool;
  snap: boolean;
  /** guias da GC ligados: azul (vão de barra) e amarelo (vértice de triângulo) */
  /** bolinhas do encaixe: azul (vão), amarela e laranja (triângulos), roxa (cúpula, B7) */
  guides: { blue: boolean; yellow: boolean; dome: boolean };
  /** esfera de onde saem os pontos amarelos de barras (triângulos) */
  triAnchor: string | null;
  /** primeira esfera escolhida para ligar duas esferas com a peça na mão (dois cliques) */
  linkFrom: string | null;
  /** placa ajustável (2.x): esferas do contorno já escolhidas, em ordem */
  plateFrom: string[];
  /** RC de qualquer ângulo (2.x): a primeira mola escolhida */
  rcFrom: string | null;
  /** RC na base (2.x): a GC escolhida primeiro */
  rcGc: string | null;
  /** ligação de duas esferas: quem anda para a mola caber (Tab troca; volta a "second" a cada ligação nova) */
  linkMode: LinkMode;
  /** cabo (K7): primeira ponta escolhida numa bolinha de outro cabo (em vez de uma esfera, `linkFrom`) */
  ropeBall: RopeBall | null;
  /** cabo (K10): primeira ponta num ponto no ar (módulos) */
  ropeAir: Vec3 | null;
  /** cabo (K7): bolinha sob o cursor (destaque antes de clicar) */
  ballHover: Vec3 | null;
  /** inércia da vista: a câmera desliza um pouco depois de soltar o mouse */
  inertia: boolean;
  setInertia: (on: boolean) => void;
  /** chave Ajustável (2.x, X10): liga as peças da 2.x (por enquanto, as ligações super leves) */
  adjustable: boolean;
  setAdjustable: (on: boolean) => void;
  /** modo 2D (T1): põe ou tira a marca do plano no modelo; explica no rodapé quando a estrutura não cabe num plano */
  setFlat: (on: boolean) => void;
  /** troca a esfera por ligação super leve (LC) ou volta para C */
  toggleBall: (nodeId: string) => void;
  /** esferas selecionadas (área ou Ctrl+clique) viram LC de uma vez; se já são todas LC, voltam para C */
  toggleSelectedBalls: () => boolean;
  /** grava uma edição já pronta e conferida (edição por pares no painel) */
  applyModel: (model: Model, hint: string) => void;
  /** cor de uma peça criada (2.x, S5): sobe a cada troca, para a cena, a paleta e a cópia automática acompanharem */
  colorRev: number;
  /** conta-gotas (S5): as peças criadas que vão receber a cor da próxima peça clicada na cena */
  dropper: string[] | null;
  setDropper: (codes: string[] | null) => void;
  /** cor copiada pelo conta-gotas de uma peça da cena (vale para todas as `dropper`) */
  pickColorFrom: (hex: string, from: string) => void;
  /** troca a cor de uma peça criada (hex #rrggbb); vale para todas as peças com esse código */
  setPieceColor: (code: string, hex: string) => void;
  /** peças criadas do catálogo deste navegador (2.x, A13): todas as que já entraram na montagem ou vieram de um .kit;
   * ficam na paleta (e vão no .kit) até serem apagadas pela lixeira */
  savedPieces: string[];
  /** tira a peça do catálogo (X5: bloqueia se ela está na montagem e marca onde, com `pieceDots`) */
  deletePiece: (code: string) => void;
  /** junta peças ao catálogo (de um .kit); devolve o resultado para o rodapé */
  addToCatalog: (codes: string[]) => void;
  /** X5: bolinhas pretas onde está a peça que não pôde ser apagada (somem na próxima ação) */
  pieceDots: Vec3[] | null;
  /** peças com acabamento (metal, hélice das molas, reflexos); desligado = versão simples, mais leve */
  render: boolean;
  setRender: (on: boolean) => void;
  shadows: boolean;
  setShadows: (on: boolean) => void;
  /** vista paralela (projeção ortográfica) em vez de perspectiva */
  ortho: boolean;
  setOrtho: (on: boolean) => void;
  /** paleta recolhida (menu pequeno só com os símbolos, sobre a cena) */
  paletteMini: boolean;
  setPaletteMini: (on: boolean) => void;
  /** resumo da estrutura aberto (painel da direita); com algo selecionado ele abre sozinho */
  propsOpen: boolean;
  /** duplo clique numa peça: o resumo abre até o Esc (sem mudar a preferência de aberto/fechado) */
  propsPeek: boolean;
  /** peça sob o cursor com o cabo ou o enrijecedor na mão (destaque antes de clicar) */
  toolHover: string | null;
  setPropsOpen: (on: boolean) => void;
  /** painel de atalhos do teclado */
  helpOpen: boolean;
  /** janela das configurações avançadas */
  settingsOpen: boolean;
  /** aba que a janela de configurações abre */
  settingsTab?: string;
  setHelpOpen: (on: boolean) => void;
  /** Q/E: peça anterior/seguinte do mesmo grupo da paleta */
  cyclePiece: (dir: 1 | -1, groups: string[][]) => void;
  /** Tab: qual dos pontos sobrepostos perto do cursor vale */
  snapCycle: number;
  /** altura (módulos) em que o anel de cabo é colocado; ↑/↓ mudam */
  ringY: number;
  /** referências do Tab no caminho (pontos; na esfera de uma mola, também circunferências) e a escolhida */
  nodeLimits: { pts: Vec3[]; i: number; rings?: ({ kind: "circle"; p: Vec3; h: number; e1: Vec3; e2: Vec3 } | null)[] } | null;
  /** barras inclinadas ligadas (botão na barra de ferramentas ou tecla I) */
  incline: boolean;
  /** modo das barras: só eixos, passos de 15° ou livre (qualquer direção 3D, com encaixes) */
  barMode: BarMode;
  /** Shift pressionado: inverte a inclinação enquanto estiver apertado */
  shiftHeld: boolean;
  /** última peça colocada (Espaço repete) */
  lastCode: string | null;
  /** giros seguidos com R contam como um passo só no Desfazer */
  rotChain: Model | null;
  ghost: Ghost | null;
  /** Simolar (M2): a estrutura mostrada num movimento livre (as esferas `ids` andam) */
  simShow: { model: Model; ids: Set<string> } | null;
  /** Simolar (M3): põe uma peça sugerida em "o que falta travar" (com as regras de encaixe e o estoque) */
  applyLock: (cand: Candidate) => boolean;
  hint: string | null;
  rotIndex: number;
  selection: Sel | null;
  /** seleção múltipla (retângulo, Shift+clique, Ctrl+A) */
  multi: Sel[];
  /** retângulo de seleção em andamento (coordenadas da tela) */
  box: { x0: number; y0: number; x1: number; y1: number } | null;
  /** momento em que um retângulo terminou: o clique que vem junto não limpa a seleção */
  boxEndedAt: number;
  hoverId: string | null;
  pendingDrag: { x: number; y: number } | null;
  camera: { view: CameraView; n: number };
  sheetsOpen: boolean;
  /** ambiente de ensaios do Simolar aberto (tela própria, como as pranchas; 2.0.0-beta.27) */
  simOpen: boolean;
  // ações
  arm: (code: string, viaDrag?: boolean) => void;
  disarm: () => void;
  setGhost: (g: Ghost | null, hint?: string | null) => void;
  commitGhost: () => boolean;
  rotate: () => void;
  /** Espaço: arma de novo a última peça colocada */
  repeatLast: () => void;
  /** vira as placas selecionadas: o lado liso passa para o outro lado (P7). Devolve se havia placa */
  flipPlates: () => boolean;
  startMove: (viaDrag: boolean) => void;
  /** N / botão "Mover só o nó" */
  startMoveNode: (viaDrag: boolean) => void;
  /** duplo clique: mexer a peça com a estrutura acompanhando, começando pelo menor conjunto que mexe */
  startMoveBody: () => void;
  /** Tab / Shift+Tab mexendo uma peça: amplia ou reduz o conjunto que mexe junto */
  cycleScope: (dir: 1 | -1) => void;
  /** G no arraste livre: seguir só um modo (uma liberdade) por vez, e voltar ao livre */
  cycleDofMode: () => void;
  /** arrastar uma peça: leva a estrutura inteira dela (qualquer peça) */
  startMoveStructure: (viaDrag: boolean) => void;
  /** área de transferência (Ctrl+C) */
  clip: Clip | null;
  copySelection: () => void;
  /** Ctrl+V */
  startPaste: () => void;
  /** M com várias peças / Ctrl+X: tira a seleção e cola em outro lugar */
  startMoveSelection: () => void;
  /** ↑/↓ e X/Z durante o colar */
  pasteAdjust: (change: { dy?: number; flip?: "x" | "z" }) => void;
  /** Repetir a seleção `times` vezes com deslocamento `step` (módulos) */
  repeatSelection: (step: Vec3, times: number) => string | null;
  // ---- chapas ----
  /** chapa sob o mouse (mostra os + e o menu) */
  hoverBoard: string | null;
  setHoverBoard: (id: string | null) => void;
  /** chapa selecionada (clique na chapa vazia): menu fixo até Esc; Delete apaga */
  selectedBoard: string | null;
  /** outras chapas selecionadas com Ctrl+clique, na ordem (a primeira é `selectedBoard`) */
  boardExtra: string[];
  lastNudge: string;
  lastNudgeAt: number;
  pinBoard: (id: string | null) => void;
  /** Ctrl+clique numa chapa: põe ou tira da seleção */
  toggleBoard: (id: string) => void;
  removeSelectedBoard: () => void;
  addBoardAt: (fromId: string, side: Side) => void;
  removeBoardId: (id: string) => string | null;
  /** setas: desloca as chapas selecionadas nos eixos da primeira (módulos) */
  /** desloca as chapas selecionadas (módulos, no plano: x e z do modelo) */
  nudgeBoards: (delta: [number, number]) => void;
  /** gira a chapa selecionada até o próximo múltiplo de 15° (graus: + anti-horário, − horário, vistos de cima) */
  turnSelectedBoard: (deg: number) => void;
  setBoardCenterOf: (id: string, cx: number, cz: number) => string | null;
  rotateBoardOf: (id: string, deg: number) => string | null;
  /** distância (módulos) entre as chapas selecionadas, na ordem em que foram escolhidas */
  setBoardsGapOf: (gap: number) => string | null;
  renameBoardOf: (id: string, name: string) => void;
  selectBoard: (id: string) => void;
  /** a estrutura da chapa como arquivo .mola (texto) */
  exportBoard: (id: string) => string;
  /** cola um .mola na chapa (canto do arquivo no canto da chapa) */
  importToBoard: (id: string, raw: unknown) => string | null;
  /** chapas escolhidas para as pranchas (null = todas) */
  sheetBoards: string[] | null;
  setSheetBoards: (ids: string[] | null) => void;
  select: (s: Sel | null) => void;
  toggleMulti: (s: Sel) => void;
  setMulti: (list: Sel[], add?: boolean) => void;
  selectAll: () => void;
  setBox: (b: State["box"]) => void;
  setHover: (id: string | null) => void;
  setPendingDrag: (p: { x: number; y: number } | null) => void;
  removeSelected: () => void;
  undo: () => void;
  redo: () => void;
  setSnap: (v: boolean) => void;
  setGuides: (g: State["guides"]) => void;
  /** leva a GC/esfera (e a estrutura ligada a ela) para a posição dada em módulos; devolve o erro, se houver */
  moveNodeTo: (nodeId: string, target: Vec3) => string | null;
  /** esfera: leva só o nó para o ponto possível mais perto de (x, y, z); as barras acompanham. Devolve aviso/erro */
  moveNodeExact: (nodeId: string, target: Vec3) => { error?: string; note?: string };
  setIncline: (v: boolean) => void;
  setBarMode: (m: BarMode) => void;
  setShiftHeld: (v: boolean) => void;
  setInventory: (inv: InventoryConfig) => void;
  setName: (n: string) => void;
  /** cabo "sem cortar" (laço): o pedaço inteiro do membro */
  setUncut: (memberId: string, v: boolean) => void;
  setSheet: (s: SheetMeta) => void;
  /** desfazer e refazer das pranchas (separado do da montagem) */
  sheetPast: SheetMeta[];
  sheetFuture: SheetMeta[];
  undoSheet: () => boolean;
  redoSheet: () => boolean;
  setCamera: (v: CameraView) => void;
  setSheetsOpen: (v: boolean) => void;
  setSimOpen: (v: boolean) => void;
  newProject: () => void;
  load: (raw: unknown, opts?: { allowNewer?: boolean }) => void;
  /** o arquivo .mola em texto; `pretty` = com recuos (o arquivo salvo; a cópia automática vai sem, menor) */
  serialize: (pretty?: boolean) => string;
}

export type BarMode = "eixos" | "passo" | "livre";