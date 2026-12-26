# Histórico de versões do siMOLAdor

A versão aparece bem de leve no canto inferior direito do programa e no `package.json`. Cada versão tem uma etiqueta (tag) no Git (`v1.8.2`, `v1.8.1`…), que aponta para o código daquela versão.

## Linhas de versão

| Versão | Nome | O que traz |
|---|---|---|
| 1.x | Geométrica | Montar a estrutura com as peças e as regras reais do kit e gerar as pranchas. |
| 2.x | Arquitetônica | Flexibilidade, ajustabilidade e peças próprias para fugir das limitações do kit: o Kit X, com barra, placa e ligação ajustáveis, catálogo próprio e arquivo `.kit`. |
| **3.x** | **De engenharia** | Ferramentas para analisar deformação, estaticidade e estabilidade: o Simolar. É a atual (desde a 3.0.0). |

## Como numerar

O número tem três partes, **X.Y.Z**:

- **X** é a linha (1 geométrica, 2 arquitetônica, 3 de engenharia).
- **Y** é a fase: sobe quando muda o assunto principal ou o jeito de usar (ex.: 1.7 rigidez, 1.8 pranchas editáveis).
- **Z** conta cada entrega publicada dentro da fase, seja novidade ou correção (1.8.0, 1.8.1, 1.8.2…).

Toda entrega publicada ganha número. Em 28/10/2026 as versões antigas (1.0 a 1.25) foram renumeradas nesse formato; o número antigo aparece entre parênteses em cada entrega e na tabela do fim.

---

## 3.2 — Modo 2D

### 3.2.4 — Revisão geral do cálculo e do código · 26/12/2026
O cálculo foi conferido contra 13 casos da literatura, contra um programa de estruturas independente (200 estruturas sorteadas, ≤ 0,1 % de diferença na carga crítica das que ficam de pé) e contra ele mesmo por dois caminhos (o que a estática diz que fica de pé tem de continuar de pé no ensaio no tempo). A lista está em `docs/casos-de-validacao.md`, §5.

**Erros corrigidos** (os resultados mudam):
- **Força de lado nas GC.** Com a estrutura pesada, a conta dizia que a chapa segurava mais do que a força aplicada (1,2 a 4 vezes mais), e a GC "escorregava" cedo demais. Agora a reação é exatamente a carga.
- **Flambagem de uma mola com RC90.** A RC90 trava um plano só, mas a conta usava como se travasse os dois: uma B12 com RC90 nas duas pontas "aguentava" 379 g; no plano livre, flamba com 143 g. Cada mola agora flamba no plano mais fraco, com o que existe de verdade em cada ponta.
- **Diagonais em X.** Num X, uma diagonal estica e a outra afrouxa. A conta usava a média dos dois lados, e estruturas "de pé com 1,15×" tombavam no ensaio da mesa vibratória. Agora vale o pior lado.
- **Flambagem que não aparecia**: a de uma mola só, entre as esferas, saía até 22 % acima do certo ou nem era avisada.
- **Giro na esfera (M14)**: a compressão segura o dobro do que a conta dava, e a ponta com RC90 continua apoiada na esfera no plano em que a RC não trava.
- **Peso das molas e das placas**: passa pelas molas (que descem com o próprio peso) e pelos ímãs; antes ia direto para as esferas.
- **Colar e girar** podiam deixar uma esfera em cima de uma mola ou diagonal que já existia.

**Mais completo:**
- Na mesa e na vibração, o peso também amolece a estrutura (P-Δ): a frequência cai e quem está perto de tombar tomba.
- "O que segura" (Estaticidade) sugere também a **CC** na emenda de um pilar.

**Mais rápido:** escolher ou pôr uma mola numa torre grande, 2 a 4 vezes; ensaios no tempo, ≈ 25 a 35 % em torres. Em troca, o equilíbrio de uma torre com muitas diagonais leva mais (≈ 0,3 s, fora da tela). O pacote para uso sem internet ficou 385 kB menor.

### 3.2.3 — Carga distribuída em molas e placas · 25/12/2026
- **A Sobrecarga virou Carga distribuída.** No Simolar, clique numa **mola** (em g/cm) ou numa **placa** (em g/cm²). Ela pode ser **uniforme** ou **variável**, com o valor do início e o do fim: de 0 a um valor, um triângulo; com os dois, um trapézio. **Outra ponta** (ou **Outro lado**, na placa) muda onde ela começa.
- **Em qualquer direção**, também de lado: vento numa coluna, água ou terra numa parede. O painel mostra o total em gramas e newtons, e as setas aparecem como nos livros.
- **Até romper** aumenta a carga inteira, mantendo a forma. A exportação do ensaio também a mostra.
- **Correção:** com peso demais, a placa escorregava inteira das esferas e o Simolar dizia que ela segurava. Agora ele avisa que a placa solta.

### 3.2.2 — Sem os pontos roxos de cúpula · 24/12/2026
- **Saiu o botão roxo (cúpula)** da barra de baixo, com os pontos dele. Eles apareciam em qualquer torre e pediam barras que o kit não tem. Os pontos verdes, azuis, amarelos e laranja continuam iguais. A montagem de cúpulas e geodésicas vai voltar de outra forma.
- **Teclas:** a direção das barras (Eixos, 15°, Livre) volta para **4, 5 e 6**.

### 3.2.1 — Duas cores para compressão e tração · 23/12/2026
- **Só compressão ou tração.** Um botão no meio da barra de cores do Simolar, acima do "0", troca o degradê por duas cores: toda peça comprimida fica vermelha e toda tracionada fica azul, para ver quais são, sem o valor. A peça sem força continua cinza. Clicar de novo volta aos valores. O modo fica lembrado e também existe na exportação do ensaio, em **Cores**.

### 3.2.0 — Modo 2D e símbolos da resistência dos materiais · 23/12/2026
- **Modo 2D.** Uma chave **3D / 2D**, ao lado da Ajustável. Em 2D o cubo some e a montagem fica de frente, num plano só: fundações, molas, diagonais, cabos, placas e ligações, com os mesmos pontos de encaixe, R, Tab, 15°, Livre e duplo clique. O programa continua abrindo em 3D, e uma estrutura com profundidade não passa para o 2D (nada muda nela).
- **Estaticidade em 2D.** O grau é o do pórtico plano, como nos livros: biarticulado com nós rígidos, 1; biengastado, 3.
- **Simolar em 2D.** Uma elevação só, com forças, vento, mesa da competição, vibração e exportação no plano. O que só tombaria de lado não conta: para isso, volte ao 3D.
- **Pranchas em 2D.** A capa com a elevação e a lista de peças, e uma prancha com a elevação cotada.
- **Símbolos na vista Barras do Simolar.** Apoio fixo (triângulo), engaste (linha de chão com hachura, na GC com RC), rótula (círculo) e nó rígido, com a legenda ao lado dos resultados. Com uma RC só, o engaste vale no plano dela; na outra direção continua o triângulo. O apoio móvel aparece na GC que escorrega. A legenda "ligações rígidas" saiu do fim dos resultados.
- **Chave Ajustável desligada: as peças criadas não dão mais pontos de encaixe.** Os pontos azuis, amarelos, laranja e roxos usavam o vão das barras criadas mesmo com a chave desligada. Agora só valem as molas do kit. As peças criadas que a montagem usa continuam na lista, apagadas, e só vão para a mão com a chave ligada.
- **Grau de hiperestaticidade com CC: corrigido, também no 3D.** Cada CC contava um vínculo a mais. Estruturas com CC mostram agora um grau menor; um balanço com CC no meio volta a ser isostático.

---

## 3.1 — Estaticidade na montagem e cálculo não linear

### 3.1.3 — CC nas treliças, escala de cores ajustável e tela do Simolar · 23/12/2026
- **CC cruzando mola em treliças: corrigido.** A CC e a CC90 não entram mais do lado em que uma mola inclinada, uma diagonal ou um cabo passa por dentro delas, e uma peça inclinada não entra onde já há CC. Ao abrir um arquivo com esse cruzamento, as CC vêm selecionadas: clique numa e use R para passar para um lado livre.
- **Escala de cores.** Fica discreta no canto de baixo à esquerda da isométrica. As pontas nivelam sozinhas pela maior força do ensaio e podem ser mudadas: digite outro valor ou use a roda do mouse sobre a barra, para destacar as forças pequenas. **Auto** volta ao normal.
- **Escala de cores na exportação.** Ela aparece no vídeo e no PDF. Em **Cores**, escolha pela maior força, valores definidos ou sem a barra.
- **Tela do Simolar.** Peças | Barras e a escala voltaram para o canto de cima, e enquadrar fica no canto da isométrica. As vistas agora são **Planta superior** e **Elevação**, com os botões A, B, C e D. Na mesa e na vibração, o gráfico fica logo abaixo das vistas.
- RC e CC aparecem em cinza no Simolar.

### 3.1.2 — Compressão e tração em cores, e as GC andam com a mesa · 23/12/2026
- **Fundações deslizando na mesa: corrigido.** Com a bola batendo pelos lados **A** ou **D**, a estrutura era empurrada ao contrário da mesa, e as GC pareciam deslizar. Agora elas andam juntas nos quatro lados. Ensaios feitos por A ou D na 3.1.1 ou antes devem ser refeitos, principalmente em estruturas que não são simétricas.
- **Cores de compressão e tração.** No Simolar, molas e tirantes ficam vermelhos quando comprimidos e azuis quando tracionados, mais fortes quanto maior a força. O anel vermelho continua marcando onde rompe. As cores também valem no vídeo e no PDF.
- **Barra de baixo.** A barra de cores, enquadrar, a escala e Peças | Barras foram para a parte de baixo da tela. Saiu da lateral o "quanto falta para romper".
- As ligações rígidas (RC, CC) passaram de azul para âmbar, para não confundir com a tração.

### 3.1.1 — Exportar ensaio e vibração em qualquer ângulo · 23/12/2026
- **Exportar ensaio.** Ao lado de "Resultados", o botão gera um **vídeo MP4** e um **resumo em PDF** de uma página. Vale para força, sobrecarga, vento, mesa e vibração. O vídeo mostra duas vistas à escolha, os valores, o gráfico e o que rompeu. Dá para escolher a resolução, os quadros por segundo, a câmera lenta e a escala. Funciona sem internet.
- **Vibração em ângulo.** Além de X e Y, a mesa vibratória aceita qualquer ângulo de 0° (X) a 90° (Y). Duas setas azuis na borda da mesa mostram a direção.
- **Mesa da competição.** O lado da batida fica só com os botões A, B, C e D, sem descrição nem marca nos lados menores.
- **Gráfico em câmera lenta.** Em ⅛×, o gráfico do deslocamento podia ficar vazio. Corrigido.

### 3.1.0 — Estaticidade na montagem, giro na esfera e mola flambada · 23/12/2026
Revisão do Simolar com a torre "abece-risole" da equipe. Antes, ela saía "não fica de pé, 100000 %" em qualquer ensaio, o vento dava 102 m de deslocamento e a mesa parava em 0 s.
- **Botão Estaticidade** entre Pranchas e Simolar. Ele abre o painel sem sair da montagem, para acertar a geometria antes dos ensaios. As peças sugeridas entram na montagem, com Desfazer, e **Ensaiar no Simolar →** leva aos ensaios.
- **Com o peso próprio**, no lugar do aviso "a deformação vem no 3.1". O painel diz se a estrutura fica de pé (quanto desce e com quantas vezes o peso ela flamba) ou se tomba (com quantas vezes o peso). O ▶ anima a deformada ou o jeito como ela tomba, na própria montagem.
- **O que segura.** Se ela não fica de pé, o painel sugere as diagonais (em X) e as RC90 que seguram o jeito como ela tomba. Quando falta peça no estoque, a sugestão aparece com "falta no estoque". Também os movimentos "só na conta linear" ganham sugestões.
- **Giro da ponta da mola na esfera.** A ponta do ímã rola na esfera, e o ímã a puxa de volta: é uma rigidez pequena, de ≈ 15 N·mm/rad, um décimo da RC90. Ela segura a esfera no meio de uma coluna e um cubo sozinho, mas não segura pavimentos empilhados sem diagonal. Passando do atrito, a ponta escorrega. O valor fica em Configurações › Física ("Esfera: giro da ponta"). É uma estimativa, que vale o ensaio T4.
- **Mola flambada não rompe** quando há outro caminho para a carga. Ela fica curva com a carga de flambagem e passa o resto para as placas e as outras colunas.
- **Canto de placa que escorrega** segura com o atrito e não rompe. Só o ímã que descola rompe.
- **Deformada de segunda ordem.** Quando a estrutura fica de pé, o peso amplia o deslocamento de lado (P-Δ).
- **Flambagem do conjunto mais exata.** A conta antiga podia sair acima da verdadeira em estruturas de muitos pavimentos (na risole, 1,48 em vez de 0,26). Agora ela é conferida pela própria matriz.
- **Não fica de pé = mostra como tomba.** No Simolar, a isométrica mostra a forma de como ela tomba, e não uma deformada de metros. A mesa e a vibração não começam e dizem por quê.
- **Mesa e vibração sem parar à toa.** Só rompe o que passa do limite por mais de 10 ms seguidos: a batida da bola dura milésimos. O passo de tempo é maior depois da batida. O anel vermelho pulsa só nos primeiros segundos, para não pesar em estrutura grande.

---

## 3.0 — De engenharia

### 3.0.2 — Contato da equipe e aviso de resultados estimados · 23/12/2026
- **Enviar para a equipe.** Em Configurações › Sobre e na tela de erro, o botão abre o e-mail para **polibuildingusp@gmail.com** com o relatório. O relatório inteiro também é copiado, para colar se o e-mail cortar. O contato aparece nos créditos.
- **"Resultados estimados" no Simolar.** O aviso fica no canto de baixo, junto com a versão: a rigidez das ligações, os ímãs e o atrito ainda vêm dos artigos, até a equipe medir. Passar o mouse explica. A nota longa saiu dos resultados.

### 3.0.1 — Ajustes para publicar · 23/12/2026
- **Reguláveis contadas como os outros kits.** Na paleta, a BX mostra quantas barras reguláveis há nos pacotes do Estoque (8 por pacote) e quantas restam. Cada pacote traz 2 de cada alcance: quando um alcance acaba, a barra é recusada e o rodapé diz quantos pacotes a montagem pede.
- **Menos texto na tela.** O rodapé fica sempre numa linha, com o essencial: vazio, diz "Clique numa peça à esquerda para começar". As dicas mais longas (montagem, pranchas, mensagens de regra) foram encurtadas.
- **Configurações mais simples.** A aba Peças junta todas as medidas das peças (o cabo e o enrijecedor também), e Medidas gerais fica com o resto (chapa, encaixe, ímã das peças impressas). Saíram os textos de topo das abas.
- **Créditos** sem o Desafio Poli-USP.

### 3.0.0 — Linha de engenharia: flambagem do conjunto · 23/12/2026
O número passa para a linha 3, a de engenharia: o Simolar já faz estaticidade, deformação, rompimento, mesa, vibração e, agora, a flambagem do conjunto. Tudo da 2.x continua igual.
- **Flambagem do conjunto.** Além de cada mola, o Simolar confere a carga crítica da estrutura inteira. Ela pega o pilar em balanço, o pórtico que desloca de lado e a treliça que perde a estabilidade lateral. Os resultados mostram "Flambagem do conjunto: com N× as cargas de agora", e "Até romper" para nela quando ela vem primeiro.
  - Um pilar B12 em balanço (GC com duas RC90) flamba com ≈ 31 g; antes, a conta de cada mola dizia 207 g.
  - Uma estrutura que tomba sem segurar nada (um pórtico só de esferas) aparece como "não fica de pé".
- **RC e CC com a forma da peça.** Na estrutura calculada, as ligações rígidas são desenhadas como as peças da montagem, em azul, girando com a ponta da mola. No modo Barras, ficam como o canto cheio do nó rígido.

## 2.0 — Arquitetônica

De 17/11 a 23/12/2026, a linha 2.x foi desenvolvida na **BETA** (…/simolador/beta/), ao lado da oficial 1.10.9 (entregas 2.0.0-beta.1 a 2.0.0-beta.31). Na **2.0.0** ela virou a versão principal, e a BETA acabou.

### 2.0.0 — Tudo na versão principal · 23/12/2026
A BETA virou a versão principal (https://polibuilding.github.io/simolador/): **há uma versão só**, com tudo o que foi feito na 2.x. Para quem vem da 1.10.9, chega de uma vez:
- **Chave Ajustável e Kit X**: barra e tirante de qualquer comprimento (das Barras de Comprimento Regulável ou para fabricar), placa de N lados, RC de qualquer ângulo (entre molas e na base), pontos verdes onde cabem, catálogo de peças criadas, arquivo `.kit`, cor das peças criadas e impressão 3D (STL) de placas e RC.
- **Ligações super leves (LC)**, e **Reguláveis** e **Super leves** no Estoque, contadas em pacotes.
- **Edição por pares** (ângulo entre duas molas, distância entre GCs, polígono regular de GCs), ângulo pela rigidez das ligações, Tab ao ligar duas esferas.
- **Cúpulas e geodésicas** pelos pontos amarelos, laranja e roxos.
- **Cabo do Kit 3**: anel e clip múltiplo automáticos, ponto no ar.
- **Placas com a forma real** (ímã no chanfro; Espaço vira a placa).
- **Pranchas** com o nome da estrutura, peças variáveis escuras, massa e kits mínimos na capa.
- **Simolar**: estaticidade (o que falta travar), ambiente de ensaios (peso próprio, forças, sobrecarga, vento, mesa da competição e mesa vibratória) e o **cálculo da estrutura**: deformação, rompimento, até romper, mesa e vibração calculadas.

Também nesta versão:
- **Simolar: onde estão as rigidezes.** As RC (entre molas e na base) e as CC aparecem em azul na estrutura calculada, acompanhando a deformação, e ficam amarelas e vermelhas quando estão perto de soltar.
- **Simolar: modelo de barras.** A chave **Peças | Barras** na barra de cima mostra a estrutura como num programa de análise estrutural: barras em linhas, nós, apoios e nós rígidos, sem a chapa.
- **O botão BETA saiu.** O endereço antigo da BETA leva para a versão principal e apaga do navegador a versão guardada da BETA. A estrutura aberta, os recentes, as configurações e as peças criadas continuam onde estavam.
- **Peças da 2.x perdidas na 1.10.9 voltam**: se a estrutura tinha sido editada na versão antiga, as ligações super leves e as RC criadas voltam uma última vez ao abrir, e o rodapé avisa.
- Quem instalou a BETA como aplicativo ("siMOLAdor BETA") pode desinstalá-la e instalar o siMOLAdor de novo pela engrenagem › Sobre.

### 2.0.0-beta.31 — Esc não sai das pranchas · 21/12/2026
- **O Esc não sai mais das pranchas**, como no Simolar: cancela a inserção de um desenho, o corte e a seleção e fecha o painel do desenho; para voltar à montagem, use o botão **Montagem**.

### 2.0.0-beta.30 — Simolar: escala da deformada e Esc · 21/12/2026
- **Escala da deformada certa num pórtico de esferas**: com uma força na viga, as esferas quase não se mexem e quem flete é a mola. A escala automática olhava só as esferas, ia a 1000× e a viga aparecia caindo para fora da tela. Agora ela conta a flecha ao longo das molas, e o "Maior deslocamento" também (no pórtico simples com 20 g na viga: 0,76 mm, escala ×5).
- **O Esc não sai mais do Simolar**: pausa o ensaio, solta a carga escolhida e fecha o ensaio; para voltar à montagem, use o botão **Montagem**.
- **Frase da mola mais clara**: quando a ponta escorrega de lado (e não descola), o resultado diz "escorrega na esfera"; e não aparece mais "-0,00 N".

### 2.0.0-beta.29 — Simolar: deformação e rompimento · 21/12/2026
O Simolar agora **calcula a estrutura**.

- **Estrutura deformada:** nos ensaios (e sempre que há carga), a cena mostra a estrutura calculada, com as molas curvando de verdade.
  - **Cores:** cada peça tem a cor do quanto ela está perto de romper (cinza, amarelo na metade, vermelho no rompimento).
  - **Referência:** por baixo, a estrutura sem carga em linhas finas.
  - **Escala:** automática ou 1×, 5×, 20× e 100×.
- **Rompimento:** o que passa do limite fica vermelho, com um anel marcando o lugar e a frase do que acontece. As conferências são:
  - o ímã da mola que solta ou escorrega na esfera;
  - a mola que flamba;
  - a diagonal que solta;
  - a RC ou a CC que escorrega;
  - a GC que levanta ou escorrega na chapa;
  - o canto da placa que solta;
  - a estrutura que vira mecanismo.
- **Até romper:** no painel da carga, aumenta só aquela carga até a primeira peça soltar, põe esse valor nela e mostra onde rompe.
- **Mesa e vibração:** a estrutura deforma com a base, calculada passo a passo, e o ensaio para no primeiro rompimento ("Rompeu aos 0,09 s: …").
  - **Mesa:** a batida da bola dura alguns milésimos.
  - **Vibração:** mudar a frequência com a mesa andando muda o cálculo na hora.
  - **Resultados:** a 1ª frequência da estrutura, o aviso de ressonância e o gráfico da mesa e do topo no tempo.
- **Vento:** vai em cada peça, na direção dele: espalhado ao longo de cada mola, como pressão em cada placa e em cada esfera. As setas ficam nas peças.
- **Valores estimados pelos artigos** (TFG 2026, Oliveira 2008), revistos com o cálculo:
  - a rigidez da RC90 foi calibrada no balanço medido do TFG (11 g → 8 mm) e passou de 90 para 175 N·mm/rad;
  - a diagonal ficou sem folga;
  - os ímãs e a GC tiveram as estimativas revistas;
  - há parâmetros novos para o contato do canto da placa, o atrito e a duração da batida.

  Tudo fica em Configurações › Física, para trocar quando a equipe medir.
- **Cálculo fora da tela:** roda num processo à parte, para a tela não travar.
- **Limites desta versão:** a geometria é linear; a flambagem é de cada mola, não do conjunto; o ensaio para no primeiro rompimento (o colapso passo a passo vem depois).

### 2.0.0-beta.28 — Simolar: ajustes no ambiente de ensaios · 21/12/2026
- **Lista das cargas no canto de baixo, à esquerda**: discreta, cresce para cima a cada carga e fica em qualquer ensaio enquanto houver carga. Clicar numa abre o painel de edição dela; o × tira.
- **Vento**: as setas da escolha de direção ficam do lado de onde o vento vem e apontam para o centro (o impacto na estrutura).
- **Mesa**: a rampa aparece só com a forma da cantoneira, sem o apoio, e a bola ficou prateada.
- No plano: "Exportar ensaio" (vídeo MP4 com planta e lateral lado a lado e as informações embaixo, mais um PDF de uma página), para depois do cálculo (§10.9). As sugestões de outros ensaios ficaram arquivadas.

### 2.0.0-beta.27 — Simolar: ambiente de ensaios · 21/12/2026
O botão **Simolar** agora abre uma tela própria, como a das pranchas: um ambiente de engenharia para ensaiar a estrutura.

- **Três vistas.** No centro, a isométrica, que gira com o botão direito. Ao lado, a planta (de cima, travada) e uma lateral travada, escolhida entre A e D. Embaixo delas, os resultados.
- **Barra de ensaios:**
  - **Peso próprio**, ligado ou desligado. Vale em todos os ensaios; cada esfera mostra a massa que carrega.
  - **Estaticidade:** o painel de antes, agora dentro do ambiente.
  - **Força:** clique numa esfera, escolha a direção (±X, ±Y, ±Z) e o valor em gramas.
  - **Força na barra:** clique numa mola, no ponto da força.
  - **Sobrecarga:** clique numa placa; o valor é o total sobre ela, também mostrado em g/cm².
  - **Vento:** direção pela planta e velocidade. Mostra a pressão, a área exposta, a força total e quanto ela é do peso.
  - **Mesa:** o ensaio da competição. Escolha o lado da batida, a massa da bola e a altura, e solte. A bola desce a rampa e bate; a mesa vai e volta até parar, em câmera lenta se quiser. Os resultados mostram a velocidade da bola, o impulso, a ida e a aceleração máximas da mesa, a frequência da mesa com esta estrutura e o gráfico do deslocamento.
  - **Vibração:** mesa vibratória senoidal ou em varredura. A frequência e a amplitude mudam com a mesa vibrando; a aceleração de pico aparece ao lado, com os limites de uma mesa de laboratório.
- **Escala do movimento:** 1×, 5× ou 20×.
- **Esc em ordem:** pausa o ensaio, solta a carga escolhida, fecha o ensaio e, por último, volta à montagem. **Delete** tira a carga escolhida e **Espaço** solta a bola ou liga a mesa.
- **O que ainda é prévia:** na mesa e na vibração, a estrutura anda junto com a mesa, como um bloco. A deformação, os esforços e o ponto de rompimento chegam com o cálculo da estrutura (Simolar 3.1 e 3.4); até lá, a tela diz isso em vez de mostrar números inventados. O botão "Até romper" já está no lugar, desligado.
- **Aba Física:** novos parâmetros da mesa (do vídeo da competição: 3,5 Hz e 10 % de amortecimento), da bola, da rampa e do vento, todos com fonte e status.
- Regras M4–M9; plano §10.8 (teoria, o contrato com o cálculo e os próximos ensaios sugeridos).

### 2.0.0-beta.26 — Física estimada: números para a simulação · 20/12/2026
Passo R5 da Fase R, em estimativas: a equipe vai ficar um tempo sem o kit, então o que faltava medir ganhou uma estimativa, com a conta e a fonte, para ser trocada quando houver medida.
- **Configurações › Física (aba nova):** rigidez da mola (EI medido no TFG), pré-tensão, forças dos ímãs (mola, diagonal, placa, RC90, CABLE C, GC na chapa), rigidez e momento das ligações RC90 e CC, diagonal, cabo e amortecimento. Cada valor mostra se é **medido** ou **estimado**; passar o mouse no nome mostra a fonte e o ensaio que confere. Trocado pela equipe, vira "seu valor".
- **Massas do Kit 3** (estimadas): cabo ≈ 15 g/m, CABLE C, clips, anéis e enrijecedores. A massa da estrutura no resumo e na capa já conta o Kit 3; na aba Peças das Configurações, os pesos estimados aparecem marcados.
- Na planilha (`data/parametros.xlsx`): aba **Física** e a coluna "Massa: status" na aba Peças. Quando medirem, é só trocar o número e o status ali. As contas estão em `docs/fisica-das-pecas.md` §8b.
- Ainda nada usa esses números: eles são a base da estática (3.1), que vem a seguir.

### 2.0.0-beta.25 — Pontos roxos de cúpula · 20/12/2026
- **Pontos de cúpula em roxo**, com bolinha própria na barra de baixo (Encaixe) e a **tecla 4**. Para montar uma cúpula, a tecla 3 desliga os amarelos e laranja e ficam só os roxos: na geodésica 2V, 6 pontos em vez de 82. Com o roxo desligado, os pontos que também são triângulos comuns voltam a aparecer em amarelo ou laranja (regras B7 e G9).
- **Teclas:** 1, 2, 3 e 4 ligam e desligam as quatro bolinhas do encaixe, na ordem da barra. **A direção das barras mudou de tecla:** Eixos, 15° e Livre agora são **5, 6 e 7** (antes 4, 5 e 6).

### 2.0.0-beta.24 — Por dentro: Simolar fora da tela, código dividido e lançamento automático · 20/12/2026
Passo R6 da Fase R (dívida técnica), sem mudança no jeito de usar.
- **Simolar fora da tela:** a estaticidade e "o que falta travar" rodam num Web Worker. Em estruturas grandes, a montagem continua respondendo enquanto a conta corre. A conta recebe uma cópia do modelo e das peças no momento do pedido (o que se muda depois não entra nela). Sem worker, ela roda na tela, como antes.
- **Arquivos grandes divididos por assunto:** a cena, o painel lateral, as regras, as edições e o estado do programa viraram arquivos menores (o maior caiu de 1.100 para 550 linhas). Nada muda no uso: os 304 testes do núcleo e os 21 de interface passam iguais.
- **Ida e volta do .mola com a oficial:** testes novos conferem que um arquivo salvo na BETA abre na oficial 1.10.9 (as peças do kit ficam; a esfera super leve abre como C; as peças criadas vão junto no arquivo) e que um arquivo da oficial abre igual na BETA.
- **Lançamento com um comando** (`npm run lancar`): sobe a versão nos lugares de sempre, confere o CHANGELOG, roda todos os testes, faz os commits, o envio e a linha da etiqueta.

### 2.0.0-beta.23 — Cúpulas e geodésicas com cliques · 20/12/2026
Passo R4 da Fase R (geometria universal).
- **Pontos de cúpula:** com uma barra na mão (do kit ou criada), os pontos amarelos e laranja agora acham os vértices de uma cúpula. Basta um anel de cinco ou mais GC na mesma circunferência (o polígono regular de GC faz isso): a cúpula nasce dele, e cada esfera nova fica na esfera de referência, à distância certa das vizinhas. Depois de cinco esferas na cúpula, ela mesma vira a referência. O rodapé diz "cúpula:" (regra B7).
- **Fecha tudo de uma vez:** o clique põe a barra e as que fecham em todas as esferas a um vão das mesmas barras, então a esfera da cúpula entra já com duas, três ou quatro barras. Uma barra de outro tamanho que caia perto por acaso não entra.
- **Geodésica 2V só com cliques:** a meia esfera de 26 esferas e 65 barras de dois tamanhos (B3.28 e B3.71, das reguláveis A.B3-B4) sobre um anel de 10 GC sai inteira, e o Simolar mostra que ela fica de pé.
- **Encaixe mais leve:** o fechamento em esferas que já existem e as vizinhas dos pontos amarelos são procurados só perto (pela grade da camada estrutural), não na estrutura toda.
- Quando dois pontos caem juntos na tela (um atrás do outro), o da cúpula e o que fecha mais barras têm a vez.

### 2.0.0-beta.22 — Simolar: estaticidade e o que falta travar · 20/12/2026
O botão **Simolar** deixou de ser "em breve" na BETA: é a primeira parte da simulação (passo R3 da Fase R; a 3.0 do plano).
- **Estaticidade de cada parte da estrutura:** solta, **hipostática** (com quantos movimentos livres e quantos as diagonais seguram só para um lado), **estável só para um lado**, **isostática** ou **hiperestática** (com o grau: quantos vínculos a mais). Movimentos que só existem na conta linear de uma forma plana aparecem à parte. Exemplos: um tripé de molas é isostático; com uma quarta perna, hiperestático grau 1; o pórtico de esferas tem 3 movimentos livres; com uma diagonal, 2 e mais 1 só para um lado (regra M1).
- **O movimento na cena:** ▶ mostra a estrutura balançando no movimento livre, com as peças de verdade e as rótulas que giram em laranja; clicar de novo passa ao próximo movimento. Esc para (M2).
- **O que falta travar:** uma lista curta de peças do kit que travariam os movimentos livres (diagonal, RC90 num canto ou na base, CC), escolhidas uma de cada vez pela que mais trava. A diagonal vem sempre com a outra do mesmo vão (em X), porque sozinha segura um lado só. Passar o mouse mostra a peça no lugar; clicar põe (com Desfazer) e recalcula (M3).
- A conta só roda quando pedida (ao abrir, em Recalcular ou depois de pôr uma peça), para a montagem continuar leve.
- Na oficial (1.10.9), o Simolar continua "em breve".

### 2.0.0-beta.21 — Base da simulação: a estrutura vista como barras e vínculos · 20/12/2026
Entrega por dentro, sem mudança no jeito de usar (passo R2 da Fase R, preparação do Simolar):
- **Uma leitura só da estrutura:** o programa passa a ler a montagem uma vez, como engenheiro: quais esferas cada mola liga, que molas são tirantes (só tração), e o que cada ligação faz (RC trava o ângulo no plano dela, CC deixa a viga contínua, placa é corpo rígido, GC é rótula). Tudo o que mexe com rigidez — duplo clique, Espaço, ângulo entre duas peças, estabilidade com diagonais — sai dessa mesma leitura, que fica guardada até a próxima edição. Em estruturas grandes, montar o conjunto que se mexe ficou mais rápido (≈ 0,5 → 0,2 ms em 250 esferas).
- **Busca por vizinhança:** os encaixes das placas criadas procuram esferas só perto de onde estão, pela mesma grade de busca.
- **Contagem de estaticidade (para o Simolar):** com a matriz de compatibilidade (cada vínculo com o nome da peça), o programa já sabe contar movimentos livres (mecanismos) e vínculos a mais (hiperestática). Ainda não aparece na tela: entra com o Simolar, no passo R3. Exemplos: um tripé de molas é isostático; com uma perna a mais, uma vez hiperestático; o pórtico simples, sem RC90, tem 3 movimentos livres; a Estrutura 01 fica sem nenhum com as diagonais.
- **Conferência:** um teste compara, peça a peça, os vínculos montados pelo código novo com os do código anterior nos exemplos e numa montagem com todas as peças (diagonal, tirante criado, RC90, RC criada, RC na base, CC, CC90, placa): saem iguais.

### 2.0.0-beta.20 — Diagonais contam na estabilidade · 20/12/2026
- **Diagonais e tirantes seguram a estrutura:** o programa agora sabe que diagonais, tirantes e cabos só trabalham à tração: não deixam as esferas se afastarem, mas deixam chegar mais perto. Um pórtico com uma diagonal fica rígido para o lado em que ela traciona; com duas em X, rígido no plano; um mastro com estais em volta, travado. A Estrutura 01 do Desafio 2022, que antes aparecia com 3 graus de liberdade mesmo com as diagonais, agora aparece estável (sem elas, continua com 3).
- **Duplo clique e painel:** a peça que as diagonais seguram fica "travada pelas diagonais"; quando elas seguram só um lado, o painel diz "as diagonais seguram um lado". Diagonal frouxa não segura nada.
- **Esfera presa:** no duplo clique numa esfera que não tem para onde ir, o rodapé diz que ela está presa, em vez de pedir para levá-la pelo caminho.
- **Placas retangulares criadas** se chamam pelos lados, como as do kit: **P5x5**, **P4.5x7.25**. As de outros formatos continuam P3, P5, P4-2…

### 2.0.0-beta.19 — RC criada para imprimir e placas que acham as esferas · 20/12/2026
- **Imprimir a RC criada:** a RC criada também tem o ícone de imprimir em 3D. Ela sai lisa, com a espessura da RC90, deitada na mesa, com um furo para o ímã no chanfro que encosta na esfera.
- **Quando o ímã não cabe:** numa RC de ângulo fechado (ou numa placa com um canto muito fechado), o chanfro fica estreito demais para o ímã. Aí a peça não dá para fazer: o ícone fica apagado e o rodapé diz quanto mede o chanfro, quanto o furo precisa e sugere um ímã menor.
- **Placas criadas acham onde encaixar:** uma placa criada (um triângulo, por exemplo) mostra os pontos verdes em qualquer conjunto de esferas com o mesmo formato, com ou sem molas em volta, girado ou espelhado, desde que nada atravesse o plano dela. A busca é rápida mesmo em estruturas grandes.
- **Correção:** a RC criada que voltava de um arquivo (.mola ou .kit) ou do catálogo perdia o ângulo e não encaixava em canto nenhum.

### 2.0.0-beta.18 — Ângulo pela rigidez e peças criadas que ficam · 20/12/2026
- **Ângulo entre duas peças:** selecione duas molas com uma esfera em comum, ou uma GC e a mola presa nela, e mude o ângulo no painel lateral. Quando as ligações deixam, a estrutura se acomoda: no pórtico de esferas, por exemplo, ele balança para o pilar e a viga ficarem no ângulo pedido. Quando uma RC, uma CC ou uma placa trava, o rodapé diz o que trava.
- **Peças criadas ficam na paleta:** uma barra, tirante, placa ou RC criada não some mais quando você apaga todas da montagem. Ela fica na paleta (e no seu .kit) até você apagá-la pela **lixeira**, que aparece ao lado da paleta, junto do ícone de imprimir.
- **.kit mais claro:** o seu .kit são as peças criadas, pretas na paleta; Salvar grava todas num arquivo e Abrir traz as de um arquivo.
- **Paleta:** "Cabos" virou **Outros**; com **Sem limite de peças**, as bolinhas coloridas dos kits somem.
- Correção: a cena pede um quadro novo quando os pontos de encaixe mudam, para não ficarem pontos antigos na tela.

### 2.0.0-beta.17 — Catálogo de peças, arquivo .kit e Estoque limpo · 20/12/2026
- **Estoque limpo:** volta a ter só as linhas dos kits, agora com mais duas do mesmo jeito: **Reguláveis − n +** e **Super leves − n +** (aparecem com a chave Ajustável). O número é de pacotes, e eles contam: cada pacote de Reguláveis traz 2 de cada modelo, e cada pacote de Super leves traz 12. Saíram "Kits extras" e "Trocar esferas". A caixa **Sem limite de peças** continua.
- **Catálogo de peças criadas:** com uma peça criada escolhida na paleta, um ícone ao lado da paleta a **guarda no catálogo**: ela fica na paleta mesmo sem estar na montagem.
- **× para apagar:** passando o mouse numa peça guardada, o × aparece no lugar da quantidade. Se ela ainda está na montagem, não apaga, e bolinhas pretas mostram onde ela está.
- **Arquivo .kit:** na barra de cima, antes do .mola, **Abrir** junta as peças de um .kit ao catálogo e **Salvar** grava o catálogo num .kit, para levar a outro computador ou juntar o da equipe.
- **Imprimir em 3D:** o botão grande abaixo da placa saiu; agora é um ícone pequeno ao lado da paleta, como a lixeira dos cortes nas pranchas.

### 2.0.0-beta.16 — Placa criada para imprimir em 3D · 15/12/2026
- **Imprimir em 3D:** ao escolher na paleta uma placa criada (PX), aparece o botão **Imprimir em 3D (STL)**. Ele baixa a placa em STL, pronta para o fatiador:
  - em milímetros, com a frente lisa na mesa;
  - a mesma forma do desenho: aba em volta, miolo rebaixado atrás, nervuras e cantos chanfrados;
  - em cada chanfro, um **furo para o superímã**, virado para a esfera;
  - uma peça só, fechada, sem frestas.
  O arquivo é feito no próprio navegador, também sem internet. O rodapé diz o tamanho da placa e avisa se o furo ficou grande demais para a espessura.
- **Superímã nas Configurações:** o diâmetro e a altura do superímã usado ficam em Configurações › Medidas gerais (3 × 2 mm de início). O diâmetro vira o diâmetro do furo, e a altura, a profundidade.
- **Placas criadas em grafite:** em vez do preto puro, para a aba e o miolo rebaixado aparecerem na cena.

### 2.0.0-beta.15 — Ímã das placas no chanfro e Espaço vira a placa · 15/12/2026
- **Ímãs das placas no lugar certo:** ficam na face do chanfro de cada canto, na lateral da placa, virados para a esfera. Os pontos pretos atrás da placa saíram: não eram ímãs.
- **Virar a placa:** com uma placa selecionada (ou várias), o **Espaço** a vira, e o lado liso passa para o outro lado. De novo, volta. Entra no Desfazer e vai no arquivo.

### 2.0.0-beta.14 — Forma real das placas e seleção por retângulo corrigida · 13/12/2026
- **Seleção por retângulo:** com uma placa criada de 3 lados na estrutura, arrastar o retângulo dava "Algo deu errado neste ponto e o comando recomeçou". Corrigido; a seleção pega placas de qualquer número de lados.
- **Copiar e colar placas criadas:** a placa colada era conferida como placa do kit (pedia 4 esferas em retângulo) e não entrava. Agora é conferida como placa criada.
- **Forma das placas** pelas fotos da equipe:
  - frente lisa;
  - atrás, uma aba em volta, com o miolo rebaixado;
  - cantos chanfrados;
  - um ímã em cada canto, na diagonal;
  - na P6x12, nervuras em X e um bloco no meio de cada lado maior.
  - Deitada, a placa fica com a frente lisa para cima. As placas criadas seguem o mesmo padrão: é a forma que vai para o arquivo de impressão. As medidas estão na planilha (Geral › "Placas: forma"), estimadas pelas fotos.
- Na lista da seleção de várias peças, um ponto de cabo no ar com 2 cabos aparece como CLIP-C, não mais como anel.

### 2.0.0-beta.13 — Esc cancela o comando antes de recolher o painel · 13/12/2026
- O **Esc** agora cancela primeiro o que está em andamento (a peça escolhida, a ligação ou o movimento começado, e depois a seleção) e só recolhe o painel lateral quando não há mais nada para cancelar. Antes, ele fechava o painel já no primeiro toque.

### 2.0.0-beta.12 — Cor só no painel lateral · 13/12/2026
- A cor das peças criadas fica **só no painel lateral**: selecione a peça (ou várias) e use a bolinha **Cor**. Ela saiu da paleta.
- O painel de uma placa criada mostra os **lados em mm** e a espessura (antes aparecia "NaN"); o centro de placas com mais ou menos de 4 lados também estava errado e foi corrigido.

### 2.0.0-beta.11 — Cabos que escolhem as peças, roda de cores e conta-gotas · 13/12/2026
- **Anéis e clip múltiplo saem da paleta:** o programa escolhe essas peças pelo que chega em cada ponto, como na montagem real (primeiro se ligam os acessórios e se cortam os cabos, depois tudo vai para a estrutura).
  - **Ponto no ar:** com o cabo na mão, clicar no vazio marca um ponto no ar, na altura escolhida com ↑/↓. Os cabos seguintes podem ligar nele. Com 2 pontas, um CABLE CLIP C une as duas; com 3 a 5, entra o anel pequeno; com 6 ou mais, o médio. Sem cabos, o ponto some.
  - **Clip múltiplo:** numa esfera, os cabos que ficariam a menos de 20° um do outro (sem lugar para uma CABLE C cada) vão juntos num M CABLE CLIP C, até 5 por clip. Antes, o programa recusava o segundo cabo.
  - O rodapé diz, ao ligar, a peça que cada ponta vai usar; o painel do ponto e o da esfera também.
- **Desenho das peças do cabo** pela forma das fotos da equipe (as medidas não mudaram):
  - a CABLE C com mola espiralada e argola;
  - o CABLE CLIP C como chapa com duas janelas;
  - o M CABLE CLIP C como gancho de arame com mola cônica.
- **Cor das peças criadas:**
  - **roda de cores** (quadrado de saturação e brilho e barra de matiz), com R, G e B em números;
  - **conta-gotas**: clicar numa peça da cena copia a cor dela;
  - a bolinha **Cor** também no **painel da peça selecionada**, e no da seleção de várias, para pintar todas as peças criadas de uma vez.

### 2.0.0-beta.10 — Pontos verdes e cor das peças criadas · 13/12/2026
- **Pontos verdes das peças criadas:** escolher na paleta uma placa criada (P4, P4-2, P5…) ou uma RC criada (RC60, RC72.5…) mostra bolinhas verdes, iguais às da PX e da RCX, só onde ela cabe de novo: no centro dos vãos com o mesmo formato e **no canto** com o mesmo ângulo (antes, a RC aparecia só como um halo fraco em volta da esfera). Passar o cursor mostra a peça; um clique a põe.
- **Cor das peças criadas:** continuam pretas de saída. Com a peça escolhida na paleta, aparece a bolinha **Cor** logo abaixo; ela abre uma mini-paleta com **R, G e B**, o código da cor (#rrggbb), "mais cores" do sistema, **Preto** para voltar ao padrão e as **cores recentes**. A cor vale para todas as peças com aquele código (placas, RCs, barras e tirantes criados), aparece na cena e no símbolo da paleta, e vai no arquivo `.mola`. As pranchas continuam em tons de cinza (F21).

### 2.0.0-beta.9 — Peças criadas encontram onde encaixar · 13/12/2026
- Escolher na paleta uma **placa criada** (P5, P5-2…) mostra, como pontos verdes, os vãos de molas com o mesmo formato dela, em qualquer posição e plano. Um clique põe a placa, sem clicar esfera por esfera.
- O mesmo para a **RC criada** (RC72.5…): os cantos com o mesmo ângulo, entre molas ou na base, aparecem para ela.

### 2.0.0-beta.8 — RC na base em qualquer ângulo e pontos verdes para placas e RC · 13/12/2026
- **RC na base**: com o RCX, clique na GC e depois na mola que sai dela. A RC fica entre a chapa e a mola, do lado mais perto do cursor. Mola em pé: RC90 do kit, em qualquer dos 4 lados; mola inclinada: a RC do ângulo dela com a chapa (ex.: RC60 do lado para onde ela tomba, RC120 do outro).
- **Pontos verdes do Kit X**: com a PX na mão, cada vão fechado de molas onde cabe uma placa ganha um ponto verde no centro; com o RCX, cada canto livre. Passe o cursor num ponto para ver a peça e clique para pôr, sem escolher esfera por esfera. Escolher à mão continua valendo.
- Um vão retangular com as medidas de uma placa do kit (com estoque) vira a **P6x6 ou P6x12 do kit**, em vez de uma placa para fabricar.
- A placa ajustável não aceita mais um vão com uma esfera no meio.

### 2.0.0-beta.7 — Placa de N lados, RC de qualquer ângulo e revisão do código · 13/12/2026
- **Placa ajustável (PX)**, em Placas: clique nas esferas do contorno, em ordem, e feche clicando de novo na primeira (ou Enter). A placa é plana, de 3 ou mais lados e, por enquanto, convexa. Cada formato novo ganha um código (P5, P5-2…); outra placa igual, em qualquer posição, usa a mesma peça. Clicar na última esfera de novo (ou Backspace) a tira; Esc recomeça.
- **RC ajustável (RCX)**, em Ligações: clique numa mola e depois em outra da mesma esfera. A ligação rígida nasce no ângulo das duas (ex.: RC72.5), preta, e trava esse ângulo como a RC90 trava o dela. A 90°, vai a RC90 do kit.
- As duas são peças para **fabricar**: aparecem na paleta logo abaixo do PX e do RCX, na lista de peças e escuras nas pranchas.
- **Estabilidade saiu do resumo** (fica para o Simolar, na 3.x): era recalculada a cada edição e deixava estruturas grandes lentas (até 2 s por edição num prédio de 8 pavimentos).
- **BETA e oficial**: a oficial ainda não conhece as ligações super leves nem a RC ajustável. Ir para a oficial com elas pede confirmação, e ao voltar para a BETA elas reaparecem, mesmo que a estrutura tenha sido editada na oficial.
- **Pranchas**: estrutura plana mostra "Planta 74 mm" (sem "× 0"). PDF com a biblioteca atualizada (jsPDF 4), sem os avisos de segurança.
- Por dentro: barras ajustáveis agora seguram RC e CC como as do kit; testes de interface (no navegador) entram no repositório e rodam a cada publicação; código das pranchas e do estado dividido em arquivos menores.

### 2.0.0-beta.6 — Kits mínimos abaixo da lista de peças · 17/11/2026
- Na capa, os **kits mínimos para montar** saíram de "Dados da estrutura" e foram para baixo da lista de peças, no lugar de "Sem limite de peças", com a mesma letra. Com o estoque contado, a linha "Kits: …" do estoque continua antes deles.

### 2.0.0-beta.5 — Pranchas com o nome da estrutura, peças variáveis escuras, massa e kits mínimos · 17/11/2026
- **O título das pranchas é o nome da estrutura** (o da montagem), no carimbo e na capa. Clicar nele e mudar renomeia a estrutura. "MOLA STRUCTURAL MODEL" continua na capa, também editável.
- **Peças variáveis escuras nas pranchas**: barras e tirantes ajustáveis, peças criadas e ligações super leves saem escuras nas plantas, vistas, cortes e isométricas, como na cena. Na lista de peças, um quadradinho escuro marca o código, com legenda embaixo.
- **Dados da estrutura** na capa ganham a **massa estimada** e os **kits mínimos para montar**, inclusive com o estoque sem limite (com os pacotes de ligações super leves e de barras reguláveis).

### 2.0.0-beta.4 — Tab escolhe quem anda ao ligar duas esferas · 17/11/2026
- Ao ligar duas esferas já colocadas (clique na primeira, depois na segunda), continua sendo **só a segunda** que anda para a mola caber. Agora, com a primeira escolhida, o **Tab** troca: **as duas andam por igual** → **só a primeira anda** → volta ao começo (Shift+Tab volta). O rodapé mostra quanto cada uma anda e o modo atual.
- Se uma das duas não pode andar (presa por uma RC90, por exemplo), "as duas" passa a ser "só a outra", e o rodapé avisa.

### 2.0.0-beta.3 — Ângulos e distâncias entre duas peças e polígono regular de bases · 17/11/2026
- **Duas molas selecionadas** (com uma esfera em comum): o painel da direita mostra o **ângulo entre elas**, e dá para digitar outro. A primeira selecionada fica; a segunda gira em volta da esfera comum, no plano das duas, levando junto o que está pendurado nela. Lembrete no painel: ângulo interno de um polígono regular = 180° − 360°/N (pentágono 108°, decágono 144°).
- **Duas GCs selecionadas**: a **distância** entre elas e o **ângulo da reta** (a partir do eixo X, visto de cima), os dois editáveis; a segunda anda.
- **Completar polígono regular**: com duas GCs (um lado), escolha o número de lados e clique "↺ esquerda" ou "↻ direita": as GCs que faltam aparecem, todas na mesma distância. Ex.: um decágono de bases em dois cliques.
- A placa de vários lados e a RC de qualquer ângulo passam para a próxima BETA.

### 2.0.0-beta.2 — Barra e tirante ajustáveis, kits extras e troca por área · 17/11/2026
- **Barra ajustável (BX) e tirante ajustável (TX)**: com a chave Ajustável, aparecem no fim de Barras e de Diagonais. Clique numa esfera e depois em outra: a peça nasce com o comprimento entre as duas (B5.12, T7.81…), preta. A barra diz de qual Barra de Comprimento Regulável ela sai (A.B3-B4 … A.B9-B15) ou que precisa ser fabricada; o tirante é fabricado. As peças criadas aparecem na paleta logo abaixo do BX e do TX e vão no arquivo.
- **Estoque sem o Kit X**: as peças criadas são do próprio siMOLAdor e estão sempre disponíveis. No lugar, **"Kits extras"**: Barras reguláveis (quantas na montagem e quantos pacotes, 2 de cada modelo por pacote; as que precisam ser fabricadas) e Ligações super leves (pacotes de 12). A barra do Estoque mostra "+ 1× REG + 1× LC", e o carimbo das pranchas, "BARRAS REGULÁVEIS".
- **Trocar várias esferas de uma vez**: selecione por área (ou Ctrl+clique) e clique no LC da paleta, em "Trocar esferas" no Estoque ou no botão do painel da seleção. Se todas já são LC, voltam para C.
- **Menu reduzido da paleta** também mostra o LC, o BX, o TX e as peças criadas.
- Próxima BETA: placa de vários lados e RC de qualquer ângulo.

### 2.0.0-beta.1 — Chave Ajustável e ligações super leves · 17/11/2026
- **Duas versões no ar**: a oficial (1.10.9) e a BETA (a 2.x do dia a dia). O botão **BETA** leva de uma para a outra, e a estrutura aberta vai junto. Cada uma funciona sem internet por conta própria, e a BETA se instala como "siMOLAdor BETA".
- **A chave Ajustável funciona** (ao lado da barra de baixo) e fica lembrada no navegador. Abrir um arquivo com peças da 2.x a liga sozinha.
- **Ligações super leves (LC)**: com a chave ligada, aparecem na paleta (logo abaixo da C) e no Estoque ("Trocar esferas"). Clique no LC e depois nas esferas do modelo: cada uma vira uma ligação super leve, preta; clicar de novo volta para C. Também dá pelo painel da esfera. Mesmo tamanho e mesmo ímã da C: os encaixes e as regras não mudam, só a massa (≈ 4,7 g) e a cor.
- **Sem limite no estoque**, mas o mínimo de kits diz quantos **pacotes de 12** comprar (ex.: 15 LC = 2 pacotes); a barra do Estoque e o carimbo das pranchas mostram os pacotes. A massa no resumo usa os 4,7 g. A esfera trocada deixa de gastar C.
- O Kit X (barra, tirante, placa e RC ajustáveis) vem nas próximas entregas da BETA.

## 1.10 — Pronto para usar fora do site

### 1.10.9 — Barras de Comprimento Regulável pela embalagem · 17/11/2026
- Preparação da 2.x (nada muda na tela): o programa passa a conhecer os quatro modelos das Barras de Comprimento Regulável da Mola, pela embalagem: **A.B3-B4, A.B4-B6, A.B6-B9 e A.B9-B15**. A faixa vai até B15 (o site dizia B12). Na 2.x, cada barra criada vai dizer qual regulável a faz, ou que precisa ser fabricada.

### 1.10.8 — CC90 sozinha, no papel da CC · 17/11/2026
- **A CC90 pode ir sozinha** num par de barras alinhadas, nos mesmos lados da esfera que a CC, e faz o mesmo papel: deixa a viga contínua (a fenda fica vazia). Continua podendo ir em cruz por cima de uma CC do outro par.
- Tirar a CC de baixo não apaga mais a CC90: ela fica, fazendo o papel da CC no par dela.
- Não cabem duas peças no mesmo par e no mesmo lado: a CC90 não vai por cima de uma CC do mesmo par, e a CC não entra embaixo de uma CC90 do mesmo par (o rodapé diz por quê).

### 1.10.7 — Chapas moduladas, setas pelo que se vê e giro com Shift · 15/11/2026
- **Chapas sempre na grade**: girar uma chapa e voltar a 0° a deixa exatamente onde estava, e ela volta a encostar na vizinha. Antes, cada giro arredondava a posição, e andar com as setas numa chapa girada a tirava da grade: ao voltar a 0° sobrava uma fração de módulo e ela não encostava mais. As peças em cima também voltam aos pontos exatos da grade.
- **Setas pelo que se vê**: com a chapa selecionada, ← → andam para a esquerda e a direita da tela, ↑ ↓ para longe e para perto, de qualquer lado que se olhe. O passo é sempre num eixo da grade (o mais próximo do que se vê).
- **Shift + ← / →** gira a chapa 15° (→ horário, ← anti-horário, vistos de cima), sempre para o próximo múltiplo de 15°.
- **Passos**: Ctrl + setas andam 6 módulos (antes era Shift) e Alt + setas, 1/4 de módulo.

### 1.10.6 — CC e CC90 com o formato real, massa das peças e passo do cabo medido · 13/11/2026
- **CC e CC90 como as peças de verdade**, pelas fotos da equipe: trapézios com as pontas a 45° e um recorte em V que abraça a esfera. A CC90 tem uma fenda e vai **em cruz** por cima da CC. Mudou na cena, na paleta e nas pranchas. As medidas (≈ 44 × 9,6 mm e 45,5 × 13 mm, 6 mm de espessura) estão na planilha e nas configurações, para conferir com paquímetro.
- **Massa da estrutura** no resumo ("Massa ≈ 280 g"), com as pesagens da equipe. As massas também aparecem nas configurações (aba Peças) e ficam na planilha, prontas para a simulação. O cabo e as peças do Kit 3 ainda não têm massa: o resumo diz quais ficaram de fora.
- **Cabo**: o passo passou para o medido (80 bolinhas em 26,5 cm = 3,31 mm). Para a diagonal de 12M × 12M continuar com 60 bolinhas, a ligação de cabo (CABLE C) ficou com 11 mm. Os cabos são recontados: alguns ganham uma bolinha, e um cabo agora cabe entre esferas a partir de ≈ 58 mm (antes ≈ 68 mm).

### 1.10.5 — Pranchas em inglês e espanhol, diagonais visíveis no escuro e título que acompanha o desenho · 08/11/2026
- **Pranchas no idioma escolhido**: capa, plantas, vistas, carimbo e PDF/DXF/SVG saem em inglês ou espanhol quando a interface está nesse idioma (o nome do projeto e os textos que você digitou ficam como estão).
- **Muito mais texto traduzido**: as mensagens das regras de encaixe, as dicas do rodapé com números, o painel das peças, os cabos, as chapas, os arquivos e o "sem limite" do estoque. As traduções ficam numa tabela (`i18n-textos.tsv`) que abre em qualquer planilha.
- **Modo escuro**: diagonais e cabos ficaram mais claros e não somem mais no fundo escuro.
- **Chave "Ajustável"** agora fica ao lado da barra de baixo, na mesma altura.
- **Pranchas**: arrastar um desenho leva o título dele junto; arrastar só o título continua movendo só o título.

### 1.10.4 — Modo escuro, inglês e espanhol, e a RC90 na base como a equipe confirmou · 08/11/2026
- **Modo escuro** (Configurações › Aparência › Tema): fundo grafite, painéis e menus escuros, letras claras. A chapa fica clara para contrastar com o fundo (opção "Do tema"; dá para escolher outra cor). "Do sistema" segue o modo escuro do computador. As folhas das pranchas continuam brancas.
- **Idiomas** (Configurações › Idioma): **English** e **Español**, além do português. A troca é na hora, sem recarregar, e fica guardada neste navegador. Menus, paleta, resumo, painel da peça, configurações, atalhos, barra das pranchas e as dicas mais comuns estão traduzidos; o que ainda não estiver aparece em português. As pranchas continuam em português (padrão do Desafio).
- **RC90 na base**: como a equipe confirmou (a GC é rótula e a RC90 trava uma direção só), a RC90 entre a GC e o pilar agora trava só o tombamento **no plano dela**; o pilar ainda tomba para o outro lado. Duas RC90 na mesma GC, em lados perpendiculares, engastam o pilar.

### 1.10.3 — Chave "Ajustável" (em breve) e Kit X no estoque · 08/11/2026
- **Chave "Ajustável"** no canto de baixo, à direita: é por ela que, na linha 2.x, vão ligar o **Kit X** e as peças ajustáveis (barra, tirante, placa e RC de qualquer medida). Por enquanto aparece desativada, como o Simolar; clicar explica o que ela vai fazer.
- No Estoque, o **Kit A** virou **Kit X** (eram o mesmo kit).
- Por dentro: o **tirante** já pode ser uma peça criada (código T5.83), ao lado de barra, placa e RC.

### 1.10.2 — Base para o Kit X (por dentro, sem mudar o uso) · 08/11/2026
- Nada muda no uso: montagem, pranchas e arquivos funcionam como na 1.10.1.
- Por dentro, o programa já sabe guardar **peças criadas** (o futuro Kit X da 2.x): elas vão junto no arquivo `.mola`, para ele abrir igual em outro computador, e já existe o formato do catálogo de peças `.kit`.
- Placas de **qualquer número de lados** já são desenhadas na cena e nas pranchas, e entram na conta de rigidez (para a placa ajustável).
- O estoque já aceita um kit **sem limite** (o Kit X), ao lado dos kits contados. O Kit X aparece no Estoque como "2.x".
- A planilha de parâmetros ganhou a seção **Kit X**: faixa das Barras de Comprimento Regulável (B3 a B12, a medir) e a precisão dos códigos (0.01 M e 0.1°).

### 1.10.1 — Pavimentos na capa, planta baixa a qualquer altura e mais liberdade nas pranchas · 08/11/2026
- **Pavimentos na capa**: abaixo da lista de peças, um esquema da vista A só em linhas, com cada pavimento tracejado e o nome ao lado.
- **Planta baixa a qualquer altura**: com **Corte** ligado, passe o cursor numa vista e clique na altura desejada. Sai uma planta baixa cortada ali, com o título "PLANTA BAIXA" e "ALTURA = 12,5 cm" embaixo. Para mudar a altura, é só editar esse texto: aceita cm, mm, m ou módulos ("8 M"). As molas cortadas aparecem como círculos pretos. As vistas não ganham marca; a planta aparece no esquema da capa como um andar a mais.
- **Marcadores de vista (A–D) arrastáveis**: aproxime ou afaste cada triângulo da planta para que não fique em cima de uma cota.
- **Escolher vários na prancha**: arraste no papel vazio para desenhar um retângulo, como na montagem. Depois, arraste um dos escolhidos para mover todos juntos, ou aperte Delete para tirar os desenhos da prancha. Shift soma à seleção.

### 1.10.0 — Arquivos de verdade, uso sem internet e aviso de versão nova · 05/11/2026
- **Salvar no mesmo arquivo**: Ctrl+S grava por cima do arquivo aberto (no Chrome e no Edge), sem perguntar de novo. **Salvar como** (Ctrl+Shift+S) escolhe outro. Nos outros navegadores, Salvar continua baixando o arquivo.
- **Seta ao lado de Salvar**: Salvar como, **Recentes** (os últimos 8 arquivos) e **Cópias automáticas**. Antes de abrir outro projeto, começar um novo ou abrir um exemplo, e a cada 5 min de trabalho, a estrutura é guardada ali. Nada se perde por engano.
- **Ponto amarelo ao lado do nome**: há alterações que ainda não foram para o arquivo. Fechar a aba nesse estado faz o navegador perguntar.
- **Arquivo de versão mais nova**: em vez de recusar, o programa pergunta se quer abrir assim mesmo, com o que esta versão conhece. O `.mola` agora guarda a versão do programa que o salvou.
- **Funciona sem internet**: depois de abrir o site uma vez, o programa inteiro fica guardado no computador (inclusive pranchas e PDF). A fonte agora vem junto com o programa.
- **Instalar como aplicativo**: no Chrome e no Edge, Configurações › Sobre › Instalar no computador (ou o ícone na barra de endereço). O app ganha ícone e janela própria, e abre `.mola` com duplo clique.
- **Aviso de versão nova**: quando sai uma versão, aparece "Há uma versão nova pronta · Atualizar"; depois, "Atualizado para a versão… · Ver novidades".
- **Configurações › Sobre**: versão, últimas novidades, Instalar e **Copiar relatório de erro**, para mandar à equipe quando algo der errado. A tela de erro também tem o botão.

---

## 1.9 — Montagens de cabo e configurações pessoais

### 1.9.0 — Anéis, clip múltiplo, emendas, régua 1:1 e menu de configurações · 04/11/2026
- **Anel de cabo** (CABLE R pequeno e médio): um ponto no ar onde vários cabos se encontram, para redes, coberturas suspensas e tensegridade. Escolha o anel na paleta (grupo Cabos), ajuste a altura com ↑/↓ e clique; depois ligue os cabos nele. O anel só recebe cabos. Com duplo clique, ele anda na horizontal e os cabos são recontados.
- **Clip de múltiplos cabos** (M CABLE CLIP C): numa esfera com dois ou mais cabos, clique com o clip múltiplo e os cabos passam a sair de uma CABLE C só (até 5 por clip). Economiza CABLE C; o estoque conta o clip.
- **Emenda**: um cabo maior que o que sobrou num rolo agora sai em dois pedaços emendados por um CABLE CLIP C (cada pedaço com pelo menos 4 bolinhas), reaproveitando as sobras. Cabo maior que um rolo inteiro também dá, se houver rolos.
- **Cabo sem cortar** (laço): no painel do cabo, "Sem cortar" deixa o resto do rolo sobrando para fora. O plano de corte reserva o rolo para ele.
- **Régua de bolinhas 1:1 nas pranchas**: quando há cabo, entra a prancha "Plano de corte do cabo", com cada pedaço desenhado em tamanho real, bolinha a bolinha, e uma linha de 100 mm para conferir a impressão (imprima sem "ajustar à página").
- **Configurações num lugar só**: a engrenagem abre direto a janela, com as abas de antes (Geral, Peças, Medidas gerais, Cabo) e quatro novas:
  - **Tutorial**: seis primeiros passos, que se marcam sozinhos quando aparecem na estrutura, com botões que já pegam a peça certa;
  - **Aparência**: cor da chapa (preta, grafite, clara), fundo da cena, eixos no canto e animações;
  - **Perfil**: nome e equipe, que saem na capa das pranchas ("Gerado pelo siMOLAdor por …");
  - **Idioma**: português. Inglês e espanhol ainda não (os textos precisam ser separados para tradução).
- Aparência, perfil e tutorial ficam no navegador de cada um; não mudam o projeto.

---

## 1.8 — Edição por etapas, pranchas editáveis e cabo em cabo

### 1.8.3 — Rigidez à vista e código do mouse reorganizado · 04/11/2026
- **Rótulas que giram**: com uma peça andando (duplo clique), as esferas e GC em que as molas mudam de ângulo ganham um anel laranja. Dá para ver o que a estrutura dobra para a peça chegar ali.
- **G no arraste livre**: quando a peça tem 2 ou mais graus de liberdade, G passa a seguir um modo de cada vez (uma liberdade só, num caminho azul/vermelho, com Tab nas referências). Depois do último modo, volta ao livre.
- **Diagonal frouxa com barriga**: a diagonal cujas pontas ficaram mais perto que o vão dela é desenhada pendendo, com o comprimento dela, em vez de reta.
- **Barra Livre**: com a peça escolhida por clique na paleta, passar o cursor sobre uma esfera agora começa a barra livre (antes a ligação de dois cliques tomava a esfera e a barra não começava).
- **Por dentro**: o código do posicionamento com o mouse foi dividido por ferramenta (GC, barras, cabo, mexer, peças comuns, retângulo), e todo o estado de um comando ficou num objeto só, que se zera sozinho na troca de comando. Menos chance dos bugs de "clique que não coloca".

### 1.8.2 — Mais leve de abrir e mais resistente a erros · 28/10/2026
- **Abre mais rápido**: as pranchas (desenhos, PDF e DXF) só carregam quando são abertas, e as bibliotecas do 3D ficam em arquivos à parte, que o navegador guarda: numa versão nova, só o código do programa é baixado de novo (cerca de um quarto do que era). A fonte não segura mais a abertura (a página aparece antes e troca a letra quando ela chega).
- **Mais leve parado**: a cena 3D só desenha quando algo muda (antes desenhava 60 vezes por segundo mesmo parada). O computador esquenta menos e a bateria dura mais.
- **Um erro não trava mais a montagem**: se algo der errado no meio de um gesto, o comando recomeça limpo e o rodapé avisa, em vez de o clique parar de funcionar até recarregar a página. O mesmo vale para os atalhos de teclado.
- **Cada comando começa limpo**: o que um comando guardava (Tab, ligação começada, barra livre, ponto da GC) é zerado ao trocar de comando, num lugar só. Foi esse tipo de sobra que causou os bugs do clique que não colocava a peça.
- **Arquivo com peça desconhecida** (de outra versão ou de uma planilha mudada): a peça fica de fora, com aviso, em vez de quebrar a cena.
- **Versões renumeradas** no formato X.Y.Z (ver "Como numerar"); mensagens do histórico do Git reescritas dizendo o que mudou; README atualizado.

### 1.8.1 — Pranchas mais completas e cabo preso em cabo · 26/10/2026 (antes 1.25)
- **Cabo preso em cabo (pendural)**, primeira versão: com o cabo na mão, a ponta pode ser uma **bolinha de outro cabo** em vez de uma esfera. Um CABLE CLIP C prende a bolinha do cabo principal pelo furo do meio e a ponta do pendural; o cabo principal continua um pedaço só. Referências nos cabos, como os pontos das barras: **verde** na bolinha que fica na vertical de uma esfera ou GC (pendural a prumo) e **amarela** no meio do cabo e na bolinha mais perto da primeira ponta (pendural perpendicular). O **ponto de cabo** só recebe cabos, uma bolinha prende um pendural só e, com duplo clique, desce ou sobe bolinha a bolinha na linha do pendural, com o cabo principal recontado (forma de ponte pênsil). Tirar o pendural junta o cabo de volta; tirar o cabo principal leva os pendurais.
- **Cabo calibrado**: a distância entre bolinhas passou de 3,2 para 3,15 mm, para a diagonal de um quadrado de 12M × 12M dar as **60 bolinhas** que a equipe mediu (antes dava 59). Os cabos já colocados são recontados.
- **Pranchas: escala personalizada**: além das escalas usuais, "Personalizada" abre o campo 1/n (na barra de cima e no painel de cada desenho).
- **Pranchas: Ctrl+Z e Ctrl+Y** desfazem e refazem as mudanças das pranchas (carimbo, folha, escala, Mostrar, desenhos inseridos, tirados ou mudados de prancha, cortes, títulos, posições). Também pelos botões ao lado de "Pranchas". É separado do desfazer da montagem.
- **"Voltar ao automático"** (antes, dois botões que confundiam): um menu com **Desenhos das pranchas** (quais desenhos vão em cada prancha: tira os inseridos, devolve os tirados) e **Posições** (onde cada coisa fica na folha: o que foi arrastado volta ao lugar), cada um dizendo o que faz.
- **Barra lateral "Inserir"** à esquerda, como a paleta recolhida da montagem: planta, vistas A–D, isométricas, cortes e Corte.
- **Quatro isométricas** para inserir, uma de cada canto (A-D, D-C, C-B, B-A). Saem "SEM ESCALA".
- **Cortes nas vistas transversais**: a vista que olha ao longo da linha de corte mostra o corte de lado, com setas e número.
- **Apagar um corte**: clicando em C1, aparece a lixeira vermelha ao lado (Ctrl+Z desfaz).
- **Renderizada**: nova opção no Mostrar e no painel de cada desenho (vem desligada, no "simplificado"). Ligada, o desenho vira a foto da cena 3D na escala dele, com cotas, eixos e indicações por cima.

### 1.8.0 — Edição por etapas, RC90 só no plano dela e pranchas editáveis · 21/10/2026 (antes 1.24)
- **Edição por etapas** (duplo clique numa peça): a primeira etapa continua sendo a liberdade local (numa esfera, o "mover só o nó"). **Espaço passa para a próxima etapa** (antes era o Tab): a posição da etapa atual fica (um passo no Desfazer) e a **forma dela trava**, e só a próxima liberdade mexe. Exemplo: no pórtico simples, a esfera anda na circunferência; com Espaço, o pórtico inteiro tomba em volta das GC sem se deformar. **Shift+Espaço** volta uma etapa. O rodapé mostra "Etapa 2 de 3".
- **Tab percorre as referências do caminho**: limites azul/vermelho e posições na horizontal/vertical (o que as setas ← / → faziam, e elas continuam valendo). Na **esfera de uma mola**, o Tab passa também pelas **circunferências**: a da mesma altura (a mola mantém a inclinação), a vertical no mesmo rumo, a horizontal e as verticais nos planos X–Z e Y–Z. Escolhida uma, a esfera desliza só nela, seguindo o cursor.
- **RC90 trava só o ângulo no plano dela**: no plano perpendicular a mola ainda gira. No "mover só o nó", a RC90 não trava mais o nó de vez: o canto de um pórtico com RC90 anda no círculo dele, e um pilar com balanço preso por RC90 tomba de lado, com o balanço a 90°.
- **Pranchas com a cara nova**: a tela das pranchas ganhou a mesma barra leve da montagem, com as dicas no rodapé.
- **Carimbo novo**: logos · **título** (maior, em negrito) e **subtítulo** · **desenhos** da folha ("PB 1º PAVIMENTO", "VISTA-A", "CORTE 1") · **kits** usados · "**ESCALA: 1/5**" (ou "INDICADA", quando a folha tem mais de uma escala) · número da folha **02/05**, sem o "P_". Título e subtítulo se editam **clicando neles na própria prancha** e mudam em todas as folhas (os campos "linha 1" e "linha 2" saíram da barra de cima).
- **Escala gráfica** na direita da folha, em pé e sem moldura.
- **Folha A2 e personalizada** (largura × altura em mm), além de A3 e A4.
- **Mostrar**: cotas, eixos, indicações de peças e indicações de vistas ligam e desligam em todas as pranchas de uma vez.
- **Inserir desenhos**: ícones do cubo visto de cada lado (planta de um pavimento, vistas A–D e os cortes). Clica no ícone e depois na prancha: o desenho entra ali, na escala do momento (um contorno mostra o tamanho antes). Desenho inserido guarda a escala dele; os do arranjo automático seguem a escala geral. Prancha em branco no fim da lista; prancha vazia pode ser excluída; "Arranjo automático" volta ao padrão.
- **Clique num desenho** abre o painel dele: título e subtítulo ("pavimento tipo"), escala, prancha, "Global" e as indicações só dele (desmarcando "Global", o desenho não muda quando se mexe na barra de cima) e "Tirar da prancha" (ou Delete). Ex.: numa torre, tirar os pavimentos repetidos.
- **Cortes**: botão "Corte" e dois cliques numa planta baixa marcam a linha; o "Corte 1" vem pronto para colocar na prancha. Aparece o que está na linha ou atrás dela, e a mola atravessada vira a seção cortada. A linha de corte, com setas e número, aparece nas plantas.
- O arranjo das pranchas, os cortes e os ajustes de cada desenho ficam no arquivo `.mola`.

## 1.7 — Rigidez: a estrutura acompanha ou trava

### 1.7.3 — Correção: clique que não colocava a peça · 14/10/2026 (antes 1.23.1)
- Depois de **ligar uma mola clicando nas duas esferas**, o programa guardava a esfera que estava sob o cursor e, nos comandos seguintes (outra peça, GC, caminho azul), o clique só trocava a esfera de partida da ligação, sem colocar nada, até recarregar a página. Agora isso vale só enquanto a própria ligação está em uso.

### 1.7.2 — O que mexe junto (Tab amplia) e GC perto da estrutura · 14/10/2026 (antes 1.23)
- **Tab amplia o que mexe junto**: no duplo clique, começa pelo menor conjunto que mexe e o Tab vai ampliando: **só a peça** (as vizinhas paradas; numa esfera, o "mover só o nó") → **as vizinhas** (a próxima liberdade) → cada **pavimento** (tudo daquela altura para cima; o de baixo fica parado e com a mesma forma) → **a estrutura toda**, até as GC. Shift+Tab reduz. O rodapé diz qual conjunto está valendo ("Mexe: pavimento Z ≥ 12 M (2 de 4)") e as esferas que podem mexer ganham um halo azul leve. Só aparecem os conjuntos que mexem e que trazem uma liberdade nova.
- **Paradas do caminho azul agora nas setas ← / →** (limites azul/vermelho e posições na horizontal/vertical), porque o Tab passou a ampliar o conjunto.
- **GC perto da estrutura**: com a GC na mão (e os pontos azuis ligados), aparecem na chapa os **círculos azuis** onde uma mola chega até a GC, sempre a pelo menos 40° da chapa: uma **mola nova** até uma esfera baixa (o ponto logo abaixo da esfera, quando a mola fica em pé), ou uma **mola pendurada** (ponta solta) que **desce girando** e vira a GC. O cursor perto do círculo encaixa nele (passos de 15° puxam); o clique põe a GC e liga a mola numa só ação; **R** alterna entre as molas que chegam ali e "só a GC".
- **Correção**: o arraste livre (duplo clique, 2 ou mais graus de liberdade) podia ficar preso numa posição que não valia, e nenhum clique deixava a peça até recarregar a página. Agora cada duplo clique recomeça do lugar original e, se a posição não vale, o arraste tenta de novo a partir dele.

### 1.7.1 — Rigidez: a estrutura acompanha (ou trava) · 14/10/2026 (antes 1.22)
- **Modelo das ligações para mexer peças**: esfera = rótula; mola = barra; **RC90** trava o ângulo entre duas molas; **RC90 na base** engasta o pilar na GC; **CC** trava o par alinhado em 180° (e a **CC90** o par perpendicular); **placa** = corpo rígido; **diagonais e cabos** só tração (não deixam esticar; afrouxar pode, com aviso); GC fixa.
- **Duplo clique numa esfera, mola, diagonal ou placa**: a peça anda e a estrutura acompanha o que as ligações deixam. **Travada** (0 graus de liberdade): o rodapé diz o que trava. **Caminho** (1 grau): azul/vermelho como antes, agora para conjuntos inteiros (ex.: pórtico com RC90 nos esquadros tomba em torno da linha das GC). **Livre** (2 ou mais): a peça segue o cursor e o resto mexe o mínimo (primeiro só ela, depois as vizinhas). A esfera que só ela precisa mexer continua no "mover só o nó".
- **Tab no caminho**: além dos limites azul/vermelho, para nas posições em que a peça ou as molas dela ficam **na horizontal ou na vertical**.
- **Tab na colocação** dá a próxima opção da peça (o mesmo que R); sobre uma esfera com barra na mão, continua percorrendo os pontos amarelos e laranja.
- **Estabilidade** no resumo: graus de liberdade da estrutura (0 = rígida; mais = mecanismo), por parte quando as GC separam; o painel de cada peça diz como ela pode mexer.

### 1.7.0 — Girar o conjunto em torno das GC, atalhos novos · 14/10/2026 (antes 1.21)
- **Duplo clique numa mola, diagonal ou placa gira o conjunto** em torno das GC em que ele se apoia, como um bloco (as molas não mudam de tamanho), pelo caminho azul/vermelho: em 1 GC, em volta dela (esfera); em 2 GC, em torno da linha entre elas (círculo, com o eixo tracejado e o cilindro que a peça varre). Ex.: a placa apoiada em duas GC com os pilares e a viga: pega a viga e inclina tudo junto. Tab nos limites e Enter como antes. Travado (3 GC fora de uma linha ou RC90 na base): a peça vai para outro lugar, como antes.
- **Delete numa mola com enrijecedor** tira primeiro o enrijecedor; o segundo Delete apaga a mola.
- **Resumo**: o duplo clique não abre mais; **Esc sempre fecha**; **C** abre e fecha a qualquer momento (até no meio de um comando).
- **Atalhos**: **1 · 2 · 3** = bolinhas do encaixe (grade verde, vão azul, triângulos amarelos); **4 · 5 · 6** = direção das barras (Eixos, passo, Livre). G, V e T ficaram livres.
- Placas que se mexem aparecem no fantasma (antes sumiam durante o giro).

## 1.6 — Configurações e biblioteca

### 1.6.0 — Configurações e biblioteca · 14/10/2026 (antes 1.20)
- **Configurações (engrenagem)** de verdade: módulo, ângulo mínimo entre molas, ângulo mínimo da mola na GC, passo das inclinadas (o botão da barra de baixo mostra o passo novo) e tamanho da chapa. Cada valor mostra o padrão da planilha quando muda; antes de aplicar, o menu diz o que muda na estrutura aberta (tamanho das peças, GC fora da chapa, chapas sobrepostas, ângulos abaixo do novo mínimo).
- **Configurações avançadas**: janela com abas laterais (no estilo dos atalhos): **Peças** (medidas e pesos de cada peça; as medidas das regras acompanham o módulo), **Medidas gerais**, **Cabo e enrijecedor**, **Geral**; e, em breve, **Tutorial**, **Aparência**, **Idioma** e **Perfil**.
- **Proteção contra configurações que quebram o programa**: limites e checagens cruzadas bloqueiam o Aplicar; aplicar recarrega o programa com a estrutura salva; se a abertura travar, a seguinte volta ao padrão sozinha e avisa; valores ilegíveis são ignorados; tela de erro com "Voltar às configurações padrão"; `?padrao` no endereço abre sem elas.
- **Biblioteca** (ao lado da engrenagem): a biblioteca online de modelos dos usuários vem depois; por enquanto, os exemplos que vêm com o programa abrem com um clique.
- Abrir um .mola feito com outro módulo avisa a diferença.

## 1.5 — Kit 3: cabo e enrijecedor

### 1.5.1 — Enter, destaque e resumo no duplo clique · 13/10/2026 (antes 1.19)
- **Enter = clique**: colocando uma peça, ligando esferas, pondo cabo ou enrijecedor, ou movendo só o nó (inclusive depois do Tab nos limites), o Enter vale como clique no lugar do cursor; sem ferramenta, seleciona a peça sob o cursor.
- **Duplo clique abre o resumo** com a peça, até o **Esc** (que também cancela o movimento). A preferência de resumo aberto/fechado pelas setas não muda.
- **Destaque antes do clique**: com o cabo na mão, a esfera sob o cursor fica azul; com o enrijecedor, a mola.
- **Menu pequeno com duas colunas**: os números (restam/total) ficam numa linha por linha do menu, "esquerda · direita", sem se sobrepor.

### 1.5.0 — Kit 3: cabo e enrijecedor · 13/10/2026 (antes 1.18)
- **Kit 3 no estoque** (azul): C 18, RC90 12, GC 8, 2 chapas, B6 30, B12 9, D6x6 9, D6x12 9, cabo (rolo de 3,35 m), 24 ligações de cabo, 50 clipes, 4 clipes múltiplos, 20 anéis e 9 enrijecedores. As bolinhas azuis na paleta mostram o que vem dele.
- **Cabo** (CABLE, grupo "Cabos" da paleta): clique numa esfera e depois em outra. O programa monta esfera · CABLE C · CABLE CLIP C · cabo · CABLE CLIP C · CABLE C · esfera (ligações e clipes entram sozinhos) e diz o pedaço em **bolinhas** e cm. O cabo aparece como corrente de bolinhas, com as ligações nas pontas. Regras: mínimo de duas bolinhas, lugar da ligação na esfera (20° das outras peças), não atravessa esferas, molas, placas nem RC90; em Mover só o nó ele estica junto (só tração).
- **Quanto cabo**: o resumo mostra "n/m cm | y/x bolinhas" e o **plano de corte** de cada rolo; a capa das pranchas lista os cortes. O cabo acaba quando um pedaço não cabe no que sobrou dos rolos; as ligações (24 por kit) limitam a 12 cabos por Kit 3. Nas vistas, o cabo é uma linha fina com o clip marcado nas pontas ("CABO").
- **Enrijecedor** (BS): clique numa mola B6 ou B12 para pôr o tubo transparente (BS6 ou BS12); clicar de novo tira.
- Medidas do cabo, das ligações e do enrijecedor **estimadas pelas fotos** (em `parametros.xlsx`, seção "Cabos e enrijecedores"): conferir com o kit.
- Paleta um pouco mais compacta (cabem os grupos novos); o cabo mostra quantos centímetros restam.

## 1.4 — Interface leve e mover com o mouse

### 1.4.7 — Resumo só pelas setas · 13/10/2026 (antes 1.17)
- **Clicar ou dar duplo clique numa peça não abre mais o resumo** (ele ia e voltava a cada clique). O resumo abre e fecha só pelas setas « »; aberto, mostra a peça selecionada; fechar não solta a seleção. O duplo clique mostra o caminho de movimento direto na cena.
- **Nome da peça selecionada** bem de leve no canto de baixo, à direita, antes da versão (esfera e GC com a posição; molas, placas e ligações pelo nome; chapas; quantas peças na seleção). Some quando o resumo está aberto.

### 1.4.6 — Caminho azul e vermelho, resumo deslizando · 13/10/2026 (antes 1.16)
- **Caminho da esfera em azul e vermelho**: ao mover só a esfera (duplo clique), o caminho já mostra em **vermelho** onde ela não pode ficar (ângulo mínimo entre molas, 40° na GC, cruzamentos, abaixo da chapa...) e em azul onde pode. Na esfera de uma mola, a superfície e os anéis ficam pintados; no círculo de duas molas, os trechos.
- **Tab pula para os limites** entre azul e vermelho (Shift+Tab volta); os limites do círculo aparecem como pontinhos azuis. Na esfera, os limites são os do meridiano que passa pelo cursor. Mexer o cursor volta ao normal.
- **Resumo desliza** como a paleta: abre e fecha por cima da cena, a estrutura desliza junto para o meio da parte visível e a barra de baixo acompanha sem saltar (os textos dela encolhem suavemente, só quando não cabem).
- **Menu pequeno de peças** com estoque limitado: **restam/total** bem clarinho ao lado de cada símbolo.
- **Menos orientações**: saíram "setas movem · posição, giro e nome no painel" do menu da chapa, os textos de atalhos do painel da chapa e da seleção, a linha "arraste / duplo clique" do painel da peça e as listas de ajuda da estrutura vazia (tudo continua na lista de atalhos, ? ou H). Dicas da barra de baixo mais curtas.
- Correções: menus do topo (estoque, arquivo) por cima do resumo e da paleta; sem barra de rolagem horizontal com os painéis recolhidos; a dica da barra de baixo não passa por cima dos eixos.

### 1.4.5 — Paleta e resumo deslizando, Arquivo em ícones, estoque com Kit 3 e Kit A · 13/10/2026 (antes 1.15)
- **Recolher e abrir a paleta sem pulo**: a paleta agora fica por cima da cena e desliza; a cena não muda de tamanho e a estrutura desliza junto, suave, para o meio da parte visível (antes a cena era redimensionada e a imagem pulava). Os eixos e a barra de baixo acompanham.
- **Resumo no mesmo padrão**: **»** no canto de cima do painel recolhe; recolhido, fica só a **«** transparente no canto de cima da cena (o número de peças aparece ao passar o mouse). O painel entra deslizando.
- **Painel da peça**: sai o bloco Peça (Trabalha a, Origem da medida).
- **Arquivo**: no lugar do menu, ".mola" em cinza claro e os ícones **Novo**, **Abrir** e **Salvar** (Ctrl+O e Ctrl+S continuam).
- **Estoque**: linhas do **Kit 3** (em breve) e do **Kit A** (versões 2.x), ainda desativadas.
- **Símbolo do programa**: triângulos alternando azul e amarelo; por enquanto só na aba do navegador (saiu da barra de cima).
- O símbolo da diagonal grande (D6x12) não fica mais cortado no menu pequeno.

### 1.4.4 — Paleta recolhível e marca do siMOLAdor · 13/10/2026 (antes 1.14)
- **Paleta de peças mais enxuta**: as bolinhas dos kits (verde = K1, vermelha = K2) ficam ao lado do código, numa linha só por peça.
- **Recolher a paleta**: a seta **«** no canto superior direito da aba vira um **menu pequeno** sobre a cena, como o de Encaixe, Barras e Vista, só com os símbolos (separados por grupo; o nome, o que resta e o total aparecem ao passar o mouse). Clicar ou arrastar um símbolo funciona como na paleta. A seta **»** acima dele devolve a paleta inteira. Quando falta altura (ou quando entrarem mais peças, como as do kit 3), o menu passa a ter **duas colunas**. O programa lembra a escolha.
- **Símbolos das diagonais** com comprimentos diferentes (D4x6 < D6x6 < D6x12), para distinguir de longe.
- **Marca**: o símbolo do siMOLAdor é o hexágono do Mola com os triângulos pintados no azul e amarelo da Poli Building (também no ícone da aba do navegador). O símbolo do Kit Mola leva a br.molamodel.com e o do grupo ao Instagram da Poli Building (abrem em outra aba).

### 1.4.3 — Mover com o mouse e painel da peça · 13/10/2026 (antes 1.13)
- **Segurar e arrastar** qualquer peça move a estrutura inteira; **duplo clique** move só a peça. Na esfera (ou GC), o caminho possível aparece em azul: esfera translúcida (presa por uma mola), círculo tracejado (duas molas), círculo na chapa (GC) ou pontos; ela desliza pelo caminho e encaixa nas posições redondas. Na mola, placa ou ligação, o duplo clique a leva para outro lugar. Os botões "Mover estrutura" e "Mover só o nó" saíram.
- **Painel da peça** reorganizado: primeiro **Posição e geometria** (coordenadas, vão, comprimento, direção, orientação), depois **Ligações** (o que chega em cada ponta ou na esfera) e, nas molas, **Peça** (como trabalha, origem da medida).
- **Resumo**: bloco **Estabilidade** (em breve) depois da tabela de peças.
- O painel da direita abre **por cima da cena** (a cena não muda de tamanho ao selecionar; nada pula de lugar). O cubo de vistas e a barra de baixo se afastam dele.
- **Estoque**: menu mais limpo (sem a pergunta e sem Fechar); fecha com Esc ou clicando fora. Configurações e Simolar também.

### 1.4.2 — Interface leve · 13/10/2026 (antes 1.12)
- **Visual mais limpo**: traços finos, cantos suaves, menos negrito; botões ligados só levemente tingidos.
- **Barra de cima**: logos pequenas + siMOLAdor, **Arquivo**, **Configurações** (engrenagem; por enquanto mostra os valores internos, como o módulo) e desfazer/refazer à esquerda; **nome do projeto no centro**; estoque, **Pranchas** e **Simolar** (novo, "em breve": a porta da simulação) à direita.
- **Barra de baixo** sobre a cena: Encaixe (grade, vão, triângulos), Barras (Eixos, 15°, Livre) e Vista (Enquadrar, Paralela, Sombras, Render, Inércia, Atalhos). Com a cena estreita, só ícones.
- **Sem rodapé**: a dica virou um texto pequeno direto na cena; ferramenta, peças e módulo saíram (peças estão no resumo; módulo, nas configurações); a versão fica no canto inferior direito.
- **Resumo recolhível**: aba "‹ Resumo · N peças" na borda da cena; abre sozinho quando algo é selecionado. Sem a linha de kits mínimos (já está no estoque) e sem a coluna "Restam" no modo sem limite.
- **Paleta**: só o código das peças (GC, RC90, CC, CC90…), sem ∞ no modo sem limite; a paleta e o resumo vão até o fim da tela.
- **Cubo de vistas segue a projeção**: em perspectiva, o cubo também aparece em perspectiva.

### 1.4.1 — Ligar duas esferas · 13/10/2026 (antes 1.11)
- Com uma mola (ou diagonal) na mão, **clique sobre uma esfera e depois sobre outra**: a peça liga as duas. Se a distância não é a da mola, a segunda esfera anda até o ponto possível mais perto em que ela cabe, e as molas presas a ela giram (como Mover só o nó). O fantasma mostra antes onde ela vai parar; travada ou longe demais, o rodapé explica. Esc ou clicar de novo na primeira cancela.
- Os pontos verdes, amarelos e laranja continuam valendo; para puxar uma mola da esfera, leve o cursor um pouco para fora dela.
- Colocando peças, clicar numa peça ou no vazio não seleciona mais nada (nem apaga a dica do rodapé).

### 1.4.0 — Vista paralela, Z para cima e 40° · 13/10/2026 (antes 1.10)
- **Vista paralela** (caixa embaixo do cubo, tecla P): projeção sem perspectiva para modelar; a troca mantém a direção e o enquadramento. Fica guardada no navegador.
- **Z é a altura** na tela: painéis, coordenadas, mensagens e eixos do canto mostram (X, Y, Z) com Z para cima. Os arquivos .mola não mudam (por dentro, y continua para cima). Ao colar, X e Y espelham (Z também vale, como antes).
- **Ângulo mínimo entre molas: 40°** (era 45°), na planilha `parametros.xlsx`.
- **Mola na GC a pelo menos 40° da chapa**, ou seja, até 50° a partir da vertical (parâmetro novo `gc_angulo_minimo_base_graus`): o aparato rígido em volta da esfera não deixa deitar mais. (Corrigido no mesmo dia: a primeira publicação media os 40° a partir da vertical.)
- Pontos amarelos e laranja com os 40°: pirâmides de base triangular de B6 com lados de B4 (tetraedro baixo) num clique. Pirâmides de base pequena com lados grandes (B4 com B6, B6 com B12) continuam fora: no topo, as molas vizinhas ficam abaixo de 40°.
- **Kits mínimos**: no modo sem limite, o botão de estoque e o resumo mostram quantas caixas, no mínimo, a estrutura pede (ex.: 1× K1 + 1× K2).

## 1.3 — Várias chapas, barras livres e triângulos

### 1.3.4 — Vista simples e chapas soltas · 13/10/2026 (antes 1.9)
- **Sombras** e **Renderização** (caixas de marcar embaixo do cubo, junto de Enquadrar e Inércia). Padrão: peças simples (molas lisas, cores foscas, sem reflexos), mais leves; Renderização liga o metal com reflexos e a hélice das molas. As escolhas ficam guardadas no navegador.
- **Chapas independentes**: a chapa criada pelo + não fica mais "ao lado da chapa X". Com a chapa selecionada, as **setas** movem nos eixos dela (1 módulo; Shift: 6; Alt ou Ctrl: 1/4), com a estrutura de cima.
- Painel da chapa: **nome** editável (aparece no menu, nas pranchas e nos arquivos), **centro X e Z** em módulos (decimais valem) e **giro**.
- **Ctrl+clique** soma chapas à seleção: o painel define a **distância entre elas** (0, 4, 6, 12 ou livre), na ordem em que foram escolhidas; a primeira fica parada. As setas movem todas juntas; Delete apaga todas. Uma estrutura que liga duas chapas anda junto quando as duas estão selecionadas.
- Girar uma chapa que bateria em outra a afasta o mínimo, na direção entre os centros, e avisa.
- **Tab nos pontos amarelos e laranja**: percorre os pontos da esfera de partida, do mais perto do cursor ao mais longe (Shift+Tab volta).
- O menu da chapa na cena ficou só com as ações; os + ficam por cima dele.

### 1.3.3 — Chapas giradas, cruzamentos e atalhos · 09/10/2026 (antes 1.8)
- **Regras novas**: barras não se cruzam (nem barra com diagonal; duas diagonais em X podem); a esfera nova não cai em cima de uma barra ("mola não cruza bola"); RC90 não se cruzam e nenhuma peça passa por dentro de uma RC90. Valem ao colocar, mover, colar e girar chapas; os exemplos continuam válidos.
- **Amarelo × laranja**: nos pontos de triângulo das barras, amarelo = duas barras chegam no ponto; laranja = três ou mais (pirâmides, treliças).
- **Inércia / Vista firme** embaixo de Enquadrar (tecla B): desliga o "freio" da vista; a escolha fica guardada no navegador.
- **Atalhos em volta do W A S D**: W A S D giram a vista (Shift: arrastam), Q/E trocam a peça pela vizinha do grupo, 1/2/3 escolhem a direção das barras, G/V/T ligam a grade e os pontos, B a inércia; botão **Atalhos** (ou ? / H) com a lista completa.
- **Chapas**: o menu e os + só aparecem com a chapa selecionada (clique na chapa vazia). Distância livre com decimais, **deslocamento ao longo do lado** e **giro** (15° em 15° ou livre); a estrutura de cima vai junto. Numa chapa girada, a grade, os pontos azuis e os eixos das barras giram junto. Girar uma chapa encostada a afasta o mínimo para não bater. Exportar/importar .mola respeita o giro.

### 1.3.2 — Triângulos de barras · 09/10/2026 (antes 1.7)
- **Pontos amarelos para barras** (botão Triângulo): com uma B4, B6 ou B12 na mão, a esfera sob o cursor mostra pontos amarelos que formam **triângulos** (equiláteros, isósceles ou quaisquer, com B4, B6 ou B12) com as esferas vizinhas, e **pirâmides** quando o ponto está a um vão de barra de duas ou mais vizinhas.
- **Um clique fecha o triângulo**: coloca a barra e as que fecham nela (uma só ação de desfazer); **R** alterna para só a barra. Valem nos modos Eixos, 15° e Livre.
- Só aparecem pontos possíveis: acima da chapa, com ângulos ≥ 45°, folgas e estoque conferidos.
- Modo Livre: a ponta não "fecha" mais numa esfera que já está ligada à partida.

### 1.3.1 — Barras livres e pranchas sob medida · 09/10/2026 (antes 1.6)
- **Direção das barras: Eixos · 15° · Livre.** No modo Livre a ponta segue o cursor em qualquer direção 3D e encaixa: numa esfera que está à distância certa, em eixos e passos de 15°, no vértice de um **triângulo** com uma esfera vizinha (a próxima barra fecha nele) e nas **alturas** que já existem. Treliças 3D e telhados sem precisar de coordenadas.
- **Coordenada Y**: no painel da esfera, X, Y e Z movem só o nó (as barras acompanham); se não der para chegar exatamente, ele vai para o ponto possível mais perto e avisa. "Mover só o nó" no modo Livre desliza sem passos.
- **Diagonais (D1)**: valem entre duas esferas à distância da diagonal em qualquer direção (contraventamento em altura, torres triangulares). Peça repetida entre as mesmas esferas tem mensagem clara.
- **CC90** por cima da CC, com as hastes encostando nas molas transversais (cena e pranchas).
- **Pranchas**: folha **A3 ou A4** (na A4, uma planta ou vista por folha para manter a escala); **arrastar desenhos, títulos e a tabela**; tabela da capa maior, com cabeçalho, linhas zebradas e total em destaque; diagonais em planos inclinados aparecem nas vistas (só somem quando ficam atrás de uma barra); peças inclinadas aparecem na planta do nível em que chegam.
- **Barra de cima reorganizada** em grupos (Projeto, Encaixe, Direção das barras, Peças disponíveis, Pranchas); menu Arquivo com Ctrl+O e Ctrl+S.
- Exemplo novo: `examples/torre-triangular.mola`.

### 1.3.0 — Várias chapas · 09/10/2026 (antes 1.5)
- **Várias chapas de base**: + nos lados para acrescentar chapa; distância 0, 4, 6, 12 módulos ou livre (a estrutura vai junto); estruturas de chapas diferentes podem se ligar.
- **Chapa selecionável**: clique na chapa vazia; menu fixo até Esc; Delete apaga; painel com os dados da chapa.
- Menu da chapa: selecionar peças, exportar e importar .mola por chapa, pranchas só da chapa.
- Pranchas de todas as chapas ou só de algumas, na posição real; arquivo .mola versão 3 (com as chapas).
- **Ligação × placa (L8)**: RC90 não vai no canto onde uma placa encosta; CC/CC90 não vão do lado em que a placa ocupa (e vice-versa).
- Cotas liga/desliga nas pranchas; logos do Mola e da Poli Building no carimbo e no rodapé; botão Enquadrar discreto; número da versão no rodapé.

## 1.2 — Edição: barras e planos inclinados, produtividade

### 1.2.2 — Produtividade e pranchas completas · 09/10/2026 (antes 1.4)
- **Copiar e colar** (Ctrl+C / Ctrl+V) com fantasma: ↑/↓ muda a altura, R gira, X/Z espelha; esferas no mesmo lugar viram uma só (pavimentos se empilham).
- **Mover várias peças** (M / Ctrl+X) e **Repetir** N vezes com deslocamento.
- Pranchas: **cotas** entre eixos, totais e de altura; cota de cada nível; **etiquetas arrastáveis** (salvas no .mola); até duas logos no carimbo.

### 1.2.1 — Planos inclinados, guias e edição fina · 08/10/2026 (antes 1.3)
- Placas, diagonais, RC90, CC e CC90 em **planos inclinados**.
- **Guias da GC**: pontos azuis (a um vão de barra) e amarelos (vértice de triângulo); com a grade desligada, a GC só vai para eles; **Tab** alterna pontos sobrepostos; botões Grade / Vão / Triângulo.
- **Coordenadas** da GC no painel (módulos ou mm) e distâncias às outras GC.
- **R contínuo** na peça selecionada; **Espaço** repete a última peça.
- **Mover só o nó**: as barras inclinam para acompanhar; RC90/CC/placas travam.
- Conflitos: RC90 × diagonal, placa × diagonal, barra atravessando placa.
- CC em vários lados do mesmo par; paleta só com as peças dos kits escolhidos; eixos X, Y, Z; câmera por baixo; **capa com isométrica renderizada**.

### 1.2.0 — Barras inclinadas e navegação de CAD · 08/10/2026 (antes 1.2)
- **Barras inclinadas** em passos de 15° (Shift ou botão "Inclinadas") e fechamento entre esferas (triângulos).
- **Cubo de vistas** (faces, arestas, isométricas) e Enquadrar.
- CC e CC90 nos 4 lados da esfera.
- **Seleção por retângulo** (janela e cruzamento), Shift+clique, Ctrl+A; botão esquerdo seleciona, direito gira.
- Folga entre esferas: barra que não alcança a esfera não cria esfera sobreposta.

## 1.1 — Kits 1 e 2 completos e pranchas

### 1.1.0 — Kits 1 e 2 completos e pranchas · 08/10/2026 (antes 1.1)
- Todas as peças dos Kits 1 e 2: B4/B6/B12, diagonais, placas, RC90, CC, CC90; estoque por kit.
- Pontos verdes de encaixe, mover e girar peças, mover a estrutura pela GC.
- **Pranchas** no padrão do Desafio Poli-USP: capa, plantas, vistas A–D, escala automática; PDF, DXF e SVG.
- Exemplo: Estrutura 01 do Desafio 2022.

## 1.0 — Primeira versão

### 1.0.0 — Primeira versão · 08/10/2026 (antes 1.0)
- Chapa 18 × 12, ligação de base, esferas e barras B6/B12 na grade.
- Arrastar e encaixar, desfazer/refazer, salvar e abrir .mola; publicada no GitHub Pages.
- Dados das peças vindos de `data/parametros.xlsx`.

---

## Equivalência com os números antigos

| Antes | Agora | | Antes | Agora | | Antes | Agora |
|---|---|---|---|---|---|---|---|
| 1.0 | **1.0.0** |  | 1.9 | **1.3.4** |  | 1.18 | **1.5.0** |
| 1.1 | **1.1.0** |  | 1.10 | **1.4.0** |  | 1.19 | **1.5.1** |
| 1.2 | **1.2.0** |  | 1.11 | **1.4.1** |  | 1.20 | **1.6.0** |
| 1.3 | **1.2.1** |  | 1.12 | **1.4.2** |  | 1.21 | **1.7.0** |
| 1.4 | **1.2.2** |  | 1.13 | **1.4.3** |  | 1.22 | **1.7.1** |
| 1.5 | **1.3.0** |  | 1.14 | **1.4.4** |  | 1.23 | **1.7.2** |
| 1.6 | **1.3.1** |  | 1.15 | **1.4.5** |  | 1.23.1 | **1.7.3** |
| 1.7 | **1.3.2** |  | 1.16 | **1.4.6** |  | 1.24 | **1.8.0** |
| 1.8 | **1.3.3** |  | 1.17 | **1.4.7** |  | 1.25 | **1.8.1** |
