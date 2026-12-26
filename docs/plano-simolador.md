# SiMOLAdor — plano do programa

Versão 0.5 · 08/10/2026 · Planejamento antes da implementação. Inclui as respostas da equipe em `A-CONFIRMAR.xlsx` (decisões Q, encaixes E, pranchas P). Regras de montagem detalhadas em `docs/regras-de-encaixe.md`. Peças: `docs/kit-mola-pecas.md`.

## 1. Objetivo

Montar em 3D estruturas com as peças reais do Kit Mola, arrastando peças para a cena e encaixando-as umas nas outras, respeitando as regras físicas do kit e o estoque de cada caixa. A partir do modelo, gerar pranchas (capa com lista de peças, plantas por pavimento, quatro elevações). Análise estrutural: fora da linha 1.x (Q09); é a linha 3.x, planejada na §10, com a física das peças em `docs/fisica-das-pecas.md`.

## 2. A ideia central: o modelo é um grafo, não um monte de malhas

O programa não deve "colar" objetos 3D uns nos outros. Ele guarda uma **estrutura lógica** e desenha a partir dela:

- **Nó**: uma esfera (C) ou uma ligação de base (GC, que já tem esfera embutida: E17), com posição em módulos.
- **Membro**: barra (B4, B6, B12) ou diagonal (D4x6, D6x6, D6x12) ligando dois nós. O comprimento entre centros é fixo pelo tipo.
- **Placa**: P6x6 ou P6x12, apoiada em quatro nós que formam o vão correspondente.
- **Ligação**: RC90 (entre dois membros a 90°, ou entre GC e pilar), CC (entre dois membros alinhados) ou CC90 (sobre uma CC, travando um segundo par alinhado perpendicular: nó em X), sempre num nó com esfera (E03–E06).
- **Apoio**: GC com o centro dentro da chapa (borda inclusive), na grade ou em posição livre (E16, E18).

Vantagens: o encaixe vira uma conta (que posições ficam à distância exata do nó?), as pranchas saem limpas e vetoriais e a lista de peças é uma contagem.

### Unidade

Todo o núcleo trabalha em **módulos (M)**. Milímetros só entram na hora de desenhar e cotar, por um único parâmetro `modulo_mm` (hoje 14,87 mm, em `data/parametros.xlsx`).

### Dois modos de geometria

1. **Grade (padrão)**: nós em coordenadas inteiras da grade. Cobre pórticos, vigas, treliças, Vierendeel, grelhas e prédios. O encaixe é trivial e exato.
2. **Livre (fase 4)**: nós em posições calculadas pelos comprimentos das barras. Necessário para geodésicas e triângulos equiláteros, em que três B6 formam um triângulo fora da grade. Resolve-se por interseção de esferas e, depois, por um solver de restrições.

## 3. Como o encaixe funciona (arrastar e soltar)

1. O usuário arrasta uma peça da paleta para a cena.
2. Enquanto arrasta, o programa procura o nó mais próximo do cursor (raycast) que tenha conexão livre.
3. Para aquele nó, calcula as posições candidatas da outra ponta: todos os pontos a exatamente L módulos (B6 → 6 nas três direções; D6x12 → vetores (6,12,0) e permutações).
4. Mostra uma "peça fantasma": verde se o encaixe é válido, vermelha se não é (colisão, estoque esgotado, ângulo menor que 40° com outra peça).
5. Ao soltar, cria o membro e, se não existir, a esfera na outra ponta.
6. Atalhos: girar a candidata (R), alternar candidatas (Tab), desfazer (Ctrl+Z).

Regras a validar (`rules.ts`): a lista completa, com a origem de cada regra, está em `docs/regras-de-encaixe.md`. Resumo:

- comprimento do membro igual à distância entre nós (tolerância em `parametros.xlsx`); três diagonais fixas, sem uso fora do vão nominal;
- estoque configurável: o usuário escolhe quantos kits de cada tipo tem (Q03);
- ângulo mínimo de 40° entre molas numa esfera (era 45° até 13/10; E13, E14); na GC, mola a pelo menos 40° da chapa (até 50° da vertical);
- RC90: uma por canto entre dois membros a 90°; entre GC e pilar, uma, ou uma de cada lado se o usuário quiser (E04);
- CC: exige esfera, liga dois membros alinhados (E05); CC90: vai sobre uma CC e trava o par perpendicular, formando um X (E06);
- placa: liga nas 4 esferas do vão; barras no contorno recomendadas, com aviso se faltarem (E07, E08); horizontal ou vertical (E09);
- polaridade dos ímãs não restringe a montagem (E15).

## 4. Linguagem e tecnologia

**Recomendação: TypeScript no navegador, com Three.js.**

| Camada | Escolha | Por quê |
|---|---|---|
| Linguagem | TypeScript | tipagem para regras e catálogo; roda em qualquer computador sem instalar |
| 3D | Three.js via React Three Fiber + drei | padrão do 3D web; câmeras ortográficas, controles de órbita, gizmos e raycast prontos |
| Interface | React | painéis, paleta, propriedades |
| Estado | Zustand + padrão Command | estado único e desfazer/refazer simples |
| Build | Vite | rápido, simples |
| Testes | Vitest | testar o núcleo sem abrir a tela |
| Pranchas | SVG gerado pelo próprio programa + jsPDF/svg2pdf.js | desenho vetorial nítido, exporta PDF |
| Arquivo | JSON `.mola` com versão de esquema | legível, fácil de compartilhar |
| Desktop (futuro, Q01) | Tauri | empacota o mesmo código como app local |
| Código e publicação | GitHub + GitHub Pages (Q06, Q07) | versionamento e acesso pelo navegador |

Alternativas descartadas:

- **Unity/Godot**: ótimos para jogos, ruins para gerar pranchas vetoriais e mais pesados de distribuir para alunos.
- **Python (PyQt + VTK/Open3D)**: bom para cálculo, mas a interação de arrastar e soltar e a distribuição são mais trabalhosas.
- **Plugin de Rhino/SketchUp/Revit**: depende de licença paga do usuário.

## 5. Estrutura de pastas

```
simolador/
├─ README.md
├─ package.json · tsconfig.json · vite.config.ts
├─ A-CONFIRMAR.xlsx         # pendências: medições, encaixes, pranchas, decisões
├─ data/
│  ├─ parametros.xlsx       # FONTE editável: regras de medida, peças, kits, estoque
│  ├─ catalog.json          # gerado a partir da planilha (não editar)
│  ├─ kits.json             # gerado a partir da planilha (não editar)
│  └─ medicoes/             # fotos das peças
├─ scripts/
│  └─ gerar-dados.mjs       # planilha → JSON (npm run dados), com validação
├─ assets/
│  ├─ logo/                 # logo próprio do carimbo (P07)
│  ├─ models/               # glTF das peças complexas (RC90, CC, GC), se modeladas fora
│  └─ icons/                # ícones da paleta
├─ src/
│  ├─ main.tsx
│  ├─ core/                 # lógica pura, sem desenho (100% testável)
│  │  ├─ units.ts           # M ↔ mm
│  │  ├─ catalog.ts         # carrega e valida catalog.json
│  │  ├─ model.ts           # Node, Member, Plate, Connector, Support
│  │  ├─ rules.ts           # validação de encaixes
│  │  ├─ snapping.ts        # posições candidatas
│  │  ├─ inventory.ts       # estoque por kit
│  │  ├─ history.ts         # desfazer/refazer
│  │  ├─ serialization.ts   # salvar/abrir .mola
│  │  └─ freeGeometry.ts    # (fase 4) nós fora da grade
│  ├─ render/
│  │  ├─ Scene.tsx · cameras.ts · lights.ts · materials.ts
│  │  └─ pieces/            # Sphere, Spring (hélice procedural), Cable, Plate, RC90, CC, GroundConn, GroundPlate
│  ├─ interaction/
│  │  ├─ dragDrop.ts · picking.ts · ghost.ts · shortcuts.ts
│  ├─ ui/
│  │  ├─ Palette.tsx        # peças agrupadas por kit, com contador
│  │  ├─ Toolbar.tsx · PropertiesPanel.tsx · StatusBar.tsx · ViewCube.tsx
│  ├─ drawings/             # pranchas
│  │  ├─ projector.ts       # projeção ortográfica do grafo
│  │  ├─ hiddenLines.ts     # linhas ocultas/tracejadas
│  │  ├─ bom.ts             # lista de peças
│  │  ├─ titleBlock.ts      # carimbo
│  │  └─ sheet.ts · exportSvg.ts · exportPdf.ts
│  └─ analysis/             # fora do escopo por ora (Q09)
├─ examples/                # estruturas do manual em .mola (pórtico, treliça, Vierendeel…)
├─ tests/
│  └─ core/                 # regras, encaixe, contagens dos exemplos
└─ docs/
   ├─ arquitetura.md
   ├─ regras-de-encaixe.md
   └─ protocolo-de-medicao.md
```

Exemplo de entrada em `catalog.json` (gerado de `data/parametros.xlsx` por `npm run dados`):

```json
{
  "code": "B6",
  "name": "Barra B6",
  "type": "bar",
  "spanM": [6],
  "geometry": { "centerToCenterMm": 89.22, "lengthMm": 74.62, "diameterMm": 6 },
  "sources": { "lengthMm": "regra" },
  "status": "desenho"
}
```

## 6. Aparência

- **Linguagem visual do manual Mola**: fundo claro, cinza e branco, tipografia limpa, cor de acento por kit (Kit 1 verde, Kit 2 vermelho, Kit 3 azul, Kit 4 amarelo).
- **Peças realistas, mas leves**: mola como hélice procedural metálica, esferas cromadas, ligações em plástico cinza claro, chapa de base preta com a grade branca igual à real (18 × 12 módulos).
- **Layout** (interface leve, 1.4.2: traços finos, cantos suaves, pouco peso):
  - no topo, à esquerda: logos pequenas, siMOLAdor, Arquivo, Configurações (engrenagem), desfazer/refazer; no centro, o nome do projeto; à direita, o estoque, Pranchas e Simolar;
  - à esquerda, a paleta de peças (código com as bolinhas dos kits ao lado; quantidade só com estoque limitado), por cima da cena, até o fim da tela; a seta « a recolhe num menu pequeno só com os símbolos (uma coluna, ou duas se faltar altura) e a seta » a devolve; a cena não muda de tamanho: a imagem desliza junto com a paleta (1.4.4/1.4.5);
  - marca: logos do Kit Mola (leva a br.molamodel.com) e da Poli Building (leva ao Instagram), e o nome siMOLAdor; o símbolo do programa (hexágono do Mola com os triângulos alternando azul e amarelo) aparece só na aba do navegador, por enquanto;
  - Arquivo: ".mola" em cinza claro e os ícones Novo, Abrir e Salvar;
  - no centro, a cena 3D com o cubo de vistas (segue a projeção: paralela ou perspectiva), a dica da ferramenta em texto pequeno e a barra de baixo (Encaixe, Barras, Vista);
  - à direita, o resumo / a peça selecionada, por cima da cena: » no canto de cima recolhe; recolhido, fica só a « transparente no canto de cima da cena (abre pelas setas, ou pelo duplo clique numa peça até o Esc; selecionar com um clique não o abre: o nome dela aparece bem de leve no canto de baixo, à direita, antes da versão);
  - a versão, bem de leve, no canto inferior direito.
- **Modo Prancha** em aba própria: folhas A2, A3, A4 ou personalizada, com capa, plantas, vistas e cortes, carimbo editável na própria folha, em preto e branco de desenho técnico. Desde 1.8.0, a tela segue a mesma linguagem leve da montagem: barra de cima com desfazer/refazer, Escala (com a personalizada), Folha, Capa, Mostrar (cotas, eixos, peças, vistas, renderizada) e "Voltar ao automático"; barra lateral Inserir à esquerda (planta, A–D, 4 isométricas, cortes, Corte); painel lateral do desenho escolhido à direita; dicas no rodapé (1.8.1).
- **Feedback de encaixe**: fantasma verde ou vermelho, nós livres destacados ao aproximar a peça.

## 6b. Especificação das pranchas (do exemplo Desafio Poli-USP 2022)

Referência: `siMOLAdor/sheets/Projeto_Desafio Poli USP_P01–P03.pdf` (AutoCAD LT 2021).

**Formato**: A3 paisagem, Arial. **Escala automática** pelo tamanho da estrutura, escolhida numa lista de escalas usuais (1/1, 1/2, 1/2,5, 1/5…), com opção de fixar (P01). **Sem cotas** (P03). Conjunto de 4 folhas:
- **P_01/04 – Capa** (P08): nome da estrutura, vista isométrica, lista de peças por código e por kit, kits usados, dimensões gerais (vãos, altura, número de pavimentos);
- **P_02/04**: plantas baixas por pavimento (grade 2×2 no exemplo: Pav. Térreo, 1º Pavimento, 2º Pavimento, Cobertura). Com mais pavimentos, a folha se desdobra;
- **P_03/04**: Vista A e Vista B;
- **P_04/04**: Vista C e Vista D.

**Elementos de cada vista**:
- eixos com bolhas: letras (A, B, C) numa direção e números (1, 2) na outra, em linha traço-ponto, gerados automaticamente a partir das coordenadas ocupadas na grade;
- nas elevações, linhas de nível com nome à esquerda, gerado automaticamente (PAV. TÉRREO, 1º PAVIMENTO…, último = COBERTURA) (P05);
- marcadores de vista (triângulo com "VISTA" e a letra) ao redor de cada planta;
- chamadas com linha de chamada e seta: PILAR, LIGAÇÃO, LIGAÇÃO RÍGIDA, LIGAÇÃO DE BASE, CONTRAVENTAMENTO, LAJE, PAREDE. Uma por tipo de peça por vista, posicionadas automaticamente e editáveis (P10);
- título da vista: nome em negrito (PLANTA BAIXA / VISTA - A), subtítulo (pavimento ou estrutura) e escala.

**Símbolos das peças** (medidas reais, desenhadas na escala da folha):

| Peça | Em planta | Em elevação |
|---|---|---|
| Esfera C | círculo Ø 15, cinza médio | círculo Ø 15, cinza médio |
| Barra B4/B6/B12 | retângulo de 6 de largura, cinza claro | idem |
| GC | círculo Ø 44 com furo | retângulo 44 × 10,5, com a calota da esfera aparecendo |
| RC90 | retângulo 6 × 18 | trapézio de lado 18,3 (ou 6 × 19 de perfil) |
| Diagonal | linha fina com terminal | linha fina com terminal em losango |
| Placa horizontal (LAJE) | retângulo cinza claro | faixa fina |
| Placa vertical (PAREDE) | retângulo cinza escuro | retângulo cinza claro com contorno |
| Chapa de base | retângulo de cantos arredondados, linha grossa | linha de terreno grossa |

**Cores**: cinza 0,73 (nós e ligações), 0,86 (barras e placas), 0,46 (parede em planta). Os elementos abaixo do nível cortado aparecem em linha fina, atenuados.

**Penas** (mm no papel): 0,1 (hachuras, eixos), 0,2 (contornos das peças), 0,3 (GC), 0,5 (chapa e terreno), 0,6 (carimbo).

**Carimbo** (rodapé em toda a largura; desde 1.8.0, regras F1–F4 em `regras-de-encaixe.md`):
- logos (Mola e equipe, `public/logos/`), campo fixo;
- título (maior, em negrito) e subtítulo, iguais em todas as folhas e editáveis clicando neles na prancha (antes "linha 1" e "linha 2", P06);
- desenhos da folha em nomes curtos ("PB 1º PAVIMENTO", "VISTA-A", "CORTE 1"), agrupados para caber;
- kits usados;
- "ESCALA: 1/X" (ou "INDICADA" com mais de uma escala na folha; "SEM ESCALA" na capa) e "MEDIDAS EM MILÍMETRO (mm)";
- número da folha "0n/0N", em destaque, e o formato no nome do quadro.

A **escala gráfica** saiu do carimbo: fica na direita da folha, vertical e sem moldura, uma por escala da folha.

**Arranjo** (desde 1.8.0, F7–F10): nasce automático (como acima) e pode ser mexido: inserir plantas, vistas e cortes clicando na folha, tirar desenhos (ex.: pavimentos repetidos de uma torre), mudar de prancha, dar escala própria. O arranjo mexido fica no `.mola` por tamanho de folha (`SheetMeta.layouts`), junto com os cortes (`cuts`) e os ajustes de cada desenho (`views`: título, subtítulo, o que mostrar). Código: `src/drawings/sheets.ts` (desenhos e carimbo), `layout.ts` (mudanças no arranjo), `src/ui/SheetsView.tsx` e `SheetTools.tsx` (tela).

**O que isso muda no programa**:
1. **Pavimentos viram conceito do modelo**: níveis nomeados a cada 6M (ou definidos pelo usuário). A planta de um pavimento é um corte horizontal: mostra o que está no nível e o que está abaixo, atenuado.
2. **Eixos automáticos**: as posições ocupadas na grade definem os eixos e seus rótulos.
3. **Quatro elevações automáticas** (A = frente, B = esquerda, C = fundos, D = direita), com a convenção de espelhamento do exemplo (Vista C mostra C–B–A).
4. **Exportar DXF**, além de SVG e PDF, porque a equipe já usa AutoCAD. Camadas confirmadas (P09): MOLA-ESFERA, MOLA-BARRA, MOLA-PLACA, MOLA-LIGACAO, MOLA-EIXO, MOLA-TEXTO, MOLA-CARIMBO.
5. **O exemplo vira teste de aceitação**: reproduzir a "Estrutura 01" no programa e comparar as plantas e vistas geradas com os PDFs.

**Escala gráfica**: no exemplo, a barra 0–200 mm ocupa 40 mm de papel, o que corresponde a 1:5, enquanto o desenho está em 1/2 (B6 = 44,6 mm no papel = 89,2 mm reais). A equipe considerou a barra correta (P02); fica registrado para conferir. No programa, a barra é sempre gerada a partir da escala real da folha, então sai consistente em qualquer caso.

## 7. Fases

| Fase | Entrega | Critério de pronto |
|---|---|---|
| 0. Dados | `parametros.xlsx` → `catalog.json` e `kits.json` (feito); medições do kit | CC e CC90 pelas fotos (1.10.6); falta o paquímetro |
| 1. Protótipo ✅ | chapa, esferas, GC (grade e livre), B6/B12 na grade; arrastar, encaixar, salvar/abrir; publicado no GitHub Pages | montar o pórtico simples do manual |
| 2. Kits 1 e 2 completos ✅ | diagonais, placas, RC90, CC, CC90, B4; estoque configurável; regras; mover e girar; pontos de encaixe | Estrutura 01 do Desafio 2022 montada com a contagem certa (`examples/`) |
| 3. Pranchas ✅ (1ª versão) | capa, plantas por pavimento, 4 elevações, escala automática, carimbo editável, PDF, SVG e DXF | plantas e vistas da "Estrutura 01" equivalentes às do Desafio 2022 |
| 3b. Edição avançada ✅ | barras inclinadas sob demanda (Shift ou botão; passos de 15° nos planos ortogonais e fechamento entre esferas), com folga entre esferas (C4, C5); placas, diagonais e ligações em planos inclinados; guias azuis/amarelos e coordenadas da GC; cubo de vistas; CC/CC90 nos 4 lados; seleção por retângulo (janela e cruzamento); botão esquerdo seleciona, direito gira | triângulo de B6 sobre o pórtico; isométrica pelo cubo; trecho da Estrutura 01 selecionado e apagado |
| 3c. Produtividade e pranchas ✅ | copiar/colar, mover várias peças, espelhar, repetir; cotas entre eixos, totais e níveis; etiquetas arrastáveis; logos no carimbo | dois pavimentos empilhados com Ctrl+C/V; pranchas da Estrutura 01 com cotas |
| 3d. Várias chapas ✅ | chapas lado a lado com distância padrão ou livre; estruturas ligadas entre chapas; exportar/importar por chapa; pranchas por chapa | duas chapas a 6 módulos com viga ligando os pilares |
| 3e. Pranchas editáveis (1.8.0) | carimbo novo editável na folha; A2 e folha personalizada; Mostrar global e por desenho; inserir, tirar e mudar desenhos de prancha; cortes marcados na planta | torre sem os pavimentos repetidos e com um corte, em PDF |
| 4. Geometria livre (em parte; cúpulas e geodésicas a refazer, §11.9) | geodésicas e barras fora dos planos ortogonais (E19); mover várias peças juntas | geodésica do manual do Kit 2 |
| 5. Aplicativo (desde 05/11/2026) | 1.10 pronto para usar fora do site; 1.11 aplicativo de computador (detalhe na §7c) | o instalador baixado do site da equipe abre um `.mola` com duplo clique, funciona sem internet e se atualiza sozinho |

Análise estrutural: fora da linha 1.x (Q09); plano da linha 3.x na §10.

## 7c. Fase 5: aplicativo (plano de 05/11/2026)

Objetivo: o siMOLAdor pode ser **baixado no site da equipe** e usado sem internet. A cada fase nova (X.Y), o site oferece a versão nova, e as correções (Z) chegam sozinhas pelo atualizador.

**Dois caminhos, nesta ordem:**

1. **App instalável pelo navegador (PWA)**: "Instalar siMOLAdor" no Chrome e no Edge. Ganha ícone, janela própria, funciona sem internet e se atualiza sozinho. Entra na **1.10**.
2. **App de computador (Tauri)**: instaladores para Windows, Mac e Linux (≈ 10 MB, usando o navegador do sistema), com `.mola` aberto por duplo clique, salvar direto no arquivo e atualizador. Entra na **1.11**.

**1.10 — Pronto para usar fora do site** (vale para o site e prepara o app):

| Entrega | Versão |
|---|---|
| Arquivos de verdade: Salvar grava no mesmo arquivo, Salvar como, Recentes, cópias automáticas antes de trocar de projeto, aviso de alterações não salvas | 1.10.0 |
| Compatibilidade do `.mola`: o arquivo guarda a versão do programa; arquivo de versão mais nova abre com aviso, em vez de recusar | 1.10.0 |
| Sem internet: fonte embutida, manifesto (ícone, `.mola`), service worker gerado no build com todos os arquivos; aviso "nova versão disponível" | 1.10.0 |
| Sobre e Novidades (do CHANGELOG), botão Instalar, relatório de erro para a equipe (versão, navegador, placa de vídeo, erros recentes) | 1.10.0 |
| Pranchas (pedido da equipe, 07/11): esquema dos pavimentos na capa, planta baixa cortada a qualquer altura, marcadores de vista arrastáveis, seleção de vários na prancha (F17–F20) | 1.10.1 ✅ |
| Base para a 2.x, por dentro e sem mudar o uso (pedido da equipe, 08/11): catálogo em camadas, peças criadas no `.mola`, arquivo `.kit`, kit sem limite, placa de N cantos, parâmetros do Kit X na planilha (§11.5) | 1.10.2 ✅ |
| Chave **Ajustável** desativada ("em breve") no canto de baixo, Kit X no lugar do Kit A no Estoque, tirante entre as peças criadas (§11.0, X8–X11) | 1.10.3 ✅ |
| Modo escuro, inglês e espanhol (pedido da equipe, 08/11), RC90 na base só no plano dela (equipe confirmou GC = rótula) | 1.10.4 ✅ |
| Pranchas traduzidas, dicionário completo (regras e dicas), diagonais claras no escuro, chave Ajustável ao lado da barra, título acompanha o desenho | 1.10.5 ✅ |
| CC e CC90 com o formato real (fotos da equipe), massa das peças no resumo e nas configurações, passo do cabo medido | 1.10.6 ✅ |
| Chapas moduladas (girar e voltar não tira da grade), setas pelo que se vê, Shift + ← / → gira 15° (pedido da equipe, 15/11) | 1.10.7 ✅ |
| CC90 sozinha, no papel da CC (pedido da equipe, 17/11) | 1.10.8 ✅ |
| Barras de Comprimento Regulável pela embalagem: quatro modelos, de B3 a B15 (preparação da 2.x) | 1.10.9 ✅ |
| Impressão direta das pranchas e revisão das exportações | 1.10.10 |
| Modo leve para computador fraco (sem sombras nem renderizado, menos resolução) e teste num notebook com vídeo integrado | 1.10.11 |

**1.11 — Aplicativo de computador:**

- Envelope Tauri em volta do build. O núcleo não muda.
- Salvar e exportar pela janela "Salvar como" do sistema: o download por link do navegador não funciona dentro do app.
- Associação do `.mola`.
- "Importar do site": as configurações, o perfil e o trabalho guardado no navegador ficam num armazenamento separado no app.
- Testar o 3D no navegador interno do Mac e do Linux, que é mais fraco que o do Windows.
- **Distribuição**:
  - etiqueta `vX.Y.Z` → GitHub Actions monta os instaladores das três plataformas → *Release* no GitHub;
  - a página de download no site da equipe usa os links `…/releases/latest/download/…`, que sempre apontam para o mais recente;
  - o atualizador do Tauri lê o arquivo da última versão, com os pacotes assinados por uma chave da equipe, guardada como segredo no GitHub.
- **Pré-requisito**: as etiquetas `vX.Y.Z` existirem no Git (hoje não há nenhuma; ver `.github/versoes.txt`).

**Política de versões:**

- **O site** (GitHub Pages) recebe toda entrega X.Y.Z, como hoje.
- **O app** é anunciado por fase: a página mostra "siMOLAdor 1.11", e o instalador é sempre o último 1.11.z. As correções Z chegam pelo atualizador.
- Virar app não muda o X (a linha).

**Decisões da equipe (pendentes):**

1. **Marca Mola**: autorização por escrito da Mola (Márcio) para distribuir um instalador público com o nome e as peças. É o passo mais importante fora do código.
2. **Assinatura de código**: sem ela, o Windows mostra "o Windows protegeu o computador" e o Mac bloqueia o app.
   - Mac: Apple Developer Program, US$ 99/ano.
   - Windows: serviço de assinatura da Microsoft (≈ US$ 10/mês; conferir se atende a Poli Building no Brasil) ou um certificado comprado.
   - Dá para começar sem assinatura, com instrução de instalação.
3. **Plataformas**: só Windows primeiro, ou Windows e Mac.
4. **Página de download**: em que plataforma está o site da Poli Building.
5. **Licença do código** e **quem publica** (etiquetas e chave de assinatura).

## 7b. Versões do programa

O número aparece no rodapé, depois das logos; o histórico fica em `CHANGELOG.md` e cada versão tem uma etiqueta no Git (`v1.0.0`, `v1.8.2`…).

- **1.x — geométrica** (atual: 3.2.4; em andamento: §15, Fase R — R1 a R4 e R6 (em parte) feitos; R5 em estimativas, falta medir): montar com as peças e regras reais do kit e gerar as pranchas.
- **2.x — arquitetônica**: flexibilidade, ajustabilidade e criação de peças próprias para representar e simular estruturas que fogem das limitações das peças atuais do kit. O instrumento é o **Kit X** (barra, placa e RC de qualquer ângulo, catálogo próprio e arquivo `.kit`, §11).
- **3.x — de engenharia**: deformação, estaticidade e estabilidade.

O número tem três partes, **X.Y.Z**: X é a linha; Y sobe quando muda o assunto principal ou o jeito de usar (uma fase: 1.7 rigidez, 1.8 pranchas editáveis); Z conta cada entrega publicada dentro da fase, nova ou correção (1.8.0, 1.8.1, 1.8.2…). Toda entrega publicada ganha número. Em 28/10/2026 as versões 1.0 a 1.25 foram renumeradas nesse formato (1.25 virou 1.8.1); a equivalência está no `CHANGELOG.md`.

## 8. Pendências

Decisões registradas (A-CONFIRMAR, aba Decisões): navegador agora, app local depois (Q01); Kits 1 e 2 (Q02); estoque configurável (Q03); português (Q04); arquivo `.mola` em JSON (Q05); código no GitHub (Q06), publicado no GitHub Pages (Q07); só montar e desenhar (Q09).

Em aberto:
- ~~CC90~~: resolvido. Kit 2 tem 12 RC90 (forma 3), 12 CC (forma 1) e 12 CC90 (forma 2, sobreposta à CC). Total de 145 confirmado.
- **Medidas da CC e da CC90**: **13/11 (1.10.6)**: formato tirado das fotos da equipe (trapézios com pontas a 45° e recorte em V; a CC90 em cruz por cima da CC, pela fenda), na escala da esfera; detalhes em `kit-mola-pecas.md`. **14/11: a equipe conferiu: tamanho e comportamento da CC e da CC90 compatíveis** (a CC90 trava o par perpendicular e o ângulo com o par da CC). Resolvido.
- **Configurações** (engrenagem; 1.6.0): o menu muda módulo, ângulo mínimo entre molas, ângulo mínimo da mola na GC, passo das inclinadas (o rótulo da barra de baixo acompanha) e o tamanho da chapa; **1.9.0**: a engrenagem abre direto a janela, com as abas Geral, Peças, Medidas gerais, Cabo e as pessoais (no navegador, não no projeto): **Tutorial** (seis passos que se marcam sozinhos), **Aparência** (chapa, fundo, eixos, animações; aplicar recarrega), **Perfil** (nome e equipe na capa das pranchas) e **Idioma** (só português). **Próximo**: inglês e espanhol (separar os textos da interface para tradução); tutorial guiado na própria cena. Os pesos ainda não entram em nenhuma conta (3.x).
  - **Proteção**: limites em cada valor; checagens cruzadas (molas com comprimento positivo, esfera menor que o menor vão, bolinha menor que o passo, GC menor que a chapa) bloqueiam o Aplicar; antes de aplicar, a tela mostra o que muda na estrutura aberta (GC fora da chapa, chapas sobrepostas, ângulos abaixo do novo mínimo); aplicar recarrega o programa com a estrutura salva; se a abertura travar, a seguinte volta ao padrão sozinha (as configurações recusadas ficam guardadas à parte); valores ilegíveis são ignorados com aviso; tela de erro com "Voltar às configurações padrão"; `?padrao` no endereço abre sem as configurações.
- **Rigidez e movimentos livres** (1.7.1, `src/core/mechanism.ts`): esferas = rótulas; RC90 trava ângulo; RC90 na base engasta; CC/CC90 travam 180°; placas = corpos rígidos; diagonais e cabos só tração; GC fixas. Graus de liberdade pelo posto da matriz de rigidez, com teste finito (descarta as "dobras" que só existem no infinitesimal, como a torção de um pórtico plano com RC90). Duplo clique: 0 = travado, 1 = caminho azul/vermelho (traçado numericamente), 2+ = arraste livre mexendo o mínimo. Resumo: bloco Estabilidade com os graus de liberdade; painel da peça: "Movimento".
  - Confirmado pela equipe (14/10): a RC90 trava só o ângulo, não a torção (a mola gira em torno do próprio eixo). **16/10 (1.8.0, L10)**: a RC90 trava só a inclinação no plano em que foi posicionada; no perpendicular a mola gira. No modelo cinemático já era assim (distância entre as pontas); o "mover só o nó" deixou de travar o nó e passou a usar o mesmo vínculo. **A confirmar**: a RC90 na base (hoje engasta sozinha) segue a mesma regra, e só duas em lados perpendiculares engastam? A conferir: a CC90 trava também o ângulo entre os dois pares; a GC é rótula (sem RC90 na base, o pilar tomba em qualquer direção, até o limite de 40° com a chapa) — **a equipe vai conferir a GC**. **04/11 (TFG da UPC, `fisica-das-pecas.md`)**: o pórtico sem RC90 na base e sem diagonal tomba (GC = rótula, como no programa), e a GC + RC90 funciona como engaste no plano da RC90 (o balanço bate com a fórmula do engaste). Isso reforça "RC90 na base engasta só no plano dela"; falta a equipe confirmar no kit. **04/11 (dissertação de Oliveira, 2008)**: a GC sozinha como rótula e a GC + RC90 como engaste aparecem também nos ensaios do criador do kit. É a segunda fonte independente.
  - **Conjuntos** (1.7.2, `moveScopes` em `globalMove.ts`): o que fica fora do conjunto é tratado como preso. Candidatos: anéis de vizinhas a partir da peça (até o primeiro que mexe, e mais um), pavimentos (tudo de uma altura para cima) e a estrutura toda; partes que ficariam soltas vão junto. Ficam os que mexem a peça e mexem um grupo novo (comparação pelo suporte do núcleo da matriz de rigidez; conta linear primeiro, teste finito nos conjuntos de até 24 esferas). Na 1.7.2, Tab ampliava.
  - **Edição por etapas** (1.8.0, E2f): Espaço passa para a próxima etapa (Shift+Espaço volta), guardando a posição; cada etapa aceita vira um bloco rígido (as esferas que mexeram e as vizinhas, mais um anel se as vizinhas ficam numa reta; `shapeGroup` em `globalMove.ts`, `freezeShapes` em `mechanism.ts`) nas etapas seguintes. **Tab** (E2g) percorre as referências do caminho, incluindo as circunferências da esfera de uma mola (`sphereRings` em `edit.ts`).
  - **GC perto da estrutura** (1.7.2, `reach.ts`): círculos na chapa onde uma mola nova (até uma esfera baixa) ou pendurada (desce girando) chega até a GC respeitando G12.
  - Feito na 1.8.3: rótulas que giram em laranja durante o movimento; **G** no arraste livre segue um modo (uma liberdade) por vez, como caminho; diagonal frouxa desenhada com barriga (parábola com o comprimento da diagonal). Próximos: o cabo do Kit 3 frouxo (hoje ele é recontado e fica sempre esticado); levar o estudo para a 3.x (rigidez das molas, enrijecedor, cargas).
- **Pranchas editáveis** (1.8.0, F1–F12; 1.8.1, F13–F16): carimbo novo, folhas A2/A3/A4/personalizada, Mostrar global e por desenho, inserir desenhos e cortes; na 1.8.1, escala personalizada, Ctrl+Z/Ctrl+Y das pranchas, "Voltar ao automático" explicado, barra lateral Inserir, 4 isométricas, corte nas vistas transversais, lixeira do corte e desenhos renderizados. **A conferir com a equipe**: tamanho do quadro das logos (hoje 36 mm na A3, como antes); o arranjo mexido não acompanha pavimentos novos (hoje: "Voltar ao automático › Desenhos das pranchas"); a chapa preta nas plantas renderizadas pesa na impressão (talvez clarear só na foto). **Próximos**: textos livres inseríveis; corte com profundidade limitada (hoje vai até o fim da estrutura); seção de placas e diagonais cortadas; o desenho que passa da folha avisa; isométrica inserida com tamanho menor de partida.
- **Biblioteca** (ao lado da engrenagem; 1.6.0): por enquanto "em breve" e os exemplos que vêm com o programa (abrem com um clique). Depois: biblioteca online, plano na **§12** (14/11: primeiro curada pela equipe, em arquivos no próprio site e sem contas; depois aberta, com contas).
- **Simolar** (botão ao lado de Pranchas): na BETA, desde a 2.0.0-beta.22, abre a **estaticidade** (M1–M3: classificação por parte, movimento livre animado e o que falta travar); na oficial, "em breve". É a porta da linha 3.x (deformação, estaticidade, estabilidade). Plano reforçado na §10 (04/11), com a física das peças em `docs/fisica-das-pecas.md`.
- **Kit 3 (1.5.0: cabo simples e enrijecedor)**: Kit 3 no estoque; cabo em dois cliques (esfera · CABLE C · CABLE CLIP C · cabo · CABLE CLIP C · CABLE C · esfera, com as ligações e clipes automáticos), pedaço em bolinhas, plano de corte dos rolos no resumo e na capa; enrijecedor clicando na mola B6/B12. **Medidas estimadas pelas fotos** (`kit-mola-pecas.md`): confirmar com o kit em mãos. **13/11 (1.10.6)**: passo medido (80 bolinhas em 26,5 cm = 3,31 mm); a CABLE C ficou com 11 mm para manter as 60 bolinhas da diagonal de 12M × 12M. Próximas montagens de cabo, mapeadas abaixo.
- **Kit 3: outras montagens de cabo (mapa)** — o que o manual permite e como poderia entrar no programa:
  1. **Clip de múltiplos cabos (M CABLE CLIP C)**: **feito na 1.9.0 (K11)**: clicar com o clip numa esfera com 2+ cabos junta todos numa CABLE C (até 5 por clip). **Desde 2.0.0-beta.11 (equipe 13/12): automático**, só para os cabos que não cabem separados na esfera (a menos de 20°); não se coloca.
  2. **Anéis (CABLE R pequeno e médio)**: **feito na 1.9.0 (K10)**: nó "anel" no ar, posição definida pelo usuário (altura com ↑/↓), só recebe cabos. Na 3.x: posição de equilíbrio calculada. **Desde 2.0.0-beta.11 (equipe 13/12): o anel não se coloca**: o cabo liga em pontos no ar (clique no vazio, ↑/↓ altura) e o programa escolhe a peça pelo que chega no ponto (2 pontas: um clip; 3 a 5: anel pequeno; 6+: médio). Motivo: na montagem real, primeiro se ligam esses acessórios, se cortam os cabos e só então tudo vai para a estrutura; o siMOLAdor deve indicar as peças, não pedir que sejam colocadas.
  3. **Emenda linear (dois cabos num CABLE CLIP C)**: **feito na 1.9.0 (K12)**: o plano de corte emenda sobras quando o pedaço não cabe.
  4. **Cabo perpendicular ou inclinado a outro cabo (clip no meio)**: pendurais de ponte pênsil, cabos que saem de um cabo principal. **Primeira versão na 1.8.1 (K7–K9)**: a ponta do cabo novo pode ser uma bolinha de outro cabo (ponto de cabo), com referências verde/amarela e o ponto descendo bolinha a bolinha. A conferir com a equipe e com o kit em mãos.
  5. **Laço e furo central do clip**: o clip prende qualquer bolinha, não só a da ponta; dá para fazer laços e não cortar o cabo na medida exata. **Feito na 1.9.0 (K13)**: opção "Sem cortar" no painel do cabo.
  6. **Cruz de cabos (dois clips sobrepostos + pino, não incluso)**: ligação fixa em cruz entre cabos. **Pendente**: o pino não vem no kit; falta decidir com a equipe se entra (e como contar no estoque).
  7. **Cabo frouxo / forma funicular**: cabo mais longo que a distância, com flecha (catenária, formas funiculares com pesos). Fica para 2.x/3.x (forma depende das cargas).
  8. **Enrijecedor**: confirmar se convive com RC90 e CC na mesma mola; na 3.x, a mola enrijecida vira barra rígida no cálculo.
  9. **Régua de bolinhas na prancha**: imprimir em 1:1 a lista de cortes com uma régua de bolinhas, como a do manual, para cortar o cabo direto da folha. **Feito na 1.9.0 (K14)**.
- **Responsáveis por frente** (Q08): **resolvido em 13/12/2026**: o líder da equipe é o responsável por todas as frentes, com o Claude.
- **Repositório**: nome e dono no GitHub.

## 9. Protocolo de medição (com o kit em mãos)

> As pranchas do Desafio 2022 já dão valores de desenho para módulo, esfera, barras, GC, RC90 e placas (ver `kit-mola-pecas.md`). A medição agora serve para **confirmar** esses valores e preencher o que falta: espessura das placas, geometria de CC/CC90, terminais, polaridade e limites do nó. Prioridade: itens 3, 7, 9 e 10.

Registrar os valores em `A-CONFIRMAR.xlsx`, aba Dimensões.

**Material**: paquímetro digital, régua de aço, papel milimetrado, celular, uma bússola ou um ímã de referência marcado, balança de cozinha (opcional).

**Regras**: medir cada item 3 vezes em 3 peças diferentes e anotar todas as leituras. Para medidas pequenas e repetitivas, medir várias de uma vez e dividir (por exemplo, a grade inteira, de ponta a ponta, dividida por 18).

1. **Chapa de base (G)**: comprimento e largura externos; espessura; distância da primeira linha à borda; distância entre a primeira e a última linha nas duas direções (dividir por 18 e por 12 → valor de M); raio dos cantos.
2. **Esfera (C)**: diâmetro.
3. **Teste da grade (o mais importante)**: montar esfera–B6–esfera sobre a chapa e conferir se as esferas caem exatamente sobre linhas a 6 módulos. Medir a distância externa entre as esferas e subtrair um diâmetro → distância entre centros. Repetir com B12 e B4.
4. **Barras B4, B6, B12**: comprimento total; comprimento e diâmetro do terminal; diâmetro externo da mola; diâmetro do fio; número de espiras; formato do assento do terminal (plano ou côncavo).
5. **Diagonais D4x6, D6x6, D6x12**: comprimento entre terminais; diâmetro do cabo; terminal. Montar no vão correspondente e anotar se fica esticada ou com folga (quanto).
6. **Placas P6x6 e P6x12**: comprimento, largura, espessura, posição dos ímãs. Fotografar como encaixam: sobre as barras ou entre as esferas?
7. **RC90, CC, CC90**: comprimento, largura, altura, ângulos, posição dos ímãs. Em que se prendem: na esfera, no terminal da barra ou nos dois?
8. **Ligação de base (GC)**: diâmetro, altura, altura do centro da esfera acima da chapa.
9. **Polaridade**: com a bússola, marcar N/S em cada ponta de barra e diagonal e em cada face das ligações e placas. Registrar quais combinações grudam e quais repelem.
10. **Limites do nó**: quantas barras cabem ao redor de uma esfera; menor ângulo possível entre duas barras; quantas RC90 cabem num nó.
11. **Fotos para modelagem**: cada peça sobre papel milimetrado, câmera paralela à mesa e afastada com zoom (menos distorção), em três vistas (frente, lado, topo).
12. **Casos de validação**: montar 3 ou 4 estruturas do manual (pórtico, treliça, Vierendeel, grelha) e fotografar de frente, de lado e de cima, com a chapa à vista.
13. **Para a análise (3.x)**: os ensaios físicos foram detalhados em `docs/fisica-das-pecas.md` §7 (T0–T11: massas, mola fechada e pré-tensão, força dos ímãs, balanço com peso próprio, rigidez da RC90, flambagem, diagonal, frequência…), com registro em `docs/ensaios-template.csv`. Prioridade: T0, T1, T2 e T3.

## 10. Simulação (linha 3.x) — plano reforçado (04/11/2026)

Base física, com cada número e sua fonte: `docs/fisica-das-pecas.md` (TFG da UPC de 2026, dissertação de Oliveira de 2008 e as nossas contas). Casos que a simulação precisa reproduzir: `docs/casos-de-validacao.md`. Este plano substitui a frase "levar o estudo para a 3.x" das pendências.

**O Simolar simula o kit.** O que ele prevê é o que acontece com o Mola montado: a flecha que se vê, o ímã que solta, a GC que escorrega. Como lembra Oliveira (2008), "o modo de colapso da Maquete Estrutural não corresponde à situação real". Prever a estrutura real em escala (1 M ≈ 1 m, a modulação de origem do kit) é outro problema, que fica para a 2.x/3.x.

### 10.0 O ensaio da competição: a mesa e a bola (equipe e vídeo, 20/12/2026)

**Este é o objetivo principal do Simolar.** O ensaio da competição de Mola (até hoje o único) é dinâmico:

- **Montagem.** A torre fica sobre as **duas chapas de base** unidas, presas a um tampo de madeira. O tampo se apoia sobre molas de rigidez diferente e **só anda para o lado e volta** (um grau de liberdade).
- **Batida.** Ao lado da mesa há uma rampa de perfil metálico. A bola desce a rampa e bate **no meio da lateral menor** do tampo, e a torre vibra.
- **O que varia de um ensaio para outro:** a massa da bola e a altura de onde ela é solta.
- **Critério:** passa quem faz **a torre mais alta que resiste a uma gama de ensaios**.

O pedido original da 3.x, "peso próprio e cargas em gramas", continua valendo, mas como meio: a carga que decide é a batida.

**Modelo:**

1. **Rampa.** A bola rola e chega com v = η·√(10/7 · g · h). O 10/7 vem da bola maciça rolando sem escorregar; η junta as perdas no perfil e é estimado em ≈ 0,9.
2. **Batida.** Dura milésimos de segundo, muito menos que um período (≈ 0,3 s), então é tratada como **impulso** no tampo: J = (1 + e)·m_bola·v·M/(m_bola + M), onde e é a restituição, estimada em ≈ 0,5, e M é a massa do tampo. A torre ainda está parada nesse instante.
3. **Mesa.** O tampo é uma massa com mola e amortecedor, num grau só, no eixo da batida.
4. **Torre.** Usa a rigidez K da 3.1 e a massa M da 3.4. As GC andam junto com o tampo. O sistema acoplado (torre + tampo) é integrado no tempo por 2–3 s (Newmark), com o amortecimento da mesa e o das ligações.
5. **Resultado.** O programa mostra a animação e o deslocamento máximo do topo. A cada instante, compara a força de cada ímã e da GC na chapa com os limites da aba Física. Daí sai "aguenta" ou "o ímã da mola X solta aos 0,15 s". Para cada **par (massa da bola, altura)** da gama de ensaios, sai verde ou vermelho.
6. **Projeto.** A **primeira frequência da torre** aparece ao lado da **frequência da mesa**, com um alerta de ressonância quando as duas ficam próximas.

O que isso ensina:

- **A massa da bola pesa mais que a altura.** O golpe depende de m·v, e v cresce com √h: dobrar a massa dobra o golpe, enquanto dobrar a altura o aumenta em 41 %.
- **A ressonância é o perigo.** Fugir dela muda mais o resultado do que só acrescentar peças.

**Do vídeo da equipe** (competição ABECE Mola 2026, 30 s, 5 batidas, rastreado quadro a quadro; detalhes em `fisica-das-pecas.md` §5.4):

- o tampo oscila a **f ≈ 3,5 Hz** (3,41–3,51 nas cinco batidas), com amortecimento **ζ ≈ 10 %** (9,6–11,6 %), e quase para em ≈ 1 s;
- a amplitude é de ≈ 5 mm (±30 %, pela escala da chapa), o que dá ≈ 0,11 m/s e ≈ 2,4 m/s² (≈ 0,25 g) no tampo;
- o topo da torre balança em relação ao tampo com amplitude parecida e numa frequência próxima, e **continua depois que a mesa para**. Isso indica que a torre do vídeo tinha a primeira frequência perto da frequência da mesa.

Esses números valem para o conjunto mesa + aquela torre. Para separar a mesa, falta a massa do tampo (ou um vídeo da mesa sem torre). Para a batida, faltam as massas das bolas, as alturas e a restituição: ensaio T15.

**Ordem nova da 3.x (20/12/2026).** 3.0 ✅ → **3.1** (rigidez K e estática, a base de tudo) → **3.4 com o ensaio da mesa** (massa, modos, integração no tempo e conferência dos ímãs ao longo do tempo, no linear) → 3.2 (não linear e colapso passo a passo) → 3.3 (flambagem) → 3.5 (cabos). Os números das etapas ficam como estão, para não confundir as referências nos documentos; só a ordem de entrega muda.

### 10.1 O que o Simolar precisa responder

1. **Fica de pé?** Mecanismo ou não, e com quantos graus de liberdade. Já existe (1.7).
2. **É iso, hiper ou hipostática?** Com o grau.
3. **Quanto deforma** com o peso próprio e com cargas em gramas, **em escala real**. O Mola é um modelo de alta deformação: a flecha do programa deve ser a flecha que a equipe vê no kit (±10 %).
4. **Como cada peça trabalha**: tração, compressão ou flexão (cores), e as reações nas GC.
5. **O que solta ou dobra primeiro, e com quantos gramas**: flambagem, ímã que solta, ligação que cede, GC que escorrega, cabo frouxo.
6. **Como balança**: frequências e modos de vibrar, e a resposta a um empurrão.
7. **É deslocável ou indeslocável?** O efeito P-Δ é visível no kit (Oliveira, Estudo 3). O critério é o de "estrutura contraventada": o contraventamento reduz a flexibilidade lateral em ≥ 80 % (ECCS), ou o fator de carga crítica é ≥ 10.
8. **Aguenta o ensaio da mesa?** Com qual bola e de que altura, e o que solta primeiro (§10.0). É a pergunta da competição.

### 10.2 Modelo mecânico: o grafo vira um pórtico espacial

O grafo (nós, membros, ligações) continua sendo a fonte. A simulação monta, a partir dele, um modelo de cálculo:

| No grafo | No cálculo | Parâmetros (`fisica-das-pecas.md` §8) |
|---|---|---|
| Esfera (e GC, e anel) | nó com 3 deslocamentos (rótula) e massa concentrada | `esfera_massa_g` |
| Ponta de mola | "nó de ponta" com 3 rotações próprias, preso à esfera por rótula | — |
| Mola (B4, B6, B12) | viga de Euler-Bernoulli 3D **inextensível** (vínculo de distância, como no `mechanism.ts`; ou EA alto) com **EI = 2.966 N·mm²** no comprimento flexível; terminais rígidos | `mola_EI_Nmm2`, desconto do comprimento flexível, massa |
| RC90 entre molas | **trecho rígido** em cada mola (o pedaço que a RC90 cobre) + mola de rotação entre as duas pontas, **só no eixo normal ao plano dela** (L10) | `rc90_trecho_rigido_mm`, `rc90_rigidez_Nmm_rad` (começa rígida) |
| RC90 na base | idem, entre a ponta e o chão: **engaste no plano dela** (duas perpendiculares = engaste completo). Em 2008, é a ligação que mais se afasta da teoria | idem |
| CC / CC90 | continuidade da flexão entre as **duas pontas alinhadas** (os dois planos); as outras molas do nó continuam rotuladas (a viga fica contínua e a coluna não recebe momento, ensaios 19 e 21 de 2008) | `cc_rigidez_Nmm_rad`, `cc_momento_solta_Nmm` |
| GC | 3 deslocamentos presos, rotação livre; reação conferida contra a força dos ímãs da GC na chapa metálica (arrancar e escorregar) | `gc_chapa_N` |
| Diagonal e cabo do Kit 3 | barra **só de tração** (sai do cálculo quando ficaria comprimida); a rigidez da diagonal é a das **molinhas das pontas** em série com o fio | `diagonal_EA_N`, folga |
| Placa | corpo rígido (6 graus) preso aos 4 cantos | massa |
| Enrijecedor | mola com EI × `enrijecedor_fator_EI` | — |
| Cargas | peso próprio (ligado por padrão) e cargas em **gramas** nas esferas (verticais ou de lado: "dedo virtual") | — |

Consequência didática, que o modelo reproduz de graça: numa estrutura só de esferas, as molas só trabalham no eixo; a flexão aparece com carga ao longo da mola (peso próprio) e nas ligações RC90/CC. É exatamente o que o kit ensina.

### 10.3 Etapas

**Versão × etapa** (23/12/2026): desde a **3.0.0**, o programa está na linha 3 (de engenharia). Os números desta tabela (3.0 a 3.6) são **etapas do plano**, não números de versão: a 3.0.0 já traz as etapas 3.0, 3.1, 3.3 e 3.4, e parte da 3.2 (o primeiro rompimento). As próximas versões contam como sempre: 3.0.1, 3.0.2… nas entregas e 3.1.0 na próxima fase. A **3.1.0** (23/12/2026) traz mais um pedaço da 3.2: o não linear do kit que não precisa de grandes deslocamentos — o giro da ponta da mola na esfera, com escorregamento (M14), a mola flambada que fica curva e passa a carga (M15), o canto de placa que escorrega (M16), a segunda ordem (P-Δ) e a flambagem do conjunto conferida pela fatoração; e a Estaticidade na montagem, com o peso próprio e "O que segura" pelo modo de flambagem (M1–M3).

| Versão | Entrega | Critério de pronto (validação) |
|---|---|---|
| **3.0 Estaticidade** (✅ na BETA 2.0.0-beta.22, M1–M3, sem os esforços) | Do mesmo conjunto de vínculos do `mechanism.ts`: graus de liberdade (mecanismos) e **estados de autotensão** (vínculos − posto) → "hipostática (n) · isostática · hiperestática (grau r)" no bloco Estabilidade do resumo. Esforços normais por equilíbrio nas treliças isostáticas (peso próprio e cargas) | tripé (3 GC + 3 molas até uma esfera) = isostático; + 4ª GC com mola até a mesma esfera = hiperestático 1; pórtico plano de esferas = hipostático 3 (no espaço), com uma diagonal = 2; treliça do manual com esforços iguais aos da conta à mão |
| **3.1 Estática linear** (✅ na BETA 2.0.0-beta.29, M10–M12; V1 conferido) | Matriz de rigidez do pórtico espacial (§10.2); peso próprio; cargas em gramas; deformada em escala real (e ampliada, opcional); N e M com cores e diagramas; reações nas GC; lista de esforços | **V1** balanço B6 em GC + RC90 com 11 g → 8,0 mm (±10 %; TFG); **V2** flexão em 3 pontos, vão 110 mm, 84 g → 7–8 mm (TFG); **V3** balanço com uma esfera na ponta = T3 da equipe; **forma** de todos os ensaios O-P5 a O-P29 (sem os arcos), O-E1 a O-E14 e S1 de Oliveira (`casos-de-validacao.md`) |
| **3.2 Não linear e falhas** (em parte na 3.1.0: giro na esfera com escorregamento, mola flambada, canto de placa que escorrega, P-Δ; falta: grandes deslocamentos e o colapso passo a passo) | Grandes deslocamentos (corrotacional, passos de carga, Newton, reaproveitando o `newtonProject`); diagonais e cabos só tração (conjunto ativo); **ímã solta** quando a tração na ponta passa da força medida, **GC escorrega**, **RC90 cede**: o programa tira a ligação e recalcula (colapso passo a passo, ou só o aviso, conforme a equipe decidir) | V1 e V2 com cargas maiores (o leve amolecimento do TFG); pórtico de T8; ímã soltando no peso de T2 (±15 %); **S3** de Oliveira: o prédio todo engastado é "deslocável" (P-Δ visível), e com X ou núcleo de placas é "indeslocável" |
| **3.3 Flambagem** (✅ na 3.0.0: flambagem do conjunto pelo autovalor (K + λ·K_G), com a de cada mola por Euler; V7 conferido) | Por barra: Euler com o comprimento efetivo pelo tipo de ponta (rótula, RC90, GC + RC90). Global: autovalor (K + λ·K_G) → "a estrutura flamba com x g", com o modo animado | B12 rotulada ≈ 100 g e B12 em balanço ≈ 25 g (estimativas, `fisica-das-pecas.md` §5.1), ajustadas pelo T5; formas O-P1 a O-P4; **S2**: a treliça plana longa perde a estabilidade lateral só com o peso próprio, e a multiplanar não |
| **3.4 Dinâmica e ensaio da mesa** (✅ na BETA 2.0.0-beta.29: mesa acoplada e vibração, parando no 1º rompimento; falta a varredura da gama de ensaios) | Matriz de massa (esferas concentradas, molas e placas distribuídas); **modos e frequências** (animação); resposta no tempo (Newmark) a um empurrão e ao **ensaio da mesa**: tampo de um grau sobre molas, impulso da bola (massa, altura), forças nos ímãs e na GC comparadas aos limites a cada instante; varredura da gama de ensaios (verde/vermelho) e alerta de ressonância torre × mesa | balanço B6 + esfera ≈ 5–6 Hz e pórtico B6 com GC + RC90 ≈ 4,5 Hz (estimativas), ajustados pelo T7; **V8**: mesa do vídeo a 3,5 Hz com ζ ≈ 10 % (T15) |
| **3.5 Cabos do Kit 3** | Busca de forma por densidade de forças: redes de cabos, **anel na posição de equilíbrio**, pontes pênseis; formas funiculares com pesos; cabo frouxo de verdade (com barriga) | rede em sela e cobertura suspensa do manual do Kit 3 |
| **3.6 Calibração e confiança** | Aba "Física" nas Configurações (valores da planilha, sobrescrevíveis com proteção, como as medidas); faixa de incerteza (EI ±10 %) mostrada como "≈"; tabela "quanto confiar" por tipo de estrutura; **comparar com a foto**: sobrepor a foto do kit montado à deformada simulada na mesma vista (o método de validação de Oliveira, 2008, automatizado) | ensaios T0–T11 da equipe incorporados; pranchas podem levar uma folha "Simulação" (deformada e esforços) |

A ordem segue o que dá mais retorno com menos dado. A 3.0 não precisa de nenhum número físico. A 3.1 precisa só do EI (já medido) e das massas (T0). A 3.2 precisa da força dos ímãs (T2). A 3.4 precisa do T7.

### 10.4 Interface

- **Simolar** liga o modo de simulação: a estrutura montada fica clara e a deformada aparece por cima, em escala real. O peso próprio já vem ligado.
- **Ensaio da mesa** (a tela principal, §10.0): a torre aparece sobre o tampo, com a rampa ao lado. O usuário escolhe a massa da bola e a altura e aperta "Soltar": vê a animação, o deslocamento do topo e, se algo soltar, o quê e quando. "Gama de ensaios" roda todos os pares e mostra a tabela verde/vermelha. As frequências da torre e da mesa aparecem lado a lado.
- **Cargas**: uma ferramenta "peso" (clique numa esfera: 10 g, 20 g… e R gira para o lado) e o **dedo virtual** (arrastar uma esfera mostra quantos gramas de força isso pede), como o empurrão do TFG.
- **Travamento fora do plano**: uma estrutura plana tem graus de liberdade fora do plano. O rodapé sugere o artifício de Oliveira (2008): dois tirantes do topo até a chapa, ou travar o plano só na simulação.
- **Cores**: tração azul, compressão vermelha, espessura proporcional ao esforço; momento como diagrama nas molas com RC90/CC; reações nas GC como setas.
- **Rodapé** (o canal de sempre): diz o porquê e o número. Exemplos: "A B12 do eixo 2 flamba com ≈ 95 g (Euler, rotulada nas duas pontas)"; "O ímã da ponta solta com ≈ 80 g".
- **Resumo**: o bloco Estabilidade ganha estaticidade, a maior flecha, o primeiro modo de falha e a primeira frequência.

### 10.5 Técnica

- Código novo em `src/core/sim/`: `frame.ts` (monta o modelo da §10.2), `solve.ts` (sistema linear), `modes.ts` (autovalores), `nonlinear.ts` (passos de carga). Só lógica, sem React nem Three, com testes em `tests/core/sim/`.
- **Tamanho**: o Mola tem poucas peças (a Estrutura 01 tem dezenas de esferas, ou seja, poucas centenas de incógnitas). Matriz densa com Cholesky resolve em milissegundos até umas 600 incógnitas; acima disso, armazenamento em perfil (skyline) com reordenação (Cuthill-McKee).
- Roda num **Web Worker** para não travar a tela. Os resultados ficam em cache pela identidade do modelo, como os outros caches.
- **Unidades**: o núcleo trabalha em módulos; a simulação converte na entrada para mm, N e g, e de volta na saída.
- **Testes**: casos analíticos (balanço, biapoiada, treliça isostática, pórtico engastado), os casos do TFG (V1, V2) e os ensaios da equipe.
- **Planilha**: aba "Física" em `parametros.xlsx` → bloco `physics` no `catalog.json` → Configurações › Física.
- **Carregamento**: como as pranchas, a simulação carrega sob demanda (`lazy`), para não pesar a abertura.

### 10.6 Riscos e como tratar

| Risco | Tratamento |
|---|---|
| EI não é constante (espiras abrindo sob momento grande) | começar com o EI linear do TFG; o T1 e o T3 com 3 cargas dizem quanto amolece; se precisar, EI em duas faixas |
| Ligações magnéticas são a maior incerteza (o pórtico do TFG flete 6× mais do que o EI explica; em 2008, a RC90 é a peça que mais desvia a deformada) | trecho rígido + molas de rotação e de escorregamento nas ligações, calibrados pelo T4, T8 e T12; até lá, mostrar "≈" e a faixa |
| Conflitos de geometria (mola de Ø 4 ou 6 mm; comprimento flexível de 75 ou 87 mm) | T1 resolve; os dois valores ficam na planilha com status |
| Expectativa de precisão | o próprio kit varia ≈ 10 % (CV do TFG); o programa mostra valores arredondados e "≈" |
| Mudança de comportamento na montagem (1.x) | nenhuma: a simulação só lê o modelo; não muda as regras de encaixe |

### 10.7 Modelo estrutural: barras + condições (proposta de 13/12/2026)

Pergunta da equipe: o programa deveria ver a estrutura como um **sistema de barras**, com as outras peças como **condições aplicadas às barras**, com matrizes que leiam as relações entre elas? Isso deixaria as ferramentas mais coerentes e a 3.x compatível com a análise matricial e o MEF.

**O que já existe.** O `.mola` já é um grafo de barras: esferas são nós, molas são barras, e RC, CC, CC90 e placas são guardadas como ligações presas a um nó e a direções de barra (não como malhas). O `mechanism.ts` já monta, a partir dele, uma matriz de vínculos (a matriz de compatibilidade da análise matricial) e tira os graus de liberdade do núcleo dela. Ou seja, metade do caminho está feito.

**O que falta, e a proposta.** Um **modelo estrutural derivado** do grafo, montado num lugar só (`src/core/struct/`), que todo o resto lê:

| Camada | O que guarda | Quem usa |
|---|---|---|
| **Topologia** (`topology.ts`) | incidência nó × barra, barras em cada nó e os pares (ângulos), ciclos planos de barras (vãos), cantos livres; em cache pela identidade do modelo | sugestões de encaixe (os pontos verdes de placas e RC da 2.0.0-beta.8 viram consultas dela), regras, pranchas |
| **Elementos e condições** | barra = elemento com duas **pontas** (cada ponta com as rotações próprias); esfera = nó só de translação (rótula); RC = mola de rotação entre as duas pontas, no plano dela; CC = continuidade da rotação; RC na base = mola de rotação para a chapa; placa = diafragma (corpo rígido) e, depois, casca; diagonal e cabo = barra só de tração | mecanismo (graus de liberdade), 3.0 (estaticidade), 3.1 em diante (rigidez) |
| **Matrizes** | numeração dos graus de liberdade; matriz de equilíbrio/compatibilidade **B** (posto → hipostática, isostática, hiperestática); depois **K** = Σ kₑ (pórtico espacial), **M** e **K_G** | 3.0 a 3.4 (§10.3) |

**Recomendação: fazer aos poucos, sem trocar o modelo de uma vez.**
1. **Agora (2.x):** criar a camada de topologia e mudar para ela as consultas que já existem (vãos e cantos, pares de molas, `barPair`). É barato, deixa as sugestões mais rápidas e coerentes, e não mexe no `.mola` nem nas regras.
2. **3.0:** montar os elementos e as condições e a matriz **B**. O `mechanism.ts` passa a ser montado a partir dela (as mesmas contas de hoje, num formato de análise matricial). Daí sai a estaticidade.
3. **3.1:** montar **K** a partir dos mesmos elementos (o EI medido, as molas de rotação das ligações) e resolver a estática linear.

Trocar o grafo inteiro por matrizes agora seria arriscado: a interação e as regras dependem dele, e as matrizes só rendem quando há conta de esforço (3.x). Com o modelo derivado, o grafo continua sendo o que se salva e se edita, e as matrizes saem dele sempre iguais.

### 10.8 Ambiente de ensaios (2.0.0-beta.27, equipe 20/12/2026; regras M4–M9)

**O que é.** O Simolar é uma tela própria, como as pranchas:

- **Vistas:** isométrica no centro; planta e lateral travadas ao lado.
- **Barra de ensaios:** peso próprio (ligado ou desligado), estaticidade, força numa esfera ("dedo virtual"), força na barra, carga distribuída em mola ou placa (sobrecarga, até a 3.2.2), vento, mesa da competição (§10.0) e mesa vibratória.
- **Resultados:** embaixo das vistas.

A interface ficou pronta antes do cálculo, de propósito. Cada ensaio já monta **exatamente o que o cálculo vai receber**: as massas nos nós e o vetor de forças de cada caso, no núcleo puro `src/core/sim/`. Onde o número ainda não existe, a tela diz "chega com o cálculo da estrutura". Ela não desenha deformação inventada.

**Convenções (valem para a 3.x inteira).**

| Grandeza | Convenção | Onde |
|---|---|---|
| Posição e deslocamento | mm, no mundo da cena (origem no canto da chapa, topo da chapa em y = 0, y para cima). O núcleo do modelo continua em módulos; `worldOf` converte | `core/sim/setup.ts` |
| Força | N nas contas; **gramas-força** na tela (`gfToN`, g = 9,80665 m/s²) | idem |
| Direções | eixos da tela: X = x, Y = z, Z = y (altura) | `dirVector` |
| Lados | A (+z, frente), B (−x), C (−z), D (+x): os mesmos das vistas das pranchas | `SIDE_OUT` |
| Massa | concentrada nos nós; o total é sempre o `structureMass` da capa | `lumpedMasses` |

**O que cada ensaio já calcula, e com que teoria.**

1. **Peso próprio** (`lumpedMasses`, `selfWeightForces`): matriz de massa concentrada. Cada nó recebe:
   - a esfera e a ligação dele;
   - metade de cada barra que chega nele;
   - a sua parte da placa (área igual pelos cantos).

   O que fica nas GC vai direto para a chapa. É a matriz de massa da 3.4. A matriz consistente (barra distribuída) só muda os modos altos; para os primeiros modos de uma torre de esferas pesadas (13,9 g contra 4,7 g da B6), a concentrada basta e é a mais estável numericamente.
2. **Forças do usuário** (`loadForces`):
   - força numa esfera: vai direto no nó;
   - força num ponto da barra: no vetor dos nós, vai às pontas pela alavanca (estaticamente equivalente). Na 3.1, a barra é um elemento de viga e a carga entra pelas **forças de engastamento perfeito**; o momento local e a flecha no meio da mola aparecem aí;
   - **revisão do cálculo (3.2.4; M10, M12, M14, M15)**: viga-coluna exata (`fem/column.ts`), carga crítica de cada mola no plano mais fraco (`fem/member.ts`), diagonais só à tração pelo pior lado (`fem/ties.ts`: a energia uᵀK₁u − Σk·mín(0, b·u)² tem de ser positiva para todo u; método da potência generalizado no espaço das diagonais), equilíbrio de segunda ordem por voltas com o estado (`equilibrium` em `solve.ts`), P-Δ e pseudoforças para tirantes e molas flambadas na dinâmica. Casos da literatura e leis gerais: `casos-de-validacao.md` §5. Limites que ficam: a compressão na dinâmica é a das cargas fixas (não acompanha a vibração); com amortecimento zero, os tirantes que batem somam um pouco de energia com o passo de 2 ms (o amortecimento de 3 % tira muito mais do que isso); o escorregamento da ponta (translação) ainda não existe;
   - carga distribuída (3.2.3; M5): na mola, q(x) em linha reta de q0 a q1 ao longo do vão: cargas consistentes da viga no trecho que flete e a força com o momento nos braços rígidos, mais a flecha de engastamento (exata) no desenho. Na placa, um campo linear a partir de um lado; a placa é um corpo rígido preso pelos ímãs dos cantos (§10.2), então recebe a resultante e o momento dela. A área para g/cm² é a da peça (centros menos o desconto).
3. **Vento** (`windForces`): F = Cd·q·A, com q = ½·ρ·v².
   - **Arrasto em cada peça, sem sombra.** As peças de trás recebem o mesmo vento que as da frente. Isso está a favor da segurança: numa torre de molas finas, a solidez é baixa e a sombra é pequena. Placas atrás de placas ficam superestimadas (fator de sombra a calibrar se a equipe ensaiar com ventilador).
   - **Mola:** cilindro, com a componente do vento perpendicular ao eixo (princípio da independência: A = d·L·sen φ).
   - **Placa:** arrasto pela área projetada; a sustentação é desprezada.
   - **Vento uniforme:** é um ventilador, não um vento atmosférico, então não tem perfil de altura nem rajada. Rajada e vórtices (Strouhal) ficam para a 3.4, se a equipe pedir.
   - **Coeficientes:** Cd ≈ 1,2 para a mola (Re ≈ 10³), 0,5 para a esfera e 1,2 para a placa. São estimados, na aba Física.
4. **Mesa da competição** (`tableRun`, §10.0):
   - bola maciça rolando, v = √(2gh/(1+k)), com k = 2/5·(r/r_e)²;
   - choque em linha com restituição e, tratado como impulso, porque o contato dura muito menos que o período;
   - mesa com um grau só, massa e mola, em vibração livre amortecida.

   A rigidez da mesa vem do vídeo: k = (2π·3,5 Hz)²·2,5 kg. A frequência muda com a massa da estrutura que está em cima, e é isso que a tela mostra.
5. **Vibração** (`shakeStep`): movimento imposto à base (controle de deslocamento, como as mesas de laboratório), u = A·sen φ.
   - A fase é **integrada** (φ += 2πf·dt). Por isso a frequência pode mudar ao vivo sem salto de posição.
   - A amplitude segue a pedida com uma constante de 0,3 s.
   - Limites de mesa pequena: curso de 25 mm e 2 g.
   - Varredura linear.

**Como o cálculo entra (o contrato).** A tela anima **quadros** (`SimFrame`): tempo, deslocamento da mesa, posição da bola, `disp` (deslocamento de cada nó em relação à mesa) e `failures` (o que solta, onde e quando, com a frase da regra). Hoje a prévia preenche só a mesa e a bola, e a estrutura anda como um bloco. O cálculo vai rodar no Web Worker (como a estaticidade) e devolver os mesmos quadros.

- **3.1 (estática linear):**
  - K do pórtico espacial (§10.2), com as forças já montadas;
  - deformada, N e M nas peças, reações nas GC;
  - "Até romper": como o problema é linear, o fator de carga até o primeiro limite é **λ = min(limite / esforço por unidade de carga)** em cada ímã, RC90 e GC, mais a flambagem de cada barra comprimida;
  - **a primeira ruptura é exata no linear; as seguintes, não.** Depois que uma peça solta, a 3.2 refaz a conta sem ela (colapso passo a passo).
- **3.4 (dinâmica):**
  - equação com movimento da base em coordenadas relativas: M·ü + C·u̇ + K·u = −M·ι·ü_g(t). A carga é a massa vezes a aceleração da mesa, nunca o deslocamento da mesa aplicado direto;
  - **ensaio da mesa:** o grau da mesa entra **acoplado** (massa e mola da mesa mais a estrutura). A torre também puxa a mesa, e no vídeo isso se vê: a torre continua depois que a mesa para;
  - **integração:** Newmark com aceleração média (incondicionalmente estável, sem amortecimento numérico);
  - **passo:** dt ≤ T_min/20 dos modos que importam. Os modos acima de ~100 Hz são cortados por análise modal truncada, ou amortecidos por Rayleigh, para o passo não ficar minúsculo;
  - **amortecimento:** de Rayleigh, com `amortecimento_fracao` nos dois primeiros modos;
  - **ruptura:** cada ímã, cada RC90 e cada GC conferidos a cada passo; a primeira peça que passa do limite para o ensaio e é marcada na tela (M7).
- **Integridade:**
  - todo número físico vem da aba Física, com fonte e status, nunca escrito no código;
  - toda conta nova ganha um teste contra uma solução fechada: balanço, biapoiada, oscilador de um grau, choque com restituição;
  - os casos de `casos-de-validacao.md` são o critério de pronto;
  - a interface nunca mostra um número que a conta não deu.

**Ensaios que valem a pena depois** (opinião; **arquivado** pela equipe em 21/12/2026: fica aqui para quando pedirem, fora da fila):

| Ensaio | Por quê | Custo |
|---|---|---|
| **Mesa inclinada** (tilt table) | inclinar a base devagar até a torre escorregar ou tombar. É o ensaio quase estático mais usado em maquetes: a componente do peso no plano inclinado faz o papel de uma força lateral proporcional à massa, o "sismo estático equivalente". Dá para fazer de verdade com o kit e uma prancheta | baixo: só estática (3.1) com a gravidade girada |
| **Empurrão proporcional à massa** (pushover) | a mesma ideia, sem girar a mesa: força lateral em cada nó proporcional à massa dele, aumentando até romper. Mostra a ordem de colapso e onde falta contraventamento | baixo (3.1 + 3.2) |
| **Varredura de frequência com curva de resposta** | a vibração com varredura já existe. Falta desenhar a amplitude do topo contra a frequência: o pico é a ressonância da torre. É o gráfico mais didático de dinâmica | médio (3.4) |
| **Soltar o topo** (pull-back) | puxar o topo com o dedo virtual e soltar: vibração livre. Dá a frequência e o amortecimento da torre, e no kit real é o ensaio T7 da equipe. Liga o Simolar às medições | médio (3.4) |
| **Tirar uma peça** (robustez) | escolher uma mola, diagonal ou ímã e ver se a estrutura continua de pé (colapso progressivo). A estaticidade já faz metade: falta a conta com as cargas | baixo (3.0 + 3.1) |
| **Batida fora do centro / torção** | a bola bater fora do meio do lado (ou molas da mesa diferentes) gira a mesa e torce a torre. Precisa de um segundo grau na mesa | médio (3.4) |
| **Sismo registrado** | um acelerograma real (El Centro 1940, por exemplo) escalado no tempo pela semelhança do modelo (fator √ da escala). É o ensaio de mesa vibratória de laboratório | médio (3.4 + escala) |
| **Carga móvel** | um peso que anda sobre uma ponte ou passarela | baixo (3.1 repetida) |

**Pendente no ambiente** (fora do cálculo):

- as cargas e o ensaio no `.mola` (campo novo, ignorado pela oficial);
- casos de carga com nome e combinações, se a equipe quiser;
- folha "Simulação" nas pranchas (3.6).

**Feito na 2.0.0-beta.29 (deformação e rompimento, equipe 21/12).** O cálculo está em `src/core/fem/`:

- **`skyline.ts`:** matriz em perfil, Cholesky e numeração de Cuthill–McKee.
- **`beam.ts`:** viga espacial com trechos rígidos, cargas consistentes e flecha de engastamento para o desenho.
- **`build.ts`:** monta o modelo a partir da camada estrutural, com:
  - um grau de rotação por ponta de barra (a esfera é rótula);
  - molas de rotação das RC e CC;
  - nó mestre das placas, com o contato de cada canto;
  - grau da mesa;
  - regularização pequena;
  - massa concentrada.
- **`solve.ts`:** cargas, estática com os tirantes ligando e desligando (conjunto ativo), esforços, conferências de rompimento e pontos da deformada.
- **`dynamic.ts`:** Newmark de aceleração média, com:
  - Rayleigh;
  - pseudoforças dos tirantes;
  - batida da bola como pulso meia-senoide de `bola_contato_ms`;
  - base imposta na vibração;
  - 1ª frequência por iteração inversa.
- **`until.ts`:** até romper.
- **`engine.ts` + `fem.worker.ts`:** o pedido da tela, no Web Worker.

Os testes ficam em `tests/core/calculo.test.ts`. Eles conferem contra contas fechadas e contra o V1 do TFG, e há o e2e `simolar-ensaios`.

**Correções nas estimativas, feitas com o cálculo.** Estão registradas em `fisica-das-pecas.md` §8b:

- **RC90:** a rigidez sai **175 N·mm/rad**, calibrada no V1. A estimativa antiga de 90 tinha um erro de fator 2.
- **Diagonal:** folga **0**. Com 0,5 mm, a torre ficava solta.
- **Ímãs:** 2,0 N, que é 50 % do catálogo.
- **GC na chapa:** 6 N para levantar e 2 N para escorregar (contato plano).
- **Parâmetros novos:** contato do canto da placa, atrito e duração da batida.

**Limites desta versão:**

- geometria linear (sem P-Δ);
- flambagem só de cada mola: o pilar em balanço que oscila não entra; é a 3.3;
- o ensaio para no primeiro rompimento: o colapso passo a passo é a 3.2;
- os ímãs são estimados.

Na Estrutura 01, com a bola padrão (100 g a 25 cm), o pico de esforço vem da resposta da torre perto da ressonância (≈ 0,09 s). As diagonais e as GC são as primeiras a chegar no limite. É o resultado que a medição dos ímãs (T2) e o vídeo sem torre (T15) vão confirmar ou corrigir.

### 10.9 Exportar ensaio (pedido da equipe, 21/12/2026; ✅ feito na 3.1.1, regra M17)

**Como ficou (3.1.1, 23/12/2026).** `ui/SimExport.tsx` (janela e as duas cenas fora da tela), `simExportRun.ts` (o ensaio refeito, quadro a quadro, num motor próprio: `createFem` em `femClient.ts`), `simExportDraw.ts` (faixa do vídeo, gráfico e PDF) e `simExportVideo.ts` (WebCodecs + a biblioteca `mp4-muxer`; H.264 e, na falta dele, VP9). Diferenças da proposta abaixo: sem WebCodecs sai só o PDF (sem o WebM), e a faixa de baixo é fixa.

**O que a equipe quer.** Depois de um ensaio, aparece o botão **Exportar ensaio**. Vale para a força até o rompimento, o vento, a mesa e a vibração. O resultado é:

- **Um vídeo MP4** com as duas vistas travadas lado a lado (planta e lateral). Na faixa de baixo ficam as informações: o gráfico do deslocamento ou da frequência no tempo, os valores (bola, altura, impulso, frequência, aceleração, força) e o que rompeu, onde e quando.
- **Um PDF de uma página** com o resumo do que aconteceu.

**Como fazer** (proposta técnica):

1. **O ensaio roda de novo para exportar** (ideia da equipe), em vez de gravar a tela enquanto o usuário assiste.
   - O passo de tempo é fixo, ditado pelo vídeo: 1/fps, com a câmera lenta escolhida.
   - Cada quadro é desenhado fora da tela, sem pressa: não importa se o computador é lento, o vídeo sai liso e igual em qualquer máquina.
   - É a mesma conta do ensaio na tela (os quadros `SimFrame`, §10.8). Não existe uma segunda simulação "do vídeo" que possa dar diferente.
2. **Menu central de exportação**, que abre ao clicar em Exportar:
   - **Vídeo:** resolução (720p ou 1080p) e quadros por segundo (30 ou 60).
   - **Ensaio:** velocidade (tempo real ou câmera lenta), escala do movimento, quais vistas (planta, lateral e qual lado, a isométrica no lugar de uma delas) e duração (até o fim ou até o rompimento, mais alguns segundos).
   - **Faixa de baixo:** o que entra nela (gráfico, valores, nome da estrutura e da equipe, data).
   - **Arquivos:** o PDF junto ou não.

   O botão **Exportar** do menu começa.
3. **Barra de progresso** ("quadro 412 de 900"), com Cancelar. No fim, os dois arquivos são baixados (ou ficam no Recentes do app instalado).
4. **Por dentro:**
   - as duas vistas são desenhadas num canvas só, de 1920 × 1080, com a faixa de informações (desenhada como o gráfico dos resultados);
   - o vídeo é codificado pelo próprio navegador (WebCodecs, H.264) e montado num MP4 por uma biblioteca pequena empacotada com o programa, que funciona sem internet;
   - o PDF sai pelo jsPDF, que as pranchas já usam;
   - tudo carrega só ao exportar, como as pranchas.
   - Onde o navegador não tiver WebCodecs (Firefox antigo), o vídeo sai em WebM pelo MediaRecorder, com aviso.
5. **O PDF de uma página:**
   - cabeçalho (estrutura, equipe, data, versão);
   - as duas vistas no instante mais crítico (o maior deslocamento ou o rompimento);
   - o gráfico no tempo;
   - a tabela de valores;
   - o que rompeu e onde;
   - os parâmetros físicos usados, com o status (medido ou estimado), para quem ler saber o quanto confiar.

**Quando:** depois da 3.4 (ensaio da mesa com a estrutura deformando e os ímãs conferidos). Antes disso o vídeo mostraria só a mesa andando com um bloco. O menu e o vídeo podem ser feitos antes, com o rompimento entrando quando a conta existir, se a equipe quiser ver o formato cedo.

### 10.10 Modo 2D (3.2.0, equipe 23/12/2026)

Regras T1–T8. A decisão que protege o que já existe: o 2D é **uma marca no próprio modelo** (`flat` = o z do plano, em módulos; `src/core/flat.ts`). Sem a marca, nenhum caminho novo roda e o 3D fica igual; com ela, os caches (por identidade do modelo), o desfazer, o arquivo e os Web Workers já levam o modo junto. Quem consulta a marca: as validações (`rules.ts`), as candidatas (`snapping.ts`), o mover só o nó (`planeNode` em `nodeMove.ts`), o mecanismo (um vínculo de plano por esfera), a contagem de estaticidade (`matrices.ts`), o cálculo (os graus para fora do plano presos por uma rigidez enorme em `build.ts`), a câmera, o Simolar e as pranchas. Possíveis próximos passos: diagramas de esforços (N, V, M) sobre as barras, que no 2D ficam legíveis; passar uma estrutura de lado para o plano da frente com um clique; escolher outro plano de uma estrutura 3D para ver em 2D.

## 11. Linha 2.x — Kit X, o kit ajustável (ideias da equipe, 07/11/2026; decisões e esclarecimentos de 08/11/2026)

A 2.x continua a **arquitetônica**: o conceito junta flexibilidade, ajustabilidade e criação de peças específicas, para representar e simular estruturas que fogem das limitações das peças atuais do kit (equipe, 08/11). O **Kit X** é um kit variável: ao escolhê-lo no estoque, o usuário tem **peças sem limite** de quatro famílias ajustáveis e pode guardar as peças que criar num catálogo próprio. As peças do Kit X são **pretas**; as criadas e guardadas no catálogo, **cinza-escuro** (mais escuro que as peças de hoje). O preto identifica o Kit X em toda a interface.

**Kit X = Kit A** (equipe, 08/11): o "Kit A" previsto no estoque desde a 1.4.5 é este mesmo kit. Fica um nome só, **Kit X**.

**Para que serve** (equipe, 08/11): criar peças que **não existem no kit**, de dois jeitos:
- com o que a Mola já vende (as **Barras de Comprimento Regulável**);
- **fabricando**: o siMOLAdor dá as dimensões (e o modelo 3D) das peças que não existem à venda (placa, RC e tirante).

O plano da equipe é montar estruturas, ver quais peças criadas fazem sentido fabricar e montar com elas **um kit do grupo** (um `.kit` com as peças escolhidas).

### 11.0 Chave "Ajustável" (o modo avançado da 2.x)

- Uma **chave deslizante num canto de baixo** liga a **ajustabilidade**: as peças ajustáveis e o Kit X. É como a opção "avançado" de outros programas: quem não precisa, não vê.
- **Desligada**, o programa é exatamente a 1.x: sem Kit X no estoque, sem peças ajustáveis nem criadas na paleta.
- **Ligada**, o Kit X aparece no Estoque. Com o **Kit X escolhido no estoque** (ou no modo **sem limite**), a paleta mostra as **ajustáveis** dentro das categorias de sempre: **barra**, **tirante**, **placa** e **RC**. As peças criadas e guardadas aparecem logo abaixo da ajustável que as gerou.
- **O que define as linhas:** a **2.x** é a versão em que a chave existe e funciona; a **3.x** é a versão em que o botão **Simolar** funciona.

### 11.1 Peças

| Peça | Como se cria | O que a define |
|---|---|---|
| **Barra ajustável** | Como a mola de hoje, mas com o comprimento livre entre duas esferas | Comprimento em módulos (código Bx com 0.01 M). Fora das faixas comerciais (menor que B3 ou maior que B15) é permitida, com o aviso "fabricar" (X4). Existe à venda: **Barras de Comprimento Regulável** da Mola, em quatro modelos (embalagem, foto da equipe 17/11/2026): **A.B3-B4, A.B4-B6, A.B6-B9 e A.B9-B15**, cada um "se expande da barra B3 à barra B4" etc. Gira-se um lado para mudar o comprimento. O site dizia "AB B9-B12"; a embalagem corrige para B15. O "A." do código é de onde vinha o nome "Kit A". (8 barras, 2 de cada, R$ 139 em 07/11/2026; um comprador avisa que perto do máximo ela fica menos firme.) No programa: `adjustableModel` diz qual regulável faz uma barra criada (a mais curta que alcança), e as divisas ficam na planilha |
| **Placa ajustável** | Clicar num plano definido por **três ou mais esferas**, sem obstruções: o programa gera a placa poligonal com esses lados | Polígono **sempre plano**, sem limite de lados (X7) |
| **RC ajustável** | Clicar em **duas barras** (ou numa barra e numa GC): o programa gera uma ligação como a RC, mas com o **ângulo das duas peças** em vez de 90° | Ângulo em graus (0.1°). **Não existe física ajustável** (X6): a equipe vai imprimir as de ângulos notáveis |
| **Tirante ajustável** (08/11) | Como a diagonal de hoje, entre duas esferas a qualquer distância | Comprimento (só tração, como a diagonal). **Não existe à venda**: o programa dá as dimensões para fabricar (cabo e terminais, a partir da diagonal do kit) |

**Quem já existe à venda e quem se fabrica:** só a **barra** tem peça comercial (as reguláveis). **Placa, RC e tirante** são fabricados: para eles o siMOLAdor dá as **dimensões** (desenho técnico na folha de detalhamento) e o **modelo 3D** para imprimir ou mandar fazer.

### 11.2 Funções próprias (no resumo e no painel da peça)

1. **Exportar** a peça num formato de modelo 3D (para modelar em outro programa ou imprimir em 3D): STL e 3MF para impressão, OBJ ou glTF para modelagem. **Placas (2.0.0-beta.14):** a forma para imprimir já existe no núcleo (`core/plateShape.ts`, pelas fotos das placas do kit: frente lisa, aba atrás, cantos chanfrados, ímã na face do chanfro de cada canto, nervuras); **Feito na 2.0.0-beta.16 (regra P8):** placa criada escolhida na paleta → botão **Imprimir em 3D (STL)**, com os furos dos superímãs nos chanfros (diâmetro e altura nas Configurações) e a frente lisa na mesa; o sólido sai fechado (biblioteca Manifold, carregada só ao exportar). Falta: 3MF, OBJ/glTF, a RC criada e a verificação da peça impressa (§11.11).
2. **Salvar no catálogo**: a peça vira uma peça do catálogo e aparece entre as do Kit X, logo abaixo da peça que a gerou. **Feito na 2.0.0-beta.17 (regra A13):** ícone flutuante ao lado da paleta, com a peça criada escolhida; o catálogo fica no navegador.
   - Placa: **Px** (x = número de lados); outra com o mesmo número de lados vira **Pxn**.
   - RC: **RCa** (a = ângulo em graus, ex.: RC45.2).
   - Barra: **Bx** (x = comprimento em módulos, ex.: B2.34).
   - Tirante: **Tx** (comprimento em módulos entre centros, ex.: T5.83; X8).
3. **Pranchas e detalhamento** (resumo e pranchas):
   - placas e RCs: um desenho técnico de cada peça, com as dimensões principais;
   - barras ajustáveis: os comprimentos obtidos e, como há um kit comercial, **quantos kits comerciais** são precisos e **qual barra comercial** ajustar para cada comprimento (cada uma tem uma faixa).

### 11.3 Aba Peças e aparência

- As peças do Kit X e as criadas por ele aparecem **nas categorias de sempre** (barras, placas, ligações), não numa seção à parte.
- Para **excluir** uma peça criada e guardada: passar o mouse sobre ela no menu de peças mostra um **×** no lugar do número de disponíveis; antes de apagar, uma confirmação. **Feito na 2.0.0-beta.17**, com o bloqueio X5 (bolinhas pretas onde a peça está).

### 11.4 Arquivo `.kit`

- O catálogo criado pode ser **salvo num arquivo `.kit`**. Abrir um `.kit` traz as peças dele.
- Abrir vários `.kit` **acumula**. Na aba Estoque, cada um aparece como um kit criado a partir do Kit X:
  ```
  Kit 1   − 1 +
  Kit 2   − 1 +
  Kit 3   − 1 +
  Kit X
      nomedoarquivo.kit
      nomedooutrokit.kit
  ```
  (os `.kit` abaixo do Kit X, menores e recuados).
- Na barra de cima, antes dos botões do `.mola`, um grupo **`.kit`** com Abrir e Salvar.
- **Feito na 2.0.0-beta.17 (regra A13):** o grupo `.kit` (só com a chave Ajustável); Abrir junta ao catálogo (acumula; placa repetida não duplica e código tomado vira P5-2); Salvar grava o catálogo do navegador. **Mudou (equipe 20/12):** o Estoque fica limpo, sem listar os `.kit` abertos: as peças deles aparecem na paleta.

### 11.5 O que preparar ainda na 1.x (recomendação de 07/11/2026)

O Kit X mexe em três coisas que hoje são fixas no programa: a **geometria** (tudo em módulos inteiros e planos ortogonais, com inclinadas em passos), o **catálogo** (vem só da `parametros.xlsx`) e a **placa** (sempre 4 cantos). Preparar isso antes evita que a 2.0 tenha de refazer a base.

| Preparação | Por quê | Onde |
|---|---|---|
| **Fase 4 (geometria livre) antes da 2.0**: esferas em qualquer posição, molas fora dos planos ortogonais, planos inclinados quaisquer | A barra ajustável e a RC de qualquer ângulo produzem posições fora da grade; sem isso, encaixe, rigidez e pranchas não acompanham | `snapping.ts`, `rules.ts`, `mechanism.ts`, `views.ts` |
| ✅ 1.10.2 · **Catálogo em camadas**: peças da planilha + peças do usuário (registro em tempo de execução), código de peça livre | Base do "salvar no catálogo" e do `.kit` | `catalog.ts` (o `catalog` do programa é uma cópia; `baseCatalog` fica intocado), `userPieces.ts` (nomes X2/X3, "fabricar" X4, bloqueio X5, paleta abaixo da peça-mãe) |
| ✅ 1.10.2 · **O `.mola` leva a definição das peças próprias que usa** | Um `.mola` enviado sem o `.kit` precisa abrir igual em outro computador | `serialization.ts` (campo `pieces`, regra A9); o formato do `.kit` (`toKitFile`/`fromKitFile`) está pronto, falta a tela |
| ✅ 1.10.2 (parte) · **Placa com N cantos** no modelo, no desenho e nas pranchas | A placa ajustável é um polígono | Modelo, rigidez, cena 3D, pranchas e colisões aceitam N cantos (retângulos seguem pelo caminho antigo; o resto por `geom.ts`). Falta: encaixe e criação da placa na tela, e colisão de placa **côncava** (hoje as contas de polígono supõem convexa; X7 em aberto) |
| ✅ 1.10.2 · **Estoque sem limite por kit** e cor por peça | O Kit X é infinito ao lado de kits contados | `inventory.ts` (`kitAmount`, `minKits`), `PieceDef.color` na mola e na placa. Falta: a RC de qualquer ângulo no desenho 3D (`RigidConnector` só faz 90°) e a aba Estoque com os `.kit` abertos |
| **Exportar a estrutura em 3D** (STL/glTF) já na 1.x | Útil hoje (impressão, apresentações) e é a mesma função da peça do Kit X | `render/`, via three.js |
| **Folha de detalhamento de peças** nas pranchas | Serve já para a CC/CC90 e o Kit 3, e é onde entram os desenhos das peças do Kit X | `drawings/` |
| **Medir as Barras de Comprimento Regulável** (mín./máx. em mm de cada uma, folga, rigidez perto do máximo) | ✅ faixas pela embalagem (17/11, 1.10.9): B3–B4, B4–B6, B6–B9, B9–B15. Falta medir em mm a folga nas pontas e a rigidez perto do máximo (3.x) | protocolo da §9, `kit-mola-pecas.md` |
| ✅ 1.10.3 · **Kit A vira Kit X** no Estoque (uma linha só) e o tirante entre os tipos de peça criada | Esclarecimento de 08/11: são o mesmo kit; o tirante é a 4ª ajustável | `Toolbar.tsx`; `userPieces.ts` (`cable`, guardado como a diagonal de um vão L × 0, `tieCode` → T5.83) |
| ✅ 1.10.3 (desativada) · **A chave "Ajustável"** (§11.0) | O modo avançado da 2.x; na 1.x aparece desativada, como o Simolar "em breve" (X10) | `AdjustSwitch.tsx`: canto de baixo à direita, acompanha o resumo aberto e sobe para a margem da dica quando falta lugar. Na 2.0: ligar de verdade (preferência em `prefs.ts`), filtrar `Palette.tsx` e o Estoque |

### 11.6 Decisões da equipe (08/11/2026)

| # | Pergunta | Decisão |
|---|---|---|
| X1 | Nome da linha 2.x | Continua **arquitetônica**. O nome passa a significar o conjunto: flexibilidade, ajustabilidade e criação de peças específicas para estruturas que fogem das limitações do kit atual. O Kit X é o instrumento dessa linha. |
| X2 | Códigos das peças criadas | **Ponto** como separador decimal: B2.34, RC45.2. Precisão: **0.01 M** no comprimento e **0.1°** no ângulo. |
| X3 | Placas com o mesmo número de lados | **P4-2**, P4-3… (a primeira é P4). **Retângulos** (equipe 20/12/2026): **P(lado)x(lado)**, como as do kit (P5x5, P4.5x7.25). |
| X4 | Barra fora das faixas comerciais (menor que B3 ou maior que B15, pela embalagem de 17/11) | **Permitida**, mas com indicação clara de que **não sai das Barras de Comprimento Regulável** atuais: precisa ser **fabricada**. Vale no painel da peça, no resumo, na lista de peças e nas pranchas. |
| X5 | Excluir peça guardada que ainda está na montagem | **Bloqueia**. O aviso diz que ela ainda está na montagem e o modelo mostra **uma bolinha preta em cada lugar** onde ela está. |
| X6 | A RC ajustável existe? | **Não existe ajustável.** O plano da equipe: imprimir em 3D RCs de **ângulos notáveis** descobertos no siMOLAdor e, em paralelo, projetar uma RC ajustável. As medidas de partida (furo, ímã, espessura) saem da RC90. |
| X7 | Limites da placa ajustável | **Sempre plana** (todos os cantos no mesmo plano); **sem limite de lados**. |

| X8 | Tirante ajustável (08/11) | É a 4ª família ajustável, ao lado de barra, placa e RC. Não existe à venda: o programa dá as dimensões para fabricar. Código **Tx** (comprimento em módulos entre centros, ex.: T5.83). |
| X9 | Kit A e Kit X (08/11) | São **o mesmo kit**. Fica só o nome Kit X. |
| X10 | Chave "Ajustável" (08/11) | Chave deslizante num canto de baixo liga a ajustabilidade (ajustáveis + Kit X), como um modo avançado. A 2.x é a versão em que ela funciona; a 3.x, a versão em que o Simolar funciona. **Na 1.x ela já aparece, desativada ("em breve")**, como o Simolar (1.10.3). |
| X11 | Chave e arquivos (08/11) | Abrir um `.mola` que usa peças criadas **liga a chave sozinho**, com aviso no rodapé. A chave fica lembrada no navegador (preferência pessoal), não no arquivo. Desligar a chave não tira da montagem as peças criadas; só impede de criar novas. |

**Ainda em aberto:**
- **Placa côncava ou com furo:** a resposta foi "sempre plana, sem limite de lados". Proposta para a implementação: aceitar côncava desde que os lados não se cruzem; furo fica para depois. Confirmar com a equipe.
- **A RC ajustável do projeto paralelo:** quando existir, entra como peça física (com faixa de ângulos, como a barra comercial).

### 11.7 Ligações Super Leves — LC (equipe, 17/11/2026)

Outro produto da Mola vendido à parte (embalagem, foto da equipe): **esferas de ligação super leves, código LC**, do **mesmo tamanho** da esfera padrão (C, 15 mm), com **≈ 4,7 g** (a padrão tem 13,9 g: 65% mais leve). **12 unidades por pacote.** Servem para simular construções reais sem o peso grande da esfera: estruturas mais altas, vãos e balanços maiores.

| | Como fica no programa (2.x) |
|---|---|
| **Onde** | Entra junto do Kit X, na chave **Ajustável** (§11.0): é uma **opção de ligação** a mais, como as barras reguláveis. ✅ 2.0.0-beta.1 |
| **Como usa** | Um botão **"Ligação super leve"** no Estoque (ou na paleta, ao lado da C). Com o botão ligado, **clicar numa esfera que já está no modelo a troca por LC**; clicar de novo numa LC a volta para C. Esc sai do modo. Dá para trocar várias seguidas e também por seleção (retângulo → "Trocar por LC"). |
| **No desenho** | Mesma geometria da C (mesmo tamanho: nada de encaixe muda; regras, vistas e pranchas iguais). Cor diferente na cena (a definir, ex.: branca/translúcida) e o código **LC** na lista de peças. |
| **Estoque** | ~~Sem limite~~ **Desde 2.0.0-beta.17 (S6): linha Super leves − n + no Estoque, em pacotes de 12, como os kits.** Antes: sem limite, nunca bloqueava por falta. As LC **saem da conta de esferas C** dos Kits 1 e 2 (uma esfera trocada não gasta C). |
| **Kits mínimos** | O "mínimo de kits" passa a dizer também **quantos pacotes de LC** comprar: **arredondar para cima (número de LC ÷ 12)**. Ex.: 15 LC → 2 pacotes. Na lista de peças e na capa: "LC · 15 (2 pacotes de 12)". |
| **Massa** | 4,7 g cada no resumo ("Massa ≈ … g"), pela embalagem; **pesar** na equipe para confirmar. Na 3.x é o que muda o peso próprio e a dinâmica. |
| **Arquivo `.mola`** | O nó guarda o tipo de esfera (C ou LC); um arquivo antigo abre com todas C. Abrir um `.mola` com LC liga a chave sozinho (X11). |

**Respostas da equipe (17/11):** o ímã da LC segura as molas com a **mesma força** da C, e ela vai **na GC e com todas as ligações**, como a C. Muda só o peso e a cor (mais escura: **preta**, como as outras peças variáveis da 2.x).

**Feito na 2.0.0-beta.2 (17/11):** troca de várias esferas por seleção (área ou Ctrl+clique → LC); o Estoque mostra os "Kits extras" (reguláveis e LC) e não o Kit X; LC, BX e TX também no menu reduzido.

**Feito na 2.0.0-beta.1 (17/11):** chave Ajustável funcionando; LC na paleta (abaixo da C) e no Estoque ("Trocar esferas"); clique troca C ↔ LC (também pelo painel da esfera); preta; sem limite; mínimo de kits em pacotes (`packs` no kit, `lightBalls.ts`); massa; `.mola` com `ball: "LC"` no nó (a 1.x abre como C); regra N6.

### 11.8 Andamento na BETA (17/11/2026)

| Peça ajustável | Situação |
|---|---|
| Ligação super leve (LC) | ✅ 2.0.0-beta.1; troca por área na beta.2 |
| Barra ajustável (BX) | ✅ 2.0.0-beta.2: dois cliques entre esferas; código B5.12; regulável ou fabricar; pacotes de reguláveis no Estoque (regra B6) |
| Tirante ajustável (TX) | ✅ 2.0.0-beta.2: dois cliques; código T7.81; fabricar |
| Placa de N lados (P5, P5-2…) | ✅ 2.0.0-beta.7 (regra P6): botão PX, clicar as esferas do contorno e fechar na primeira; plana e convexa (côncava depois) |
| RC de qualquer ângulo (RC45.2…) | ✅ 2.0.0-beta.7 (regra L11): botão RCX, duas molas da mesma esfera; a 90° vira a RC90 do kit. ✅ 2.0.0-beta.8: também na base (GC e mola, em pé ou inclinada) |
| Pontos verdes do Kit X | ✅ 2.0.0-beta.8: com PX ou RCX na mão, os vãos fechados de molas e os cantos livres aparecem; um clique põe a peça (o retângulo do kit vira a P6x6/P6x12 do kit) |
| Edição por pares e polígono regular de GCs | ✅ 2.0.0-beta.3 (regra E16): ângulo entre duas molas, distância e ângulo entre duas GCs, completar polígono regular |
| Tab na ligação de duas esferas | ✅ 2.0.0-beta.4 (regra E17): só a segunda → as duas por igual → só a primeira |
| Pranchas da 2.x | ✅ 2.0.0-beta.5 (F2, F21): título = nome da estrutura, peças variáveis escuras, massa estimada e kits mínimos na capa (abaixo da lista de peças desde a beta.6) |
| Kit X no Estoque | ❌ não aparece (equipe 17/11). Desde 2.0.0-beta.17 (equipe 20/12): Estoque limpo, com **Reguláveis − n +** e **Super leves − n +** iguais aos kits, contando os pacotes (S6); sem "Trocar esferas" e sem os `.kit` |
| Placa criada para imprimir em 3D | ✅ 2.0.0-beta.16 (regra P8): STL com furos dos ímãs nos chanfros; superímã nas Configurações. Falta a verificação com a peça impressa (§11.11) |
| `.kit`, salvar no catálogo, × apagar, bolinhas pretas | ✅ 2.0.0-beta.17 (regra A13): ícones flutuantes ao lado da paleta (imprimir em 3D e guardar), × ao passar o mouse, X5 com bolinhas pretas, grupo `.kit` na barra de cima |
| Peças criadas ficam na paleta; ângulo pela rigidez | ✅ 2.0.0-beta.18 (A13, E20): toda peça criada fica na paleta (e no `.kit`) até a lixeira flutuante; ângulo entre duas molas ou GC + mola pelo modelo cinemático; bolinhas dos kits só com limite; grupo Outros |
| RC criada para imprimir; ímã que não cabe; placa em esferas soltas | ✅ 2.0.0-beta.19 (P8, P6): STL da RC (lisa, espessura da RC90, furo no chanfro); placa e RC sem lugar para o ímã não saem (o rodapé diz a medida); placa criada acha qualquer conjunto de esferas com o mesmo formato (busca por pares na grade espacial, conferência só com as peças perto) |
| Próximos | desenho técnico das peças criadas (folha de detalhamento); ideias do §11.9 |
| Placa côncava | não entra por enquanto (equipe 13/12) |
| Peças criadas encontram onde encaixar | ✅ 2.0.0-beta.9: P5 nos vãos com o mesmo formato; RC72.5 nos cantos com o mesmo ângulo. ✅ 2.0.0-beta.10: com bolinhas verdes como as da PX/RCX (a RC no canto) |
| Cor das peças criadas | ✅ 2.0.0-beta.10 (regra S5): pretas de saída; mini-paleta R, G, B com cores recentes ao escolher a peça na paleta; vai no `.mola`; pranchas em cinza. ✅ 2.0.0-beta.11: roda de cores, conta-gotas e cor pelo painel da peça selecionada. ✅ 2.0.0-beta.12: a cor fica só no painel lateral (saiu da paleta) |

### 11.9 Formas e geodésicas: o que mais dá para fazer (17/11/2026)

A equipe quer montar geodésicas e formas (ex.: 10 bases em polígono regular) sabendo os ângulos. Feito na 2.0.0-beta.3: ângulo entre duas molas, distância e ângulo entre duas GCs e completar o polígono regular. Ideias para as próximas BETAs, da mais simples para a mais completa:

1. **Coordenadas polares** no painel da GC e da esfera: raio e ângulo a partir de um centro escolhido (uma GC, uma esfera ou um ponto da chapa).
2. **Girar a seleção por um ângulo exato** em volta de um ponto (vertical ou do eixo de uma mola).
3. **Repetir em círculo** (padrão polar): selecionar um pedaço (um pórtico, uma "fatia" de cúpula) e repetir N vezes em volta de um eixo vertical; já existe o repetir em linha (`repeatClip`). É o jeito mais rápido de fazer coberturas radiais e cúpulas por fatias.
4. **Ângulos de 360°/N no modo Livre**: escolher N e as barras livres param nesses ângulos (além dos 15°).
5. **Medir sem mudar**: distância e ângulo entre quaisquer dois pontos ou três esferas, com um botão de copiar.
6. **Gerador de geodésica**: escolher a base (icosaedro), a frequência (1V, 2V, 3V) e o raio; o programa põe as esferas e as barras ajustáveis, e dá a lista de comprimentos (quantas de cada, de qual regulável sai ou fabricar). Depende da RC de qualquer ângulo só se a cúpula precisar de rigidez nas ligações.

**Cúpulas e geodésicas: a refazer (equipe, 24/12/2026).** Os pontos roxos saíram na 3.2.2: apareciam em qualquer torre e não olhavam se as barras do usuário fecham a cúpula. A equipe vai estruturar outra forma de montar. O que já se sabe, para essa conversa:

- **Partir da forma, não da barra:** a cúpula diz os comprimentos que pede, e o programa compara com as barras que existem. É a ideia do item 6 (proposta, ainda sem decisão).
- **Só a mais simples sai com o kit:** a 1V (icosaedro) tem todas as barras iguais e dá para fazer com B4 ou B6. A 2V precisa de dois comprimentos na razão 0,884 (0,546·R e 0,618·R), que B4, B6 e B12 não têm: só com ajustáveis.
- **A meia esfera não vale sempre:** na 1V sobre cinco GC, o anel não é o equador; o centro da esfera fica acima da chapa.
- As contas de esfera de referência continuam em `core/struct/spheres.ts`, com testes, fora do caminho da montagem.

### 11.10 Revisão do código (13/12/2026)

- **Estabilidade fora do resumo** (E2e): a conta (`structureMobility`) custava até 2 s por edição em estruturas grandes. Volta no Simolar (3.x), calculada só quando pedida (e, se preciso, num Web Worker, §10.5).
- **Cópia própria da BETA** (A12): as LC e as RC ajustáveis voltam depois de uma edição na oficial.
- **Dependências**: jsPDF 4.2.1, svg2pdf 2.9.0, drei 9.122 e cross-spawn 7.1.2 (sem avisos de segurança no que vai para o navegador). Ficam para uma migração própria, depois da 2.0 oficial: React 19, three 0.187, Vite 8 e Vitest 5 (os avisos que restam são só de ferramentas de desenvolvimento).
- **Testes de interface** em `tests/e2e/` (`npm run e2e`), rodando na publicação antes de montar o site.
- **Arquivos grandes divididos**: pranchas em `drawings/base.ts`, `titleBlock.ts`, `cover.ts` e `sheets.ts`; estado em `ui/storeTypes.ts`, `storeSaved.ts` e `store.ts`.

### 11.11 Verificação das placas impressas (15/12/2026)

O STL da 2.0.0-beta.16 sai das medidas das placas do kit estimadas por fotos (`placa_*` na planilha) e de um superímã de 3 × 2 mm ainda a confirmar. Antes de imprimir em série, a equipe confere uma peça de prova, e o que der errado volta para a planilha (nunca direto no código). Ordem sugerida:

1. **Ímã que a equipe vai usar**: medir diâmetro e altura com paquímetro (3 ímãs, anotar a média) e pôr nas Configurações e na planilha (`ima_impressao_diametro_mm`, `ima_impressao_altura_mm`).
2. **Peça de prova**: imprimir a P4 de 6 × 6 M (o mesmo vão da P6x6 do kit), frente lisa na mesa, sem suporte. Anotar impressora, material, bico, altura de camada e preenchimento na planilha de ensaios (`ensaios-template.csv`).
3. **Encaixe do ímã**: o ímã entra sem forçar e não cai sozinho? Se entra frouxo ou não entra, medir o furo impresso e registrar a **folga** necessária (vira um parâmetro novo, `ima_impressao_folga_mm`, somado ao diâmetro). Ver se a parede atrás do furo não rachou nem abriu.
4. **Polaridade**: todos os ímãs com o mesmo polo para fora, como na placa do kit (marcar com caneta antes de colar). Cola: cianoacrilato ou epóxi; anotar qual.
5. **Na estrutura**: a placa impressa entre quatro esferas de um quadrado de B6, ao lado de uma P6x6 do kit: fecha o vão sem folga nem aperto? Os quatro cantos pegam nas esferas ao mesmo tempo? Repetir com uma placa de 3 e de 5 lados criada no siMOLAdor.
6. **Planicidade e medidas**: a placa empenou ao sair da mesa? Medir espessura, aba e lado com paquímetro e comparar com o rodapé do siMOLAdor e com a P6x6 do kit.
7. **Rigidez e força do ímã**: comparar com a placa do kit no ensaio do §9 / `fisica-das-pecas.md` §7 (placa travando o quadrado; força para soltar um canto). Anotar se a impressa trava igual.
8. **Massa**: pesar e comparar com a P6x6 (para a massa da estrutura na capa).

Resultado esperado: a P4 impressa substitui a P6x6 do kit sem diferença perceptível. Se não, ajustar na planilha a folga, o chanfro (`placa_chanfro_mm`), a espessura ou a aba, gerar o STL de novo e repetir. Depois de conferido, o mesmo roteiro vale para a RC criada (quando ela também tiver o STL).

## 12. Biblioteca online (plano de 14/11/2026)

Hoje a **Biblioteca** (ao lado da engrenagem) só abre os exemplos que vêm com o programa. A ideia é que as equipes publiquem as estruturas delas e que qualquer um abra, estude e parta delas.

**Princípio: a Biblioteca é só mais uma fonte de arquivos `.mola`.** O núcleo não muda. Um modelo da Biblioteca entra pelo mesmo caminho dos exemplos e dos arquivos do computador (`openText`/`openExample` em `files.ts`), com a cópia automática, o aviso de arquivo de versão mais nova (A-regras) e as peças criadas que o arquivo carrega (A9). Por isso ela funciona igual no site, no app instalado pelo navegador (PWA) e no app de computador (Tauri, 1.11).

### 12.1 Em duas etapas

| Etapa | O que faz | Onde fica | Contas | Quando |
|---|---|---|---|---|
| **A. Biblioteca da equipe** (curada) | Modelos escolhidos pela Poli Mola (manual, Desafios anteriores, estruturas boas das equipes), com miniatura, ficha (autor, equipe, ano, kits, peças, massa) e busca. **Enviar** monta um pacote (`.mola` + miniatura + ficha) que a pessoa manda à equipe por um formulário; a equipe revisa e publica | arquivos estáticos no próprio site (pasta `biblioteca/` com `indice.json`), no mesmo GitHub Pages | nenhuma | 1.12, depois do app (1.11) |
| **B. Biblioteca aberta** | Cada um publica direto, edita e apaga o que é seu; curtir, comentar, "partir deste modelo" (cópia com crédito), denúncia | serviço com banco, arquivos e login. Recomendação: **Supabase** (gratuito no começo; Postgres, armazenamento e login por e-mail ou Google) | e-mail com código (sem senha) ou Google | depois da A, se houver uso |

A etapa A já entrega quase todo o valor (modelos bons, abertos com um clique) sem servidor, sem custo e sem dados pessoais. A B só vale a pena quando houver gente publicando.

### 12.2 Como fica compatível com o app

- **Sem internet**: o índice e as miniaturas ficam guardados pelo service worker (como o resto do site); o que a pessoa abriu fica em "Baixados" (IndexedDB, como as cópias automáticas) e abre sem internet. Sem conexão, a Biblioteca mostra só o que já foi baixado. Um envio feito sem internet espera numa fila e sai quando a conexão voltar.
- **No app de computador (Tauri)**: a Biblioteca é uma página da mesma interface, então não muda nada. Só três cuidados:
  - **Endereço da Biblioteca fixo e completo**: o app não roda em `polibuilding.github.io`;
  - **Permissão de acesso (CORS)** no serviço da etapa B, para a origem do app;
  - **Login sem janela de redirecionamento**: código por e-mail funciona igual no site e no app. O login pelo Google precisaria de um endereço `simolador://` registrado no sistema.
- **Versões**: o `.mola` já grava a versão do programa (`app`). O índice guarda a versão mínima de cada modelo, e a Biblioteca avisa "precisa da versão X; atualize" em vez de abrir errado. Modelos com peças do Kit X (2.x) ficam marcados.
- **Arquivo grande**: o `.mola` é texto pequeno (dezenas de kB). Com a miniatura em WebP, o índice inteiro de centenas de modelos cabe em poucos MB.
- **Abrir pelo link**: `…/simolador/?modelo=<id>` abre o modelo no site; no app, o mesmo link pode abrir o app (associação de endereço do Tauri) ou o site.

### 12.3 Decisões da equipe (pendentes)

1. **Quem cuida**: quem revisa os envios (etapa A) e modera (etapa B).
2. **Licença dos modelos publicados**: sugestão CC BY 4.0 (qualquer um usa, citando o autor).
3. **Público**: aberto a todos ou só a equipes do Desafio e alunos da Poli.
4. **Dados pessoais** (etapa B): só nome, equipe e e-mail; termos de uso e LGPD (apagar a conta apaga os dados).
5. **Marca Mola**: entra na mesma autorização pedida para o app (§7c).

## 13. Kit 4 — arcos e cascas (registro de 14/11/2026)

Kit 4 (amarelo, 2024, Kickstarter): **144 peças + chave Allen**, para **arcos e cascas**. Segundo o site oficial (molamodel.com), os modelos são: arco e reações de apoio, vários arcos, condições de contorno, cascas cilíndricas (com e sem viga de borda), casca em balanço e cúpula. A caixa tem 320 × 230 × 45 mm e pesa 2,3 kg.

| Peça (site) | Qtd. | No programa | Observação |
|---|---|---|---|
| Connection (esfera, C) | 12 | já existe | |
| Rigid Connection (RC90) | 24 | já existe | |
| Continuous Connection (CC) | 6 | já existe | sem CC90 no Kit 4 |
| Ground Connection (GC) | 8 | já existe | |
| Ground (chapa G) | 1 | já existe | |
| Bar B6 / B12 | 18 / 3 | já existem | |
| **Bar B3** | 18 | **nova** | mola de 3M (peça ≈ 30 mm, pela tabela de 2008); permite malha de 3M |
| **Diagonal D3x3 / D3x6** | 6 / 9 | **novas** | diagonais da malha de 3M |
| **Arch A6x6** | 6 | **nova** | mola curva: arco que vence 6M na horizontal e 6M na vertical (¼ de circunferência?). Dois formam um arco de meia circunferência |
| **Surface Connection** (ligação de superfície) | 10 | nova | prende os papéis às esferas pelo ímã; regulável com a chave |
| **Paper Sheets** (papéis) | 14 | nova | folhas pré-marcadas para dobrar (plissar) as cascas como origami |
| **Allen Key** (chave Allen) | 1 | — | ferramenta para ajustar a ligação de superfície |

**O que entra e quando:**

1. **Kit 4 no Estoque, com as peças retas** (B3, D3x3, D3x6): seguem as regras atuais das molas e diagonais, só com medidas novas. Pode entrar ainda na 1.x, assim que houver as medidas.
2. **Arco A6x6**: um membro curvo. No grafo, continua uma ligação entre duas esferas com distância fixa, mas ganha a forma do arco (desenho na cena e nas pranchas) e um lado (para que lado ele se curva). Os casos de validação O-P22 a O-P25 (arcos bi-engastado, com rótula e tri-articulado) já estão previstos para a 2.x.
3. **Papéis, ligação de superfície e chave**: **fora do programa por enquanto** (decisão da equipe, 14/11). Fica a ideia: a casca dobrada é uma superfície de vários painéis planos ligados por dobras (dá para partir da placa de N cantos da 1.10.2, com uma dobra como rótula entre painéis), e a ligação de superfície é uma ligação ajustável, como as RC do Kit X. Padrões a estudar: plissado cilíndrico, Miura-ori, Yoshimura.

**Para avançar, a equipe precisa mandar** (se tiver o Kit 4):
- **manual do Kit 4** (PDF ou fotos das páginas);
- **medidas**: B3, D3x3, D3x6 e o arco A6x6 (raio, ângulo, comprimento e as pontas);
- **massas**, como as dos Kits 1 e 2;
- **fotos**: a ligação de superfície, como ela prende o papel e a esfera, e o que a chave ajusta.

## 14. Oficial e BETA (17/11/2026 a 23/12/2026)

**A BETA acabou na 2.0.0** (equipe, 23/12/2026: "tire da beta, coloque todas as funcionalidades no principal"). Há uma versão só no ar (https://polibuilding.github.io/simolador/), saída da `main` a cada push.

- **Publicação** (`pages.yml`): um só build, com os testes do núcleo e de interface antes. Saíram o build da oficial (`.github/oficial.txt` foi apagado; a branch `oficial` fica como histórico da 1.10.9), o canal (`src/channel.ts`, `SIMOLADOR_CANAL`) e o botão BETA (`ChannelButton.tsx`).
- **O endereço antigo da BETA** (…/simolador/beta/) continua respondendo, com dois arquivos de `scripts/beta-saida/`: a página leva para a versão principal (com o mesmo `?` e `#`), e o `sw.js` substitui o service worker da BETA de quem a tinha guardada. Ele entra na hora, apaga o guardado `simolador-beta-…`, sai do navegador e leva as abas abertas para a principal. O service worker da principal também apaga o guardado antigo da BETA.
- **O que fica no navegador**: a estrutura aberta, os recentes, as configurações e o catálogo de peças criadas já eram os mesmos das duas versões (mesma origem), então nada se perde. A cópia própria da BETA (A12) vira uma recuperação feita uma vez: se a estrutura tinha sido editada na 1.10.9 e perdeu as LC ou as RC criadas, elas voltam ao abrir a 2.0.0 e a cópia é apagada.
- **App instalado pelo navegador**: quem instalou a BETA ("siMOLAdor BETA") passa a abrir a principal; pode desinstalar esse atalho e instalar o siMOLAdor de novo pela engrenagem › Sobre.
- **Daqui em diante**: toda entrega é publicada direto (2.0.1, 2.0.2…; uma fase nova vira 2.1.0). Correção urgente é uma entrega como as outras.

## 15. Fase R: deixar redondo antes da física (revisão de 20/12/2026)

Revisão completa em `docs/revisao-geral.md`. Os vínculos geométricos já valem para qualquer tamanho e ângulo de peça (barras criadas, RC de qualquer ângulo, placa de N lados, LC). O que falta para o ecossistema ficar redondo é a estabilidade contar os **tirantes** e haver uma **camada estrutural única** que a física herde. A física (3.1 em diante) entra depois disto.

| Passo | O que é | Critério de pronto |
|---|---|---|
| **R1** ✅ 2.0.0-beta.20 (E2i) | Tirantes, diagonais e cabos na estabilidade, como **vínculo de um lado só** (não esticam): movimentos possíveis = molas sem mudar de comprimento e nenhum tirante esticando (programação linear/cone). Mostrar "estável só para um lado" | V4 = mecanismo; V5 = rígido para o lado em que a diagonal traciona; X de tirantes = rígido nos dois; Estrutura 01 reavaliada com as 12 diagonais (hoje 3 GL com ou sem) |
| **R2** ✅ | **Camada estrutural** `src/core/struct/` (§10.7): topologia e grade espacial em cache; elementos (mola, tirante) e condições (RC, CC, placa, GC); matriz B. O `mechanism.ts` passa a ser montado dela | todos os testes de mecanismo, etapas e ângulo (E2d, E2f, E20) passam iguais |
| **R3** ✅ 2.0.0-beta.22 (M1–M3) | **Estaticidade (3.0)**: hipostática / isostática / hiperestática (grau r = vínculos − posto, com os tirantes); calculada só quando pedida; o modo de mecanismo animado na cena e "o que falta travar" (onde uma diagonal ou RC resolveria) | tripé isostático; tripé + 4ª mola hiperestático 1; pórtico de esferas hipostático 3; com diagonal, 2 + 1 lado |
| **R4** ✅ 2.0.0-beta.23 (B7) | **Geometria universal**: encaixe por distâncias (a grade espacial do `congruentPlacements`) para barras e tirantes entre esferas que já existem; consolidar barras fora dos planos ortogonais (E19, fase 4) | geodésica 2V de barras criadas montada só com cliques |
| **R5** ✅ em estimativas 2.0.0-beta.26 (medir continua pendente) | **Dados** com o kit em mãos: T0 (massas do Kit 3, cabo em g/m), T2 (força dos ímãs), T3 (balanço com peso próprio), T4 (RC90) | valores na planilha com status "medido" |
| **R6** ✅ 2.0.0-beta.24 (em parte) | **Dívida técnica**: catálogo da sessão imutável na store (sem `colorRev`); cálculos pesados num Web Worker; dividir `Scene.tsx`, `edit.ts`, `PropertiesPanel.tsx`, `rules.ts`, `store.ts`; `npm run lancar`; testes de ida e volta do `.mola` entre 1.10.9 e 2.x | sem mudança de comportamento; testes iguais |

Ordem sugerida: R1 → R2 → R3 (a mesma matemática, em sequência), R4 em paralelo com R5 (a equipe mede enquanto o programa avança), R6 aos poucos, junto de cada passo.

**R1 feito (2.0.0-beta.20, 20/12/2026).** `src/core/stability.ts`: os tirantes esticados entram como vínculos de um lado só sobre a base exata dos movimentos de primeira ordem (`mobility(...).tangent`); uma programação linear pequena (`coneMin`, simplex com a regra de Bland, sem biblioteca) acha um movimento que só afrouxa tirantes, conferido com um passo finito (`survives`). `structureStability` (por parte), `tieStability` e `handTieMotion` (duplo clique e painel). Conferido nos casos V4 (mecanismo), V5 (estável para um lado), X (estável no plano), estai e mastro com 4 estais, e na Estrutura 01 (estável com as diagonais; 3 graus sem elas). Fica para a R3: mostrar isso no Simolar e o modo animado. Limite conhecido: anéis e pontos no ar do Kit 3 (nós só de cabos) ainda não entram no conjunto analisado (cabos, 3.5).

**R2 feito (2.0.0-beta.21, 20/12/2026).** `src/core/struct/`: `topology.ts` (`topologyOf`: molas e tirantes por esfera, vizinhança que segura a forma, vizinhança só por molas, grade espacial `spatialGrid` com `near`/`at`; em cache por modelo), `elements.ts` (`structureOf`: elementos mola e tirante, com `taut`; condições `rc`, `rcBase` com o plano dela, `cc` com a cruz da CC90, `plate`; apoios = GC; em cache por modelo) e `matrices.ts` (`compatibility`: matriz B nas esferas livres, cada linha com tipo e peça; `rankOf`; `staticCount`: mecanismos = colunas − posto, autotensões = vínculos − posto, sem a sobra interna das placas). O `buildMech` e o `mechComponent` agora só projetam a camada no conjunto que mexe; `plateFaces` usa a vizinhança por molas e `congruentPlacements` a grade. Critério cumprido: `tests/core/struct.test.ts` compara o mecanismo novo com uma cópia do antigo (exemplos + montagem com todas as ligações), e todos os testes de mecanismo, etapas e ângulo passam sem mudança. Observação para a R3: a contagem de B é de primeira ordem (infinitesimal); a Estrutura 01 sem diagonais dá 4 mecanismos em B e 3 no duplo clique, que descarta a dobra que só existe no infinitesimal (`newtonProject`). Na estaticidade, a de primeira ordem é a certa (mecanismo infinitesimal = carga que a estrutura não equilibra no linear); na tela, dizer as duas coisas.

**R3 feito (2.0.0-beta.22, 20/12/2026).** `src/core/struct/statics.ts`: `staticsReport` (por parte: solta, hipostática com os movimentos livres finitos e os de um lado só, estável só para um lado, isostática, hiperestática com o grau = vínculos − posto de B com as diagonais esticadas; os movimentos só de primeira ordem à parte), `modeFrames` (o movimento para animar, pelo `tracePath`) e `lockPlan`/`lockSuggestions` ("o que falta travar": candidatas do kit geradas sem conferir — diagonais entre esferas existentes pela grade, `connectorSpecs` com `connCondition` —, linhas esparsas projetadas na base dos movimentos livres, escolha gulosa pelo posto, a outra diagonal do X logo em seguida, conferência de encaixe só das escolhidas; 0,8 s numa estrutura de 216 esferas). Tela: `ui/SimolarPanel.tsx` (botão Simolar; `simShow` e `applyLock` na store; `MovingPart`/`SimShowView` em `Scene.tsx`). Critérios do plano conferidos em `tests/core/estaticidade.test.ts` e `tests/e2e/simolar-estaticidade.e2e.mjs`. **Para decidir com a equipe:** o Simolar começou a funcionar na BETA da 2.x, e pela definição das linhas isso é a 3.x; proposta: continuar numerando 2.0.0-beta.N até a equipe escolher quando a 3.0 vira um número próprio. **Fica para depois:** esforços normais nas treliças isostáticas (fim da 3.0, junto com a 3.1), peças criadas (Kit X) nas sugestões, contagem exata dos movimentos de um lado só (hoje = movimentos que as diagonais restringem, quando há algum só para um lado), anéis e pontos no ar do Kit 3, e o cálculo num Web Worker (R6).

**R4 feito (2.0.0-beta.23, 20/12/2026; pontos roxos na 2.0.0-beta.25).** `src/core/struct/spheres.ts`: esferas de referência (`supportRings`: anéis de cinco ou mais GC na mesma circunferência, em cache por modelo; `refSpheres`: esses anéis e as esferas por cinco ou mais vizinhas da partida) e `circleOnSphere` (o círculo de duas distâncias encontra a esfera). `barTriangleGuides` (`snapping.ts`) ganha os pontos de cúpula (`dome`), fecha em todas as esferas a um vão das mesmas barras e acha as vizinhas pela grade espacial; `memberCandidates` também fecha pela grade. Na tela, quando dois pontos caem juntos, o de cúpula e o que fecha mais barras têm a vez (`triangleStep`). Critério cumprido: `tests/core/geodesica.test.ts` e `tests/e2e/geodesica.e2e.mjs` montam a geodésica 2V (meia esfera, 26 esferas, 65 barras B3.28 e B3.71 sobre um anel de 10 GC de raio 6 M) só com cliques, e o Simolar a dá sem movimentos livres. **Fica para depois:** cúpulas que não são meia esfera começam pelo anel e precisam de cinco esferas na cúpula antes do ponto valer (a primeira fileira usa a meia esfera do anel); o gerador de geodésica do §11.9 (item 6); ~~muitos pontos amarelos juntos numa cúpula grande~~: resolvido na 2.0.0-beta.25 com os pontos roxos na tecla 4 (equipe 20/12). **Desde a 3.2.2 (equipe 24/12), os pontos de cúpula saíram da montagem** (B7); ficam o fechamento pelas mesmas barras e a busca pela grade. O teste de interface da geodésica saiu junto.

**R5 em estimativas (2.0.0-beta.26, 20/12/2026).** A equipe vai ficar sem o kit por um tempo; em vez de esperar, cada número que faltava ganhou uma estimativa com a conta à vista (`fisica-das-pecas.md` §8b): pré-tensão da mola, terminal, forças dos ímãs (pelo catálogo de superímãs, reduzido pelo contato com a esfera), GC na chapa, RC90 e CC (hipótese H2 de Oliveira e do TFG), diagonal, cabo, amortecimento e as massas do Kit 3. Eles moram na aba **Física** da planilha (valor, unidade, fonte, status, ensaio) e nas **Configurações › Física** (com o status de cada um e "seu valor" quando trocado); a aba Peças ganhou "Massa: status". O critério original ("valores com status medido") continua valendo para quando a equipe medir: troca o número e o status na planilha, e o programa não muda. Testes: `tests/core/fisica.test.ts`, `tests/e2e/config-fisica.e2e.mjs`. Com isso, a 3.1 (estática linear) pode começar com todos os parâmetros, mostrando "≈" e a faixa onde o valor é estimado.

**R6 feito em parte (2.0.0-beta.24, 20/12/2026).** Sem mudança de comportamento; os testes passam iguais. Feito:
- **Simolar num Web Worker:** `core/struct/simolar.worker.ts` + `simolarRun.ts` (a mesma conta no worker e na tela) e `ui/simolarClient.ts` (`runSimolar`: worker se houver, senão na tela; `simolarWhere` no gancho de teste). O worker recebe uma cópia do modelo, do catálogo da sessão e do estoque: a entrada da conta é fixa no momento do pedido, que era o que a simulação precisava do "catálogo imutável".
- **Arquivos divididos** (com o refatorador do TypeScript): `edit.ts` → `nodeMove.ts`, `loci.ts`, `bodyMove.ts`; `rules.ts` → `rulesGeom.ts`, `rulesPlates.ts`, `rulesCable.ts`; `Scene.tsx` → `SceneModel.tsx`, `SceneMarks.tsx`; `PropertiesPanel.tsx` → `panelParts.tsx`, `PanelSelected.tsx`; `store.ts` → `storePieces.ts`, `storeMove.ts`, `storeBoards.ts` (fatias do mesmo estado). O maior arquivo passou de 1.100 para 550 linhas.
- **`npm run lancar`** (`scripts/lancar.mjs`): passos 1 a 6 do roteiro, com `--seco` e `--sem-e2e`.
- **Ida e volta do `.mola` com a oficial:** `tests/core/compat-oficial.test.ts` com a cópia fixa `tests/compat/oficial-1.10.9/serialization.ts`.

**Não feito, e por quê: o catálogo da sessão imutável na store (sem `colorRev`).** As funções do núcleo que criam peças (`ensureAdjustable` dentro de `rcBetween`, `addPolyPlate`, a barra e o tirante ajustáveis) acrescentam a peça no catálogo que recebem, e fazem isso também durante a prévia (passar o mouse), antes de a peça entrar na montagem. Deixar o catálogo imutável pede que essas funções devolvam um catálogo novo, e que a prévia tenha um catálogo de rascunho; é uma mudança de interface no núcleo inteiro, com risco na interação. Como o Simolar já recebe uma cópia fixa (acima), a física não depende disso. Fica para quando a cor tiver de entrar no Desfazer, ou junto da 3.1. Também fica para depois: o duplo clique (mobilidade) num worker, que precisa responder a cada movimento do mouse e hoje é rápido o bastante até ~150 esferas.
