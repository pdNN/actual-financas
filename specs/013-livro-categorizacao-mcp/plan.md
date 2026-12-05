# Plano de Implementação: Categorização em lote no MCP (escopo slim)

**Branch**: `013-livro-categorizacao-mcp`
**Data**: 2026-12-05
**Spec**: `specs/013-livro-categorizacao-mcp/spec.md` (slim; Pedro aprovou “segue”)

---

## Resumo

Três mudanças pequenas, todas em `packages/custom/mcp-financeiro`:

1. **Máscara de privacidade**: `maskDeep` **não mascara** campos de id (`id`, `account_id`, `category_id` e aliases); `maskPii` não corrompe UUIDs nem trata `cc` colado em hex como “conta corrente”.
2. **Categorização em lote**: `escritor.categorizar` processa em **pedaços (~100)**, com **rollback** das categorias anteriores se um pedaço falhar (tudo-ou-nada); relatório da ferramenta deixa limites/falhas claros.
3. **Retry com backoff** em `criarCategoria` (e demais `protegido` de escrita pontual usadas no setup) quando o backend/remoto devolver limite de taxa — só o necessário para o setup do lote.

Sem livro, sem SQL, sem Terraform, sem arquivos do upstream.

---

## Contexto Técnico

| Item                        | Valor                                                                                                                                                                                  |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Linguagem / versão**      | TypeScript, Node >= 22.18                                                                                                                                                              |
| **Dependências principais** | Já existentes (`zod`, `@modelcontextprotocol/sdk`, cliente `@actual-app/api`). **Novas: nenhuma**                                                                                      |
| **Armazenamento**           | Nenhum schema novo; só mutações via API Actual já usada                                                                                                                                |
| **Testes**                  | Vitest ao lado do fonte; vermelho → verde                                                                                                                                              |
| **Plataforma alvo**         | MCP local (stdio) e remoto (Cloud Run `financas-mcp`) — mesma lib de escrita                                                                                                           |
| **Tipo de projeto**         | Pacote custom do monorepo                                                                                                                                                              |
| **Metas de performance**    | Lote ~400 itens conclui sem 503 opaco; ids listados permanecem editáveis                                                                                                               |
| **Restrições**              | Sem dependência pesada; trabalho no serviço MCP (não na VM além do que a API Actual já faz); sem PII em log                                                                            |
| **Escala / escopo**         | 2 usuários; lotes de centenas (teto atual da ferramenta: 500)                                                                                                                          |
| **Pacotes tocados**         | **Somente** `packages/custom/mcp-financeiro` (`mask-pii.ts`, `hook-mask` via maskDeep, `escrita/escritor.ts`, testes; ajuste fino em `escrita/ferramentas.ts` se o relatório precisar) |

### Impacto de memória (princípio V)

- Nenhuma dependência nova; pedaços de ~100 reduzem pressão de tempo/timeout em relação a 400 `updateTransaction` seguidos sem estratégia.
- Rollback guarda só `{ id, category anterior }` do lote em memória — desprezível frente ao orçamento já aberto (~114 MiB no remoto).

---

## Verificação da Constituição

- [x] **I — Especificação antes de código**: `spec.md` slim aprovada pelo Pedro (2026-12-05).
- [x] **II — Compatibilidade com upstream**: só `packages/custom/mcp-financeiro`. **Nenhum arquivo do upstream.**
- [x] **III — Determinístico antes de IA**: a ferramenta grava categorias que a IA (ou o usuário) já escolheu; não chama modelo. Risco informado já existe em `escrita/risco.ts`. Identidade/auditoria/backup seguem 010.
- [x] **IV — IA plugável e barata**: zero chamada a provider nesta feature.
- [x] **V — Orçamento da VM**: só API já usada; pedaços evitam rajadas piores; nada novo no `sync-server` container.
- [x] **VI — pt-BR e BRL**: mensagens de erro/relatório em português (padrão do pacote); sem UI.
- [x] **VII — Teste para lógica custom**: máscara (UUID/`cc`), categorizar com pedaços+rollback, retry 429.
- [x] **VIII — Privacidade**: máscara continua em texto livre; ids deixam de ser corrompidos; sem log de descrição/valor.

**Resultado da 1ª avaliação (pré-Fase 0)**: PASSOU  
**Resultado da 2ª avaliação (pós-Fase 1)**: PASSOU — design não adiciona superfície de dados, upstream nem provider.

---

## Estrutura do Projeto

### Documentação desta feature

```
specs/013-livro-categorizacao-mcp/
├── spec.md
├── plan.md              # este arquivo
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── categorizar-lote.md
│   └── mascara-ids.md
├── tasks.md
├── handoff.md
└── checklists/requirements.md
```

### Código-fonte

```
packages/custom/mcp-financeiro/src/
├── mask-pii.ts (+ .test.ts)           # EDIÇÃO — pular chaves de id; UUID; cc com separador
├── hook-mask.ts (+ .test.ts)          # inalterado na API; herda maskDeep
└── escrita/
    ├── escritor.ts (+ .test.ts)       # EDIÇÃO — categorizar em pedaços + rollback; retry 429
    ├── ferramentas.ts (+ .test.ts)    # EDIÇÃO leve — relatório/limite se necessário
    └── …                              # risco/auditoria já cobrem categorizar_transacoes
```

**Decisão de estrutura**: reforçar a ferramenta existente `categorizar_transacoes` (sem renomear). Toda lógica nova em custom.

---

## Fase 0 — Pesquisa → `research.md`

Ver `research.md` (R-1 máscara, R-2 pedaços/rollback, R-3 retry). Sem `NECESSITA ESCLARECIMENTO` pendente.

---

## Fase 1 — Design → `data-model.md`, `contracts/`, `quickstart.md`

- Sem migração SQL.
- Contratos MCP em `contracts/`.
- Quickstart: testes Vitest + checklist manual opcional no remoto.

---

## Plano de testes

| Área       | Arquivo               | O que prova                                                                                                                                                           |
| ---------- | --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Máscara    | `mask-pii.test.ts`    | UUID com 12+ hex-dígitos intacto; `id`/`account_id`/`category_id` não mascarados em `maskDeep`; cartão Luhn e conta rotulada continuam; `cc` em UUID não vira `[NUM]` |
| Lote       | `escritor.test.ts`    | pedaços de tamanho configurável; falha no meio restaura categorias anteriores; sucesso chama `updateTransaction` para todos                                           |
| Retry      | `escritor.test.ts`    | 429/Too Many Requests em `criarCategoria` retenta e conclui                                                                                                           |
| Ferramenta | `ferramentas.test.ts` | lote grande / relatório (regressão do contrato)                                                                                                                       |

---

## Rastreamento de Complexidade

Nenhuma violação a justificar.
