# Especificação: Livro de categorização MCP e correções

**Branch**: `013-livro-categorizacao-mcp`
**Criada em**: 2026-12-05
**Status**: Rascunho
**Entrada**: Handoff do Pedro (2026-12-05): "MCP Actual Finanças — livro de categorização + correções". Em 04/12/2026 o assistente categorizou ~1.244 lançamentos (dez/2025–dez/2026), criou estrutura de categorias e tags, mas precisou de ~120 chamadas de ferramenta, lotes montados à mão e vários contornos. Esta feature corrige os bugs que atrapalharam e entrega um livro versionado de regras que simula e aplica a categorização em poucas chamadas.

> **Relação com 005 / 010 / 012.** A `005` entregou a ponte de consulta; a `010` acrescentou escrita remota (categorizar, lançar, editar, apagar) e a máscara de privacidade; a `012` trata agilidade e frescor dos dados no serviço remoto. Esta spec **não substitui** nenhuma delas: corrige comportamentos quebrados na escrita/consulta já expostas e acrescenta o livro de categorização como jornada de alto volume. A ordem "bugs primeiro, livro depois" é requisito de entrega, não só de narrativa.

---

## Contexto

O gargalo do produto continua sendo o **atrito de registro** (`specs/000-produto/spec.md`). O Open Finance e a sincronização trazem o extrato; falta classificar em massa sem fricção. Em uma sessão real, o Claude conseguiu categorizar o ano, mas:

1. Relatórios de receita/sobra **mentiram** sobre categorias de receita criadas depois do start e sobre o grupo neutro de movimentações.
2. A máscara de privacidade **estragou identificadores**, impedindo editar parte dos lançamentos.
3. Lotes grandes e criações paralelas **falharam** (indisponibilidade / limite de taxa), grupos vazios ficaram invisíveis, e leituras após escrita às vezes vinham **atrasadas**.
4. Faltavam operações de transferência entre lançamentos já existentes, append de nota/tags, estrutura idempotente, aplicação de regras ao passado, paginação e detecção de duplicados.
5. O fluxo ideal — um **livro** de regras versionado, com simular → aplicar → desfazer e espelho nas regras nativas — ainda não existe.

Sem números confiáveis, qualquer categorização em massa é perigosa. Sem o livro, o atrito de ~120 chamadas continua.

---

## Cenários de Usuário e Testes _(obrigatório)_

### História 1 — Relatórios de fluxo e gasto que não mentem (Prioridade: P1) 🎯 MVP

Como Pedro, quero que `fluxo_e_sobra` e `gasto_por_categoria` contem toda receita cadastrada e ignorem movimentações que não são gasto, para decidir sobra e orçamento com números corretos.

**Por que essa prioridade**: números errados invalidam o assistente. Foi o primeiro sintoma da sessão de 04/12 e bloqueia confiança em qualquer categorização em massa. Entrega valor sozinha, sem o livro.

**Teste independente**: criar uma categoria de receita nova, lançar R$ 100 nela no período; conferir que a receita sobe R$ 100 e a despesa não muda. Lançar R$ 50 numa categoria do grupo neutro de movimentações; conferir que não entra em receita nem despesa.

**Cenários de aceitação**:

1. **Dado** categorias de receita criadas **depois** do serviço já estar em uso, **Quando** peço fluxo/sobra ou gasto por categoria no período, **Então** essas categorias entram como **receita**, nunca como despesa negativa.
2. **Dado** um lançamento de R$ 100 numa categoria de receita nova, **Quando** consulto o período, **Então** `income` sobe R$ 100 e `expense` não muda por causa desse lançamento.
3. **Dado** um grupo marcado como neutro (ex.: "Movimentações (não é gasto)" com transferências, aplicações/resgates e pagamento de fatura), **Quando** calculo gasto ou fluxo, **Então** esses lançamentos **não** entram em receita nem em despesa — no mesmo espírito das transferências nativas do Actual.
4. **Dado** que acabei de criar, renomear ou apagar categoria/grupo, **Quando** peço o relatório em seguida, **Então** o resultado já reflete a estrutura nova (sem precisar reiniciar o serviço).

---

### História 2 — Identificadores usáveis depois da máscara (Prioridade: P1) 🎯 MVP

Como Pedro, quero editar qualquer lançamento que o assistente listou, sem que a privacidade corrompa o `id` (nem `account_id` / `category_id`), e sem apagar números úteis de nota que não sejam cartão/conta de verdade.

**Por que essa prioridade**: nove lançamentos ficaram intocáveis na sessão real. Sem ID íntegro, escrita e livro quebram.

**Teste independente**: listar lançamentos cujos UUIDs contenham longas sequências hexadecimais que parecem dígitos; tentar editar cada um pelo `id` devolvido; confirmar sucesso. Conferir que cartão/conta reais no texto livre continuam mascarados.

**Cenários de aceitação**:

1. **Dado** qualquer lançamento listado pelas ferramentas, **Quando** uso o `id` (e, quando presentes, `account_id` / `category_id`) numa escrita, **Então** o sistema encontra o registro — **nenhum** desses campos sai mascarado.
2. **Dado** um UUID com 12+ dígitos hex seguidos que poderiam parecer cartão/número, **Quando** a máscara roda, **Então** o UUID permanece intacto.
3. **Dado** texto livre (nota ou descrição) com sequência que **é** cartão (critério forte: comprimento típico e validação de cartão) ou conta com contexto explícito ("Agência", "Conta"), **Quando** a máscara roda, **Então** essa sequência é mascarada.
4. **Dado** um identificador de operação de pagamento no campo de nota que **não** é cartão nem conta bancária, **Quando** a máscara roda, **Então** o número **não** é substituído por máscara genérica de cartão.

---

### História 3 — Escritas em massa sem cair no meio do caminho (Prioridade: P1) 🎯 MVP

Como Pedro (via Claude), quero categorizar centenas de lançamentos, criar várias categorias e reler o estado logo depois, sem 503, sem 429 silenciosos, sem "grupo recusado" opaco e sem ler dado velho.

**Por que essa prioridade**: foi o que forçou lotes manuais e dezenas de retentativas. Sem isso, o livro não consegue aplicar ~1.300 itens.

**Teste independente**: categorizar um lote grande (centenas) numa base de teste; criar dezenas de categorias em sequência/paralelo; criar grupo que já existe em modo garantir; escrever e reler contas/transações na sequência.

**Cenários de aceitação**:

1. **Dado** um pedido de categorização com centenas de itens (na ordem de 400+), **Quando** a ferramenta roda, **Então** ou **grava o lote inteiro com sucesso** (dividindo o trabalho internamente, com semântica tudo-ou-nada) ou **recusa de imediato** com limite claro — nunca devolve indisponibilidade depois de ter começado a meio.
2. **Dado** muitas criações de categoria em pouco tempo, **Quando** o serviço encontra limite de taxa, **Então** tenta de novo com espera crescente e conclui, em vez de falhar a primeira recusa.
3. **Dado** um grupo com nome que já existe (mesmo vazio), **Quando** peço criar de novo, **Então** a mensagem diz explicitamente que o grupo já existe; e no modo **garantir**, devolve o existente sem erro.
4. **Dado** grupos sem nenhuma categoria, **Quando** peço a lista de categorias/grupos, **Então** esses grupos **aparecem**.
5. **Dado** que acabei de gravar (categorizar, criar, editar), **Quando** leio em seguida, **Então** ou vejo o estado novo, ou a resposta sinaliza explicitamente que pode estar desatualizada (`stale`), nunca um "atualizado_em" anterior à escrita sem aviso.

---

### História 4 — Categorizar o mês (ou o ano) com o livro, em poucas chamadas (Prioridade: P1)

Como Pedro, quero manter um **livro versionado** de regras de categorização, simular o efeito num período e aplicar exatamente o simulado, para refazer o trabalho de 04/12 com no máximo uma mão cheia de chamadas — não ~120.

**Por que essa prioridade**: é a proposta central do handoff e o que reduz o atrito de classificação em massa. Depende das histórias 1–3 para números e escritas confiáveis, mas o valor do livro é testável com fixtures mesmo antes do polimento fino das lacunas 2.x.

**Teste independente**: com orçamento de teste (sem dados pessoais), carregar um livro com regras de estabelecimento e parcelas; simular um período com dezenas/centenas de lançamentos sem categoria; aplicar o token; conferir totais por categoria, conflitos e não casados.

**Cenários de aceitação**:

1. **Dado** um orçamento, **Quando** leio o livro, **Então** recebo as regras atuais, a versão e a data — ou um livro vazio se ainda não houver.
2. **Dado** operações de adicionar, editar, remover ou reordenar regras, **Quando** edito o livro, **Então** a versão sobe, regras inválidas (categoria/conta inexistente) são recusadas, e a leitura seguinte reflete a mudança.
3. **Dado** um período e opcionalmente contas, **Quando** simulo (padrão: só sem categoria), **Então** recebo totais por categoria (quantidade e valor), transferências/tags que seriam aplicadas, **conflitos** (mais de uma regra casa), **não casadas** agrupadas por descrição normalizada, e um **token de simulação**.
4. **Dado** um token de simulação válido e dados inalterados desde a simulação, **Quando** aplico, **Então** grava exatamente o simulado, devolve relatório e um **id de execução** para desfazer; lotes internos e retentativas ficam transparentes para quem chama.
5. **Dado** que os dados mudaram depois da simulação, **Quando** tento aplicar o token antigo, **Então** a aplicação é **recusada** (não aplica pela metade).
6. **Dado** descrições de cartão no padrão de parcela `NN/MM`, **Quando** uma regra de parcela do livro casa, **Então** a simulação/aplicação usa a lógica já validada à mão: data da compra = mês da cobrança − (NN − 1) meses; total da compra ≈ valor da parcela × MM (quando a regra pedir esses campos).
7. **Dado** a mesma jornada da sessão de 04/12 recriada em fixture (estrutura + regras + lançamentos sintéticos), **Quando** uso só o livro (ler/editar/simular/aplicar), **Então** concluo a categorização equivalente com **≤ 5 chamadas** de ferramenta.

---

### História 5 — Desfazer uma aplicação e alimentar as regras nativas (Prioridade: P2)

Como Pedro, quero desfazer uma aplicação do livro e espelhar regras simples do livro nas regras nativas do Actual, para corrigir erro sem refazer tudo e para importações futuras já caírem categorizadas (determinístico antes de IA).

**Por que essa prioridade**: desfazer e sincronizar fecham o ciclo de confiança e o princípio III, mas o MVP já entrega valor com simular/aplicar. Vêm logo depois.

**Teste independente**: aplicar uma simulação pequena; desfazer pelo id de execução; conferir restauração. Sincronizar regras simples e importar/criar lançamento novo que case; conferir categoria automática.

**Cenários de aceitação**:

1. **Dado** um id de execução de aplicação bem-sucedida, **Quando** desfaço, **Então** categoria, nota e estabelecimento voltam ao estado anterior registrado na execução.
2. **Dado** que peço desfazer duas vezes o mesmo id, **Quando** a segunda roda, **Então** o sistema informa que já foi desfeito / não há o que restaurar — sem corromper dados.
3. **Dado** regras simples do livro (casamento direto de estabelecimento → categoria), **Quando** sincronizo com as regras nativas, **Então** elas passam a valer para lançamentos **futuros** no Actual, sem precisar do livro a cada importação.
4. **Dado** regras sensíveis (que citam pessoas ou padrões privados), **Quando** o livro é versionado em fixture de teste ou material de repositório, **Então** essas regras **não** aparecem — ficam só no servidor do orçamento.

---

### História 6 — Lacunas pontuais que o livro não cobre sozinho (Prioridade: P2)

Como Pedro, quero as operações que ainda faltam no dia a dia da arrumação: vincular transferência entre dois lançamentos já importados, acrescentar nota/tags sem reenviar o texto inteiro, garantir estrutura de grupos/categorias de uma vez, aplicar regras a um período passado (com simular), paginar listagens grandes e detectar possíveis duplicados.

**Por que essa prioridade**: cada item reduziu atrito na sessão real; vários podem ser absorvidos pelo livro (estrutura, tags, aplicar regras). Ficam P2 para não atrasar o MVP do livro, [NECESSITA ESCLARECIMENTO: as lacunas 2.1–2.6 entram na **mesma entrega** que o livro (mesmo PR/épico 013) ou numa entrega seguinte só de lacunas, depois do livro estável?].

**Teste independente**: para cada capacidade incluída no escopo fechado, um cenário isolado na base de teste (pares de transferência, nota com append, estrutura idempotente, período com regra, página 2 de listagem, par duplicado sintético).

**Cenários de aceitação** (quando a lacuna estiver no escopo fechado):

1. **Dado** dois lançamentos já importados nas pontas de uma transferência, **Quando** vinculo saída e entrada, **Então** ficam como transferência nativa **sem** criar espelho novo nem duplicar valor; e o caminho antigo (marcar com conta destino criando espelho) continua para o caso em que o outro lado não existe.
2. **Dado** uma nota existente (possivelmente com trechos mascarados na leitura), **Quando** peço append de texto ou add/remove de tags, **Então** o texto original no servidor não é perdido e as tags pedidas entram/saem.
3. **Dado** uma árvore desejada de grupos e categorias, **Quando** peço garantir estrutura, **Então** cria o que falta e reutiliza o que já existe, numa única operação idempotente.
4. **Dado** regras já cadastradas, **Quando** peço aplicar a um período com `simular=true`, **Então** vejo o efeito sem gravar; com `simular=false`, grava só o que a simulação mostrou.
5. **Dado** listagens grandes (`sem_categoria`, `transacoes`), **Quando** peço com cursor, limite e campos reduzidos, **Então** recebo páginas consumíveis sem estourar o limite de resposta.
6. **Dado** dois lançamentos na mesma conta, mesma data e mesmo valor com descrições parecidas de pagamento, **Quando** peço detectar duplicadas, **Então** recebo o par e uma sugestão, **somente leitura**.

---

### Casos de Borda

- Simulação com **zero** casamentos: relatório vazio útil (não casadas agrupadas), token ainda válido para "aplicar nada".
- Conflito de regras: nenhuma categoria é aplicada no conflito até o usuário desempate no livro (reordenar / restringir).
- Aplicar com orçamento sendo editado no app ao mesmo tempo: recusa por dado mudado, não metade aplicada.
- Grupo neutro sem marcação clara: [NECESSITA ESCLARECIMENTO: o grupo neutro é reconhecido só por **convenção de nome** (ex. contendo "não é gasto"), por **flag explícita** ao criar/editar grupo, ou ambos?]
- Livro com regra que referencia categoria apagada depois: edição/simulação recusam com mensagem clara.
- Desfazer depois que o usuário editou manualmente os mesmos lançamentos: restaura o snapshot da execução (pode sobrescrever a edição manual) — risco informado na ferramenta (princípio III).
- Importação CSV de compras de marketplace para enriquecer descrição: [NECESSITA ESCLARECIMENTO: a fase 2 `importar_compras_mercado_livre(csv)` entra nesta feature como P3 ou fica **fora** do 013, só mencionada como evolução?].

---

## Requisitos _(obrigatório)_

### Requisitos Funcionais

- **RF-001**: Sistema DEVE incluir em receita, nos relatórios de fluxo/sobra e gasto por categoria, **todas** as categorias de receita existentes no momento da consulta — inclusive as criadas depois do processo ter começado.
- **RF-002**: Sistema DEVE invalidar ou recalcular qualquer cache de categorias de receita quando houver criação, renomeação ou exclusão de categoria ou grupo.
- **RF-003**: Sistema DEVE excluir de receita e de despesa os lançamentos de grupos **neutros** (movimentações que não são gasto), de forma equivalente às transferências nativas.
- **RF-004**: Sistema NÃO DEVE mascarar os campos `id`, `account_id` e `category_id` em resposta alguma.
- **RF-005**: Sistema DEVE mascarar no texto livre apenas sequências que forem cartão (critério forte) ou conta bancária com contexto; NÃO DEVE corromper UUIDs nem IDs de operação que não sejam cartão/conta.
- **RF-006**: Sistema DEVE tratar categorização em lote grande sem falha opaca no meio: ou conclui com semântica tudo-ou-nada (trabalho interno em pedaços), ou rejeita antes com limite documentado na resposta da ferramenta.
- **RF-007**: Sistema DEVE retentar com espera crescente quando o backend limitar a taxa em criações/escritas em sequência.
- **RF-008**: Sistema DEVE oferecer modo **garantir** idempotente para grupo (e, onde couber, categoria): devolve o existente em vez de falhar; e DEVE listar grupos vazios.
- **RF-009**: Sistema DEVE, após escrita, garantir leitura consistente na sequência ou marcar a resposta de leitura como possivelmente desatualizada de forma explícita.
- **RF-010**: Sistema DEVE expor leitura e edição versionada do **livro de categorização** (regras com condições e ações, prioridade, opção de continuar para tags), por orçamento, persistido no servidor.
- **RF-011**: Sistema DEVE simular o livro num período e devolver totais, conflitos, não casadas agrupadas e token de simulação, **sem gravar**.
- **RF-012**: Sistema DEVE aplicar somente a partir de token de simulação válido e dados inalterados; DEVE devolver relatório e id de execução.
- **RF-013**: Sistema DEVE permitir desfazer uma execução restaurando categoria, nota e estabelecimento anteriores.
- **RF-014**: Sistema DEVE poder sincronizar regras simples do livro para as regras nativas do Actual (camada determinística).
- **RF-015**: Sistema DEVE implementar a lógica de parcelas `NN/MM` descrita na História 4 quando a regra do livro a solicitar.
- **RF-016**: Sistema NÃO DEVE gravar em fixture de repositório nem em log regras ou textos que identifiquem pessoas do orçamento real; fixtures usam nomes sintéticos.
- **RF-017**: Sistema DEVE informar risco e efeito em toda ferramenta de escrita do livro e das lacunas (princípio III), sem impor confirmação fora da conversa.
- **RF-018**: Lacunas da História 6 (vincular transferência, append de nota/tags, garantir estrutura, aplicar regras ao passado, paginação, detectar duplicadas) DEVEM ser priorizadas P2; o livro PODE absorver estrutura, tags e aplicação de regras quando isso reduzir superfície — o fechamento do pacote depende do esclarecimento de escopo acima.

### Entidades-Chave

- **Livro de categorização**: documento versionado por orçamento; contém regras ordenadas, versão e data de atualização.
- **Regra do livro**: condição (`quando`: estabelecimento, descrição, conta, padrão de parcela, etc.) e ação (`então`: categoria, tag, transferência, campos derivados de parcela); prioridade; flag de continuar.
- **Simulação**: resultado efêmero com token, totais, conflitos, não casadas e snapshot de premissas (para detectar mudança antes de aplicar).
- **Execução**: registro do que foi aplicado (e do estado anterior) para desfazer.
- **Grupo neutro**: grupo de categorias excluído de receita e despesa nos relatórios do assistente.
- **Fixture de teste**: estrutura seed de grupos/categorias e regras de estabelecimento **sem** dados pessoais, para regressão das histórias.

### Seed de teste (sem dados pessoais)

Para os testes de aceitação, o plano/tarefas materializam um seed mínimo sintético, por exemplo:

| Grupo | Categorias (exemplos) | Papel |
| ----- | --------------------- | ----- |
| Income | Salário A, Salário B, Renda variável, Rendimentos, Outras receitas, Saldos iniciais | receita |
| Moradia | Aluguel, Condomínio, Luz | despesa |
| Alimentação | Mercado, Restaurante | despesa |
| Movimentações (não é gasto) | Transferência entre contas, Aplicações e resgates, Pagamento de fatura | neutro |

Regras de estabelecimento no seed usam nomes fictícios (`Padaria Centro`, `Mercado Sul`). Regras que no orçamento real citam pessoas **não** entram no repositório.

---

## Critérios de Sucesso _(obrigatório)_

- **CS-001**: É possível recriar a categorização equivalente à sessão de 04/12 (em fixture) com **no máximo 5** chamadas de ferramenta usando o livro.
- **CS-002**: Aplicar o livro a cerca de **1.300** lançamentos de teste conclui com relatório completo, **sem** falha por indisponibilidade ou limite de taxa não tratado.
- **CS-003**: Desfazer uma execução restaura o estado anterior dos lançamentos afetados (categoria, nota, estabelecimento).
- **CS-004**: Depois de criar categoria de receita nova e lançar nela, `fluxo_e_sobra` reflete a receita; grupo neutro não infla despesa nem receita.
- **CS-005**: Nenhum `id` / `account_id` / `category_id` devolvido ao assistente vem mascarado; edições por esses ids funcionam.
- **CS-006**: Toda simulação lista conflitos e não casados agrupados por descrição normalizada, de forma acionável para ajustar o livro.

---

## Fora de Escopo

- Reconstruir o classificador automático por IA da spec `003` / app-ai legado (continua desligado por padrão; esta feature é determinística via livro + regras nativas).
- Mudanças no app web/desktop do Actual além do necessário para o assistente MCP.
- Importação bancária nova (Pluggy / Open Finance) — já coberta por outras specs.
- UI gráfica do livro (o canal é o assistente / ferramentas MCP).
- Publicar no repositório o livro real do casal ou regras com nomes de pessoas.
- Enriquecimento por CSV de marketplace — pendente do esclarecimento; por padrão tratado como evolução, não MVP.

---

## Premissas

- Bugs 1.1–1.7 do handoff são **bloqueadores** do livro e entram no MVP (Histórias 1–3) antes ou junto da primeira entrega utilizável do livro.
- Semântica preferida para lote grande: **tudo-ou-nada com divisão interna**; rejeitar com limite só se tudo-ou-nada for inviável no plano (decisão de `/speckit.plan`).
- Retry/backoff na camada que fala com o Actual é padrão aceitável; criação em lote (garantir estrutura) é o caminho preferido para evitar rajadas.
- O livro vive **por orçamento no servidor** (local e remoto MCP), não no cliente do Claude.
- Fase 2 de CSV de marketplace fica fora do MVP até o esclarecimento; a spec só reserva o gancho narrativo.
- Autenticação, auditoria sem PII, risco informado e backup diário seguem 010 + constituição (III, VIII).
- Numeração 013: handoff salvo em `docs/` do projeto Cursor como `013-handoff-livro-categorizacao.md`.

---

## Impacto na Constituição

- **Princípio I — Spec antes de código**: esta spec é o portão; implementação só após plan/tasks.
- **Princípio II — Fork / custom**: mudanças no MCP e máscara ficam em código custom (`packages/custom/...`); sem reestruturar upstream.
- **Princípio III — Determinístico antes de IA**: o livro e `livro_sincronizar_regras` reforçam a camada determinística; a IA orquestra mas não é a fonte da regra. Escrita sem confirmação imposta permanece, com risco informado e desfazer **oferecido pelo livro** (além do mínimo constitucional).
- **Princípio IV / V — Custo e e2-micro**: lotes e simulação pesada rodam no serviço MCP (Cloud Run / Mac), não empurram dependência pesada para a VM do sync-server.
- **Princípio VII — Qualidade**: toda lógica custom com teste primeiro; seeds sem PII.
- **Princípio VIII — Privacidade**: máscara corrigida (não corrompe id); CPF pode ir ao provider quando necessário (2.1.0), mas nunca em log/repo; regras sensíveis só no servidor.
