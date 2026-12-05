# Especificação: Sincronizar investimentos via Pluggy (Open Finance)

**Branch**: `006-sincronizar-investimentos-pluggy`
**Criada em**: 2026-11-11
**Status**: Emendada em 2026-12-05 — uma conta por posição (esclarecimentos 2026-12-04 e 2026-12-05)
**Entrada**: Descrição do usuário: "Sincronizar investimentos da Pluggy (XP: CDB, fundos, ações) para o Actual Finanças — listar holdings nas Contas Conectadas e vincular como contas fora do orçamento com saldo atualizado"

---

## Contexto

O casal já conecta a XP pelo Meu Pluggy. Lá aparecem, além de contas e cartão,
os **investimentos** (CDB, fundos, ações e afins). No Actual, a tela de Contas
Conectadas só mostra o que chega como conta bancária ou cartão — os holdings
**nunca aparecem para vincular**, embora já existam no agregador.

A feature `002` (cartão via Open Finance) deixa investimentos **fora de escopo
de propósito**. Esta spec é a demanda nova: trazer o patrimônio investido para
o Actual, para o casal enxergar o saldo total sem abrir o Meu Pluggy em
paralelo.

O problema central do produto continua sendo o **atrito de registro de
despesas**. Esta feature não resolve despesas — ela reduz o atrito de
**acompanhar patrimônio** e prepara o terreno para a `008` (aportes). Mesmo
assim, o valor imediato para o Pedro é concreto: os investimentos da XP já
estão no Pluggy e hoje somem na porta do Actual.

**MVP (após a emenda de 2026-12-05)**: listar **cada posição** do agregador
(ação, fundo, CDB…) como conta vinculável, **na mesma granularidade do Meu
Pluggy**; ao vincular, criar uma conta **fora do orçamento** com o saldo dessa
posição, mantê-lo igual ao valor atual do agregador a cada sincronização
(inclusive a valorização), e importar as **movimentações** da posição
(aportes, resgates etc.) como lançamentos. Importação de categorias Pluggy fica
fora — ver Fora de Escopo.

> **Emenda 2026-12-05**: a decisão de 2026-12-04 (“uma conta agregada por
> corretora”) foi **revertida**. O item do Meu Pluggy agrega várias corretoras
> (uma conta “MeuPluggy” juntaria XP, Mercado Pago e outras sob um nome
> enganoso) e o Pedro quer acompanhar cada posição como o Meu Pluggy mostra.
> Onde o texto antigo falava em “conta agregada”, vale “conta por posição”.

---

## Cenários de Usuário e Testes _(obrigatório)_

### História 1 — Ver e vincular cada posição (Prioridade: P1) 🎯 MVP

Como Pedro, quero que cada investimento do Meu Pluggy (ações, fundos, CDB…)
apareça nas Contas Conectadas **como uma entrada própria, com o nome do
ativo**, para eu vincular as posições da XP sem cadastrar saldo à mão.

**Por que essa prioridade**: fecha o gap visível — o patrimônio existe no
agregador e hoje é invisível no Actual. Sem o vínculo, saldo e movimentações
não têm onde pousar.

**Teste independente**: com a XP no Meu Pluggy e o item no Actual, abrir
Contas Conectadas, ver uma entrada por posição, vincular uma e confirmar que
existe uma conta local com o nome do ativo.

**Cenários de aceitação**:

1. **Dado** que o Meu Pluggy tem investimentos ativos, **Quando** abro Contas
   Conectadas, **Então** vejo **uma entrada por posição** (ex.: “BBDC4”,
   “CDB - BANCO PAULISTA S.A.”), além das contas bancárias e cartões.
2. **Dado** uma entrada de posição, **Quando** a vinculo, **Então** passa a
   existir **uma** conta Actual para aquela posição, **fora do orçamento**,
   associada a ela.
3. **Dado** que já vinculei uma posição, **Quando** abro Contas Conectadas de
   novo, **Então** ela aparece como já vinculada, sem oferecer vínculo
   duplicado; as demais posições continuam disponíveis.
4. **Dado** a lista de posições, **Quando** olho cada entrada, **Então** o nome
   é o do ativo, a instituição é a que o agregador informa para ele, e o saldo
   é o valor atual da posição, em reais, **sem** estourar a tela (o saldo
   precisa ser exibido corretamente para qualquer valor, inclusive com
   centavos quebrados).
5. **Dado** que a conexão só tem conta bancária e/ou cartão, sem investimento,
   **Quando** abro Contas Conectadas, **Então** o fluxo existente continua como
   hoje.
6. **Dado** posições totalmente resgatadas, **Quando** abro Contas Conectadas,
   **Então** elas **não** são oferecidas para vincular.

---

### História 2 — Saldo de cada posição acompanha o agregador, fora do orçamento (Prioridade: P2)

Como quem acompanha o patrimônio do casal, quero que o saldo de cada conta de
posição seja **igual ao valor atual no Meu Pluggy** depois de sincronizar —
inclusive a valorização (juros, cotação) — e que esse saldo **não entre no
orçamento de envelopes**.

**Por que essa prioridade**: vincular sem saldo fiel vira cadastro estático;
saldo no orçamento mentiria sobre dinheiro disponível para gastar. O saldo
mostrado na lateral do Actual é a soma dos lançamentos da conta; por isso a
valorização precisa virar lançamento (ver RF-013).

**Teste independente**: vincular uma posição, sincronizar depois de uma
variação conhecida no Meu Pluggy e conferir que o saldo da conta bate com o
valor lá, e que o disponível do orçamento não mudou.

**Cenários de aceitação**:

1. **Dado** uma posição vinculada, **Quando** sincronizo, **Então** o saldo da
   conta no Actual (soma dos lançamentos) é igual ao valor atual da posição no
   agregador.
2. **Dado** que o valor subiu ou caiu sem movimentação (valorização), **Quando**
   sincronizo, **Então** aparece um lançamento “Ajuste de valorização” com a
   diferença, e o saldo passa a bater.
3. **Dado** uma posição vinculada, **Quando** olho o orçamento do mês, **Então**
   o saldo **não** altera o valor disponível para gastar.
4. **Dado** que sincronizo duas vezes seguidas sem mudança, **Quando** a
   segunda termina, **Então** não surgem lançamentos novos nem contas
   duplicadas. Várias sincronizações no mesmo dia **atualizam** o mesmo ajuste
   do dia em vez de criar um por sincronização.
5. **Dado** que a posição foi resgatada por completo no agregador, **Quando**
   sincronizo, **Então** o saldo vai a zero (com o ajuste correspondente), sem
   apagar a conta vinculada.

---

### História 3 — Movimentações entram como lançamentos (Prioridade: P3)

Como Pedro, quero que aportes, resgates e demais movimentações de cada
posição apareçam como lançamentos na conta daquela posição,
para eu acompanhar o fluxo do patrimônio sem digitar na mão.

**Por que essa prioridade**: o MVP inclui movimentações (decisão 2026-12-04);
sem elas o saldo “pula” sem histórico. Vem depois de P1/P2 porque precisa da
conta da posição e do sync de saldo como âncora.

**Teste independente**: com a conta da posição vinculada, sincronizar um período
em que o Meu Pluggy mostra ao menos um aporte ou resgate, e conferir que o
lançamento correspondente existe na conta do Actual com valor e sentido
coerentes.

**Cenários de aceitação**:

1. **Dado** a conta da posição vinculada e movimentações dessa posição no
   agregador (compra, venda, aporte, resgate…), **Quando** eu sincronizo,
   **Então** essas movimentações aparecem como lançamentos na conta dela.
2. **Dado** que sincronizo duas vezes o mesmo período, **Quando** a segunda
   termina, **Então** nenhum lançamento de movimentação foi duplicado.
3. **Dado** um aporte ou resgate que também pode ter eco na conta corrente
   (TED/Pix), **Quando** os dois lados existem no sistema, **Então** o
   orçamento não conta o mesmo dinheiro duas vezes como despesa/receita — a
   movimentação na conta da posição permanece patrimônio fora do
   orçamento (alinhamento fino com detecção entre contas fica para a `008`
   quando couber).
4. **Dado** que não há movimentações novas no agregador, **Quando**
   sincronizo, **Então** não surgem lançamentos inventados (além do ajuste de
   valorização, se o valor mudou).
5. **Dado** que a leitura das movimentações de **qualquer** posição falha,
   **Quando** sincronizo, **Então** a sincronização dessa conta falha com erro
   visível, sem importar uma lista parcial.

---

### História 4 — Consentimento e uso sem sync (Prioridade: P4)

Como responsável pelos dados do casal, quero que a sincronização de
investimentos obedeça ao mesmo consentimento Open Finance que já usamos para
conta/cartão, e que o sistema continue utilizável se eu preferir lançar
patrimônio à mão.

**Por que essa prioridade**: não entrega patrimônio novo, mas trata do risco e
da continuidade. Sem ela, um dia o sync para em silêncio ou alguém acha que
precisa do agregador para usar o Actual.

**Teste independente**: revogar ou expirar o consentimento no banco/painel do
agregador e verificar que a sincronização de investimentos para com motivo
claro; com sync desligado, ainda dá para criar/ajustar conta de investimento
à mão.

**Cenários de aceitação**:

1. **Dado** que o consentimento Open Finance foi revogado ou expirou,
   **Quando** tento sincronizar investimentos, **Então** o sistema informa de
   forma compreensível que o acesso não está mais válido — sem falha obscura.
2. **Dado** que prefiro não usar sincronização de investimentos, **Quando**
   crio ou atualizo uma conta de investimento à mão, **Então** o sistema
   continua plenamente utilizável.
3. **Dado** que a sincronização falhou, **Quando** olho o resultado, **Então**
   consigo distinguir problema de consentimento de indisponibilidade do
   serviço ou de outro motivo genérico.

---

### Casos de Borda

- Conexão com **vários tipos** de investimento (renda fixa, fundo, ação) — cada
  posição é uma conta, com o tipo vindo do agregador.
- Item que **agrega várias instituições** (como o “MeuPluggy”): cada posição
  mostra a instituição que o agregador informa para ela, não o nome do item.
- Mais de 20 posições no mesmo item — todas listadas (o agregador pagina).
- Posição com saldo **zero** ou resgatada: não é oferecida; se já vinculada,
  vai a zero no sync.
- **Primeira listagem** quando o agregador demora ou devolve lista incompleta.
- Mesmo CPF/titular já listado em conta corrente da XP — a posição não deve ser
  confundida com a conta corrente na hora de vincular.
- Dois titulares distintos no mesmo ecossistema — listamos o que a conexão já
  autoriza; sem filtro por CPF.
- Posição **nova** depois da primeira vinculação — aparece para vincular na
  próxima abertura de Contas Conectadas.
- Re-sincronizar sem mudança de saldo nem de movimentações.
- Usuário tenta vincular de novo a mesma posição.
- Movimentação que depois é corrigida ou some no agregador.
- Posição em **moeda estrangeira** — não é somada a BRL; ver Premissas.

---

## Requisitos _(obrigatório)_

### Requisitos Funcionais

- **RF-001**: Sistema DEVE listar, em Contas Conectadas, **cada posição** de
  investimento do agregador Open Finance já configurado como uma entrada
  vinculável própria (nome do ativo, instituição informada pelo agregador,
  valor atual em BRL), além das contas bancárias e cartões, percorrendo todas
  as páginas do agregador.
- **RF-002**: Sistema DEVE, ao vincular, criar **uma conta Actual por posição**,
  cujo saldo é o valor atual dessa posição.
- **RF-003**: Sistema DEVE, a cada sincronização, deixar o saldo da conta
  (soma dos lançamentos) **igual** ao valor atual da posição no agregador,
  registrando a diferença não explicada por movimentações como lançamento
  “Ajuste de valorização” (RF-013).
- **RF-004**: Sistema DEVE tratar cada conta de posição como
  **fora do orçamento**, de modo que o saldo não altere o valor disponível
  para gastar no mês.
- **RF-005**: Sistema NÃO DEVE duplicar vínculos nem contas quando a listagem
  ou a sincronização for repetida para a mesma posição.
- **RF-006**: Sistema DEVE exibir o nome do ativo e a instituição informada pelo
  agregador na listagem e na conta vinculada, e DEVE exibir o saldo
  corretamente para qualquer valor (centavos incluídos).
- **RF-007**: Sistema NÃO DEVE armazenar senha, token de acesso ao banco ou
  qualquer credencial bancária — nem em banco de dados, nem em log, nem em
  repositório.
- **RF-008**: Sistema DEVE informar de forma distinguível quando a
  sincronização de investimentos falha por consentimento revogado ou
  expirado.
- **RF-009**: Sistema DEVE permitir uso pleno das contas de investimento sem
  sincronização, para quem preferir manter saldo à mão.
- **RF-010**: A documentação operacional DEVE declarar que investimentos
  transitam pelo mesmo agregador Open Finance já usado para conta/cartão, o
  escopo do consentimento e como revogá-lo.
- **RF-011**: Sistema DEVE, no MVP, importar as movimentações de cada posição
  (compras, vendas, aportes, resgates e afins) como lançamentos na conta dela,
  sem duplicar quando a sincronização for repetida, e DEVE falhar de forma
  visível — sem importar lista parcial — se a leitura de qualquer movimentação
  falhar.
- **RF-012**: Sistema NÃO DEVE, nesta feature, aplicar automaticamente
  categorias vindas do agregador a despesas de conta ou cartão.
- **RF-013**: Sistema DEVE registrar a valorização (diferença entre o valor
  atual da posição e a soma dos lançamentos) como **um** lançamento “Ajuste de
  valorização” por conta e por dia, atualizado no lugar quando houver nova
  sincronização no mesmo dia, e NÃO DEVE criá-lo quando a diferença for zero.

### Entidades-Chave

- **Posição (holding)**: investimento no agregador (ex.: BBDC4, CDB, fundo),
  com nome, tipo, instituição, valor atual em BRL e estado. **Vira uma conta**
  no Actual.
- **Conta de posição**: conta Actual por posição, fora do orçamento; saldo =
  valor atual da posição; recebe as movimentações e o ajuste de valorização.
- **Movimentação de investimento**: evento (compra, venda, aporte, resgate…)
  exposto pelo agregador; no Actual vira lançamento na conta da posição.
- **Ajuste de valorização**: lançamento diário que cobre a diferença entre o
  valor atual e os lançamentos (juros, cotação).
- **Vínculo Contas Conectadas**: associação entre a posição no agregador e a
  conta local, para listagem, deduplicação, saldo e movimentações.
- **Consentimento Open Finance**: a mesma autorização dada no banco/painel do
  agregador que já cobre a conexão; revogável fora deste sistema.

---

## Critérios de Sucesso _(obrigatório)_

- **CS-001**: Com a XP conectada no Meu Pluggy e investimentos ativos lá, o
  usuário vê **cada posição** em Contas Conectadas (sem erro de tela) e vincula
  as que quiser, sem cadastrar saldo manualmente.
- **CS-002**: Após vincular e sincronizar, o saldo de cada conta de posição bate
  com o valor da posição no Meu Pluggy (mesma referência de momento), em reais
  — também nas sincronizações seguintes, com valorização.
- **CS-003**: O saldo das contas de posição não altera o total disponível do
  orçamento do mês.
- **CS-004**: Listar ou sincronizar duas vezes seguidas não cria conta,
  vínculo nem lançamento duplicado.
- **CS-005**: Após sincronizar um período com movimentações no Meu Pluggy,
  os lançamentos correspondentes existem na conta da posição no Actual.
- **CS-006**: Revogar o consentimento no banco/agregador interrompe a
  sincronização de investimentos na tentativa seguinte, com motivo
  compreensível.
- **CS-007**: Nenhuma credencial bancária existe em qualquer lugar do sistema
  por causa desta feature — verificável por inspeção.
- **CS-008**: Contas bancárias e de cartão que já sincronizam continuam
  utilizáveis; esta feature não regressa o fluxo da `002`.

---

## Fora de Escopo

- **Importar ou mapear categorias Pluggy** (rótulo/taxonomia de categoria do
  agregador) para despesas de conta ou cartão. Isso é feature **separada**
  (candidata a `NNN-categorias-pluggy` ou fatia explícita da `003` de
  classificação determinística; no tracker do projeto, AF-4). Não esticar esta
  spec nem a `002`.
- Classificação automática de despesas por IA — `003` / `004`.
- Sincronizar ou remodelar o fluxo do **cartão de crédito** — permanece na
  `002`; esta feature não a reabre.
- Detecção genérica de transferências entre contas do casal como regra de
  orçamento completa — `008` (pode consumir depois o modelo desta feature;
  aqui só se exige que a conta de investimento não distorça o envelope).
- Uma conta agregada **por corretora/item** — decisão de 2026-12-04, revertida na emenda de 2026-12-05.
- Visões agrupadas (por tipo, por corretora, total) — cabem a relatórios do Actual sobre as contas de posição; não nesta feature.
- Carga histórica massiva ou backfill pesado fora do que o agregador já
  devolve sob demanda.
- Enviar holdings a provider de IA só para “interpretar” o tipo do ativo — o
  agregador já tipa.
- Alterar o escopo da `002` para caber investimentos.

---

## Premissas

- O Meu Pluggy em uso pessoal **já** entrega os investimentos da XP; o gap é
  de consumo no Actual, não de cobertura do conector.
- Consentimento e privacidade seguem o mesmo modelo da `002` e o princípio
  VIII: dados de conta/saldo/posição **podem** transitar pelo agregador
  regulado; senha e token do banco **nunca** passam pelo nosso código.
- Locale e moeda: pt-BR / BRL.
- Volume típico: dezenas de holdings e movimentações por conexão;
  sincronização sob demanda pelo usuário, não contínua.
- Contas de posição entram **fora do orçamento** por padrão.
- Posição em moeda diferente de BRL não é convertida nem somada: o valor é
  tratado como informado e a diferença de moeda fica para depois.
- Titularidade: listamos o que a conexão autorizada no agregador já devolve;
  não filtramos por CPF na primeira versão além do que a conexão já expõe.
- Categorias desconhecidas ou externas **não** são auto-aplicadas (RF-012).
- A `002` permanece a fonte de verdade do cartão; esta feature só acrescenta
  investimentos.
- Modelo de conta: **uma conta por posição** (esclarecimento 2026-12-05; substitui o de 2026-12-04).
- MVP inclui **movimentações** como lançamentos (esclarecimento 2026-12-04).

---

## Impacto na Constituição

- **Princípio I — especificação antes de código**: esta spec é o ponto de
  partida; sem ela não há implementação.
- **Princípio II — compatibilidade com upstream**: a feature acrescenta
  consumo de investimentos sem reescrever o fluxo de cartão da `002`; o plano
  DEVE preferir extensão isolada do fork e listar qualquer toque inevitável em
  código do upstream.
- **Princípio V — orçamento da VM**: listagem, sync de saldo agregado e
  movimentações sob demanda; o plano DEVE confirmar que não introduz
  dependência pesada nem trabalho de lote na máquina de produção.
- **Princípio VI — pt-BR e BRL**: textos de UI e valores em reais.
- **Princípio VII — teste para lógica custom**: toda lógica própria de
  listagem, vínculo, saldo agregado e importação de movimentações DEVE ter
  teste antes da implementação.
- **Princípio VIII — privacidade explícita**: reutiliza o enquadramento de
  agregador Open Finance já emendado para a `002` (RF-007, RF-010, CS-007).
- **Princípio III — determinístico antes de IA**: não se aplica classificação
  aqui; RF-012 evita importar categoria externa como verdade automática.

---

## Relação com o backlog

| Item                           | Relação                                                                 |
| ------------------------------ | ----------------------------------------------------------------------- |
| `002` sync cartão              | Irmã; investimentos eram fora de escopo lá — **não** mesclar            |
| `003` / AF-4 categorias Pluggy | **Fora desta spec**; feature seguinte                                   |
| `008` aportes / transferências | Consumidora futura; esta feature já traz conta agregada e movimentações |
| Produto `000`                  | Patrimônio visível; não substitui o ataque ao atrito de despesa         |

---

## Esclarecimentos

### Sessão 2026-12-04

- **P**: Cada holding (CDB, fundo, ação) vira uma conta no Actual, ou prefere
  uma conta agregada por corretora (ex.: “XP Investimentos”) com o saldo
  total dos investimentos?
  **R**: Conta agregada por corretora (“XP Investimentos”) com o saldo total
  dos investimentos.

- **P**: Na primeira entrega, basta listagem + vínculo + saldo, ou o MVP também
  importa movimentações de investimento (aportes, resgates, juros etc.) como
  lançamentos no Actual?
  **R**: Também importar movimentações no MVP (aportes, resgates, juros etc.
  como lançamentos).

### Sessão 2026-12-05

- **P**: Você quer manter o agregado por item ou mudar a spec para uma conta por
  posição, como o Meu Pluggy mostra?
  **R**: Uma conta por posição. (Motivo: o item “MeuPluggy” agrega várias
  corretoras; o Pedro quer a granularidade do Meu Pluggy.)

- **Decisões de desenho derivadas (a confirmar na revisão do plano)**:
  nome da conta = nome do ativo; instituição = a informada pelo agregador para
  a posição; o saldo acompanha o agregador por meio de um lançamento “Ajuste de
  valorização” por dia (RF-013), porque o saldo exibido pelo Actual é a soma
  dos lançamentos; posição resgatada não é listada e, se já vinculada, vai a
  zero.
