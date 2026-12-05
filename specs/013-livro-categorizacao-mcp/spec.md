# Especificação: Categorização em lote no MCP (escopo slim)

**Branch**: `013-livro-categorizacao-mcp` _(nome histórico; escopo slim confirmado em 2026-12-05)_
**Criada em**: 2026-12-05
**Status**: Rascunho — escopo slim; aguardando aprovação do Pedro antes de `/speckit.plan`
**Entrada**: Handoff do Pedro (2026-12-05) sobre categorização em massa via MCP. Em 04/12/2026 o assistente categorizou ~1.244 lançamentos, mas Claude acabou indo **um a um** (ou em lotes frágeis): lotes grandes caíram com 503 e a máscara de privacidade corrompeu IDs. Em 2026-12-05 o Pedro confirmou **escopo slim**: ferramenta forte de categorizar em lote + só os bloqueadores mínimos (máscara de ID e 503). O “livro” versionado e a maior parte dos bugs/lacunas do handoff ficam para depois.

> **Relação com 005 / 010 / 012.** A `005` entregou a ponte de consulta; a `010` acrescentou escrita remota (incluindo categorizar) e a máscara de privacidade; a `012` trata agilidade e frescor no serviço remoto. Esta spec **não substitui** nenhuma delas: torna a categorização em lote **confiável** e **usável em volume**, sem reinventar o assistente.

---

## Contexto

O gargalo do produto continua sendo o **atrito de registro** (`specs/000-produto/spec.md`). O extrato chega; falta classificar sem fricção. Na sessão real, o caminho feliz era “manda a lista de ids + categorias numa chamada”; o que aconteceu foi o oposto:

1. Lotes grandes de `categorizar_transacoes` (centenas) devolveram **indisponibilidade** e não gravaram nada.
2. A máscara de privacidade **estragou UUIDs** nos campos de id, então vários lançamentos listados **não podiam ser editados** pelo id devolvido.
3. Sem lote confiável, o Claude caiu em dezenas/centenas de chamadas unitárias — lento, caro e frágil.

O handoff original também propunha um “livro” de regras, relatórios de receita/neutro, grupos, stale, lacunas 2.x e CSV de marketplace. O Pedro deixou explícito que isso **foi over-scope** para esta entrega: o que ele quer agora é **categorizar em lote de verdade**.

---

## Cenários de Usuário e Testes _(obrigatório)_

### História 1 — Categorizar dezenas ou centenas numa só chamada (Prioridade: P1) 🎯 MVP

Como Pedro (via Claude), quero enviar um lote grande de pares lançamento→categoria numa única operação e receber um relatório claro do que gravou, para não categorizar um a um.

**Por que essa prioridade**: é a intenção confirmada do Pedro e o que reduz o atrito da sessão de 04/12. Sozinha já entrega o valor da feature.

**Teste independente**: numa base de teste com centenas de lançamentos sem categoria, chamar a ferramenta de categorização em lote com ~400 pares; conferir que todos (ou o subconjunto aceito pelo limite documentado) ficam categorizados e o relatório bate.

**Cenários de aceitação**:

1. **Dado** dezenas ou centenas de lançamentos com ids válidos e categorias existentes, **Quando** peço categorizar em lote, **Então** a operação conclui e cada item aceito fica com a categoria pedida.
2. **Dado** um lote na ordem de **400+** itens, **Quando** a ferramenta roda, **Então** ou **grava o lote com sucesso** (dividindo o trabalho internamente se precisar, com semântica tudo-ou-nada) ou **recusa de imediato** com limite claro na resposta — nunca devolve indisponibilidade depois de ter começado a meio.
3. **Dado** um lote aplicado com sucesso, **Quando** leio o relatório da ferramenta, **Então** vejo quantidade gravada, falhas (se houver, com motivo acionável) e o efeito fica conferível numa consulta seguinte.
4. **Dado** um item com id inexistente ou categoria inexistente no meio do lote, **Quando** a semântica é tudo-ou-nada, **Então** nada do lote é gravado e a mensagem aponta o problema; se o plano adotar rejeição antecipada por limite, o limite é o único motivo de recusa antes de gravar.
5. **Dado** que o Claude monta o lote a partir de uma listagem anterior, **Quando** usa os ids devolvidos pela listagem, **Então** esses ids funcionam na categorização (depende da História 2).

---

### História 2 — Identificadores usáveis depois da máscara (Prioridade: P1) 🎯 MVP

Como Pedro, quero que todo `id` (e `account_id` / `category_id`) devolvido pelo assistente continue válido para escrita, para o lote de categorização não falhar por id “inventado” pela máscara.

**Por que essa prioridade**: sem id íntegro, o lote não consegue endereçar os lançamentos. Foi bloqueador real (9 lançamentos intocáveis na sessão).

**Teste independente**: listar lançamentos cujos UUIDs contenham longas sequências hex que parecem dígitos; categorizar cada um pelo `id` devolvido; confirmar sucesso. Cartão/conta reais no texto livre continuam mascarados.

**Cenários de aceitação**:

1. **Dado** qualquer lançamento listado, **Quando** uso o `id` (e, quando presentes, `account_id` / `category_id`) numa escrita ou no lote, **Então** o sistema encontra o registro — **nenhum** desses campos sai mascarado.
2. **Dado** um UUID com 12+ dígitos hex seguidos, **Quando** a máscara roda, **Então** o UUID permanece intacto.
3. **Dado** texto livre (nota ou descrição) com sequência que **é** cartão (critério forte) ou conta com contexto (“Agência”, “Conta”), **Quando** a máscara roda, **Então** essa sequência é mascarada.
4. **Dado** um identificador de operação de pagamento na nota que **não** é cartão nem conta bancária, **Quando** a máscara roda, **Então** o número **não** vira máscara genérica de cartão.

---

### História 3 — Criar o mínimo de categorias sem cair por limite de taxa (Prioridade: P2)

Como Pedro, se o lote de categorização precisar de **algumas** categorias novas antes de rodar, quero que essas criações não falhem na primeira rajada por limite de taxa.

**Por que essa prioridade**: só entra se for necessário para o fluxo de lote (setup). Não é o foco; criação em massa paralela e estrutura completa ficam fora. Retry com espera crescente basta.

**Teste independente**: criar algumas categorias em sequência rápida antes de um lote; todas concluem sem erro permanente de limite de taxa.

**Cenários de aceitação**:

1. **Dado** algumas criações de categoria em pouco tempo, **Quando** o backend limita a taxa, **Então** o sistema tenta de novo com espera crescente e conclui, em vez de falhar na primeira recusa.
2. **Dado** que não há categorias novas a criar, **Quando** só categorizo em lote, **Então** esta história não é necessária — o MVP vale só com Histórias 1 e 2.

---

### Casos de Borda

- Lote vazio: recusa clara, sem efeito.
- Lote exatamente no limite documentado: aceito; um item a mais: rejeitado antes ou dividido conforme a semântica escolhida no plano.
- Mesmo lançamento aparece duas vezes no lote com categorias diferentes: recusa ou última-ganha documentada — o plano escolhe uma e testa.
- Orçamento sendo editado no app ao mesmo tempo: preferir falha explícita a gravação pela metade.
- Listagem enorme para montar o lote: paginação completa **fora desta entrega**; o Claude pode montar o lote por períodos menores.

---

## Requisitos _(obrigatório)_

### Requisitos Funcionais

- **RF-001**: Sistema DEVE expor (ou reforçar) uma ferramenta MCP de **categorização em lote** que recebe muitos pares lançamento→categoria numa chamada e devolve relatório do resultado.
- **RF-002**: Sistema DEVE tratar lotes grandes (na ordem de centenas, meta de aceitar ~400+) sem falha opaca no meio: ou conclui com semântica **tudo-ou-nada** (trabalho interno em pedaços), ou rejeita **antes** com limite documentado na resposta.
- **RF-003**: Sistema DEVE, no relatório do lote, informar quantos itens gravou e, em falha, o motivo de forma acionável (id inválido, categoria inexistente, limite, etc.).
- **RF-004**: Sistema NÃO DEVE mascarar os campos `id`, `account_id` e `category_id` em resposta alguma.
- **RF-005**: Sistema DEVE mascarar no texto livre apenas sequências que forem cartão (critério forte) ou conta bancária com contexto; NÃO DEVE corromper UUIDs nem IDs de operação que não sejam cartão/conta.
- **RF-006**: Sistema DEVE retentar com espera crescente criações de categoria quando o backend limitar a taxa, **somente** na medida em que isso suporte o setup do lote (não exige API nova de criação em massa nesta entrega).
- **RF-007**: Sistema DEVE informar risco e efeito na ferramenta de categorização em lote (princípio III), sem impor confirmação fora da conversa.
- **RF-008**: Sistema NÃO DEVE, nesta entrega, implementar o livro versionado (ler/editar/simular/aplicar/desfazer/sincronizar regras), nem as lacunas 2.x do handoff, nem os bugs de relatório 1.1/1.2, grupos 1.6 ou stale 1.7 — ver *Fora de Escopo* e *Clarificações*.

### Entidades-Chave

- **Pedido de categorização em lote**: lista de itens `{ id do lançamento, categoria }`, opcionalmente com metadados de auditoria da chamada.
- **Relatório do lote**: totais (pedidos, gravados, rejeitados), erros por item ou motivo único de recusa do lote inteiro.
- **Identificador de lançamento**: UUID (ou id nativo) que deve sobreviver à máscara de privacidade intacto.

### Seed de teste (sem dados pessoais)

Fixtures sintéticas: contas e categorias fictícias (`Mercado Sul`, `Padaria Centro`), dezenas/centenas de lançamentos sem categoria com UUIDs que contenham sequências hex longas. Sem nomes de pessoas do orçamento real.

---

## Critérios de Sucesso _(obrigatório)_

- **CS-001**: Claude consegue categorizar um mês (ou fixture equivalente com centenas de itens) com **poucas** chamadas de categorização em lote — não uma chamada por lançamento.
- **CS-002**: Um lote na ordem de **~400** itens conclui com relatório, **sem** falha por indisponibilidade não tratada.
- **CS-003**: Nenhum `id` / `account_id` / `category_id` devolvido ao assistente vem mascarado; categorizar por esses ids funciona.
- **CS-004**: Em falha de lote (limite ou item inválido sob tudo-ou-nada), a mensagem permite corrigir e tentar de novo sem estado pela metade.

---

## Fora de Escopo

- **Livro de categorização** versionado (`livro_ler` / `editar` / `simular` / `aplicar` / `desfazer` / `sincronizar_regras`) — follow-up.
- Bugs do handoff **1.1** (cache de receita / `fluxo_e_sobra`), **1.2** (grupo neutro), **1.6** (grupos vazios / modo garantir de grupo), **1.7** (leitura stale) — follow-up, salvo se aparecerem como correção trivial colateral no plano (não são requisito desta entrega).
- Lacunas **2.1–2.6** (transferência vincular, append nota/tags, `garantir_estrutura`, aplicar regras ao passado, paginação, detectar duplicadas) — entrega seguinte (já decidido).
- Importação CSV de marketplace / ML — fora.
- Reconstruir classificador automático por IA (spec `003` / app-ai); UI gráfica no Actual; publicar regras ou dados pessoais no repositório.

### Follow-ups sugeridos (não comprometem o 013)

1. Livro versionado (simular → aplicar → desfazer).
2. Relatórios: receita pós-start + grupo neutro.
3. Lacunas 2.x e UX de grupos/stale.
4. Enriquecimento por CSV de marketplace.

---

## Premissas

- A ferramenta existente de categorização em lote pode ser **corrigida/reforçada**; não é obrigatório inventar outro nome — decisão de `/speckit.plan`.
- Semântica preferida para lote grande: **tudo-ou-nada com divisão interna**; rejeitar com limite só se tudo-ou-nada for inviável no plano.
- Retry/backoff em criação de categoria é suficiente para o setup mínimo; `garantir_estrutura` em lote continua fora.
- Autenticação, auditoria sem PII, risco informado e backup seguem 010 + constituição (III, VIII).
- Branch/pasta `013-livro-categorizacao-mcp` mantém o nome por continuidade do PR; o conteúdo desta spec é o escopo slim.

---

## Clarificações

### Sessão 2026-12-05

- P: As lacunas 2.1–2.6 entram na mesma entrega que o livro (013) ou numa entrega seguinte? → R: **Entrega seguinte**, depois do livro estável. Não nesta entrega.
- P (confirmação de escopo, Pedro): O 013 deve ser o livro completo + todos os bugs do handoff, ou só categorização em lote? → R: **Escopo slim** — ferramenta forte de categorizar em lote; bloqueadores mínimos **máscara de ID (1.3)** e **503 em lote grande (1.4)**; retry 429 em criações só se precisar para o setup do lote. Livro, demais bugs (1.1, 1.2, 1.6, 1.7), lacunas 2.x e CSV ficam fora / follow-up. Clarify Q2 (grupo neutro) e Q3 (CSV) **não** seguem nesta entrega.

---

## Impacto na Constituição

- **Princípio I — Spec antes de código**: este documento; implementação só após aprovação e plan/tasks.
- **Princípio II — Fork / custom**: mudanças no MCP e máscara em código custom; sem reestruturar upstream.
- **Princípio III — Determinístico antes de IA**: o lote grava categorias que o Claude (ou regras) já decidiu; não substitui regras nativas. Risco informado na ferramenta.
- **Princípio IV / V — Custo e e2-micro**: lotes no serviço MCP, sem dependência pesada nova na VM.
- **Princípio VII — Qualidade**: testes primeiro para máscara de id e comportamento de lote grande.
- **Princípio VIII — Privacidade**: máscara corrigida (não corrompe id); sem PII em log/fixtures.
