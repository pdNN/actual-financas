# Tarefas: categorização em lote MCP (013 slim)

**Spec**: `specs/013-livro-categorizacao-mcp/spec.md`  
**Plano**: `specs/013-livro-categorizacao-mcp/plan.md`  
**Contratos**: `contracts/` · **Dados**: `data-model.md` · **Verificação**: `quickstart.md`

`SRC` = `packages/custom/mcp-financeiro/src`. Testes **antes** da implementação (princípio VII). Portão `yarn typecheck && yarn lint && yarn test` antes de commit de código. Sem merge / sem terraform.

---

## Fase 1 — Setup

- [ ] T001 Confirmar feature ativa e artefatos slim em `specs/013-livro-categorizacao-mcp/` (`spec.md`, `plan.md`, `research.md`, `data-model.md`, `contracts/`, `quickstart.md`)

## Fase 2 — Fundação

- [ ] T002 Exportar constante `TAMANHO_PEDACO_CATEGORIZAR = 100` (e defaults de retry) em `SRC/escrita/escritor.ts` (ou módulo auxiliar no mesmo diretório) para os testes das histórias usarem o mesmo número

## Fase 3 — História 2: IDs íntegros após a máscara (P1) 🎯 MVP

**Teste independente**: `mask-pii.test.ts` com UUIDs “sujos” e objeto com `id` + nota com cartão.

### Testes (falhar primeiro)

- [ ] T003 [P] [US2] Teste: UUID com 12+ dígitos hex e UUID com `-cc` + hex **não** mudam em `maskPii` — `SRC/mask-pii.test.ts`
- [ ] T004 [P] [US2] Teste: `maskDeep` preserva `id` / `account_id` / `category_id` mesmo se o valor parecer cartão; mascara `notes` — `SRC/mask-pii.test.ts`
- [ ] T005 [P] [US2] Teste: cartão Luhn e `Agência:` / `conta` / `CC ` com separador **continuam** mascarados — `SRC/mask-pii.test.ts`

### Implementação

- [ ] T006 [US2] Implementar chaves preservadas + UUID skip + `cc` com separador obrigatório em `SRC/mask-pii.ts`
- [ ] T007 [US2] Ajustar/estender `SRC/hook-mask.test.ts` se o PostToolUse passar objetos com `id`

**Checkpoint**: listagens MCP devolvem ids usáveis na categorização.

## Fase 4 — História 1: categorizar em lote sem 503 / tudo-ou-nada (P1) 🎯 MVP

**Teste independente**: `escritor.test.ts` com 250 itens e falha forçada no item 150.

### Testes (falhar primeiro)

- [ ] T008 [P] [US1] Teste: lote > 100 chama `updateTransaction` em ondas; todas as linhas no sucesso — `SRC/escrita/escritor.test.ts`
- [ ] T009 [P] [US1] Teste: falha no meio restaura categorias anteriores (rollback) e não deixa estado parcial — `SRC/escrita/escritor.test.ts`
- [ ] T010 [P] [US1] Teste de regressão da ferramenta `categorizar_transacoes` (sucesso + id inválido) — `SRC/escrita/ferramentas.test.ts`

### Implementação

- [ ] T011 [US1] `SRC/escrita/escritor.ts`: `categorizar` com snapshot, pedaços, rollback
- [ ] T012 [US1] `SRC/escrita/ferramentas.ts`: garantir resumo/erro alinhados ao contrato `contracts/categorizar-lote.md` (sem mudar o nome da ferramenta)

**Checkpoint**: lote ~400 viável; falha = tudo-ou-nada.

## Fase 5 — História 3: retry 429 em criação (P2)

### Testes (falhar primeiro)

- [ ] T013 [P] [US3] Teste: `criarCategoria` que falha 2× com “Too Many Requests” e passa na 3ª — `SRC/escrita/escritor.test.ts`

### Implementação

- [ ] T014 [US3] Retry/backoff em `SRC/escrita/escritor.ts` para criações (e helper reutilizável se couber em `protegido` só para taxa)

**Checkpoint**: setup de poucas categorias não quebra o lote por 429 transitório.

## Fase 6 — Polimento

- [ ] T015 Atualizar `specs/013-livro-categorizacao-mcp/spec.md` status para “Em implementação / implementada no código” conforme o resultado
- [ ] T016 Portão `yarn typecheck && yarn lint && yarn test` verde na raiz
- [ ] T017 Push na branch `013-livro-categorizacao-mcp` / PR #30; **não** mergear

---

## Dependências e ordem

1. Setup → Fundação → US2 (máscara) → US1 (lote) → US3 (retry) → Polimento.  
2. US2 antes de US1 no fluxo real (ids limpos alimentam o lote), mas testes de US1/US2 são independentes em arquivo.  
3. US3 opcional para o MVP mínimo (US1+US2); ainda assim entra nesta entrega se barata.

## Paralelismo

- T003–T005 em paralelo após T002.  
- T008–T010 após US2 verde (ou em paralelo se mocks não dependem da máscara).

## Estratégia de entrega

- **MVP**: T001–T012 (máscara + lote).  
- **Plus**: T013–T014 (retry).  
- **Pronto para review**: T016–T017; merge só com Pedro.
