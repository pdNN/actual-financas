# Pesquisa: categorização em lote MCP (013 slim)

Leitura do código em `packages/custom/mcp-financeiro` (2026-12-05) + handoff do Pedro.

## Fatos

| #   | Fato                                                                                                                                                          | Fonte                       |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| F-1 | `categorizar_transacoes` já existe; aceita 1–500 itens; plano resolve categorias e monta `escritor.categorizar`                                               | `escrita/ferramentas.ts`    |
| F-2 | `categorizar` chama `api.updateTransaction` **uma vez por item**, em série, sem pedaço nem rollback                                                           | `escrita/escritor.ts`       |
| F-3 | Lote de ~420 falhou com Service Unavailable na sessão real; ~200 passou                                                                                       | handoff 1.4                 |
| F-4 | `maskDeep` aplica `maskPii` a **toda** string da árvore, inclusive valores de `id`                                                                            | `mask-pii.ts`               |
| F-5 | `LABELED_ACCOUNT` trata `\bcc` como rótulo de conta; em UUID o grupo `-cc…` pode virar `[NUM]`                                                                | handoff 1.3 + regex         |
| F-6 | Cartão: só mascara se Luhn válido (13–19 dígitos); UUID de exemplo no teste atual já passa, mas runs longos só-dígitos hex ainda podem casar `CARD_CANDIDATE` | `mask-pii.test.ts`, handoff |
| F-7 | API pública `@actual-app/api` expõe `updateTransaction` unitário; batch interno do loot-core não está no cliente MCP                                          | `packages/api/methods.ts`   |
| F-8 | `protegido` engole erros do Actual numa mensagem genérica; sem retry                                                                                          | `escritor.ts`               |

---

## R-1 — Como não corromper IDs

- **Decisão**: (a) `maskDeep` **não mascara** valores cujas chaves sejam `id`, `account_id`, `category_id`, `accountId`, `categoryId`, `transacao_id` (case-insensitive); (b) `maskPii` **ignora** strings que parecem UUID (8-4-4-4-12 hex); (c) rótulo curto `cc` só conta se houver separador real (`:` / `.` / espaço) antes dos dígitos — evita UUID `-cc12…`.
- **Justificativa**: atende RF-004/005 com mudança local; mantém CNPJ/cartão/conta rotulada.
- **Alternativas**: desligar máscara em respostas de escrita (piora VIII); mascarar só campo `notes`/`payee` por whitelist (frágil quando o formato MCP muda).

## R-2 — Lotes grandes sem 503 / tudo-ou-nada

- **Decisão**: em `categorizar`, (1) carregar estado anterior das categorias dos ids; (2) aplicar em pedaços de **100**; (3) se um pedaço falhar, **restaurar** as categorias anteriores dos já alterados e relançar erro claro; (4) manter teto Zod 500 (já documentado na ferramenta). Não rejeitar 400 a priori se pedaços+rollback bastarem.
- **Justificativa**: handoff pediu pedaços ~100 + tudo-ou-nada; API só tem update unitário (F-7); rollback em memória cumpre RF-002 sem schema novo.
- **Alternativas**: só baixar `.max(200)` (não resolve 420 nem tudo-ou-nada); chamar handlers internos do loot-core (acoplamento / fora do cliente API); paralelizar sem limite (piora 429 na VM).

## R-3 — Retry em criação de categoria

- **Decisão**: helper `comRetry` (3 tentativas, espera 200ms × 2^n) em volta de mutações pontuais quando a mensagem/status indicar limite de taxa (`429`, `Too Many Requests`, `rate`). Usar em `criarCategoria` (e reutilizar em `protegido` ou wrapper fino só nas criações do setup).
- **Justificativa**: História 3 P2 — só o necessário ao setup do lote; sem nova ferramenta `garantir_estrutura`.
- **Alternativas**: ignorar 429 (Claude retenta à mão — atrito); fila global (over-scope).

## R-4 — Relatório do lote

- **Decisão**: manter o envelope atual de risco/efeito da ferramenta; em sucesso, efeito já traz `alteradas: N`. Em falha pós-rollback, mensagem aponta o motivo (Actual recusou / id). Sem mudar o protocolo MCP além do texto.
- **Justificativa**: CS-004 sem redesign do envelope 010.
