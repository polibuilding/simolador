# Kit Mola — catálogo de peças e dimensões (Kits 1 e 2)

Levantamento feito em 08/10/2026 para o SiMOLAdor. Contagens e nomes vêm das páginas oficiais da Mola.

**Atualização (v2):** as dimensões agora vêm da geometria vetorial das pranchas de AutoCAD do Desafio Poli-USP 2022 (pasta `siMOLAdor/sheets`, escala 1/2), medidas direto no PDF. Elas batem com a estimativa anterior (módulo ≈ 15 mm). Continuam sendo valores de desenho, não de paquímetro: conferir no kit antes de fixar no código.

## Dimensões medidas nas pranchas (mm reais)

| Item | Valor | Observação |
|---|---|---|
| Módulo M | **14,87** | 6M entre centros de esfera = 89,2 mm; 12M = 178,4 mm |
| Chapa de base G | **267,6 × 178,4** | = 18M × 12M exatos; cantos arredondados |
| Esfera C | **Ø 15,0** | ≈ 1M |
| Diâmetro da barra (mola) | **6,0** | |
| Barra B6 (comprimento desenhado) | **74,6** | = c/c − 14,6 |
| Barra B12 | **163,8** | = c/c − 14,6 |
| Barra B4 | ≈ 44,9 | calculado: 4M − 14,6 (não aparece nas pranchas) |
| Ligação de base GC | **Ø 44,0 × 10,5 de altura** | esfera assenta no furo; centro da esfera 7,5 mm acima da mesa |
| Ligação rígida RC90 | triângulo de catetos **18,3**, espessura **6,0** | de perfil aparece como 6 × 19 |
| Placa P6x6 | **81,9 × 81,9** | = 6M − 7,3 |
| Placa P6x12 | **171,1 × 81,9** | = 12M − 7,3 por 6M − 7,3 |
| Diagonal D6x6 | cabo de ≈ 101,5 entre terminais | terminal ≈ 5,2 × 5,2 (losango de 7,4 no desenho) |

Regras derivadas: comprimento da barra = n·M − 14,6 mm; lado da placa = n·M − 7,3 mm; estrutura centrada na chapa com 3M de folga até as bordas.

## O que é

Mola ("spring" em inglês) é um modelo físico estrutural modular criado pelo arquiteto Márcio Sequeira de Oliveira. Ele nasceu como "Maquete Estrutural", validada na dissertação de mestrado dele (UFOP, 2008; ver a seção "Maquete Estrutural (2008)" abaixo). Barras são molas helicoidais de aço com terminais magnéticos; nós são esferas de aço; ligações rígidas/contínuas são peças plásticas com ímãs. Todos os kits são independentes e compatíveis entre si. Lançamentos: Kit 1 (2014), Kit 2 (2016), Kit 3 (2019), Kit 4 (mais recente).

## Sistema de módulos (base para o simulador)

- Unidade **M** = 1 módulo = espaçamento da grade da Chapa de Base (G).
- O número no código da peça é a distância **centro a centro de esfera** em módulos: B6 = 6M, B12 = 12M, D6x12 = diagonal de um retângulo 6M × 12M, P6x12 = placa que fecha um vão 6M × 12M.
- Medido nas fotos oficiais: esfera ≈ 0,95M; comprimento físico da barra ≈ n·M − 0,93M (a esfera completa o vão). Placas ≈ (a·M − ~0,6M) × (b·M − ~0,6M).
- Chapa de Base: grade de **18 × 12 módulos** (Kits 1 e 2).
- Valor absoluto: **M = 14,87 mm** pelas pranchas (ver tabela acima). Estimativa original, por fotos: M ≈ 15 mm (B6 com 90 mm entre centros de nó no TCC da UPC; chapa de 18×12M precisa caber na tampa da caixa de 320×230 mm; mola de Ø externo ≈ 4 mm bate com esfera ≈ 14 mm).

## Kit 1 (cor verde) — 122 peças, US$ 219, caixa 320×230×45 mm, 1,9 kg, manual 38 p.

| Peça | Código | Qtd | Dimensão (módulos) | Estimativa (M=15 mm) |
|---|---|---|---|---|
| Esfera (nó rotulado) | C | 12 | Ø ≈ 0,95M | Ø ≈ 14 mm |
| Ligação rígida 90° | RC90 | 48 | cunha triangular com ímãs | — |
| Ligação de base | GC | 4 | disco com encaixe p/ esfera, 4 marcas de eixo | — |
| Barra (mola) | B6 | 24 | 6M c/c | c/c 90 mm, peça ≈ 76 mm |
| Barra (mola) | B12 | 6 | 12M c/c | c/c 180 mm, peça ≈ 166 mm |
| Diagonal (cabo) | D6x6 | 12 | √72 ≈ 8,49M c/c | ≈ 127 mm c/c |
| Diagonal (cabo) | D6x12 | 12 | √180 ≈ 13,42M c/c | ≈ 201 mm c/c |
| Placa | P6x12 | 3 | ≈ 11,4M × 5,3M | ≈ 171 × 80 mm |
| Chapa de base | G | 1 | 18M × 12M | ≈ 270 × 180 mm |

Sistemas do manual: ligações, tirante, pilar, viga, pórticos, treliças, viga Vierendeel.

## Kit 2 (cor vermelha) — 145 peças, US$ 239, caixa 320×230×45 mm, 2,0 kg, manual 36 p.

| Peça | Código | Qtd | Dimensão (módulos) | Estimativa (M=15 mm) |
|---|---|---|---|---|
| Esfera | C | 18 | Ø ≈ 0,95M | Ø ≈ 14 mm |
| Ligação rígida 90° | RC90 | 12 | idem Kit 1 | — |
| Ligação contínua | CC | 12 | dá continuidade a duas barras alinhadas (pilar/viga contínuos) | 44 × 9,6 × 6 mm (fotos, ver abaixo) |
| Ligação contínua 90° | CC90 | 12 | segundo par alinhado, em cruz por cima da CC | 45,5 × 13 × 6 mm (fotos, ver abaixo) |
| Ligação de base | GC | 6 | idem Kit 1 | — |
| Barra (mola) | B4 | 18 | 4M c/c | c/c 60 mm, peça ≈ 46 mm |
| Barra (mola) | B6 | 30 | 6M c/c | c/c 90 mm, peça ≈ 76 mm |
| Diagonal (cabo) | D4x6 | 24 | √52 ≈ 7,21M c/c | ≈ 108 mm c/c |
| Diagonal (cabo) | D6x6 | 9 | 8,49M c/c | ≈ 127 mm c/c |
| Placa | P6x6 | 3 | ≈ 5,3M × 5,3M | ≈ 80 × 80 mm |
| Chapa de base | G | 1 | 18M × 12M | ≈ 270 × 180 mm |

Sistemas do manual: balanço, viga contínua, grelha, comprimento de flambagem, pilar estaiado e viga armada, pórtico de múltiplos vãos, geodésicas.

## CC e CC90 (fotos da equipe, 13/11/2026)

Duas fotos de cima (2 CC e 2 CC90 sobre a mesa). A escala saiu da própria peça: o recorte em V tem a profundidade de raio da esfera − raio da mola (7,5 − 3 = 4,5 mm) e os lados a 45° tangenciam a esfera de 15 mm. Com essa escala (≈ 10,2 px/mm e ≈ 11,0 px/mm), o contorno desenhado pelo programa cai em cima das peças nas duas fotos. As massas (≈ 3 g cada) e a da RC90 dão o mesmo material com 6 mm de espessura.

| | CC | CC90 |
|---|---|---|
| Forma | trapézio com as pontas a 45°; lado maior nas duas molas alinhadas; no meio dele, recorte em V com fundo reto, que encosta na esfera (ímã) | trapézio mais largo, pontas a 45°; o V termina numa **fenda** da espessura da CC |
| Comprimento (lado das molas) | ≈ 44 mm | ≈ 45,5 mm |
| Largura (das molas para fora) | ≈ 9,6 mm | ≈ 13 mm |
| Espessura | 6 mm (como a RC90; coerente com a massa) | 6 mm |
| Recorte | V de 4,5 mm de fundo, boca ≈ 15 mm, fundo reto ≈ 6 mm | mesmo V, e a fenda de ≈ 6,4 mm vai até ≈ 9,6 mm da face das molas (a largura da CC) |
| Como monta | sobre a esfera, nas duas molas alinhadas | **sozinha**, como a CC (a fenda fica vazia; equipe 17/11), ou **em cruz** por cima da CC, no plano do outro par de molas: a fenda passa pela CC e apoia na borda de fora dela |
| Massa | 3,0–3,075 g | 2,975–3,0 g |

Os ímãs da CC aparecem na borda: um em cada ponta do lado das molas e um no fundo do V (3 ímãs, como a "ligação contínua" de 2008). **Conferido pela equipe (14/11/2026): tamanho e comportamento compatíveis com as peças.** Os valores ficam em `parametros.xlsx` (aba Peças, colunas medidas).

## Regras de montagem relevantes para o simulador

- Barras e diagonais têm ímãs nas pontas com polaridades opostas; conectam-se via esfera.
- RC90, CC e CC90 têm ímãs no perímetro com uma única polaridade por peça → empilhar invertendo a peça.
- Placas têm ímãs no perímetro (polaridade única); encaixam entre barras/esferas.
- **Forma das placas (fotos da equipe, 13/12/2026; proporções pela grade da chapa, `estimado`):** a **frente é lisa**; **atrás**, uma **aba** em volta (≈ 3 mm, `placa_aba_mm`) e o miolo rebaixado (chapa da frente ≈ 1,5 mm, `placa_fundo_mm`, a medir). Os **cantos são chanfrados** (≈ 4 mm de cada lado, `placa_chanfro_mm`), onde a placa encosta nas esferas, e os **ímãs ficam nos cantos chanfrados**, um por canto, **na face do chanfro (na lateral da placa), virados para a esfera** (equipe 15/12; diâmetro estimado em ≈ 3 mm, `placa_ima_diametro_mm`, cabendo na espessura). Os círculos que aparecem atrás, perto dos cantos, não são ímãs. A **P6x12** tem **nervuras em X** de canto a canto (≈ 1,6 mm, `placa_nervura_mm`) e um **bloco no meio de cada lado de 12M** (≈ 10 mm, `placa_encaixe_mm`), onde fica a esfera do meio do lado; a **P6x6** não tem nervuras (só a marca de injeção no centro). O desenho 3D e o contorno das pranchas usam essa forma (`core/plateShape.ts`, 2.0.0-beta.14), e as placas criadas seguem o mesmo padrão (chanfro, aba e ímãs em cada canto; nervuras das pontas ao centro quando têm um lado maior que 9M), que vai servir ao arquivo de impressão.
- Diagonais são cabos finos: só trabalham à tração.

## Dados mecânicos (TFG da UPC, Kit 1)

Resumo; a análise completa, com as correções, está em **`docs/fisica-das-pecas.md`**. Fonte: Marc Garcia Bautista, TFG ETSEIB-UPC, jan. 2026.

- Mola (nominal): fio Ø 0,6 mm, diâmetro médio 3,4 mm (externo 4,0 mm, contra 6,0 mm no desenho de 2022: medir), ≈ 112 espiras. 112 × 0,6 = 67 mm: as espiras devem estar **encostadas** (mola fechada, provavelmente com pré-tensão).
- **EI medido ≈ 2.966 N·mm²** (flexão em 3 pontos, CV 9 %): é o dado de referência.
- EA medido = 414 N (tração), mas o comprimento de referência não está claro: k ≈ 4–5,5 N/mm.
- O "k teórico ≈ 2,96 N/mm" do TFG tem um erro de conta: a fórmula de Riba dá **0,29 N/mm**. A mola real é ≈ 14× mais rígida que uma mola livre, o que reforça a hipótese de espiras encostadas.
- O balanço de 90 mm (B6 em GC + RC90) com 11 g flete 8,0 mm, o que bate com o EI usando o comprimento flexível de ≈ 87 mm. O valor de 87 mm não fecha com a peça de 74,6 mm das pranchas: medir.

## Maquete Estrutural (2008), a antecessora do Mola

Fonte: Márcio Sequeira de Oliveira, dissertação de mestrado, UFOP, 2008 (Tabela 3.1). Análise completa em `docs/fisica-das-pecas.md` §2b.

| Peça de 2008 | Medida | Equivalente atual (regra das pranchas) |
|---|---|---|
| Esfera (ligação articulada) | Ø 14 mm, metálica | C, Ø 15 mm |
| Mola 3 / 4 / 6 / 12 | 30 / 45 / 74 / 162 mm | B3 (Kit 4) / B4 / B6 / B12 = 30,0 / 44,9 / 74,6 / 163,8 mm |
| Diagonais 3x3 … 12x12 ("molas com a parte central retilínea") | 48, 61, 88, 174, 69, 94, 177, 110, 186, 235 mm | D4x6 / D6x6 / D6x12 = 93 / 112 / 185 mm (cabo + terminais) |
| Placas 3x3 … 12x12, MDF 6 mm | lados 38, 53, 82, 170 mm | P6x6 / P6x12 = 81,9 e 171,1 mm (espessura estimada hoje: 4 mm) |
| Ligação rígida e contínua | MDF com 3 ímãs | RC90 e CC |
| Ligação de base | peça metálica cilíndrica, ímãs embaixo, sobre chapa metálica | GC sobre a chapa G |
| Arcos ½ e ¼ de circunferência | molas curvas | arco A6x6 do Kit 4 |
| Cabo e gancho | fio fino ou correntinha; mola com ímã e gancho | CABLE, CABLE C (Kit 3) |

Módulo implícito em 2008: (peça + esfera)/n = **14,67 mm** nas quatro molas (hoje, pelas pranchas: 14,87 mm). A regra "barra = n·M − desconto" se confirma, e o desconto é praticamente o diâmetro da esfera. Conferir no kit atual (T1 de `fisica-das-pecas.md`).

## Outros kits (resumo)

- Kit 3 (azul, 205 peças + cortador): detalhado na seção abaixo.
- **Ligações Super Leves — LC** (vendidas à parte; embalagem, foto da equipe 17/11/2026): esfera do **mesmo tamanho** da C, **≈ 4,7 g** (65% mais leve que a padrão, 13,9 g), **12 por pacote**, com o **mesmo ímã** (equipe 17/11); vai em qualquer esfera e com todas as ligações. Para estruturas mais altas e vãos e balanços maiores. No programa desde a 2.0.0-beta.1 (plano §11.7, regra N6), preta.
- **Barras de Comprimento Regulável** (vendidas à parte; embalagem, foto da equipe 17/11/2026): quatro modelos, **A.B3-B4, A.B4-B6, A.B6-B9 e A.B9-B15**; cada um vai do comprimento de uma barra ao de outra girando um lado. Faixa total de B3 a B15 (o site dizia B12). Base da barra ajustável do Kit X (2.x, plano §11); divisas em `parametros.xlsx` (Geral, `barra_ajustavel_*`).
- Kit 4 (amarelo, 144 peças + chave Allen; site oficial, 14/11/2026): 12 esferas, 24 RC90, 6 CC (sem CC90), 10 ligações de superfície, 8 GC, 18 B3, 18 B6, 3 B12, 6 arcos A6x6, 6 D3x3, 9 D3x6, 9 D6x6, 14 folhas de papel (pré-marcadas para dobrar as cascas), 1 chapa e 1 chave Allen (ajusta as ligações de superfície). Plano em `plano-simolador.md` §13.
- Acessórios: barras de comprimento ajustável (B3–B4, B4–B6, B6–B9, B9–B12), ligações leves, placas avulsas, Ground Clip (une chapas de base).

## Kit 3 (cor azul) — 205 peças + cortador, manual bilíngue

Levantado em 13/10/2026 (página oficial, fotos da caixa e do manual enviadas pela equipe). A soma da lista dá 205, com o cabo contado como 1. No siMOLAdor desde a 1.5.0 (cabo simples e enrijecedor).

| Peça (nome do manual) | Código no siMOLAdor | Qtd | No programa |
|---|---|---|---|
| Ligação (C) | C | 18 | sim |
| Ligação rígida | RC90 | 12 | sim (é a mesma RC90) |
| Ligação de base | GC | 8 | sim |
| Chapa de base | G | 2 | sim (iguais às dos Kits 1 e 2) |
| Barra B6 / B12 | B6 / B12 | 30 / 9 | sim |
| Diagonal D6x6 / D6x12 | D6x6 / D6x12 | 9 / 9 | sim |
| Cabo (CABLE), 3,35 m | CABLE | 1 rolo | sim: dois cliques (esfera e esfera); pedaço em bolinhas |
| Ligação de cabo (CABLE C) | CABLE-C | 24 | entra sozinha, 2 por cabo |
| Clip de cabo (CABLE CLIP C) | CLIP-C | 50 | entra sozinho, 2 por cabo |
| Clip de múltiplos cabos (M CABLE CLIP C) | MCLIP-C | 4 | ainda não (até 5 cabos numa CABLE C) |
| Anel de cabo pequeno / médio (CABLE R) | RING-P / RING-M | 10 / 10 | ainda não (cabos radiais num ponto) |
| Enrijecedor B6 / B12 (BAR STIFFENER) | BS6 / BS12 | 3 / 6 | sim: clique na mola |

### Medidas estimadas pelas fotos (a confirmar com o kit)

Escala tirada da esfera (15 mm) e da mola (6 mm) na foto do nó com cabos (≈ 14,3 px/mm).

| Parâmetro (`parametros.xlsx`) | Valor | Como foi estimado / como medir |
|---|---|---|
| `cabo_passo_mm` | **3,31 mm** | **medido pela equipe (13/11)**: 80 bolinhas em 26,5 cm. Antes, 3,15 mm, calibrado (26/10) pela diagonal de um quadrado de 12M × 12M, que pede 60 bolinhas para ficar esticada. Com o passo medido, quem encurta são as pontas (abaixo) |
| `cabo_bolinha_mm` | 2,4 mm | foto: bolinha ≈ 2,1–2,4 mm |
| `cabo_rolo_mm` | 3350 mm | site oficial (≈ 1012 bolinhas) |
| `cabo_ligacao_mm` | **11 mm** | **ajustado (13/11)** para a diagonal de 12M × 12M continuar com as 60 bolinhas da equipe com o passo medido. Pela foto, a CABLE C dava ≈ 16 mm (mola ≈ 13 mm + anel ≈ 3 mm); como ela é um esticador de enroscar, 11 mm deve ser ela fechada. **Conferir**: medir a CABLE C fechada, da superfície da esfera à ponta do anel |
| `cabo_clip_mm` | 9 mm | CABLE CLIP C ≈ 10,5 × 3,5 mm (do anel ao centro da bolinha da ponta) |
| `cabo_ajuste_mm` | 4 mm | quanto o esticador da CABLE C estica girando |
| `cabo_angulo_minimo_graus` | 20° | lugar da CABLE C na esfera ao lado de outras peças |
| `enrijecedor_diametro_mm` | 9 mm | tubo ≈ 1,5 × o diâmetro da mola |
| anel pequeno / médio | ≈ 10 / 15 mm | foto da caixa, comparando com as esferas |
| M CABLE CLIP C | ≈ 11 mm | foto do nó com cabos |

**Forma das ligações de cabo (fotos da equipe, 13/12/2026; só a geometria, não as medidas: o cabo não estava esticado e a câmera não estava paralela):** a CABLE C é um ímã com uma **mola cilíndrica fechada** (cerca de 16 espiras) e uma **argola** na ponta, no plano do cabo. O CABLE CLIP C é uma **chapa dobrada com uma janela em cada ponta**: a argola passa numa, e a bolinha da ponta do cabo fica presa no bolso da outra; ele também une duas pontas de cabo em linha (emenda, as duas bolinhas uma em cada bolso). O M CABLE CLIP C **não é uma chapa**: é um **gancho de arame** pendurado na argola da CABLE C, com uma **mola cônica** em que as bolinhas de cada cabo ficam presas entre as espiras. O desenho 3D segue essa forma (2.0.0-beta.11), dentro das medidas da tabela.

Com essas medidas, a diagonal de um quadrado de 12M × 12M (252 mm entre centros) tem 60 bolinhas, um cabo entre esferas a 12 módulos (178 mm) tem 38 (≈ 12,6 cm), e o mínimo entre centros para caber um cabo é ≈ 58 mm (antes ≈ 68 mm: um cabo entre esferas a 4 módulos agora cabe).

Dúvida: os 3 quadrados transparentes da foto "Conteúdo da caixa" não estão na lista oficial. São placas P6x6 ou embalagem?

Sistemas do manual: cabo, reações de apoio do cabo, formas funiculares, viga com cabo, rede de cabos (sela), cobertura suspensa, ponte estaiada, ponte pênsil, tensegridade, busca de forma.

## Fontes

- https://molamodel.com/products/mola-structural-kit-1
- https://molamodel.com/products/mola-structural-kit-2
- https://molamodel.com/pages/compare-products
- https://br.molamodel.com/pages/manual-kit-estrutural-mola-1
- https://br.molamodel.com/pages/manual-kit-estrutural-mola-2
- https://molamodel.com/products/mola-structural-kit-3
- https://upcommons.upc.edu/bitstreams/59bed473-2c1e-4be5-a9c3-d81db4e83e4c/download (TFG da UPC, 2026)
- https://cdn.shopify.com/s/files/1/2107/9061/files/Mola_Master_Thesis_Portuguese_Version.pdf (dissertação de Oliveira, UFOP, 2008)
