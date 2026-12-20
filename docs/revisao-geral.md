# Revisão geral do siMOLAdor — 20/12/2026 (2.0.0-beta.19)

Revisão do programa, do plano e dos dados, olhando de três lugares: **engenharia de estruturas**, **Kit Mola** (o que a peça real faz) e **site e aplicativo**. O objetivo da equipe é avançar para a parte física (3.x) com um **ecossistema geométrico redondo**: estabilidade e rigidez valendo para qualquer barra, tirante, placa e ligação, do kit ou criada. A ordem proposta está no plano, §15 (Fase R).

Os números desta revisão vêm de sondagens feitas no próprio núcleo (`structureMobility`, `setPairAngle`, `congruentPlacements`), não de estimativa.

---

## 1. Onde estamos

| | |
|---|---|
| Versões | oficial **1.10.9**; BETA **2.0.0-beta.19** (linha 2.x, chave Ajustável) |
| Código | ≈ 21 mil linhas de TypeScript: núcleo 7,9 mil · interface 6,9 mil · cena 2,5 mil · pranchas 2,2 mil · posicionamento 2,0 mil |
| Testes | **270** do núcleo (Vitest) e **18** de interface (Playwright), que seguram a publicação |
| Entrega | GitHub Pages com oficial e BETA lado a lado, uso sem internet (PWA), 3 idiomas, PDF/DXF/SVG, STL de placas e RC |
| Física | plano completo (§10), EI da mola medido (2.966 N·mm²), massas dos Kits 1 e 2 pesadas; ímãs, RC90 e Kit 3 sem medida |

**O que está sólido**
- O modelo é um **grafo**, não um monte de malhas: encaixe, pranchas, lista de peças e rigidez saem da mesma fonte. Essa é a decisão que deixa a física possível sem refazer nada.
- **Núcleo puro e testado** (`src/core/`, sem React nem Three): é exatamente onde a simulação vai morar.
- **Modelo cinemático** (`mechanism.ts`) com graus de liberdade pelo posto da matriz de vínculos **e** teste finito (`newtonProject`), que descarta mecanismos só infinitesimais. É mais do que a maioria dos programas didáticos faz.
- **Regras com código e motivo** (`regras-de-encaixe.md`): a equipe consegue auditar o comportamento.
- **Ciclo de entrega**: testes de interface na publicação, canal BETA, `CHANGELOG` em linguagem de usuário.

---

## 2. Como consultor de estruturas

### 2.1 O modelo de rigidez vale para qualquer peça? Sondagem

| Caso | Graus de liberdade | Leitura |
|---|---|---|
| Pórtico de barras criadas B5.3 em GCs, só esferas | 3 | certo: balança no plano, tomba e torce |
| Tripé de três barras criadas de comprimentos diferentes | 0 | certo: tripé é isostático |
| Pentágono de B6 sobre um pilar, sem placa / com P5 criada | 9 / 5 | certo: a placa trava o pentágono, que gira inteiro sobre a rótula |
| Pórtico + **barra** diagonal | 2 | certo para rótulas em 3D: o plano fica rígido, mas tomba para fora |
| Pórtico + **tirante** diagonal | **3** | ❌ deveria travar o balanço para um lado (caso V5) |
| Pórtico + **X de tirantes** | **3** | ❌ deveria travar o balanço nos dois sentidos |
| Estrutura 01 do Desafio 2022, com / sem as 12 diagonais | **3 / 3** | ❌ as diagonais não contam |

Os vínculos **já são universais** quanto ao tamanho e ao ângulo: barra de qualquer comprimento, RC de qualquer ângulo (distância entre as pontas, no plano dela), RC na base em qualquer ângulo (plano), CC colinear para qualquer par, placa de N lados como corpo rígido, LC igual à C. A deriva numérica também foi conferida: **0,0025 mm** depois de 40 edições seguidas pelo modelo cinemático.

### 2.2 Achados

**A. Crítico: tirantes, diagonais e cabos ficam fora da estabilidade.** Eles entram no mecanismo só como "não deixar esticar" na hora de mover uma peça (`stretchedTies`), não na conta dos graus de liberdade. Por isso, a estrutura contraventada aparece igual à sem contraventamento. No Kit Mola isso é grave: o contraventamento por diagonais é *o* jeito de estabilizar. A correção é tratar o tirante como **vínculo de um lado só**: um movimento v só é possível se as molas não mudam de comprimento (J·v = 0) **e** nenhum tirante estica (J_t·v ≤ 0). A estrutura é estável se o único movimento possível é o nulo. Isso vira um problema de programação linear (ou de cone), pequeno e exato. De quebra, o programa passa a dizer **"estável só para um lado"** (o caso V5 de `casos-de-validacao.md`), o que é didático.

**B. Graus de liberdade não são estabilidade do kit.** GL = 0 é condição necessária, mas o Mola é flexível: um pórtico com RC90 tem GL = 0 e mesmo assim deforma muito. Isso já está no plano (3.1), mas a interface deve deixar claro desde a 3.0: "rígida no modelo de vínculos" ≠ "não deforma".

**C. Estaticidade é quase de graça.** Com a mesma matriz: estados de autotensão = vínculos − posto. Com os tirantes entrando como em A, sai a classificação hipostática / isostática / hiperestática (grau r) sem nenhuma medida física. É a 3.0 do plano.

**D. Limite do teste finito.** O teste que descarta mecanismos só infinitesimais roda até ≈ 150 esferas (C ≤ 450). Acima disso fica só a conta linear, que pode acusar mobilidade falsa em estruturas planas grandes. Na camada nova (§2.3), use matriz esparsa e faça o teste finito só nos modos suspeitos.

**E. A RC como "distância entre as pontas" é boa para a geometria e ruim para a física.** Ela depende do comprimento das molas. Na 3.1 a RC tem de virar o que o plano já prevê (§10.2): **trecho rígido + mola de rotação no plano dela**, presa às pontas das molas. Não reaproveite a distância para a física.

**F. Custo.** Mobilidade da estrutura toda: 46 ms com 20 esferas e 161 ms com 120 (matriz densa). Para a física: montagem esparsa e cálculo num Web Worker (plano §10.5).

### 2.3 Recomendação de arquitetura

Criar a **camada estrutural** proposta no §10.7 do plano (`src/core/struct/`), montada uma vez por modelo (em cache pela identidade dele):
1. **Topologia e grade espacial**: incidência, pares de molas, vãos, cantos e uma grade de esferas. A busca por formato das placas criadas (`congruentPlacements`, 2.0.0-beta.19) já mostrou o ganho: 618 → 95 ms.
2. **Elementos e condições**: mola (barra), tirante (unilateral), RC (rotação no plano), CC (continuidade), placa (corpo rígido ou diafragma), GC (apoio fixo, depois unilateral).
3. **Matrizes**: B (equilíbrio e compatibilidade) → graus de liberdade, autotensão e estabilidade com tirantes; depois K, M e K_G da 3.x.

O `mechanism.ts` passa a ser montado a partir dela, com os mesmos resultados de hoje nos testes. Assim, as edições (duplo clique, Espaço, ângulo entre peças) e a simulação usam **o mesmo modelo**, e o que o usuário vê ao mexer bate com o que o Simolar calcula.

---

## 3. Como especialista em Kit Mola

**O que o programa já acerta** (com fonte): GC = rótula; RC90 trava só o plano dela, inclusive na base; CC deixa a viga contínua sem passar momento à coluna; ângulo mínimo entre molas; folgas de esfera e mola; estoque real; forma das placas e da CC/CC90 pelas fotos.

**Comportamentos da peça real que a física vai precisar** (todos em `fisica-das-pecas.md`, alguns ainda sem número):

| Peça | Comportamento real | Consequência no modelo |
|---|---|---|
| Mola | espiras encostadas e pré-tensão: muito rígida à compressão até flambar e à tração até a pré-tensão; acima disso, alonga | barra **bilinear** no eixo; flexão com EI medido |
| Ponta na esfera | ímã: momento pequeno mas não nulo; **solta** acima da força do ímã | rótula com limite de tração (T2): é o modo de falha nº 1 do kit |
| GC na chapa | ímã na chapa de aço: pode **levantar e escorregar** | apoio unilateral com atrito |
| Diagonal | molinhas nas pontas e folga inicial | tirante **macio** e com folga, não um cabo rígido |
| Placa | presa só pelos ímãs dos cantos | corpo rígido serve como primeira aproximação; os cantos podem soltar |
| Estrutura | feita para deformar à vista | não linear geométrico cedo (3.2), não só linear |

**Dados que faltam, em ordem de impacto**: força dos ímãs (T2), rigidez da RC90 (T4), massas do Kit 3 (o cabo deve ter uns 15 g/m, mas sem pesagem), balanço com peso próprio (T3). Sem T2, a 3.2 (falhas) não tem número. A 3.0 não precisa de nenhum.

**Peças criadas e impressas**: a RC impressa tem o chanfro tangente à esfera; o desenho da cena usa outro recuo. Vale alinhar os dois quando a equipe imprimir a primeira (plano §11.11).

---

## 4. Como especialista em site e aplicativo

**Pontos fortes**: separação núcleo/interface, testes na publicação, PWA sem internet, canais oficial/BETA, peso pesado carregado só quando usado (pranchas, PDF, Manifold), traduções.

**O que melhorar (do mais ao menos urgente para a física)**

1. **Catálogo mutável e global.** O `catalog` da sessão é alterado por `registerUserPieces` e `setPieceColor`, e a tela percebe por um contador (`colorRev`). Funciona, mas a simulação precisa de entrada determinística, e a cor hoje fica fora do desfazer. Proposta: o catálogo da sessão passa para a store, imutável.
2. **Trabalho pesado na thread da tela.** Mobilidade, candidatas de encaixe, sólidos do STL e, em breve, a simulação. Proposta: um Web Worker com a mesma API do núcleo, como já previsto em §10.5.
3. **Arquivos grandes.** `Scene.tsx` (1.090 linhas), `edit.ts` (992), `PropertiesPanel.tsx` (911), `rules.ts` (880), `mechanism.ts` (836), `store.ts` (817). Vale dividi-los por assunto **antes** de crescerem com a física (o `mechanism.ts` vai para a camada estrutural).
4. **Publicação manual.** O roteiro de entrega tem 8 passos: versão em 4 lugares, 4 documentos, etiqueta fora da nuvem e cópia no Drive. Proposta: um `npm run lancar` que sobe a versão, confere o `CHANGELOG` e escreve o `versoes.txt`; e as etiquetas criadas por uma Action com um token que tenha permissão.
5. **Traduções pela observação da página.** São práticas, mas frágeis e custam a cada mudança da tela. Para telas novas (Simolar), use `tr()` direto no componente.
6. **Formato do `.mola` entre canais.** Faltam testes automáticos de ida e volta 1.10.9 ↔ 2.x (abrir na oficial o que a BETA salvou, e vice-versa), já que os dois canais dividem o navegador.
7. **Carga inicial** de ≈ 1,5 MB de JavaScript (three.js é 690 kB). É aceitável, e vale também para o aplicativo de computador (Tauri).
8. **Um erro sem reprodução**: "referências que ficam depois de apagar uma barra". Falta o passo a passo da equipe.

---

## 5. Minha opinião: o que fazer antes da física

Os vínculos geométricos estão prontos para qualquer tamanho e ângulo. **O que impede chamar o ecossistema de redondo é a estabilidade ignorar tirantes**, e a falta de uma camada estrutural única que a física possa herdar. A ordem que eu seguiria está no plano, §15 (Fase R):

1. ✅ **R1 · Tirantes e cabos na estabilidade** (vínculo unilateral; feito na 2.0.0-beta.20). Critério: V4 = mecanismo; V5 = rígido para um lado; X de tirantes = rígido; Estrutura 01 com as diagonais avaliada de novo.
2. ✅ **R2 · Camada estrutural** (`src/core/struct/`; feito na 2.0.0-beta.21). Critério: o mecanismo de hoje sai dela, com os mesmos testes passando.
3. ✅ **R3 · Estaticidade (3.0) e "o que falta travar"** (feito na 2.0.0-beta.22): classificação, e o modo de mecanismo mostrado na cena, com a sugestão de onde pôr uma diagonal ou uma RC.
4. ✅ **R4 · Geometria universal** (feito na 2.0.0-beta.23): encaixe por distâncias, reaproveitando a grade espacial, para barras e tirantes entre esferas que já existem; consolidar as barras fora dos planos (E19).
5. **R5 · Dados** T0–T4 com o kit em mãos (ímãs, RC90, Kit 3). Na 2.0.0-beta.26, em estimativas (fisica-das-pecas §8b), na aba Física da planilha e nas Configurações › Física; medir continua pendente.
6. ✅ **R6 · Dívida técnica** (em parte, na 2.0.0-beta.24: Worker do Simolar, arquivos divididos, `npm run lancar`, ida e volta do `.mola`; o catálogo imutável ficou para depois, ver plano §15): catálogo imutável, Worker, dividir arquivos grandes.

Depois disso, a **3.1 (estática linear)** entra sobre uma base em que o que se monta, o que se mexe e o que se calcula são o mesmo modelo.
