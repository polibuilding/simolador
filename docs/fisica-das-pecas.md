# Física das peças e ligações do Kit Mola

Versão 1.9 · 26/12/2026 (1.9: flambagem no plano fraco, diagonais pelo pior lado e o 2 da compressão no giro na esfera, §8e; 1.8: giro da ponta da mola na esfera, mola flambada e canto de placa que escorrega no cálculo da 3.1.0, §8d; 1.7: flambagem do conjunto no programa, §5.1; 1.6: revisão das estimativas com o cálculo, §8c; 1.5: parâmetros da mesa, da bola, da rampa e do vento na aba Física, §5.4; 1.4: a mesa do ensaio da competição medida no vídeo da equipe, §5.4, e o ensaio T15; 1.3: estimativas para tudo o que faltava medir, na aba Física da planilha e nas Configurações › Física, §8b; 1.2: massas pesadas pela equipe, formato da CC e da CC90 pelas fotos, passo do cabo medido; 1.1: dissertação de Oliveira, 2008). Base de dados física para a linha **3.x** (simulação). Reúne o que se sabe sobre massa, rigidez, resistência e comportamento dinâmico de cada peça e de cada ligação, com a fonte e o grau de confiança de cada número. Dimensões geométricas: `kit-mola-pecas.md`. Plano da simulação: `plano-simolador.md` §10. Regras de montagem: `regras-de-encaixe.md`.

**Status dos valores** (o mesmo da planilha `parametros.xlsx`):

- **medido**: ensaio com número publicado;
- **calculado**: conta a partir de valores medidos;
- **estimado**: conta com hipótese (material, forma) ou foto;
- **a medir**: não há número; o ensaio está na §7.

Desde a 1.3 (2.0.0-beta.26), nenhum parâmetro fica sem número: o que não foi medido ganhou uma **estimativa** (§8b), que a equipe troca nas Configurações › Física e, para virar o padrão do programa, na planilha, com o status "medido".

**Fontes:**

- **[TFG]** Marc Garcia Bautista, *Estudi qualitatiu i quantitatiu de la resposta estructural del model físic (kit Mola)*, TFG, ETSEIB-UPC, jan. 2026 (orientador Josep Maria Pons Poblet). O PDF foi enviado pela equipe em 04/11/2026 e também está publicado no UPCommons.
- **[Oliveira]** Márcio Sequeira de Oliveira, *Modelo estrutural qualitativo para pré-avaliação do comportamento de estruturas metálicas*, dissertação de mestrado, UFOP (Escola de Minas), ago. 2008 (orientadora Arlene Maria Sarmanho Freitas). Apresenta a **Maquete Estrutural**, antecessora do Mola, criada pelo próprio autor, que é o criador do Mola (patente requerida no INPI, MU 8602813-8). A versão em português está no site da Mola; o PDF foi enviado pela equipe em 04/11/2026.
- **[2022]** As pranchas do Desafio Poli-USP 2022.
- **[nós]** As contas deste documento.

---

## 1. O que muda com o TFG (resumo)

1. **Primeiro número medido de rigidez**: a mola do Kit 1 tem rigidez à flexão **EI ≈ 2.966 N·mm²**. Saiu de três ensaios de flexão em três pontos, com dispersão de 9 % (CV), e é o dado mais útil do trabalho. Com ele, o balanço de uma B6 presa numa GC com RC90, com 11 g na ponta, dá a flecha medida (8 mm), desde que se use o comprimento flexível (≈ 87 mm).
2. **A mola não se comporta como mola comum.** A "teoria de molas" do TFG tem um erro de conta (fator 10, ver §2.3). Corrigida, a mola real é **≈ 14 vezes mais rígida à tração** e **≈ 40 vezes mais rígida à flexão** do que uma mola helicoidal livre com aquele fio. A explicação mais provável é que as **espiras estão encostadas, com pré-tensão** (mola de tração "fechada"). A conta fecha: 112 espiras × 0,6 mm = 67 mm, que é o corpo da B6 sem os terminais. A hipótese precisa ser conferida no kit (ensaio T1).
3. **Para as cargas do kit, a mola praticamente não muda de comprimento.** Com 1 N (≈ 100 g), ela estica uns 0,2 mm, enquanto a flexão dá centímetros. Tratar a barra como **inextensível e flexível** é uma boa primeira aproximação. É o que o modelo cinemático da 1.7 já faz (barra = distância fixa), e a 3.x só precisa somar a flexão.
4. **O peso próprio não é desprezível.** Uma esfera (≈ 14 g, se for de aço maciço) na ponta de uma B6 em balanço deve abaixar **6 a 11 mm**. A simulação precisa considerar o peso das peças desde a primeira versão.
5. **Confirmações para o modelo de ligações** (eram "a conferir"):
   - **GC sem RC90 = rótula**: um pórtico com GC sem RC90 e sem diagonal tomba com uma força lateral pequena (TFG, Fig. 11). É o que o programa faz desde a 1.7.1.
   - **GC + RC90 = engaste, no plano da RC90**: o balanço preso só por GC + RC90 segue a fórmula do engaste. Nos ensaios, a RC90 está sempre no plano da flexão; o plano perpendicular não foi testado. Isso reforça a leitura de que a RC90 na base engasta **só no plano dela** (como L10 entre molas).
   - **A diagonal transforma o mecanismo em estrutura rígida** (Fig. 12). Isso confirma o "só tração" com triangulação.
6. **Flambagem**: o TFG só mostra a flambagem qualitativamente (a mola curta aguenta, a longa curva). Com o EI medido, dá para estimar a carga crítica. Uma B12 rotulada nas duas pontas deve flambar com **≈ 100 g**; uma B12 em balanço (GC + RC90 embaixo, topo livre), com **≈ 25 g**, menos de duas esferas. Ver §5.
7. **O que ninguém mediu ainda**:
   - a força dos ímãs (quanto puxa antes de soltar);
   - a rigidez da RC90, da CC e da CC90;
   - a rigidez das diagonais;
   - as massas;
   - as frequências e o amortecimento.

   Esses são os ensaios da §7. Quase todos dá para fazer em casa, com o kit, uma régua, moedas e o celular.

## 1b. O que muda com a dissertação de Oliveira, 2008 (resumo)

A dissertação descreve a Maquete Estrutural de 2008, que virou o Mola. Ela **não tem nenhum número de rigidez ou de força**: compara só a **forma** da deformada do modelo com a do SAP2000 (carga de 1 kN e seção qualquer, porque só a forma interessava). Mesmo assim, traz muito para o programa:

1. **As regras de comprimento das peças estão confirmadas por outra fonte.** Na Tabela 3.1 de 2008, as molas 3, 4, 6 e 12 têm 30, 45, 74 e 162 mm, e a esfera tem 14 mm. Isso dá um módulo de **14,67 mm**, e barra = n·M − diâmetro da esfera. A nossa regra das pranchas de 2022 (n × 14,87 − 14,6) dá 30,0 / 44,9 / 74,6 / 163,8 mm. As placas (38, 53, 82, 170 mm) e as diagonais D4x6, D6x6 e D6x12 (94, 110 e 186 mm, contra 93, 112 e 185 mm pela regra) também batem, dentro de 1–2 mm. A diferença de 1,4 % no módulo (14,67 × 14,87) e na esfera (14 × 15 mm) pode ser evolução do produto ou do desenho: o T1 resolve.
2. **O modelo de ligações do programa é o mesmo do criador do kit:**
   - esfera = rótula;
   - **GC sozinha = rótula** e **GC + RC90 = engaste** (ensaios 1–15, 22–25);
   - RC90 entre molas = nó rígido;
   - **CC = viga contínua sem passar momento para a coluna** (ensaios 19 e 21);
   - placa = diafragma rígido (espaciais 4 e 8; núcleo rígido do Estudo 3);
   - diagonal = tirante que "apresenta pouca resistência à compressão".

   A dúvida "GC é rótula?" fica respondida por duas fontes independentes (Oliveira 2008 e o TFG de 2026), e a **equipe confirmou em 08/11/2026**: GC = rótula; a **RC90 trava uma direção só** (também na base), e a outra direção fica **um pouco mais rígida** (rigidez parcial fora do plano: parâmetro a medir para a 3.x). O programa trata assim desde a 1.10.4.
3. **A RC90 trava um trecho da mola, não só a ponta.** Em quase todos os ensaios com engaste, a deformada real se afasta da teórica perto da RC90: a peça, "em função da sua dimensão", deixa reto o trecho da mola que ela cobre. O efeito é maior entre mola e GC do que entre duas molas, e cresce com a carga. Para a simulação, a ponta de mola com RC90 tem um **trecho rígido** (≈ o cateto da RC90, 18 mm) e, provavelmente, uma **mola de rotação**. As contas (§2b.4) mostram que o balanço do TFG só fecha com as duas coisas juntas, ou com o comprimento flexível que o TFG supôs.
4. **As diagonais de 2008 eram "molas com a parte central retilínea"**: um fio reto com uma molinha em cada ponta. Por isso a diagonal **não é um tirante rígido**: ela estica um pouco nas molinhas. As fotos do TFG mostram molinhas parecidas nas pontas das diagonais do Mola atual. A rigidez da diagonal (T6) passa a ser importante.
5. **A GC prende na chapa por ímã** ("peça metálica cilíndrica… com ímãs na parte inferior que fazem o contato com a fundação, chapa metálica"). Então a GC pode **escorregar ou levantar**, e isso é um modo de falha.
6. **As esferas pesam muito em relação às outras peças** (conclusão 8.1): "pode ser um fator limitador", por aumentar o peso próprio. Isso confirma o item 4 acima. Em 2008, as placas eram de **MDF de 6 mm** (≈ 29 g a P6x6 e ≈ 60 g a P6x12, se ainda forem assim) e as ligações rígida e contínua eram de MDF com 3 ímãs.
7. **"A resistência… está ligada à força magnética dos ímãs; o modo de colapso do modelo não corresponde à situação real"** (8.1). O Simolar deve deixar claro que **prevê o que acontece no kit**: o ímã que solta, a GC que escorrega. Não prevê como o prédio de verdade falharia.
8. **Efeitos de segunda ordem (P-Δ e P-δ) aparecem no kit** (Estudo 3, prédio de 3 pavimentos todo engastado). Uma treliça plana longa **perde a estabilidade lateral só com o peso próprio** (Estudo 2). Por isso a 3.x precisa de análise não linear e de flambagem global em 3D, não só de Euler por barra. A dissertação cita ainda um critério de "estrutura contraventada" (ECCS: o contraventamento reduz a flexibilidade lateral em ≥ 80 %) que o programa pode calcular.
9. **Estruturas planas precisam de travamento fora do plano.** Nos ensaios de pórtico, Oliveira prendeu dois tirantes do topo até a chapa "para manter a estrutura no mesmo plano" (Fig. 4.2). O programa já acusa isso: um pórtico plano de esferas tem 3 graus de liberdade no espaço.
10. **A dissertação pedia o siMOLAdor.** Nas sugestões de trabalhos futuros (8.2): "desenvolvimento de um software para auxiliar na quantificação das peças e na montagem…, fornecendo lista de peças, planta, vistas, cortes e perspectivas da estrutura modelada". É a linha 1.x. Outra sugestão, "avaliar… as modificações necessárias para ter-se um modelo reduzido", ou seja, quantitativo, é a linha 3.x.
11. **Bateria de validação pronta**: são 29 ensaios planos, 14 espaciais e 3 estudos, com apoios, ligações e cargas descritos. Viraram os casos qualitativos da simulação em `casos-de-validacao.md`.

---

## 2. Leitura crítica do TFG

### 2.1 O que foi feito

| Ensaio | Montagem | Cargas | Resultado | Página |
|---|---|---|---|---|
| Tração (máquina universal, 4 mm/min) | mola entre garras | faixa elástica | **EA = 414,20 N**, R² = 0,9997 | 31 |
| Flexão em 3 pontos | mola sobre dois apoios do kit, vão **L = 110 mm**, carga no meio | 84,23 g (0,826 N) ×2; 132,02 g (1,295 N) | flechas 7,0 / 8,0 / 13,0 mm → **EI = 3.272 / 2.863 / 2.762; média 2.965,6 N·mm²**, CV 9,11 % | 32–33 |
| Balanço | B6 (90 mm c/c) presa em GC + RC90, carga na ponta | 0,1079 N (11 g) | flecha **8,0 mm** (teoria 8,84 mm com L = 90; 7,99 mm com L = 87) | 37–38 |
| Pórtico com bases engastadas | pilares e viga "de 70 mm", GC + RC90 na base | 40 g (0,392 N) no meio da viga | **6,0 mm** com nós de cima rotulados; **3,5 mm** "com ligações" (razão 0,58; teoria citada 0,55) | 39–41 |
| Estabilidade lateral | pórtico sem RC90 na base, sem diagonal | empurrão lateral | **mecanismo**: tomba (Fig. 11) | 41–42 |
| Diagonal | mesmo pórtico + uma diagonal | empurrão lateral | **rígido** (Fig. 12) | 42 |
| Flambagem | mola curta e mola longa entre duas GC + RC90 | compressão à mão | a curta aguenta; a longa curva (Figs. 12–13) | 43–44 |

Parâmetros nominais citados para a mola do Kit 1 (p. 34):

- fio d = 0,6 mm;
- diâmetro médio D = 3,4 mm, portanto diâmetro externo 4,0 mm;
- ≈ 112 espiras;
- aço de mola com G = 80.000 N/mm² (DIN 17223).

Os ímãs são de neodímio (p. 50).

### 2.2 O que se aproveita

- **EI = 2.966 N·mm²** como valor de referência da mola, com incerteza de ±10 %. Ao que tudo indica, vale para B4, B6 e B12 (mesmo fio). A flexão em 3 pontos, com vão de 110 mm, deve ter sido feita numa B12, porque a B6 tem 74,6 mm e não vence esse vão; o balanço foi feito com a B6. Os dois batem com o mesmo EI.
- **Ensaio do balanço** como primeiro caso de validação da simulação (V1 na §10 do plano).
- **Comprimento flexível**: os terminais magnéticos são rígidos e não fletem. Usar o comprimento da parte em espiral, e não o centro a centro, reduz o erro de 9,5 % para ≈ 0.
- **As confirmações qualitativas** (GC rótula, GC + RC90 engaste, diagonal estabiliza, flambagem das longas).
- **A ordem de grandeza das cargas "seguras"**: o autor ficou entre 11 e 40 g nos ensaios com ímã para não soltar as ligações. Só passou disso (84 e 132 g) na flexão sobre apoios, sem ímã trabalhando.

### 2.3 Erros e incoerências (não usar estes números)

| Item | O que o TFG diz | O que as contas dão | Consequência |
|---|---|---|---|
| Constante da mola livre (Riba) | k ≈ 2,96 N/mm; "EA teórico" = 296 N | G·d⁴/(8·D³·n) = 80.000·0,1296/(8·39,3·112) = **0,294 N/mm**; "EA" = **29 N** | erro de vírgula: fator 10 |
| "Fator de correção 1,4" (414/296) | atribuído aos ímãs que travam as espiras das pontas | a razão real é **414/29 ≈ 14** (ou mais, conforme o comprimento usado) | travar algumas espiras não explica 14×; a causa deve ser outra (§2.4) |
| Comprimento de referência do EA | L = 100 mm | a B6 tem 74,6 mm de peça e 89,2 mm centro a centro; a B12 tem 163,8 mm | não se sabe qual mola foi para a máquina: k fica entre 4,1 e 5,6 N/mm |
| Carga do balanço | "massa de 1 grams" | 0,1079 N = **11 g** (como na legenda da Fig. 7) | erro de digitação |
| Fórmula do balanço | δ = P·L³/(48·E·I) | o resultado 8,84 mm sai de **P·L³/(3·E·I)** (fórmula certa do balanço) | só a fórmula impressa está errada |
| Carga crítica | P_cr = π²·E·I/L_e | falta o quadrado: **π²·E·I/L_e²** | só a fórmula impressa |
| Módulo equivalente | um só E_eq, "o aço amolece 6.000 vezes" | tratando a mola como cilindro maciço de Ø 4 mm: E_eq **axial = 33 MPa**, E_eq **de flexão = 236 MPa**. Não existe um E só que sirva para as duas coisas | na simulação, guardar **EA e EI separados** (seção fictícia), nunca um E único |
| Pórtico rotulado: 6,0 mm | flecha da viga com os nós de cima rotulados | viga biapoiada de 70 mm com EI = 2.966: **0,94 mm** (B6 inteira: 1,95 mm). Para dar 6 mm, o EI teria de ser ≈ 470 | 6 vezes mais flecha do que o EI explica. Provavelmente a ligação esfera–mola cede (gira ou escorrega no ímã) |
| "Com ligações" = nós rígidos | a foto (Fig. 10) mostra diagonais em X | com carga vertical simétrica, diagonais em X quase não mudam a flecha do meio da viga | não fica claro se havia RC90 nos cantos de cima. Não usar a razão 0,58 sem repetir o ensaio |
| "4.4.5: teórico 3,5 × medido 6,0" | o texto chama 3,5 de teórico | na seção 5.2, 3,5 é medido | trocou os nomes |

### 2.4 A descoberta escondida: espiras encostadas e pré-tensão

Uma mola helicoidal livre com fio de 0,6 mm e diâmetro de 3,4 mm seria muito mole:

- k ≈ 0,3 N/mm à tração;
- EI ≈ 60–80 N·mm² à flexão, pela fórmula das molas em flexão (Timoshenko & Gere).

A mola do Mola é **14× mais rígida à tração e ≈ 40× à flexão**. Duas pistas apontam para o mesmo lugar:

1. As 112 espiras com fio de 0,6 mm ocupam **67 mm encostadas**, que é exatamente o corpo da B6 (74,6 mm menos dois terminais de ≈ 4 mm). Portanto as espiras **se tocam**.
2. Uma mola de espiras encostadas costuma ser enrolada **com pré-tensão**: as espiras apertam umas contra as outras.

Nesse tipo de mola:

| Esforço | Comportamento esperado | Para a simulação |
|---|---|---|
| Compressão | as espiras já estão encostadas: **não encurta** (fica quase rígida no eixo) até **flambar** | barra inextensível; a compressão é governada pela flambagem (EI) |
| Tração | **não estica** até vencer a pré-tensão F₀; depois estica como mola livre (≈ 0,3 N/mm) | barra inextensível até F₀. Se F₀ for maior que a força do ímã, o ímã solta antes de a mola esticar e a tração nunca deforma a mola no kit |
| Flexão | rígida enquanto as espiras do lado tracionado continuam encostadas; **amolece** quando elas abrem (momento ≈ F₀·D/2) | EI "alto" (≈ 3.000) para momentos pequenos, caindo para momentos grandes. O TFG mostra um leve amolecimento: com 1,57× a carga, a flecha cresceu 1,73× |

O ensaio T1 confirma isso em minutos: olhar a mola contra a luz, puxar com a mão e sentir o "degrau", e pendurar pesos.

---

## 2b. Leitura da dissertação de Oliveira (2008)

### 2b.1 O que foi feito

- **Objeto**: a Maquete Estrutural, em estágio de 2008. Ela tem pilares e vigas de mola, contraventamentos e tirantes, lajes e paredes de MDF, cabos (fio ou correntinha), arcos de mola curva, esferas, ligação rígida, ligação contínua e ligação de base. Todas as ligações são magnéticas.
- **Método** (cap. 4): montar, fotografar de frente com tripé e fundo preto, aplicar a carga **com o dedo** e fotografar a deformada. Depois, modelar no SAP2000 com seção tubular qualquer e carga de 1 kN, e sobrepor as imagens no Photoshop. **Nenhum deslocamento foi medido**: a comparação é só de forma ("os eixos deformados coincidem / não coincidem").
- **Ensaios**:
  - 29 planos: colunas 1–4, vigas 5–8, pórticos 9–17, viga contínua 18–21, arcos 22–25, treliças 26–29;
  - 14 espaciais: pórticos espaciais 1–8, galpão 9–13, treliça espacial 14;
  - 3 estudos: influência das ligações numa residência, com 6 configurações; arranjo e estabilidade lateral de treliças, com 4 arranjos; e efeitos de segunda ordem num prédio de 3 pavimentos, com 3 configurações;
  - 10 edificações reais remontadas (cap. 7): London Eye, Domo do Milênio, Forth Bridge, passarela estaiada, Renault Centre…
- **Escala de referência**: as molas 3, 4, 6 e 12 "representariam, a princípio, 3, 4, 6 e 12 metros" de uma estrutura metálica real (1 M ≈ 1 m), pela modulação das peças de aço e pelo limite de 12 m do transporte. No exemplo do SAP (Fig. 4.6), porém, o pórtico de 88 × 176 mm virou 3 × 6 m (1 M ≈ 0,5 m). A própria dissertação diz que a relação "não precisa ser seguida obrigatoriamente".

### 2b.2 Peças de 2008 × regras atuais

| Peça (2008) | Medida em 2008 | Regra atual (pranchas 2022) | Diferença |
|---|---|---|---|
| Esfera | Ø 14 mm | Ø 15 mm | +1 mm |
| Mola 3 / 4 / 6 / 12 | 30 / 45 / 74 / 162 mm | B3 / B4 / B6 / B12 = 30,0 / 44,9 / 74,6 / 163,8 mm | ≤ 1,8 mm |
| Módulo implícito ((peça + esfera)/n) | 14,67 mm (os quatro dão 14,67–14,75) | 14,87 mm | −1,4 % |
| Diagonal 4x6 / 6x6 / 6x12 (peça inteira) | 94 / 110 / 186 mm | 93,0 / 112,0 / 185,3 mm (cabo + 2 terminais) | ±2 mm |
| Diagonais "longas" 3x12 / 4x12 (não existem hoje) | 174 / 177 mm | 169,7 / 173,9 mm | 2008 eram 3–4 mm mais longas |
| Placas 3, 4, 6, 12 (lado) | 38, 53, 82, 170 mm | 37,3 / 52,2 / 81,9 / 171,1 mm | ≤ 1 mm |
| Espessura das placas | **6 mm (MDF)** | 4 mm (estimado) | conferir |
| Ligação rígida e contínua | MDF com 3 ímãs | RC90 e CC de plástico com ímãs | material mudou |
| Ligação de base | peça metálica cilíndrica com ímãs embaixo, sobre chapa metálica | GC | mesma função |
| Cabo | fio fino ou correntinha; liga por "mola com ímã embutido e gancho"; havia esticador (Fig. 3.17) | CABLE (corrente de bolinhas), CABLE C (mola com ímã e anel), esticador | mesma ideia do Kit 3 |
| Arcos | ½ e ¼ de circunferência | arco A6x6 do Kit 4 | não está no programa |
| Diagonais e placas da série 3 e 12x12 | 3x3…12x12; placas 3x3…12x12 | não existem nos Kits 1–3 | — |

Conclusão: a geometria do Mola é a da Maquete de 2008, com pequenos ajustes. As regras `barra = n·M − desconto` e `placa = n·M − desconto` estão certas, e o desconto da barra é praticamente o diâmetro da esfera.

### 2b.3 O que os ensaios mostram (comportamento)

| Grupo | O que acontece no kit | Consequência para o modelo |
|---|---|---|
| Coluna e viga só com esferas (ensaios 1, 5) | deformada igual à teórica de ponta a ponta | esfera = rótula perfeita, mola = viga de EI constante |
| Coluna e viga com GC + RC90 (2–4, 6–8) | parecida, mas **reta perto da RC90**; o erro cresce com a carga | trecho rígido na RC90 (§2b.4) |
| Pórtico com GC + RC90 e topo em esferas (9, 10) | coincide; o momento não passa para a viga | confirma RC90 na base e esfera no topo |
| Pórtico com GC sozinha e RC90 nos cantos (11, 12, 15) | coincide; as colunas giram na base (Fig. 5.12) | **GC = rótula** |
| RC90 entre duas molas (11, 12, 15) | erro pequeno, só com carga muito alta | RC90 entre molas ≈ rígida; o trecho rígido incomoda menos |
| Viga contínua com CC (19, 21) | a carga passa para o vão vizinho (o outro vão sobe) **sem momento na coluna** | CC liga as rotações das duas vigas; a coluna continua rotulada. "Existe um limite de carregamento… ligado à força magnética" |
| Arcos (22–25) | dois quartos de arco + CC = um arco contínuo | CC também vale em peças curvas (2.x) |
| Treliças (26–29) | sem o tirante, os nós de baixo abrem; com ele, "nenhuma deformação visível" | barras axiais são muito mais rígidas que a flexão: treliça ≈ indeformável na tela |
| Pórtico espacial com laje (4, 8) | a laje distribui a carga para o outro plano | placa = diafragma rígido |
| Galpão (9–13) | X só nas paredes trava a parede, mas não a cobertura; X na cobertura trava tudo | contraventamento só onde há diagonal; nada "por proximidade" |
| Estudo 3 (prédio de 3 pav.) | todo engastado: deslocamento grande, P-Δ e P-δ visíveis; com X ou núcleo de placas: imperceptível | não linear geométrico necessário; classificar deslocável × indeslocável |
| Estudo 2 (treliças) | viga simples com **uma esfera + um ímã** no meio: flecha grande; treliça plana longa perde estabilidade lateral **só com o peso próprio**; multiplanar não | peso próprio e flambagem lateral (global) |

### 2b.4 O trecho rígido da RC90 e o balanço do TFG

Duas leituras explicam os 8,0 mm do balanço do TFG (B6, 11 g na ponta, EI = 2.966 N·mm²):

| Hipótese | Modelo | Flecha calculada | O que falta |
|---|---|---|---|
| **H1** (TFG) | engaste perfeito, comprimento flexível 87 mm | 8,0 mm ✓ | explicar por que quase toda a mola flete, se a RC90 cobre 18 mm dela |
| **H2** (Oliveira) | trecho rígido de 7,5 (raio da esfera) + 18,3 mm (RC90) na base e 11,5 mm na ponta (terminal + raio); flexível ≈ 52 mm | 3,1 mm com engaste perfeito | para chegar a 8,0 mm, a RC90/GC precisa ceder: **mola de rotação ≈ 90 N·mm/rad (≈ 1,5 N·mm por grau)** |

A H2 combina com as fotos de 2008 (a mola sai reta da RC90) e com a observação de que "a imprecisão aumenta com a carga". Uma ligação magnética que cede faz exatamente isso. Se ela estiver certa, o momento na RC90 com 11 g já é ≈ 7 N·mm, e a RC90 deve escorregar com algumas dezenas de gramas. **O T4 e o T12 decidem**: foto do balanço (onde a mola começa a curvar?) e flecha com 3 cargas.

Para a simulação, o modelo preparado para as duas hipóteses é o mesmo: **trecho rígido de comprimento `rc90_trecho_rigido_mm` + mola de rotação `rc90_rigidez_Nmm_rad`**. A H1 é o caso particular com trecho 0 e mola infinita.

### 2b.5 As molas de 2008 tinham espiras abertas?

Nas fotos de 2008 (Figs. 3.14, 3.24), as molas paradas parecem ter **folga entre as espiras**. O texto as chama de "molas de tração e compressão". Na flexão (Fig. 3.12d), as espiras se aproximam no lado comprimido e se afastam no tracionado.

Isso **não contradiz** a hipótese da §2.4 para o Mola atual: o produto pode ter mudado de mola, e uma mola fechada também abre do lado tracionado. Mas **reforça a importância do T1**: olhar a B6 atual contra a luz. Se houver folga, a mola encurta na compressão, e o EI alto do TFG precisa de outra explicação (o ensaio deveria ser repetido). As contas de flecha do TFG com EI ≈ 3.000 (balanço de 11 g → 8 mm, que é visível na foto) mostram que o EI do Mola atual é dessa ordem, seja qual for a explicação.

### 2b.6 Limites da dissertação

- **Não há números**: nenhuma força, deslocamento ou rigidez. É uma validação de **forma**, com carga aplicada à mão.
- As peças são as de 2008 (MDF, esfera de 14 mm), parecidas com o Mola, mas não iguais.
- A comparação espacial foi feita sem sobreposição, só "a olho", porque a perspectiva do SAP2000 distorce.
- O que se tira para o programa é **qualitativo**: quais ligações transmitem o quê, onde a deformada difere da teoria e quais fenômenos o kit mostra. Isso define os testes de "forma certa" da simulação (`casos-de-validacao.md`).

---

## 3. Propriedades por peça

Notação: c/c = centro a centro das esferas; L_f = comprimento flexível (só a espiral).

### 3.1 Esfera (C) — nó

| Grandeza | Valor | Fonte | Status |
|---|---|---|---|
| Diâmetro | 15,0 mm (14 mm em 2008) | [2022]; [Oliveira] Tab. 3.1 | desenho |
| Material | aço (é atraída pelos ímãs) | site | confirmado |
| Massa | **13,9 g**: bate com uma esfera de aço maciço de 15 mm (13,87 g), o que confirma o diâmetro e o material | equipe 13/11/2026 | **pesado** |
| Massa da **ligação super leve (LC)** | **≈ 4,7 g** (65% mais leve), mesmo tamanho; vendida à parte, 12 por pacote (2.x, plano §11.7). Ímã com a **mesma força** da C (equipe 17/11) | embalagem da Mola; equipe 17/11/2026 | fabricante; pesar |
| Papel mecânico | **rótula**: as peças giram em volta dela; transmite força, não momento (a não ser com RC90, CC ou CC90) | [TFG] Fig. 11; [Oliveira] ensaios 1, 5, 9; 1.7.1; equipe 08/11/2026 | confirmado (duas fontes e a equipe) |
| Giro da ponta na esfera | pequeno, mas não zero: a face plana do ímã **rola** na esfera e a força que aperta as duas a traz de volta: ≈ (ímã + compressão) × raio = **≈ 15 N·mm/rad** sem carga; escorrega com atrito × (ímã + compressão) × raio ≈ 4,5 N·mm (§8d) | [nós] 3.1.0, conta do contato | estimado (T4) |
| Peso relativo | "elevado quando comparado ao peso de outros elementos"; pode limitar a montagem | [Oliveira] 8.1 | confirmado |

### 3.2 Barras B4, B6, B12 (molas)

| Grandeza | B4 | B6 | B12 | Fonte | Status |
|---|---|---|---|---|---|
| Centro a centro | 59,5 mm | 89,2 mm | 178,4 mm | [2022] | desenho |
| Peça em 2008 | 45 mm | 74 mm | 162 mm | [Oliveira] Tab. 3.1 | confirma a regra (±2 mm) |
| Peça (com terminais) | 44,9 mm | 74,6 mm | 163,8 mm | [2022] | desenho (B6 medida ≈ 75) |
| Espiras (se encostadas) | ≈ 61 | ≈ 111 (TFG: 112) | ≈ 260 | [nós] | estimado |
| Massa (peça inteira) | **3,3–3,4 g** | **4,7–4,8 g** | **9,0–9,1 g** | equipe 13/11/2026 | **pesado** |
| Massa por partes | 1,2 g dos dois terminais (≈ 0,6 g cada) + **0,048 g/mm** de mola (reta pelos três pesos e pelos comprimentos das peças; erro < 0,05 g) | | | [nós], das pesagens | calculado |

| Grandeza (vale para as três) | Valor | Fonte | Status |
|---|---|---|---|
| Fio | 0,6 mm | [TFG] | nominal: conferir no paquímetro |
| Diâmetro médio / externo da espiral | 3,4 / **4,0 mm** | [TFG] | nominal. **Conflito**: o desenho de 2022 usa 6,0 mm (`barra_diametro_mm`). Medir (T1) |
| Material | aço de mola trefilado; G ≈ 80.000 MPa, E ≈ 206.000 MPa | [TFG] | provável |
| **Rigidez à flexão EI** | **2.966 N·mm²** (±10 %) | [TFG] | **medido** |
| Rigidez à tração EA (= k·L₀) | 414 N, com L₀ incerto → **k ≈ 4–5,5 N/mm** | [TFG] | medido, com ressalva |
| Rigidez à compressão | quase rígida (espiras encostadas) até flambar | [nós] §2.4 | hipótese: T1 |
| Pré-tensão F₀ | **≈ 3 N** (faixa 1,7–4,2 N) | [nós] §8b | estimado (T1) |
| Comprimento flexível L_f | B6 ≈ 87 mm pelo TFG (balanço); pelas pranchas, ≤ 74,6 mm | [TFG] / [2022] | **conflito**: medir a espiral sem os terminais |
| Comportamento | inextensível na prática; flexível; flamba | [nós] | — |

### 3.3 Diagonais D4x6, D6x6, D6x12

| Grandeza | Valor | Fonte | Status |
|---|---|---|---|
| Cabo entre terminais | 82,6 / 101,6 / 174,9 mm | [2022] | desenho |
| Diâmetro do cabo | ≈ 1 mm | — | estimado |
| Peça inteira em 2008 (D4x6 / D6x6 / D6x12) | 94 / 110 / 186 mm | [Oliveira] Tab. 3.1 | confirma a regra (±2 mm) |
| Construção | fio reto com **molinha em cada ponta** ("molas com a parte central retilínea") | [Oliveira] 3.4; fotos do [TFG] | provável também no Mola atual |
| Trabalha | **só à tração**: "pouca resistência à compressão" | manual; [TFG] Fig. 12; [Oliveira] 3.4 | confirmado |
| Rigidez axial | o fio é rígido; **quem estica são as molinhas das pontas** (e o contato do ímã) | [Oliveira] | a medir (T6): importante para pórticos contraventados |
| Folga montada | quanto sobra no vão nominal (esticada ou frouxa) | — | a medir (já no `medicoes-template.csv`) |
| Massa | **D4x6 1,4 g · D6x6 1,5 g · D6x12 1,56–1,6 g** ("tirantes" pequeno, médio e grande): ≈ 1,23 g dos dois terminais (≈ 0,6 g cada, como os da mola) + ≈ 0,002 g/mm de cabo | equipe 13/11/2026 | **pesado** |

### 3.4 Placas P6x6 e P6x12

| Grandeza | Valor | Fonte | Status |
|---|---|---|---|
| Lados | 81,9 × 81,9 / 171,1 × 81,9 mm | [2022] | desenho |
| Espessura | ≈ 4 mm (6 mm em 2008) | [Oliveira] Tab. 3.1 | estimado: medir |
| Massa | **P6x6 19,6 g · P6x12 40,6–41,8 g**: as duas dão ≈ 2,9 kg/m² (a razão das massas, 2,10, é a das áreas, 2,09). Não é MDF de 6 mm (daria ≈ 29 e 60 g); se for acrílico, a espessura seria ≈ 2,5 mm, e não os 4 mm estimados | equipe 13/11/2026; [nós] | **pesado**; espessura e material a medir |
| Papel | **corpo rígido** preso **direto nas 4 esferas** pelos ímãs; no próprio plano funciona como **diafragma** (laje) ou **núcleo rígido** (parede) | [Oliveira] espaciais 4, 8 e Estudo 3; 1.7.1 | confirmado (forma) |
| Limite | a carga da laje vai direto para as esferas: não dá para ver a laje "carregar a viga" | [Oliveira] 8.1 | — |

### 3.5 Ligação de base GC e chapa G

| Grandeza | Valor | Fonte | Status |
|---|---|---|---|
| GC: Ø × altura; centro da esfera | 44 × 10,5 mm; 7,5 mm acima da chapa | [2022] | desenho |
| Papel | **rótula fixa**: a posição fica presa e a rotação é livre | [TFG] Fig. 11; [Oliveira] ensaios 11, 12, 15, 24, 25 | **confirmado por duas fontes** |
| Com RC90 | engaste no plano da RC90; nos pórticos espaciais de 2008, as bases "engastadas" parecem ter RC90 nas duas direções | [Oliveira] Figs. 5.30–5.37 | provável: duas perpendiculares = engaste completo |
| Como prende na chapa | **ímãs embaixo, sobre a chapa metálica** (2008) | [Oliveira] 3.4 | provável: medir a força (T2) |
| Massa | **GC 31,7–31,8 g**; **chapa de base G 346,3 g** (≈ 7,2 kg/m² em 267,6 × 178,4 mm: chapa de aço de ≈ 0,9 mm) | equipe 13/11/2026 | **pesado** |

### 3.6 Ligações RC90, CC e CC90

| Grandeza | RC90 | CC | CC90 | Fonte | Status |
|---|---|---|---|---|---|
| Forma | triângulo de catetos 18,3 mm, 6 mm de espessura | trapézio de 44 × 9,6 mm, pontas a 45°, com recorte em V que abraça a esfera | trapézio de 45,5 × 13 mm, com recorte em V que termina numa fenda: vai **em cruz** por cima da CC | [2022]; fotos da equipe 13/11/2026 (escala da esfera) | desenho / **conferido pela equipe (14/11)** |
| Massa | **2,2 g** | **3,0–3,075 g** | **2,975–3,0 g** | equipe 13/11/2026 ("ligação contínua (1) e (2)"; supomos (1) = CC e (2) = CC90) | **pesado** |
| Material | plástico cinza com ímãs (2008: MDF com 3 ímãs). Com 6 mm de espessura, a RC90 e a CC dão ≈ 1,45 g/cm³ contando os ímãs: o mesmo material, e a espessura de 6 mm é coerente | site; [Oliveira]; fotos e pesagens 13/11/2026 | provável |
| Trecho rígido | a RC90 deixa reta a parte da mola que ela cobre (≈ 18 mm) | — | — | [Oliveira] ensaios 2–8 | a medir (T12) |
| O que trava | o ângulo entre as duas molas **no plano dela** (L10); a torção fica livre | duas molas alinhadas: a viga fica contínua e **a coluna do mesmo nó continua rotulada** | o segundo par alinhado (X) | regras; [Oliveira] ensaios 19, 21 | equipe + 2008 |
| Rigidez à rotação | finita ("nem engaste perfeito nem rótula", [TFG] 3.3.4): **≈ 90 N·mm/rad** no plano dela (H2), ≈ 9 fora | **≈ 90 N·mm/rad** | como a CC | [nós] §2b.4, §8b | estimado (T4) |
| Momento que solta | **≈ 20 N·mm** (H2: poucas dezenas de gramas num balanço B6) | **≈ 20 N·mm** ("limite… ligado à força magnética") | como a CC | [Oliveira] 5.2.4; §2b.4, §8b | estimado (T4, T14) |
| Na base (GC + RC90) | **engaste no plano dela**: o balanço bate com a fórmula do engaste | — | — | [TFG] §5.1 | medido indiretamente |

### 3.7 Kit 3: cabo, acessórios e enrijecedor

| Grandeza | Valor | Fonte | Status |
|---|---|---|---|
| Cabo (corrente de bolinhas): passo, bolinha, rolo | **3,31 mm** (80 bolinhas em 26,5 cm); 2,4 mm; 3.350 mm | equipe 13/11/2026; site | medido / estimado |
| Massa do cabo | **≈ 15 g/m**: corrente de bolinhas nº 3 (2,4 mm) pesa ≈ 0,16 oz por pé; teto, com bolinha de aço maciça: 17 g/m (302 bolinhas de 56,8 mg por metro) | catálogo de correntes; [nós] | estimado (T0: pesar o rolo e dividir por 3,35 m) |
| Massa dos acessórios | CABLE C ≈ 1,0 g (terminal de mola ≈ 0,6 g + anel); CABLE CLIP C ≈ 0,2 g; M CABLE CLIP C ≈ 0,5 g; anel pequeno ≈ 0,5 g, médio ≈ 1,0 g | [nós] | estimado (T0) |
| Massa do enrijecedor | BS6 ≈ 2,25 g, BS12 ≈ 4,94 g: tubo de policarbonato Ø 9/7 mm (25,1 mm² × 1,2 g/cm³ = 0,030 g/mm) no comprimento da mola | [nós] | estimado (T0) |
| Trabalha | só à tração; frouxo não segura | manual | confirmado |
| Rigidez axial | alta (aço); o que cede são os clips e a CABLE C: **EA ≈ 500 N** (≈ 5 N/mm num pedaço de 100 mm) | [nós] | estimado (T9) |
| Força que solta o clip / a CABLE C | ? | — | a medir (T9) |
| Enrijecedor (tubo transparente Ø ≈ 9 mm) | EI de um tubo de policarbonato Ø 9/7 mm ≈ 490.000 N·mm², **≈ 165× a mola** (Ø 8/6,5: ≈ 90×) | [nós] | estimado: na conta, a mola enrijecida vira **barra rígida** |

### 3.8 Ímãs (todas as ligações)

| Contato | Força para arrancar (puxando no eixo) | Força para escorregar (de lado) | Status |
|---|---|---|---|
| Mola × esfera | **≈ 1,5 N (150 g)** | **≈ 0,3 N (30 g)** | estimado (§8b); a medir (T2), **prioridade alta** |
| Diagonal × esfera | ≈ 1,5 N (mesmo terminal da mola) | ≈ 0,3 N | estimado; T2 |
| RC90 × esfera / × mola | ≈ 1,5 N | — | estimado; T2/T4 |
| Placa × esfera (um canto) | ≈ 0,8 N | — | estimado; T2 |
| GC × chapa | ≈ 5 N (500 g) para levantar | ≈ 1 N (100 g) | estimado; T2 |
| CABLE C × esfera | ≈ 1,5 N | — | estimado; T9 |

Material: neodímio [TFG]. Sem esses números, a simulação não sabe dizer **o que solta primeiro**, que é o colapso mais comum no kit.

---

## 4. Ligações: do modelo de hoje ao da simulação

| Ligação | Hoje (1.x, cinemático) | Evidência | Modelo proposto (3.x) | Falta |
|---|---|---|---|---|
| Esfera | rótula | [TFG] Fig. 11; [Oliveira] 3.4 e ensaios 1, 5, 9 | nó com 3 deslocamentos; cada ponta de mola tem rotação própria | força do ímã (arranca/escorrega) |
| Mola | distância fixa | §2.4 | viga inextensível (ou EA alto) com **EI = 2.966** | F₀; EI para momentos grandes |
| RC90 entre molas | trava o ângulo no plano dela | regras L10; [Oliveira] ensaios 11–17 | **trecho rígido** (≈ 18 mm) em cada mola + mola de rotação **só no eixo normal ao plano dela**, rigidez k_RC90 e momento de deslizamento | trecho, k_RC90, M_solta (T4, T12) |
| RC90 na base | engasta (`RC90_BASE_ENGASTA = true`) | [TFG] balanço e pórtico; [Oliveira] ensaios 2–10, 13, 14 e pórticos espaciais | **engaste no plano dela** com trecho rígido; duas RC90 em planos perpendiculares = engaste completo. É a ligação que mais "cede" em 2008 | confirmar com a equipe; k na base (T4) |
| CC | colinear | [Oliveira] ensaios 19, 21, 22, 24 | continuidade da flexão entre as **duas molas alinhadas**; as outras molas do nó (a coluna) continuam rotuladas | rigidez; força que solta (T14) |
| CC90 | trava também o ângulo com o par da CC | — | idem para o segundo par; o ângulo entre os pares fica a confirmar | rigidez, regra |
| GC | fixa | [TFG] Fig. 11; [Oliveira] 3.4 (ímãs sobre a chapa metálica) | apoio de 3 deslocamentos presos, rotação livre; verificar arrancamento e escorregamento pela reação | força na chapa (T2) |
| Placa | corpo rígido | [Oliveira] espaciais 4, 8; Estudo 3 | corpo rígido de 6 graus, preso aos cantos por "molas de ímã" | massa; escorregamento |
| Diagonal | só tração | [TFG] Fig. 12; [Oliveira] 3.4 e ensaios 27, galpão 11–13 | barra só de tração (desliga quando comprimida) com rigidez das **molinhas das pontas** em série com o fio | rigidez das pontas, folga (T6) |
| Cabo do Kit 3 | só tração, comprimento em bolinhas | manual | idem; frouxo de verdade (com barriga) na 3.5 | rigidez dos clips (T9) |
| Anel | nó só de cabos, posição do usuário | — | posição de **equilíbrio** (busca de forma) | — |
| Enrijecedor | — | [nós] | mola com EI × 100 (ou rígida) | EI (T11) |

---

## 5. Números de referência (estimativas com EI = 2.966 N·mm²)

Servem para a equipe ter noção de grandeza e para os testes automáticos da simulação. Ao lado de cada um, o ensaio que confere.

### 5.1 Flambagem (Euler, P_cr = π²·EI/(K·L)², em gramas-força)

Faixa: o menor valor usa o comprimento centro a centro; o maior usa só a peça.

| Barra | Rotulada nas duas pontas (K = 1) | Engaste + rótula (K = 0,7) | Engaste nas duas (K = 0,5) | Em balanço: GC + RC90 e topo livre (K = 2) |
|---|---|---|---|---|
| B4 | 840–1.480 g | 1.720–3.020 g | 3.370–5.930 g | 210–370 g |
| B6 | 375–535 g | 765–1.095 g | 1.500–2.140 g | 95–135 g |
| B12 | **95–110 g** | 190–225 g | 375–445 g | **23–28 g** |

Leitura prática:

- Um pilar B12 em balanço flamba com menos de duas esferas no topo.
- A B12 rotulada aguenta umas 7 esferas.
- A flambagem é o limite principal das B12; a B4 quase nunca flamba antes de o ímã soltar.

Conferir com o ensaio T5. Atenção: se a pré-tensão (§2.4) amolecer a mola em flexão, os valores reais ficam menores.


**No programa (3.0.0):** a flambagem do conjunto sai do autovalor (K + λ·K_G)·φ = 0, com a força normal da estática em cada mola e nos trechos retos das pontas. Ela pega o balanço e o deslocamento lateral, que a conta de cada mola (pontas travadas de lado) não pega. O pilar B12 em balanço (GC + duas RC90) dá **30,6 g**: o trecho flexível, mais a mola de rotação da RC90 (175 N·mm/rad) em série. A faixa acima (23–28 g) supunha engaste perfeito e o comprimento inteiro. Quando o T5 medir, comparar com esse número.
### 5.2 Flechas

| Situação | Conta | Estimativa |
|---|---|---|
| B6 em balanço (GC + RC90) com 11 g na ponta | P·L_f³/(3·EI), L_f = 87 | **8,0 mm** (TFG mediu 8,0) |
| B6 em balanço com **uma esfera na ponta** (peso próprio) | idem com 13,9 g, L_f = 75–89 | **6–11 mm** (T3) |
| B6 biapoiada em duas esferas, 40 g no meio | P·L³/(48·EI), L = 75–89 | 1,1–2,0 mm, mais o que a ligação ceder |
| B12 biapoiada, 40 g no meio | L = 164–178 | 12–16 mm |

### 5.3 Dinâmica (frequência própria, f = √(k/m)/2π)

| Situação | Rigidez | Massa | Frequência |
|---|---|---|---|
| B6 em balanço com uma esfera na ponta | 3·EI/L³ = 12,5–21,4 N/m | ≈ 14,5 g | **≈ 5–6 Hz** |
| Pórtico B6 com GC + RC90 nas bases, oscilando de lado | 2 × 3·EI/h³ ≈ 25 N/m | ≈ 31 g (2 esferas + viga) | **≈ 4,5 Hz** |

São frequências fáceis de filmar (câmera lenta do celular, 120–240 quadros/s), ver T7. O amortecimento não tem estimativa: o aço quase não amortece, mas o atrito entre espiras encostadas e nos ímãs deve amortecer. É preciso medir.

### 5.4 A mesa do ensaio da competição (vídeo da equipe, 20/12/2026)

O ensaio da competição está descrito no plano, §10.0: tampo sobre molas, que só anda para o lado, e uma bola que desce a rampa e bate no meio da lateral menor. A equipe mandou um vídeo da competição ABECE Mola 2026: 30 s, 1280 × 720, 30 quadros/s, câmera na mão, com **5 batidas** da mesma torre de ≈ 6 pavimentos.

**Método.** Pontos do tampo de cima e da base fixa foram rastreados quadro a quadro (fluxo óptico, com conferência de ida e volta). A diferença entre os dois tira o tremor da câmera. Em cada batida, o deslocamento no eixo da batida foi ajustado a uma oscilação amortecida.

| Batida (s no vídeo) | Frequência | Amortecimento ζ | Pico a pico na tela |
|---|---|---|---|
| 12,6 | 3,51 Hz | 9,7 % | 3,7 px |
| 17,3 | 3,51 Hz | 9,6 % | 4,2 px |
| 21,4 | 3,47 Hz | 9,6 % | 3,7 px |
| 25,1 | 3,41 Hz | 11,6 % | 4,2 px |
| 29,4 | 3,47 Hz | 10,3 % | 4,2 px |
| **Conjunto** | **≈ 3,5 Hz** | **≈ 10 %** | ≈ 4 px ≈ **10 mm** |

- **Escala.** A chapa tem 356,8 mm no eixo da batida e ocupa ≈ 142 px, o que dá ≈ 2,5 mm/px (±30 %, pela perspectiva). A amplitude do tampo é de ≈ 5 mm, com velocidade máxima ≈ 0,11 m/s e aceleração máxima ≈ 2,4 m/s² (≈ 0,25 g).
- **Status: medido em vídeo**, para o conjunto mesa + aquela torre. A frequência é confiável (cinco batidas iguais). O amortecimento inclui a energia que passa para a torre, então o da mesa sozinha deve ser menor. A amplitude vale como ordem de grandeza.
- **A torre.** O topo balança em relação ao tampo com amplitude parecida (≈ 10–15 mm pico a pico), primeiro em oposição de fase ao tampo, numa frequência próxima (≈ 3,3 Hz), e **continua oscilando depois que a mesa para** (≈ 1 s). Isso indica que a torre tinha a primeira frequência perto da frequência da mesa, ou seja, estava perto da ressonância.
- **A rigidez das molas da mesa** sai de k = (2π·f)²·M_total, quando se souber a massa: com 2 kg no total, por exemplo, dá ≈ 970 N/m.
- **Ainda não dá para separar** a massa do tampo, a massa e a velocidade da bola nem a restituição. O vídeo mostra uma bola metálica pequena, de tamanho parecido com o de uma esfera do kit, mas sem escala segura. É o ensaio T15.

**Na aba Física** (desde 2.0.0-beta.27, grupo "Ensaios", usados pelo ambiente de ensaios do Simolar, regras M7–M9):

- **Mesa:** `mesa_massa_g` 2100 (estimado: chapas pesadas + tampo); `mesa_rigidez_N_m` 1209 (calculado: (2π·3,5)² × 2,5 kg, o tampo mais a torre do vídeo, ≈ 0,4 kg); `mesa_amortecimento_fracao` 0,10 (medido em vídeo).
- **Bola e rampa:** `bola_massa_g` 100 e `bola_altura_mm` 250 (padrões da tela; com eles, a amplitude dá ≈ 4 mm, a do vídeo); `bola_restituicao` 0,5 (estimado: aço contra madeira); `rampa_angulo_graus` 30; `rampa_fator_giro` 0,8 (bola numa cantoneira em V de 90°: 2/5·(r/r_e)² com r_e = r·cos 45°; num plano seria 0,4).
- **Vento:** `vento_densidade_ar_kg_m3` 1,1 (ar a ≈ 22 °C a 760 m, São Paulo); `vento_cd_barra` 1,2 (cilindro com espiras, Re ≈ 10³); `vento_cd_esfera` 0,5; `vento_cd_placa` 1,2 (placa plana de frente).

---

## 6. Como o modelo físico "falha" (o que a simulação precisa prever)

| Modo | Quando acontece | Como calcular | Parâmetro que falta |
|---|---|---|---|
| **Mecanismo** (tomba sem resistir) | faltam vínculos | graus de liberdade: **já existe (1.7)** | — |
| **Flambagem** de uma mola comprimida | N > P_cr | Euler por barra, com o comprimento efetivo pelo tipo de ponta; depois, flambagem global (autovalor) | EI na compressão; vínculos da RC90 |
| **Ímã solta** (a ponta descola) | tração na ponta > força do ímã | esforço normal na ponta da barra | força de arrancamento (T2) |
| **Ponta escorrega** na esfera | cortante > atrito do contato | cortante na ponta | força de escorregamento (T2) |
| **RC90 / CC cede** | momento > momento de deslizamento. Em 2008: "existe um limite de carregamento… ligado à força magnética dos ímãs" para a CC | momento na ligação | M_solta (T4, T14) |
| **GC escorrega ou levanta** da chapa | reação horizontal/vertical > força da GC | reações | T2 |
| **Diagonal / cabo frouxo** | ficaria comprimido | barra só de tração (desliga) | folga montada |
| **Flambagem lateral** de treliça plana longa | só com o peso próprio (Estudo 2 de 2008) | flambagem global em 3D (autovalor), não por barra | — |
| **Deslocável demais** (P-Δ) | pórtico só com ligações rígidas, carga lateral (Estudo 3) | não linear geométrico; classificação deslocável × indeslocável | — |
| **Deformação exagerada** | flecha visível demais (vale como "estado de serviço" didático) | flecha / vão | limite a combinar com a equipe |

---

## 7. Ensaios para a equipe (sem laboratório)

Material:

- o kit;
- régua de aço e papel milimetrado colado atrás da montagem;
- paquímetro;
- balança de cozinha (1 g);
- moedas ou porcas como pesos (**pese cada uma**);
- copinho plástico com fio para pendurar;
- celular com câmera lenta.

Para ler as flechas, fotografe de frente, com a câmera longe e com zoom (menos distorção). Repita cada medida 3 vezes, de preferência com peças diferentes.

Registro: `docs/ensaios-template.csv` (uma linha por leitura). Fotos: o método de Oliveira (2008) serve de modelo: câmera no tripé, de frente, fundo escuro e liso, luz uniforme, e a mesma foto antes e depois da carga.

| # | Ensaio | O que fazer | Alimenta | Prioridade |
|---|---|---|---|---|
| **T0** | Massas | ~~Kits 1 e 2 e chapa~~ **feito em 13/11/2026** (§3). Falta o Kit 3: o rolo de cabo (dividir por 3,35 m), CABLE C, clips, anéis e enrijecedores | peso próprio, dinâmica | baixa (falta só o Kit 3) |
| **T1** | A mola é fechada? | Olhar a B6 contra a luz (as espiras se tocam?); medir o diâmetro externo e o fio; contar as espiras em 10 mm; medir o comprimento só da espiral. Pendurar a B6 pela esfera de cima e ir pondo peso no copinho: anotar o alongamento a cada 20 g até soltar. Há um peso abaixo do qual ela não estica (pré-tensão)? | §2.4, EA, F₀, L_f, diâmetro (conflito 4 × 6 mm) | **alta** |
| **T2** | Força dos ímãs | Arrancamento: esfera presa (na GC); pendurar o copinho na ponta da mola, na vertical, e pôr peso até soltar. Repetir com diagonal, RC90 e placa. Escorregamento: mesma ideia, puxando de lado. GC: puxar para cima e de lado sobre a chapa | modo de falha "ímã solta" | **alta** |
| **T3** | Balanço com peso próprio | GC + RC90, B6 na horizontal, uma esfera na ponta; medir quanto a ponta abaixa. Depois com 1, 2 e 3 moedas no copinho. Repetir com a B4 e a B12 | EI (confere o TFG), L_f, linearidade | **alta** (é o primeiro caso de validação) |
| **T4** | Rigidez da RC90 e da CC | (a) Balanço do T3 com a mola presa numa **esfera** + RC90 (não na GC) e a esfera presa por uma GC. (b) Pórtico de duas B6 com RC90 no canto, carga na ponta; comparar a flecha com a conta de barras perfeitamente engastadas. O excesso é a ligação cedendo. Pôr peso até a RC90 escorregar | k_RC90, M_solta | média |
| **T5** | Flambagem | B12 vertical entre GC (embaixo) e esfera (em cima), com uma placa ou copinho apoiado no topo; ir pondo peso até curvar. Repetir com GC + RC90 embaixo e com B6. Anotar o peso em que a mola "dobra" | P_cr; confere a §5.1 | média |
| **T6** | Diagonal | Pórtico B6 com GC sem RC90 + uma diagonal; puxar o topo de lado com o copinho por um fio (passando sobre a borda da mesa) e medir o deslocamento. Medir a folga da diagonal no vão | EA_d, folga | média |
| **T7** | Frequência e amortecimento | Montagem do T3 com uma esfera na ponta: dar um toque e filmar em câmera lenta com a régua atrás. Contar as oscilações por segundo e quanto cai a amplitude a cada ciclo. Repetir no pórtico do TFG (GC + RC90, viga B6) | dinâmica (§5.3) | média |
| **T8** | Pórtico do TFG | Repetir com B6: pilares com GC + RC90, viga apoiada nas esferas, 40 g no meio; depois com RC90 nos dois cantos de cima | V3; ligação esfera–mola | baixa |
| **T9** | Cabo do Kit 3 | Pendurar pesos num pedaço de 30 bolinhas preso por CABLE C + clip: alongamento e peso que solta | cabo, clips | baixa |
| **T10** | Placa como contraventamento | Pórtico sem diagonal com uma placa vertical no vão; empurrar de lado até escorregar | placa no plano | baixa |
| **T11** | Enrijecedor | Balanço do T3 com a B6 enrijecida | EI enrijecida | baixa |
| **T12** | Onde a mola começa a curvar (RC90) | Balanço do T3 com 2 ou 3 moedas: foto de perfil, bem de perto, com o papel milimetrado atrás. Medir o trecho reto junto da RC90 e a inclinação da mola logo na saída dela | trecho rígido e mola de rotação da RC90 (§2b.4: H1 × H2) | **alta** (junto com o T3) |
| **T13** | Pórtico com GC sozinha | Pórtico B6–B12–B6 com RC90 só nos cantos de cima e GC sem RC90; empurrar o topo de lado: as colunas giram na base (como na Fig. 5.12 de 2008)? | confirma GC = rótula no kit atual | média (2 min) |
| **T15** | Mesa da competição | Pesar o tampo com as duas chapas (sem torre). Pesar e medir cada bola da gama de ensaios e anotar as alturas de soltura e o comprimento e a inclinação da rampa. Filmar a batida **sem torre**, de lado, com uma régua presa à base e em câmera lenta (120–240 quadros/s): dá a frequência e o amortecimento só da mesa, a velocidade da bola antes e depois da batida (restituição) e o deslocamento do tampo em mm. Um vídeo por bola, na menor e na maior altura | mesa e bola (§5.4; plano §10.0) | **alta** (não precisa do kit, só da mesa) |
| **T14** | Viga contínua com CC | Três GC com colunas B6 e duas B12 em linha; CC na esfera do meio; peso no meio de um vão: o outro vão sobe? Ir pondo peso até a CC soltar | CC (continuidade e limite), como os ensaios 19 e 21 de 2008 | média |

---

## 8. Onde os números vão morar

**Feito na 2.0.0-beta.26.** Os números estão na aba **Física** de `data/parametros.xlsx` (uma linha por parâmetro: valor, unidade, grupo, descrição, fonte, status e ensaio). `npm run dados` os leva ao `catalog.json` (nas `settings`, e a lista `physics` com fonte, status e ensaio), e as **Configurações › Física** mostram cada um com o status ("medido", "estimado"; "seu valor" quando a equipe troca) e deixam calibrar. As massas ficam na aba Peças ("Massa (g)"), com a coluna nova **"Massa: status"** (pesado, estimado ou fabricante). Quando a equipe medir: trocar o valor nas Configurações para testar e, para virar o padrão do programa, na planilha, com o status "medido" e a fonte (o ensaio e a data).

| Parâmetro | Valor | Status | Ensaio |
|---|---|---|---|
| `mola_EI_Nmm2` | 2.966 N·mm² | medido [TFG] | T3 confere |
| `mola_k_tracao_N_mm` | 4,5 N/mm | medido com ressalva [TFG] | T1 |
| `mola_pretensao_N` | 3 N | estimado (§8b) | T1 |
| `mola_terminal_mm` | 3,8 mm (comprimento flexível = peça − 2 × terminal) | estimado | T1 |
| `enrijecedor_fator_EI` | 165 × | estimado (§3.7) | T11 |
| `ima_mola_esfera_N` / `_lateral_N` | 1,5 / 0,3 N | estimado (§8b) | T2 |
| `ima_diagonal_esfera_N`, `ima_rc90_N`, `ima_cable_c_N` | 1,5 N | estimado | T2, T4, T9 |
| `ima_placa_canto_N` | 0,8 N | estimado | T2 |
| `gc_chapa_arrancar_N` / `gc_chapa_escorregar_N` | 5 / 1 N | estimado | T2 |
| `rc90_trecho_rigido_mm` | 18,3 mm (H2) | estimado (§2b.4) | T12 |
| `rc90_rigidez_Nmm_rad` | 90 N·mm/rad (H2) | estimado (§2b.4) | T4 |
| `rc90_rigidez_fora_Nmm_rad` | 9 N·mm/rad (≈ 10 %) | estimado (equipe 08/11: "um pouco mais rígida") | T4 |
| `rc90_momento_solta_Nmm` | 20 N·mm | estimado (§2b.4) | T4 |
| `cc_rigidez_Nmm_rad` / `cc_momento_solta_Nmm` | 90 N·mm/rad / 20 N·mm | estimado (mesma ordem da RC90) | T14 |
| `diagonal_rigidez_N_mm` / `diagonal_folga_mm` | 2 N/mm / 0,5 mm | estimado | T6 |
| `cabo_EA_N` | 500 N | estimado | T9 |
| `amortecimento_fracao` | 0,03 | estimado | T7 |
| Massas do Kit 3 (aba Peças) | cabo 15 g/m; CABLE C 1,0; CLIP-C 0,2; MCLIP-C 0,5; anéis 0,5/1,0; BS6 2,25; BS12 4,94 g | estimado (§3.7) | T0 |

## 8b. Como as estimativas foram feitas (2.0.0-beta.26)

A equipe vai ficar um tempo sem o kit. Para a simulação (3.1) não esperar, cada número que faltava ganhou uma estimativa com a conta à vista. Todas são de **ordem de grandeza**: servem para a simulação dar respostas com o "≈" e a faixa de incerteza (plano §10.3, 3.6), não para afirmar valores.

- **Pré-tensão da mola (3 N).** Mola de tração de espiras fechadas, fio d = 0,6 mm e diâmetro médio D = 3,4 mm (índice D/d ≈ 5,7). Nessas molas, a tensão inicial de enrolamento fica, em geral, entre 70 e 170 MPa para esse índice; F₀ = τᵢ·π·d³/(8·D) dá **1,7 a 4,2 N**. O amolecimento à flexão visto no TFG começa com momento ≈ 10 N·mm, e M ≈ F₀·D/2 dá F₀ ≈ 6 N: a mesma ordem. Ficou 3 N (≈ 300 g).
- **Terminal da mola (3,8 mm).** 112 espiras × 0,6 mm = 67 mm de espiral encostada na B6 de 74,6 mm: sobram ≈ 7,6 mm, ≈ 3,8 mm em cada ponta.
- **Ímãs (1,5 N mola × esfera).** Um superímã de Ø 4 × 2 mm N45 segura ≈ 4,1 N (420 g) contra aço plano e grosso, e o fabricante dá ≈ 0,83 N (85 g) para deslizar (supermagnete S-04-02-N). O terminal da mola deve ter um ímã dessa ordem. Contra a esfera de Ø 15 mm o contato é quase um ponto: a força cai para 30–50 % → **1,2 a 2 N**; ficou 1,5 N (≈ 150 g). Escorregar: ≈ 20 % disso, como na razão do fabricante → 0,3 N. Conferências de bom senso: uma esfera pendurada numa mola (≈ 19 g) segura com folga; um canto de placa P6x6 leva ≈ 5 g. A diagonal e a CABLE C têm terminal do mesmo tamanho (a diagonal pesa o mesmo nas pontas): o mesmo valor. A placa tem ímã de ≈ Ø 3 mm no chanfro: 0,8 N.
- **GC na chapa (5 N para levantar).** Ímãs embaixo da GC sobre uma chapa de aço de ≈ 0,9 mm (pela massa da chapa). Chapa fina satura e segura bem menos que o valor do catálogo (medido em aço grosso). Ficou 5 N (≈ 500 g) e 1 N para escorregar.
- **RC90 (trecho reto 18,3 mm, 90 N·mm/rad, solta com 20 N·mm).** É a hipótese H2 da §2b.4: as fotos de Oliveira mostram a mola saindo reta da RC90 (o trecho é o cateto), e só com uma mola de rotação de ≈ 90 N·mm/rad o balanço do TFG dá os 8,0 mm medidos. Com 11 g na ponta, o momento na RC90 já é ≈ 7 N·mm, e a RC90 deve escorregar com algumas dezenas de gramas: ≈ 30 g × 70 mm ≈ 20 N·mm. Fora do plano dela, "um pouco mais rígida" (equipe, 08/11): 10 %.
- **CC (90 N·mm/rad, 20 N·mm).** Sem dado próprio; também é magnética e tem a mesma ordem de tamanho da RC90.
- **Diagonal (2 N/mm, folga 0,5 mm).** O fio é rígido; quem estica são as molinhas das pontas, em série. A mola inteira (fechada) tem ≈ 4,5 N/mm; duas molinhas curtas e abertas em série devem ficar na mesma ordem ou abaixo.
- **Amortecimento (3 %).** O aço quase não amortece; o atrito entre as espiras encostadas e nos contatos magnéticos amortece. Estruturas com ligações por atrito costumam ficar em 1–5 %.
- **Massas do Kit 3** (§3.7): cabo pelo catálogo de correntes de bolinhas; acessórios pelo tamanho; enrijecedor pela seção do tubo.

**O que muda quando a equipe medir:** nada no programa além do número. A ordem dos ensaios continua a da §7 (T1, T2, T3 e T12 primeiro).


### 8c. Revisão com o cálculo (2.0.0-beta.29, 21/12/2026)

Com o cálculo da estrutura pronto (plano §10.8), algumas estimativas foram conferidas e corrigidas.

| Parâmetro | Antes | Agora | Por quê |
|---|---|---|---|
| `rc90_rigidez_Nmm_rad` | 90 | **175** | Calibrado no balanço do TFG: a parte flexível dá 3,1 mm e o resto, 4,9 mm, é a RC girando 0,055 rad com 9,6 N·mm. A conta antiga errou um fator 2. Com 175, o cálculo dá 7,9 mm (V1: 8,0 ± 10 %) |
| `cc_rigidez_Nmm_rad` | 90 | **175** | A mesma da RC90 |
| `rc90_rigidez_fora_Nmm_rad` | 9 | **18** | Continua 10 % da rigidez no plano |
| `diagonal_folga_mm` | 0,5 | **0** | Com folga, a torre ficava solta até a diagonal esticar. A diagonal tem o comprimento do vão, e as molinhas das pontas a deixam justa. Medir no T6 |
| `ima_mola_esfera_N`, `ima_diagonal_esfera_N`, `ima_rc90_N`, `ima_cable_c_N` | 1,5 | **2,0** | 50 % do catálogo do Ø4×2 N45 (4,12 N), o topo da faixa 30–50 %. Com 1,5 N, a torre do vídeo não teria aguentado as batidas |
| `ima_mola_esfera_lateral_N` | 0,3 | **0,4** | 20 % da tração |
| `gc_chapa_arrancar_N` / `gc_chapa_escorregar_N` | 5 / 1 | **6 / 2** | Os ímãs da GC encostam por inteiro na chapa (contato plano, ≈ 3 × 4,1 N de catálogo), com metade perdida pela chapa fina. Escorregar fica em ≈ 1/3 |

Parâmetros **novos**, todos estimados:

- `mola_EA_efetiva_N` 20 000 N: a mola quase não muda de comprimento antes de o ímã soltar;
- `atrito_contato` 0,3: aço com aço;
- `placa_contato_normal_N_mm` 200 e `placa_contato_lado_N_mm` 40: o canto da placa não é infinitamente rígido; senão, a placa puxaria para si a carga das paredes;
- `bola_contato_ms` 3 ms: a batida aço × madeira.

**O que decide os resultados:** os **ímãs** (T2) e a **rigidez da RC90** (T4 e T12). A deformada já está calibrada no único ensaio com número (V1). Os rompimentos dependem dos limites dos ímãs, que só a equipe pode medir.

### 8d. Giro na esfera, mola flambada e canto de placa (3.1.0, 23/12/2026)

A revisão com a torre "abece-risole" da equipe (1,66 kg, 7 pavimentos) mostrou três coisas que o cálculo da 2.0.0-beta.29 tratava de um jeito só:

**1. A esfera não é uma rótula perfeita.** A ponta da mola é um ímã de face plana (Ø 4 mm) encostado na esfera (Ø 15 mm) num ponto. Para a mola girar em volta do centro da esfera, a face teria de escorregar (o atrito segura até μ·F·r); o caminho mais fácil é a face **rolar** na esfera. Rolando um ângulo θ, o ponto de contato sai do centro do ímã r·θ, e a força que aperta as duas (o ímã F, mais a compressão C da mola) passa a fazer um momento (F + C)·r·θ que traz a face de volta. Então:

- rigidez do giro: **k = fator × (F + C) × r**, com F = `ima_mola_esfera_N` (2 N) e r = 7,5 mm: **≈ 15 N·mm/rad** sem carga (a RC90 tem 175);
- escorrega com **μ × (F + C) × r** (`atrito_contato` 0,3): ≈ 4,5 N·mm sem carga;
- `esfera_giro_fator` = 1 (estimado; 0 volta à rótula perfeita). A parte da compressão cresce com a carga, então entra na flambagem do conjunto, e não em K.

**O que isso muda:** a esfera no meio de uma coluna (duas molas alinhadas) deixa de flambar com carga zero e passa a segurar ≈ F·r/(L − r) ≈ 0,18 N numa B6. Um cubo de B6 sem diagonal fica de pé com o peso dele, mas dois pavimentos empilhados não ficam. Um pórtico de esferas tomba para fora do plano com o peso próprio (0,89×) e para o lado com menos de 30 g. Isso combina com o TFG (o pórtico sem RC90 tomba) e com a equipe (a GC é rótula para a estaticidade). **Atenção:** o TFG viu a viga do pórtico de esferas descer **mais** do que a conta de viga rotulada (§2.3). Isso indica que a ponta também **escorrega** (translação), o que este giro não pega. Os dois vão para o T4.

**2. A mola que flamba não quebra.** Ela fica curva e segura só a carga de flambagem: pela elástica, a carga quase não sobe enquanto ela encurta (ΔN ≈ Pcr·Δ/(2L), uma fração Pcr/(2·EA) da rigidez de reta). Na risole, as quatro B12 de baixo recebem 1,55 N com o peso próprio, acima dos 1,21 N de Euler: elas ficam curvas e o resto vai para as placas P6x12 das paredes. Antes, o Simolar dizia que rompia.

**3. O canto de placa escorrega e segura.** O ímã do canto segura de lado ≈ 0,16 N, mais o atrito. Na batida da mesa (≈ 5 g no tampo por 3 ms), as placas de baixo são o caminho mais rígido até o 1º pavimento, e o canto passa do limite. Escorregar o canto é estado (segura com o atrito); rompe o ímã que descola. No ensaio no tempo, só rompe o que passa do limite por mais de 10 ms: um ímã que passa do limite só durante a batida anda centésimos de milímetro.

**Resultado com a risole** (as estimativas de hoje):

| Situação | Antes (3.0.2) | Agora (3.1.0) |
|---|---|---|
| Peso próprio | "não fica de pé, 100000 %" | não fica de pé: **tomba com 0,26×** o peso; os pavimentos 42–60 tombam em X (só as ligações seguram) |
| Com as sugestões de "O que segura" (≈ 20 D6x6 em X nos pavimentos 42–60) | — | fica de pé, flamba com **1,45×** o peso; 8 B12 curvas |
| Mesa (bola 100 g, 250 mm), travada | parava em 0 s | roda até um ímã de uma B6 da aba descolar (0,02 s pelo lado A; 0,15 s pelo D) |
| Flambagem do conjunto | a iteração dava 1,48 com K − K_G não positiva | conferida pela fatoração (bisseção quando a iteração não confirma) |

O que mais decide: **`esfera_giro_fator`** (com 3, a risole sem diagonais ficaria de pé). Se a equipe montar a risole e ela ficar de pé, o giro é maior do que a conta: subir o fator até bater (T4: pendurar peso na ponta de uma B6 presa numa esfera, sem RC, e medir o ângulo).

### 8e. Revisão das contas (3.2.4, 26/12/2026)

**1. O giro na esfera com compressão vale o dobro.** Rolando um ângulo θ, o contato sai r·θ do eixo da mola: a compressão C faz um momento C·r·θ que traz a ponta de volta (é o que a 3.1.0 contava). Mas a própria mola também anda r·θ para o lado em que encostou, e a parte reta de raio r deixa de desestabilizar. É a conta clássica do bloco sobre um cilindro: em pé enquanto a metade da espessura é menor que o raio. Com o giro em volta do centro da esfera, isso pede **k = fator × (F + 2C) × r**. Uma coluna de duas B6 com uma esfera no meio, sem CC, segura 2F·r/(L − 4r) ≈ 0,5 N (≈ 52 g).

**2. A ponta com RC90 também está encostada na esfera.** No plano em que a RC90 não trava, a ponta tem o mesmo giro de uma ponta sem ligação, mais o pouco da RC fora do plano. Antes, pôr uma RC90 soltava a mola no outro plano.

**3. Flambagem de cada mola, no plano mais fraco** (N; entre parênteses, gramas):

| Mola | Rótula perfeita | GC e esfera, com o giro (M14) | Antes (3.2.3), sem ligação | Antes, RC90 nas duas pontas |
|---|---|---|---|---|
| B4 | 9,0 (915) | depende do que há em volta | 21,5 | — |
| B6 | 3,8 (385) | idem | 6,6 | — |
| B12 | 0,92 (94) | 1,22 (124) | 1,21 | 3,72 (errado: a RC90 trava um plano só; no pilar de um pórtico, dá 1,40, ou 143 g) |

**4. Diagonais em X.** Ao tombar, a diagonal esticada também comprime o pilar, que encurta e afrouxa as outras. Contar as duas pela metade é a média dos dois lados; quem decide é o pior. Na risole, as ≈ 20 diagonais que "seguravam" com 1,45× não seguram. Seguindo as sugestões do programa (agora com CC nas emendas dos pilares, além de RC90 e diagonais), ela chega a ficar de pé com ≈ 1,04×.

**O que mais decide continua sendo o T4** (giro na esfera e RC90) e o T2 (ímãs).

## 9. Perguntas para a equipe

1. **GC = rótula**: confirmado por duas fontes, o TFG (Fig. 11) e Oliveira (ensaios 11, 12, 15, 24, 25). Falta só a confirmação da equipe com o kit atual: tirar a RC90 de um pilar e ver se ele tomba.
2. **RC90 na base**: engasta **só no plano dela**, como entre molas (L10)? As bases "engastadas" dos pórticos espaciais de 2008 parecem usar RC90 nas duas direções, o que reforça o "sim". Se for assim, a chave `RC90_BASE_ENGASTA` vira "engasta no plano", e duas RC90 perpendiculares engastam de vez.
3. **Unidade de carga na tela**: gramas (como no kit) ou newtons? Proposta: **gramas**, com newtons entre parênteses.
4. **Onde parar a simulação** quando um ímã solta: só avisar ("solta aqui com 85 g") ou mostrar o colapso progressivo?
5. ~~Dissertação do criador do Mola~~: lida em 04/11 (§1b e §2b). Ela não tem números; os números continuam dependendo dos ensaios da §7.
6. **O Simolar simula o kit, não o prédio.** O colapso do kit (ímã que solta) "não corresponde à situação real" (Oliveira). Proposta: o programa diz "no kit, isto acontece" e não tenta prever a falha de uma estrutura de aço real. Uma eventual "escala real" (1 M ≈ 1 m, como na concepção da Maquete) fica para a 2.x/3.x.
7. **Trecho rígido da RC90**: a equipe vê, no kit, a mola sair reta da RC90 e só curvar depois? É a hipótese H2 da §2b.4 (ensaio T12).
8. **A gama de ensaios da competição**: quais bolas (massa, diâmetro) e quais alturas? A ordem de soltura é fixa (da mais leve à mais pesada)? A torre precisa aguentar todas, ou conta até onde aguentou? "Resistir" quer dizer não cair ou não soltar nenhuma peça?
