# Handoff — spec 012 (MCP remoto ágil e dados atualizados)

Estado em 2026-12-04. Branch `012-mcp-remoto-agil-dados-frescos`, PR rascunho [#28](https://github.com/pdNN/actual-financas/pull/28) (só documentação; **nenhum código ainda**).

## Pronto

- `spec.md` (3 esclarecimentos respondidos pelo Pedro), `plan.md`, `research.md`, `data-model.md`, `contracts/`, `quickstart.md`, `tasks.md` (T001–T036).
- Medição "antes" (telemetria de produção, revisão 00007): abertura do orçamento 33,3 s = subida 3,2 s + **recebimento de mudanças 31,4 s** (5.939 mudanças) + aplicação ≈ 1 s. Instância criada por deploy, sem requisição: > 2 min. Detalhes e hipóteses H1/H2 em `research.md`.

## Decisões do Pedro (2026-12-04)

- Identidade restrita do agendador (conta de serviço `mcp-scheduler`): **autorizada**.
- Sincronização com os bancos **4×/dia** (padrão 07:00, 12:00, 18:00, 22:00 Brasília), **sem** batimento para manter a instância ativa (escala a zero).
- Teto de custo: R$ 20/mês adicional (010, RF-024). `min-instances=1` (≈ R$ 53) e CPU sempre alocada ficaram rejeitados.

## Falta (nesta ordem)

1. **Pedro aprovar spec e plano** (pergunta feita; sem resposta ainda). Não implementar antes.
2. `/speckit.implement` seguindo `tasks.md`, teste vermelho antes da lógica. Ordem: Fundação (T001–T005) → US1 sonda `/pronto` + `fases_ms` → US2 abertura resiliente → US3 sincronizador + OIDC + Terraform → US4 campos de atualidade → polimento.
3. Portão: `yarn typecheck && yarn lint && yarn test`.
4. Pedro revisa o plano do Terraform no CI e aplica; só então rodar `quickstart.md` §A–C e anotar o "depois" (meta: 1ª consulta < 12 s).

## Pontos técnicos que custaram descobrir

- O `sync()` atual (`SRC/source.ts`) é o do **orçamento**; sincronizar **bancos** é `actual.runBankSync()` (lança o erro da primeira conta que falhar, depois de tentar todas). Deve vir antes do `sync()`.
- Em falha, `openBudget` precisa chamar `actual.shutdown()` antes de nova tentativa.
- Cloud Run está com `cpu_idle=true`: sem requisição não há CPU. Por isso a sincronização roda **dentro** da requisição do Scheduler e o `timeout` do serviço sobe de 60 s para 300 s.
- Serviço é público (`allUsers`): o IAM não protege `/interno/sincronizar`; a verificação do OIDC (RS256 via `node:crypto` + JWK do Google, `aud` = `URL_PUBLICA`) é nossa. Spike S-3: se o Cloud Run consumir o `Authorization`, usar `X-Serverless-Authorization`.
- Estado da última sincronização: campo opcional `sincronizacaoBancos` no `estado.json` (GCS), versão continua 1.
- `infra/terraform.tfvars` tem o alerta de orçamento de faturamento desligado; recomendado ligar.

## Ambiente

- `yarn` não está no PATH: criar shim `printf '#!/bin/sh\nexec corepack yarn "$@"\n' > ~/bin/yarn && chmod +x` e pôr no PATH (o hook do husky chama `yarn`). Node 22 local.
- gcloud sempre com `--account pedrolucho02@gmail.com --project actual-financas` (o projeto padrão do gcloud é outro).
- `gh` para pdNN: `GH_TOKEN="$(gh auth token --user pdNN)"` por comando, `--repo pdNN/actual-financas`. **Nunca** abrir PR no upstream.
- Hook bloqueia `sleep` e a cadeia `commit && push`. Commits `[AI] ...` com `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`; corpo do PR = template em branco + `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
- `.specify/feature.json` é ignorado pelo git; se retomar noutro lugar, rodar `echo '{"feature_directory":"specs/012-mcp-remoto-agil-dados-frescos"}' > .specify/feature.json`.
- Não fazer merge nem `terraform apply` sem autorização do Pedro.
