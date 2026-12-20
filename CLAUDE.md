# siMOLAdor — contexto para o Claude Code

Leia este arquivo inteiro antes de mexer no código. Ele resume o projeto, como o código está organizado, as convenções da equipe, o que está pendente e para onde o programa vai.

## O que é

O **siMOLAdor** é um simulador de montagem 3D de estruturas com o **Kit Mola** (Mola Structural Model). Ele é feito pela equipe **Poli Mola**, da **Poli Building** (Poli-USP), para o **Desafio Poli-USP**.

O usuário monta a estrutura no navegador, com as peças, as regras físicas e o estoque reais dos kits. Depois o programa gera as **pranchas** no padrão do Desafio: capa com isométrica e lista de peças, plantas por pavimento e vistas A–D. As pranchas saem em PDF, DXF e SVG.

- **No ar:** https://polibuilding.github.io/simolador/
- **Repositório:** `polibuilding/simolador`, branch `main`. A publicação é por GitHub Actions no GitHub Pages (`.github/workflows/pages.yml`).
- **Versões no ar (17/11/2026):** a **oficial** é a 1.10.9 (linha 1.x, "geométrica"); a **BETA** (`/simolador/beta/`, botão BETA no canto) é a `main`: hoje **2.0.0-beta.26** (linha 2.x). O histórico está em `CHANGELOG.md`.
- **Oficial e BETA (plano §14):** a publicação (`pages.yml`) monta as duas num site só: a BETA sai da `main` (build com `SIMOLADOR_CANAL=beta` e `SIMOLADOR_BASE=/simolador/beta/`) e a oficial do commit escrito em `.github/oficial.txt` (branch `oficial`: 1.10.9 + o botão). O canal está em `src/channel.ts` (`IS_BETA`); o botão em `ui/ChannelButton.tsx`; cada canal tem o seu service worker e o seu guardado (`scripts/sw-modelo.js`, prefixo `simolador-beta-`). **Entregas do dia a dia vão para a BETA** (número `2.0.0-beta.N`). **A oficial só muda quando a equipe pedir**: aí a `main` ganha o número final (ex.: 2.0.0) e o commit dela vai para `.github/oficial.txt`. Correção urgente só na oficial: commit na branch `oficial` e o novo hash em `oficial.txt`. As duas dividem o navegador (estrutura aberta, recentes, configurações): não mude o formato do `.mola` de um jeito que a oficial não abra (campo novo é ignorado por ela; número de formato novo a faria abrir vazia).
- **Usuários:** estudantes de engenharia e arquitetura, que montam e documentam estruturas para a competição.

## Como trabalhar com a equipe

- **Idioma:** responda sempre em **português**. Todo texto da interface, comentários, nomes de documentos e mensagens de commit também são em português, em linguagem simples, sem jargão de programação para o usuário final.
- **Retorno ao usuário:** o rodapé (`hint`) é o canal principal. Todo bloqueio diz **por quê**, citando a regra. Prefira poucas instruções na tela e deixe o resto implícito, porque a equipe pediu menos texto.
- **Tom das entregas:** ao terminar, explique o que mudou de forma curta, com capturas de tela quando for visual. Diga o que não deu para fazer. Termine lembrando as pendências fixas (ver "Lembretes fixos").
- **Decisões de comportamento** vêm da equipe e ficam registradas em `docs/regras-de-encaixe.md`, cada regra com um código (N, B, L, G, K, C, E…). Mudou um comportamento? Atualize a regra.

## Comandos

```bash
npm install
npm run dados     # data/parametros.xlsx → data/catalog.json e data/kits.json (nunca edite os .json à mão)
npm run dev       # http://localhost:5173/simolador/
npm test          # Vitest (núcleo); hoje 307 testes, todos passando
npm run e2e       # testes de interface (Playwright, tests/e2e/*.e2e.mjs) contra o build em dist/; rodam também na publicação
npm run typecheck
npm run build     # tsc + vite build
npm run lancar -- 2.0.0-beta.N "o que mudou"   # roteiro de lançamento, passos 1 a 6 (--seco, --sem-e2e)
npx vite preview --port 4173 --strictPort   # testar o build em http://localhost:4173/simolador/
```

**Testes de interface:** ficam em `tests/e2e/` (desde 2.0.0-beta.7): `run.mjs` sobe o `vite preview` e roda cada `*.e2e.mjs` (Chromium headless com `--use-gl=angle --use-angle=swiftshader`); `lib.mjs` tem `openApp`, `load`, `clickAt`, `hover`. Interação nova ganha um `*.e2e.mjs`. A publicação (`pages.yml`) roda `npm run e2e` no build da BETA; teste que falha segura a publicação. Existe um gancho de teste em `window.__simolador`:
- `store`: a store zustand;
- `project(p)`: projeta um ponto do modelo na tela;
- `projectPlate(x, z)`;
- `catalog`.

Com isso dá para carregar um modelo com `store.getState().load({...})`, clicar nas posições projetadas e conferir o `history`. Sempre teste no navegador as mudanças de interação, não só com testes unitários.

## Tecnologia e organização

TypeScript, React 18, Three.js via React Three Fiber + drei, Zustand, Vite, Vitest. As versões estão fixadas no `package.json`.

| Pasta | O que tem |
|---|---|
| `src/core/` | Lógica pura e testável, sem React nem Three |
| `src/render/` | Cena 3D (`Scene.tsx`: câmera, vistas, layout; `SceneModel.tsx`: a montagem, o fantasma e o movimento do Simolar; `SceneMarks.tsx`: marcadores e referências, desde 2.0.0-beta.24) e desenho das peças (`pieces/`) |
| `src/interaction/` | Posicionamento com o mouse. `Placement.tsx`: eventos (mouse, Enter), o despacho por ferramenta, guardas e limpeza. `ctx.ts`: câmera, tela e o estado de **um comando** (`Cmd`). `queries.ts`: consultas com cache (candidatas, guias, caminhos, referências do Tab). `steps/`: cada ferramenta (`support` GC, `bars` barras livres, triângulos e ligação, `rope` cabo e enrijecedor, `move` caminho, arraste livre, mover e colar, `place` peças comuns, `box` retângulo). É a parte mais delicada. |
| `src/ui/` | Interface: `store.ts` (estado; tipos em `storeTypes.ts`, cópia automática e preferências em `storeSaved.ts`, cópia própria da BETA em `betaCopy.ts`; desde 2.0.0-beta.24 as ações em fatias: `storePieces.ts` peças da 2.x e cor, `storeMove.ts` girar/mover/colar, `storeBoards.ts` chapas, espalhadas dentro do `create`), `PropertiesPanel.tsx` (resumo; o painel da seleção em `PanelSelected.tsx` e as peças pequenas em `panelParts.tsx`), `Palette.tsx`, `Dock.tsx` (barra de baixo), `Toolbar.tsx`, `Config.tsx` (janela da engrenagem, com as abas pessoais), `prefs.ts` (aparência, perfil e tutorial no localStorage), `files.ts` (Salvar no mesmo arquivo, Salvar como, Recentes, cópias automáticas; `idb.ts` guarda no IndexedDB), `pwa.ts` (service worker, aviso de versão nova, Instalar), `errorlog.ts` (relatório de erro), `AppNotices.tsx`, `Shortcuts.tsx`, `SheetsView.tsx`, `AdjustSwitch.tsx` (chave Ajustável da 2.x; na 1.x desativada, "em breve"), `SimolarPanel.tsx` (Simolar na BETA: estaticidade, movimento animado por `simShow` na store, "o que falta travar" por `applyLock`; a conta roda num Web Worker por `simolarClient.ts` → `core/struct/simolar.worker.ts`, desde 2.0.0-beta.24), `i18n.ts` + `i18n-dict.ts` + `i18n-textos.tsv` (idiomas) |
| `src/drawings/` | Pranchas: `views.ts` (o que cada vista mostra), `base.ts` (papel, textos, cotas, eixos), `titleBlock.ts` (carimbo e kits), `cover.ts` (capa), `sheets.ts` (plantas, vistas, cortes, arranjo), `export.ts` (PDF/DXF/SVG) |
| `src/App.tsx` | Atalhos de teclado (`useShortcuts`) |
| `tests/core/` | Testes do núcleo (`compat-oficial.test.ts`: ida e volta do `.mola` com a cópia fixa da oficial em `tests/compat/oficial-1.10.9/`) |
| `data/parametros.xlsx` | Fonte de **todas** as medidas e quantidades |
| `examples/` | Pórtico simples e Estrutura 01 do Desafio 2022 |
| `docs/` | `plano-simolador.md` (§10: plano da simulação 3.x; §15: Fase R), `revisao-geral.md` (revisão de 20/12/2026), `regras-de-encaixe.md`, `kit-mola-pecas.md`, `fisica-das-pecas.md` (massas, rigidez, ímãs, flambagem e dinâmica das peças e ligações, com fonte e status: TFG da UPC 2026 e dissertação de Oliveira 2008), `casos-de-validacao.md` (o que a simulação 3.x tem de reproduzir), `ensaios-template.csv` |

### Arquivos de `src/core/`

| Arquivo | Papel |
|---|---|
| `model.ts` | Grafo: nós (`sphere` ou `support` = GC), membros (barra, diagonal = `cable`, cabo do Kit 3 = `rope`; `stiff` = enrijecedor), placas (4 cantos no kit; N cantos aceitos para a 2.x), ligações (RC90, CC, CC90 sozinha ou em cruz sobre a CC; `base` = RC90 na GC), chapas |
| `rules.ts` | Validações (`validateMember`, `validateSupport`, `validateConnector`, `validateMovedModel`, estoque), cada uma com a regra de `regras-de-encaixe.md`. Desde 2.0.0-beta.24 (R6): `rulesGeom.ts` (ângulos, colisões, passos, cantos de RC90, encontros com placas), `rulesPlates.ts` (`validatePlate`, `validatePolyPlate`) e `rulesCable.ts` (`validateRope`, `validateStiffener`, `validateRing`) |
| `snapping.ts` | Candidatas de encaixe e guias da GC |
| `edit.ts` | Edições: girar, remover, mover a seleção. Desde 2.0.0-beta.24 (R6) dividido: `nodeMove.ts` (mover só o nó, `nodeMoveOptions`, e ligar duas esferas, `connectReach`), `loci.ts` (caminhos: `sphereRings`, trechos azul/vermelho `locusStatus`, paradas `alignStops`) e `bodyMove.ts` (`bodyMoveOptions`) |
| `struct/` | Camada estrutural (R2, 2.0.0-beta.21): `topology.ts` (`topologyOf`, `spatialGrid`), `elements.ts` (`structureOf`: elementos mola/tirante e condições RC/RC na base/CC/placa; GC = apoio), `matrices.ts` (`compatibility` = matriz B com nome em cada linha, `rankOf`, `staticCount`/`staticCountOf`), `spheres.ts` (R4, regra B7: esferas de referência das cúpulas, `supportRings`, `refSpheres`, `circleOnSphere`; usadas por `barTriangleGuides`), `statics.ts` (R3, regras M1–M3: `staticsReport` por parte, `modeFrames`, `lockPlan`/`lockSuggestions`; `connCondition` em `elements.ts` e `connectorSpecs` em `snapping.ts` montam as candidatas sem conferir). Tudo em cache por modelo. Quem precisa de vizinhança, tirantes ou vínculos lê daqui |
| `mechanism.ts` | Modelo cinemático (1.7.1), detalhado abaixo; `buildMech`/`mechComponent` projetam a camada `struct/` no conjunto que mexe |
| `globalMove.ts` | Duplo clique: travado, caminho ou livre; etapas do Espaço (`moveScopes`, com a forma das anteriores travada); estabilidade no resumo |
| `reach.ts` | GC perto da estrutura: círculos onde uma mola nova ou pendurada chega à GC (1.7.2) |
| `rope.ts` | Cabo do Kit 3 (contado em bolinhas) e plano de corte |
| `boards.ts` | Várias chapas |
| `clipboard.ts` | Copiar e colar |
| `inventory.ts` | Estoque por kit; `minKits` |
| `serialization.ts` | Arquivo `.mola` (JSON), com as peças criadas que a montagem usa (`pieces`, A9) |
| `userPieces.ts` | Base da 2.x (1.10.2): peças criadas por cima da planilha, Kit X sem limite, nomes (X2/X3), "fabricar" (X4), bloqueio da exclusão (X5), paleta e arquivo `.kit` |
| `geom.ts` | Contas de geometria; desde 1.10.2 também as de polígono (placa de N cantos: normal de Newell, planicidade, recuo, convexo/simples) |
| `plateShape.ts` | Forma da placa (2.0.0-beta.14, fotos da equipe): contorno chanfrado, aba atrás, nervuras, ímãs (na face do chanfro, virados para a esfera) e blocos, em mm no plano da placa; usada pelo 3D (`PlateMesh`), pelas pranchas e pelo STL de impressão (`render/platePrint.ts`, P8). Placas têm N cantos: nunca suponha `corners[3]` |
| `config.ts` | Configurações do usuário sobrepostas ao catálogo, com proteção contra valores que quebram |
| `history.ts` | Desfazer e refazer |

### Conceitos que pegam

- **Unidade:** o núcleo trabalha em **módulos (M)**. Milímetros só entram ao desenhar, por `modulo_mm` (14,87 mm).
- **Eixos:** no modelo, **y é para cima**. Na interface, **Z é a altura**: o usuário vê (X, Y, Z) = (x, z, y) do modelo. Use `toDisp`.
- **Ferramentas:** o estado tem uma ferramenta (`Tool` em `store.ts`): `select`, `place` (com `moving` ao mover uma peça), `moveGroup`, `moveNode`, `moveBody` (com `ref` e `level`) e `paste`. O fantasma é `ghost` (`cand` ou `group`) e `commitGhost()` grava.
- **Caches:** os caches são indexados pela **identidade do modelo** (`history.present`). Muitos ficam em variáveis de módulo em `Placement.tsx` ou em `WeakMap` no core.
- **Estado de um comando:** cuidado com estado de comando que sobra para o seguinte. Foi a causa de dois bugs ("o clique não coloca a peça até recarregar"). Todo estado de comando mora em `Cmd` (`src/interaction/ctx.ts`) e nasce em `freshCmd()`; a cada troca de comando, `resetCommand()` volta ao `freshCmd()`. **Não crie variáveis soltas** para estado de comando nos `steps/`: ponha um campo em `Cmd`. O que vale só para um movimento do cursor (`linkPick`, `linkGhost`, `ballPick`) também é zerado no começo de `update()`.
- **Erros não podem travar:** os eventos do mouse e do teclado passam por `guard()` (em `Placement.tsx`) e `onKeySafe` (em `App.tsx`): um erro recomeça o comando e avisa no rodapé, em vez de repetir a cada movimento. Não tire essas guardas; prefira corrigir a causa e manter a guarda.
- **Desenho sob demanda:** a cena usa `frameloop="demand"` (só desenha quando algo muda). Mudanças pelo React e pela store já pedem quadro (`Invalidator` em `Scene.tsx`). Quem mexer na cena por fora (câmera, `useFrame`, efeitos com `requestAnimationFrame`) precisa chamar `invalidate()`, senão a tela não atualiza.
- **Carregamento:** as pranchas (`SheetsView` e `src/drawings/`) carregam sob demanda (`lazy` em `App.tsx`). Não importe nada de `src/drawings/` nem de `SheetsView` no caminho da montagem, senão eles voltam para o pacote inicial.
- **Configurações:** ficam em localStorage (`simolador:config`), com verificação de abertura (`simolador:config-teste`), `?padrao` no endereço e um ErrorBoundary.
- **Sem internet (1.10.0):** o build gera `dist/sw.js` a partir de `scripts/sw-modelo.js` (plugin `offlinePlugin` no `vite.config.ts`), com a lista de todos os arquivos e um carimbo de versão. Arquivo novo em `public/` entra sozinho. Nada pode vir de fora do site (a fonte é `@fontsource-variable/archivo`). O service worker só é registrado no build (`import.meta.env.PROD`); para testar, use `vite preview`.
- **Peças criadas (1.10.2, base da 2.x):** o `catalog` do programa é uma **cópia** do da planilha (`baseCatalog` fica intocado; as Configurações o usam). Peças do usuário entram só por `registerUserPieces` (`userPieces.ts`), com `origin: "user"`, e moram no Kit X (`unlimited`). Placas que não são retângulo seguem por contas de polígono (`isRectangle(…, 1e-2)` decide; as do kit nunca mudam de caminho). Sem peças criadas, nada disso aparece.
- **Tema escuro (1.10.4):** todas as cores de `styles.css` são variáveis em `:root`; o escuro redefine as mesmas em `:root[data-theme="dark"]` (no fim do arquivo). Cor nova no CSS: use uma variável (ou acrescente uma `--c-xxxxxx` nos dois blocos). `main.tsx` põe `data-theme` ao abrir (`resolvedTheme` em `prefs.ts`); a cena usa `sceneBackground` e `plateOf` ("auto" = chapa clara no escuro). A folha das pranchas fica sempre branca.
- **Idiomas (1.10.4):** o código continua em português. Com outro idioma, `i18n.ts` observa a página e troca cada texto (e `title`, `placeholder`, `aria-label`) pela tradução: `i18n-dict.ts` (linhas `[pt, en, es]` e modelos em `PATTERNS`) e a tabela `i18n-textos.tsv` (pt, en, es separados por tabulação; `{1}`, `{2}`… marcam partes variáveis, que também são traduzidas e não atravessam " · "). Texto sem tradução fica em português. As **pranchas** são traduzidas na geração (`buildSheets` passa `tr()` em cada texto; listas do carimbo com "  ·  " parte por parte), então o PDF/DXF/SVG sai no idioma; o DOM da folha (`.sheet-paper`) não é tocado pelo observador. Para mensagens fora da página (`window.confirm`), use `tr()`; para o que é desenhado na cena (cubo de vistas) ou depende do idioma (pranchas), `useLang()`. Texto novo na interface: acrescente a linha na tabela.
- **Arquivos (1.10.0):** salvar e abrir passam por `src/ui/files.ts` (não chame `store.load` direto da interface: use `openText`/`openExample`, que guardam a cópia automática e tratam arquivo de versão mais nova). O `.mola` grava `app` (versão do programa). Regras A1–A8 em `regras-de-encaixe.md`.

## Modelo cinemático (rigidez)

Em `mechanism.ts` e `globalMove.ts`, cada ligação vira um vínculo:

| Ligação | Como o programa trata |
|---|---|
| Esfera | Rótula |
| Mola | Distância fixa |
| RC90 | Trava só a **inclinação no plano em que foi posicionada** (L10, 16/10): distância entre as pontas das duas molas. No plano perpendicular a mola gira, e a torção também fica livre (14/10). No "mover só o nó" (`edit.ts`), vira mais um vínculo de distância, em vez de travar o nó |
| RC90 na base | Trava só o tombamento do pilar **no plano dela** (equipe 08/11; vínculo `planes` em `mechanism.ts`, `RC90_BASE_ENGASTA = false` em `model.ts`). Duas, em lados perpendiculares, engastam |
| CC | Colinear (`lerps`) |
| CC90 | Sozinha: igual à CC (1.10.8). Em cruz por cima de uma CC: também trava o ângulo com o par da CC (conferido pela equipe em 14/11) |
| Placa | Corpo rígido (shape matching) |
| Diagonal e cabo | Só tração (`ties`): vínculo de **um lado só** na estabilidade (E2i, `stability.ts`); frouxo não segura |
| GC | Fixa na chapa e **rótula** para as molas (confirmado pela equipe em 08/11) |

A **GC é rótula** (equipe, 08/11/2026), e a **RC90 trava uma direção só**, inclusive na base; a outra fica um pouco mais rígida na peça real (para a 3.x). O TFG da UPC (jan. 2026, ver `docs/fisica-das-pecas.md`) já mostra o pórtico sem RC90 na base tombando (GC = rótula) e a GC + RC90 funcionando como engaste no plano da RC90. A dissertação de Oliveira (UFOP, 2008, a origem do kit) mostra o mesmo em vários ensaios. Ela mostra também que a RC90 deixa reto um trecho da mola (modelar como trecho rígido + mola de rotação) e que a CC deixa a viga contínua sem passar momento para a coluna.

- **Graus de liberdade:** saem do núcleo da matriz de rigidez, mais um teste finito (`newtonProject`) que descarta dobras que só existem no infinitesimal.
- **Duplo clique:** com 0 graus a peça fica travada e o rodapé diz o que trava. Com 1, ela anda num caminho traçado por `tracePath`, azul onde pode e vermelho onde não pode. Com 2 ou mais, o arraste é livre (`dragTo` mexe o mínimo).
- **Edição por etapas (1.8.0): Espaço amplia** o conjunto que mexe, e Shift+Espaço volta. A ordem é só a peça (numa esfera, o "mover só o nó") → vizinhas → pavimentos → estrutura toda. O que fica fora do conjunto é tratado como fixo. Ao trocar de etapa, a posição atual é gravada e a forma da etapa vira um **bloco rígido** nas seguintes (`MoveScope.frozen`, `shapeGroup`, `freezeShapes`). Assim, só a próxima liberdade mexe. Exemplo: no pórtico, o canto anda na circunferência; com Espaço, o pórtico tomba inteiro sem deformar.
- **Tab** (e também ← / →) percorre as referências do caminho: limites azul/vermelho e posições na horizontal/vertical. Na esfera de uma mola, também as circunferências (`sphereRings`), e a esfera desliza na escolhida.
- **Corpos rígidos** (`Mech.rigids`): os 3 primeiros pontos ficam fora de uma reta (`rigidOf`), e `planar` liga a linha de planicidade (placas).
- **No resumo:** o bloco "Estabilidade" saiu na 2.0.0-beta.7 (E2e): era recalculado a cada edição e ficava lento em estruturas grandes. `structureMobility` continua no `globalMove.ts` para o Simolar (3.x); calcule só quando pedido.
- **Pensado para a 3.x:** esse modelo é a base da simulação. O plano está em `plano-simolador.md` §10 (estaticidade → estática linear → não linear e falhas → flambagem → dinâmica → cabos), e os números físicos (EI da mola = 2.966 N·mm² medido; massas, ímãs e ligações a medir) estão em `docs/fisica-das-pecas.md`, sempre com fonte e status. A simulação simula o **kit** (o ímã que solta), não o prédio real, e é validada pelos casos de `docs/casos-de-validacao.md`.

## Kits e peças

- **Kits 1 e 2:**
  - GC (ligação de base);
  - barras B4, B6 e B12;
  - diagonais D4x6, D6x6 e D6x12;
  - placas P6x6 e P6x12;
  - RC90, CC e CC90.
- **Kit 3 (1.5.0):**
  - **cabo** em dois cliques, com a sequência esfera · CABLE C · CABLE CLIP C · cabo · CABLE CLIP C · CABLE C · esfera, contado em bolinhas, com plano de corte dos rolos;
  - **enrijecedor**, aplicado clicando na mola B6 ou B12;
  - **anel e clip múltiplo automáticos** (2.0.0-beta.11, K10/K11, equipe 13/12): não estão na paleta. O cabo liga em esferas, bolinhas de outro cabo (K7) ou pontos no ar (clique no vazio, ↑/↓ altura; `ropeAir` na store, `{ air }` em `RopePick`, nó `kind: "ring"`). A peça de cada ponto sai do que chega nele (`airPiece`/`airCode` em `rope.ts`: 2 pontas = CLIP-C, 3–5 = RING-P, 6+ = RING-M) e os cabos a menos de `cabo_angulo_minimo_graus` numa esfera vão num M CABLE CLIP C (`mclipGroups`); o campo `ring` e o `mclip` do nó não decidem mais nada. Desenho das pontas pela forma das fotos (`CableConn`, `ClipBody`, `MultiClip` em `render/pieces/more.tsx`).
- **Kit X** (= o antigo "Kit A", equipe 08/11): o kit ajustável da 2.x, ligado pela chave **Ajustável** (§11.0 do plano). Barra, tirante, placa e RC ajustáveis; só a barra existe à venda (as reguláveis), as outras o programa dimensiona para fabricar. Códigos: B2.34, T5.83, P5 / P5-2, RC45.2 (X2, X3, X8). Barras de Comprimento Regulável à venda (embalagem, 17/11): A.B3-B4, A.B4-B6, A.B6-B9, A.B9-B15 (`adjustableModels`/`adjustableModel` em `userPieces.ts`; fora de B3–B15, "fabricar", X4). O "A." é a origem do nome "Kit A". **Ligações Super Leves (LC)** (17/11, feito na 2.0.0-beta.1): esfera do mesmo tamanho e ímã, ≈ 4,7 g, preta, 12 por pacote. Nó com `ball: "LC"` (`nodeCode` em `model.ts`); `core/lightBalls.ts` (`toggleBall`, pacotes); kit `LC` criado em `catalog.ts` com `unlimited` + `packs` (estoque sem limite, `minKits` conta pacotes); botão na paleta e no Estoque, clique numa esfera (`interaction/steps/ball.ts`) troca C ↔ LC; regra N6; plano §11.7. A chave Ajustável funciona (`adjustable` na store, `simolador:ajustavel`); arquivo com peças da 2.x a liga sozinha. Várias esferas de uma vez: `toggleSelectedBalls` (seleção + LC). **Barra e tirante ajustáveis** (2.0.0-beta.2, regra B6): ferramentas `BX`/`TX` (`core/adjustable.ts`: `adjustablePiece`, `ensureAdjustable`, `adjustableNeeds` = pacotes de reguláveis; `interaction/steps/adjust.ts`, dois cliques com `linkFrom`). As peças criadas entram no catálogo da sessão (só as usadas vão para o arquivo e aparecem na paleta). **Estoque sem o Kit X** (equipe 17/11): kits sem limite valem sem caixa; "Kits extras" = reguláveis (REG) e LC. **Edição por pares** (2.0.0-beta.3, regra E16): `core/pairs.ts` (`setBarAngle`, `setGcPair`, `completePolygon`) e `PairTools` no painel da seleção (a ordem da seleção conta: a segunda mexe). **Tab na ligação de duas esferas** (2.0.0-beta.4, regra E17): `connectReach(…, mode)` com `LinkMode` (`second`/`both`/`first`, em `edit.ts`), `linkMode` na store (volta a `second` quando `linkFrom` zera). **Pranchas da 2.x** (2.0.0-beta.5, F2/F21): título = nome da estrutura (`input.name`, editar renomeia); `isVariablePiece` em `drawings/views.ts` pinta de `GRAY.variable`; capa com massa (`structureMass`) em "Dados da estrutura" e kits mínimos (`minKitLines`) abaixo da lista de peças (beta.6). **Placa de N lados** (2.0.0-beta.7, P6): ferramenta `PX` (`core/adjustPlate.ts`: `polyPlatePiece`, `addPolyPlate`, `sameShape`; `validatePolyPlate` em `rules.ts`; `interaction/steps/plate.ts`; contorno em `plateFrom` na store). **RC de qualquer ângulo** (2.0.0-beta.7, L11): ferramenta `RCX` (`core/adjustRc.ts`: `rcBetween`, `rcPiece`; `interaction/steps/rc.ts`; `rcFrom`). Toda ligação rígida passa por `isRigidConn` (`model.ts`), e o contorno de qualquer ângulo por `rcFrame`/`rcPoints2` (`geom.ts`); na base, `rcBaseFrame`/`rcBasePoints2` e `baseSides`/`rcAtBase` (2.0.0-beta.8; a base guarda `dirs = [mola, lado]`). **Pontos verdes do Kit X** (2.0.0-beta.8): `plateFaces` (vãos fechados de molas, virando sempre à esquerda no plano) e `rcSpots` (cantos livres), em cache em `queries.ts` (`plateSpotsFor`, `rcSpotsFor`) e desenhados por `KitXSpots` (`Scene.tsx`); retângulo do kit vira a placa do kit (`kitPlateFor`). Peça criada escolhida na paleta (2.0.0-beta.9): `allCandidates` (`snapping.ts`) usa `userPlateCandidates` (vãos com o mesmo formato, `sameShape`) e os `rcSpots` com o mesmo código; `PlateGeom.corners` aceita N cantos. Pontos verdes também para as peças criadas e cor delas (2.0.0-beta.10, S5): `kitXSpotsFor` (`queries.ts`) desenha em `KitXSpots` os vãos/cantos das candidatas (a RC criada no canto: `at` na candidata de ligação); `setPieceColor` + `colorRev` na store (cena, símbolos da paleta, cópia automática e "não salvo" acompanham), `PieceColor` (`ui/ColorPicker.tsx`: roda de cores, R, G, B, código, conta-gotas e recentes em `simolador:cores-recentes`) **só no painel lateral** da peça selecionada (`UserColor` em `PropertiesPanel.tsx`; a paleta não tem cor, equipe 13/12, 2.0.0-beta.12); conta-gotas = `dropper` na store (o clique vai para a peça da cena, `shownColor` em `Scene.tsx`). Proposta de modelo estrutural (barras + condições, topologia → matriz B → K) no plano §10.7. Catálogo, × e `.kit` feitos na 2.0.0-beta.17 (A13); ideias para formas e geodésicas no §11.9.
- **Medidas:** todas em `docs/kit-mola-pecas.md` e `data/parametros.xlsx`. As do Kit 3 são **estimadas por fotos** (o passo do cabo foi medido em 13/11); as da CC/CC90 saíram das **fotos da equipe** (1.10.6) e foram conferidas pela equipe em 14/11. Massas pesadas pela equipe (13/11) na coluna "Massa (g)" da aba Peças (`weightG`), somadas no resumo (`structureMass` em `inventory.ts`); as do Kit 3 são estimadas (2.0.0-beta.26), com a coluna "Massa: status" (`weightStatus`/`weightSource` na peça). **Física** (2.0.0-beta.26, R5 em estimativas): aba "Física" da planilha → `settings` + lista `physics` (fonte, status, ensaio) no `catalog.json` → Configurações › Física (`PHYSICS_FIELDS` em `config.ts`, `PhysicsTab` em `Config.tsx`); as contas das estimativas em `fisica-das-pecas.md` §8b. Trocar quando a equipe medir.

## Versões e publicação

| Linha | Nome | Escopo |
|---|---|---|
| **1.x** | Geométrica (atual) | Montar com as regras reais e gerar pranchas |
| **2.x** | Arquitetônica | A chave **Ajustável** funciona: flexibilidade, ajustabilidade e peças próprias com o **Kit X** (barra, tirante, placa e RC ajustáveis, catálogo próprio, arquivo `.kit`): plano em `plano-simolador.md` §11, com a chave (§11.0), o que preparar ainda na 1.x (§11.5) e as decisões X1–X11 (§11.6) |
| **3.x** | De engenharia | O botão **Simolar** funciona: deformação, estaticidade e estabilidade (na BETA, a estaticidade já funciona desde a 2.0.0-beta.22; na oficial, "em breve") |

O número tem três partes, **X.Y.Z**: X é a linha; **Y** sobe quando muda o assunto principal ou o jeito de usar (uma fase: 1.7 rigidez, 1.8 pranchas editáveis); **Z** conta cada entrega publicada dentro da fase, novidade ou correção (1.8.0, 1.8.1, 1.8.2…). Toda entrega publicada ganha número. Em 28/10/2026 as antigas 1.0–1.25 foram renumeradas (1.25 = 1.8.1); a equivalência está no fim do `CHANGELOG.md`.

**Roteiro para lançar uma versão** (desde 2.0.0-beta.24, `npm run lancar -- <versão> "<o que mudou>"` faz os passos 1 a 6 depois de escrita a entrada do CHANGELOG; o roteiro abaixo é o que ele faz):
1. Suba `version` no `package.json` e atualize a versão no `README.md`.
2. Escreva a entrada no topo do `CHANGELOG.md` (dentro da fase, `### X.Y.Z — título · data`), em linguagem de usuário.
3. Atualize `docs/regras-de-encaixe.md` (regras novas ou mudadas e a versão no cabeçalho) e `docs/plano-simolador.md` (pendências e "atual").
4. Rode `npm test` e `npm run build`, e faça um teste Playwright da interação nova.
5. Faça o commit em português, com uma mensagem que diga **o que mudou** (nunca só "Atualizações" ou "Correção"), depois `git pull --rebase origin main && git push`.
6. Acrescente `vX.Y.Z <hash> <título>` em `.github/versoes.txt`, faça o commit "Etiqueta vX.Y.Z" e o push. Depois crie e envie a etiqueta à mão: `git tag -a vX.Y.Z <hash> -m "siMOLAdor X.Y.Z — <título>" && git push origin vX.Y.Z`. (A publicação não consegue criar etiquetas: o token das Actions não tem a permissão "workflows". Numa sessão do Claude na nuvem o envio de etiquetas também é recusado; quem cria é o líder, no computador dele, com o laço em PowerShell sobre `versoes.txt`.)
7. Acompanhe com `gh run watch` até o Pages terminar.
8. Os documentos `CHANGELOG.md`, `docs/plano-simolador.md`, `docs/regras-de-encaixe.md`, `docs/kit-mola-pecas.md`, `docs/fisica-das-pecas.md` e `docs/casos-de-validacao.md` têm cópia no Drive da equipe: `I:\Meu Drive\Poli Building [GERAL]\02. Equipes\2026\Poli Mola\siMOLAdor\` (dados em `data\`). Copie para lá depois de mudar. Também há uma cópia num projeto do Claude chamado "SiMOLAdor".

## Pendências e próximas implementações

### Lembretes fixos (mencionar ao fim de cada entrega)
1. **Idiomas:** inglês e espanhol na interface (1.10.4) e nas pranchas (1.10.5), com as regras e as dicas traduzidas. Falta a revisão das traduções por quem fala as línguas e acompanhar texto novo na tabela `i18n-textos.tsv`.
2. **Confirmar as medidas do Kit 3** com o kit em mãos: a CABLE C fechada (ficou em 11 mm), as massas do Kit 3 e as regras K10–K14 da 1.9.0 (anel, clip múltiplo, emenda, sem cortar).
3. **Biblioteca online:** plano em `plano-simolador.md` §12 (A: curada pela equipe, arquivos no próprio site, sem contas, na 1.12; B: aberta, com contas, provavelmente Supabase). Faltam as decisões §12.3 (quem cuida, licença, público, dados pessoais).
4. **Kit 4** (arcos e cascas): plano em `plano-simolador.md` §13. Faltam o manual e as medidas (B3, D3x3, D3x6, arco A6x6); papéis e ligação de superfície ficam fora por enquanto.
5. **Próximas montagens com cabo:** o mapa está em `plano-simolador.md` §8. Feito na 1.9.0: clip múltiplo, anéis, emenda, laço sem cortar, régua 1:1. Falta:
   - cruz de cabos (o pino não vem no kit: decidir com a equipe);
   - cabo frouxo/funicular (2.x/3.x);
   - posição de equilíbrio do anel (3.x).

### Mecanismo e rigidez (próximos passos)
- Feito (1.8.3): rótulas que giram em laranja (`turningJoints`), **G** segue um modo por vez no arraste livre (`Mobility.modes`, `dofMode` na ferramenta `moveBody`), diagonal frouxa com barriga (`sagCurve`). Falta: o cabo do Kit 3 frouxo (hoje é recontado e fica sempre esticado).
- Conferido em 08/11: GC = rótula; RC90 trava só o plano dela (também na base). Em 14/11: CC e CC90 (tamanho e comportamento).
- Levar o estudo para a 3.x: plano em `plano-simolador.md` §10. Primeiro passo sem depender de medida: a 3.0 (estaticidade: estados de autotensão = vínculos − posto, a partir do `mechanism.ts`). Os ensaios da equipe estão em `fisica-das-pecas.md` §7 (prioridade T0–T3).

### Outros
- **Geometria livre:** geodésicas e barras fora dos planos ortogonais (E19). É a fase 4 do plano; cúpulas e geodésicas por cliques desde 2.0.0-beta.23 (B7).
- **App local:** fase 5, plano em `plano-simolador.md` §7c. Feito na 1.10.0: arquivos, sem internet, PWA, Sobre e relatório. Feito na 1.10.1: pavimentos na capa, planta baixa cortada a uma altura, marcadores de vista arrastáveis, seleção de vários na prancha (F17–F20). Feito na 1.10.2: base para a 2.x (plano §11.5). Feito na 1.10.3: chave Ajustável desativada, Kit X no Estoque, tirante criado. Feito na 1.10.4: modo escuro, inglês e espanhol, RC90 na base só no plano dela. Feito na 1.10.5: pranchas traduzidas, dicionário completo, chave ao lado da barra, título acompanha o desenho. Feito na 1.10.6: CC e CC90 pelas fotos, massas, passo do cabo medido. Feito na 1.10.7: chapas moduladas (centro na grade, `onQuarter`/`boardFromCenter` em `boards.ts`), setas pelo que se vê (`viewArrows` + `view.right` em `interaction/ctx.ts`), Shift + ← / → gira. Feito na 1.10.8: CC90 sozinha no papel da CC (L5). Feito na 1.10.9: reguláveis pela embalagem (B3–B15, quatro modelos). Na BETA (2.x): 2.0.0-beta.1, oficial e BETA no ar, chave Ajustável, ligações super leves; 2.0.0-beta.2, barra e tirante ajustáveis, kits extras no Estoque, troca por área; 2.0.0-beta.3, ângulo entre duas molas, distância/ângulo entre duas GCs e polígono regular de GCs; 2.0.0-beta.4, Tab escolhe quem anda ao ligar duas esferas; 2.0.0-beta.5, pranchas com o nome da estrutura, peças variáveis escuras, massa e kits mínimos; 2.0.0-beta.6, kits mínimos abaixo da lista de peças; 2.0.0-beta.7, placa de N lados, RC de qualquer ângulo e revisão do código (§11.10); 2.0.0-beta.8, RC na base em qualquer ângulo e pontos verdes de placas e RC; 2.0.0-beta.9, peças criadas encontram onde encaixar; 2.0.0-beta.10, pontos verdes das peças criadas e cor das peças criadas; 2.0.0-beta.11, anel e clip múltiplo automáticos, ponto no ar no cabo, roda de cores e conta-gotas; 2.0.0-beta.12, cor só no painel lateral; 2.0.0-beta.13, Esc cancela o comando antes de recolher o painel (E18, último ramo do Esc em `useShortcuts`); 2.0.0-beta.14, forma real das placas e seleção por retângulo com placa de 3 lados; 2.0.0-beta.15, ímã das placas no chanfro (equipe 15/12) e Espaço vira a placa (P7, `flip` na placa, `flipPlates` na store); 2.0.0-beta.16, placa criada para imprimir em 3D (P8: botão na paleta, `ui/PrintPlate.tsx` → `render/platePrint.ts` com a biblioteca Manifold em WASM, carregada só ao exportar; superímã em `ima_impressao_*`; verificação da peça impressa no plano §11.11); 2.0.0-beta.17, Estoque limpo com Reguláveis e Super leves contadas em pacotes (S6: kits `REG` e `LC` com `packs` em `catalog.ts`, `stockOf`/`regulableOf`/`withExtraKits` em `inventory.ts`, `regulableBlock` em `rules.ts`, `lightBallBlock`), catálogo de peças criadas (A13: `core/userCatalog.ts` `mergeUserPieces`; `savedPieces`/`savePiece`/`deletePiece`/`pieceDots` na store; `simolador:catalogo` em `storeSaved.ts`; `.kit` em `files.ts` `saveKit`/`openKit`; ícones flutuantes em `ui/PieceActions.tsx`); 2.0.0-beta.18, peças criadas ficam na paleta até a lixeira flutuante (`keepCreated` no fim de `store.ts` põe no catálogo toda peça criada usada), ângulo entre duas peças pela rigidez (E20: `core/angles.ts`, `anglePair`/`setPairAngle`, o ângulo vira um vínculo de distância no `mechanism.ts`, com ponto fixo virtual para GC + mola), bolinhas dos kits só com limite, grupo Outros; 2.0.0-beta.19, RC criada para imprimir e bloqueio quando o ímã não cabe (`core/printShape.ts`: `rcPrintShape`, `platePrintCheck`, `printCheck`; `pieceStl`/`rcPrintGeometry` em `render/platePrint.ts`), placa criada encaixa em qualquer conjunto de esferas com o mesmo formato (`congruentPlacements` em `adjustPlate.ts`: pares na grade espacial; `userPlateCandidates` confere só as peças perto), correção do `angleDeg` perdido em `cleanUserPiece`; 2.0.0-beta.20, **R1**: diagonais e tirantes na estabilidade (E2i: `core/stability.ts` — `tieStability`, `structureStability`, `handTieMotion`, `coneMin`; tirante esticado = vínculo de um lado só sobre `mobility(...).tangent`; `taut` nos `ties` do `buildMech`; estai até GC entra pelo `mechComponent`), esfera presa no "mover só o nó", placa retangular criada P(a)x(b) (`plateCode`/`rectSides` em `userPieces.ts`); 2.0.0-beta.21, **R2**: camada estrutural `src/core/struct/` (topologia e grade em cache, elementos e condições, matriz B e `staticCount`), `buildMech`/`mechComponent` montados dela, teste de equivalência com o código antigo (`tests/core/struct.test.ts`); 2.0.0-beta.22, **R3**: Simolar com a estaticidade (M1–M3: `core/struct/statics.ts`, `ui/SimolarPanel.tsx`); 2.0.0-beta.23, **R4**: cúpulas e geodésicas pelos pontos amarelos e laranja (B7: `core/struct/spheres.ts`, pontos `dome` em `barTriangleGuides`, fechamento pela grade; geodésica 2V em `tests/core/geodesica.test.ts` e `tests/e2e/geodesica.e2e.mjs`); 2.0.0-beta.24, **R6** em parte: Simolar num Web Worker, arquivos grandes divididos, `npm run lancar`, ida e volta do `.mola` com a oficial (o catálogo imutável ficou para depois, plano §15); 2.0.0-beta.25, pontos roxos de cúpula (`guides.dome` na store, tecla 4, `dome`/`plain` em `BarGuide`, `COLORS.guideDome`; direção das barras nas teclas 5, 6 e 7); 2.0.0-beta.26, **R5 em estimativas**: aba Física da planilha e das Configurações, massas do Kit 3 estimadas. Próximos na BETA: a física (3.1, estática linear, plano §10.3), com os parâmetros físicos já na planilha, e logo depois o **ensaio da mesa** (a mesa sobre molas e a bola na rampa, o ensaio da competição: plano §10.0, 3.4 antes da 3.2); medir com o kit (fisica-das-pecas §7) quando a equipe puder. Folha de detalhamento das peças criadas e ideias do §11.9 ficam para depois. Para a oficial, quando a equipe pedir: 1.10.10 impressão das pranchas, 1.10.11 modo leve, 1.11 Tauri (instaladores, atualizador, página de download), 1.12 Biblioteca da equipe (§12).
- **Medições pendentes:** o protocolo está em `plano-simolador.md` §9.
- **Responsáveis por frente** (Q08): o líder da equipe, em todas as frentes, com o Claude (13/12/2026).

## Plano maior

O objetivo da 1.x é que a equipe monte **qualquer estrutura do manual e do Desafio** com as regras reais do kit e saia com as pranchas prontas para entregar. A 2.x, arquitetônica, traz a flexibilidade: o Kit X, com peças ajustáveis (barra, placa e RC de qualquer ângulo), catálogo próprio e arquivo `.kit`. Ela depende da geometria livre (fase 4) e do catálogo em camadas (§11.5 do plano). A 3.x transforma o programa em ferramenta de engenharia: estabilidade, estaticidade e deformação, a partir do modelo cinemático que já existe.

O modelo é um **grafo**, não um monte de malhas. O encaixe vira conta, as pranchas saem vetoriais e a lista de peças é uma contagem. Mantenha isso ao estender o programa.
