# Tarefas: MCP remoto ágil e com dados sempre atualizados

**Spec**: `specs/012-mcp-remoto-agil-dados-frescos/spec.md`
**Plano**: `specs/012-mcp-remoto-agil-dados-frescos/plan.md`
**Contratos**: `contracts/` · **Dados**: `data-model.md` · **Verificação manual**: `quickstart.md`

`SRC` = `packages/custom/mcp-financeiro/src`. Testes **antes** da implementação em cada história (princípio VII); portão `yarn typecheck && yarn lint && yarn test` antes de cada commit.

---

## Fase 1 — Setup

- [x] T001 Registrar as variáveis novas (`SINCRONIZADOR_EMAIL`, `SYNC_BANCOS_ATIVA`, `SYNC_BANCOS_INTERVALO_MIN`, `SYNC_BANCOS_ALERTA_HORAS`) com teste de validação e padrões em `SRC/remoto/config.test.ts` e `SRC/remoto/config.ts`

## Fase 2 — Fundação

- [x] T002 [P] Teste: evento `sync_bancos`, campos `fases_ms`, `origem`, `tentativa` aceitos; campo extra descartado; injeção (e-mail, token, valores) não aparece, em `SRC/remoto/auditoria.test.ts`
- [x] T003 Implementar os campos e o evento novos em `SRC/remoto/auditoria.ts` e acrescentar ao contrato `specs/010-acesso-remoto-mcp/contracts/auditoria.md` (remissão para `contracts/auditoria-e-resposta.md`)
- [x] T004 [P] Teste: `sincronizacaoBancos` opcional no estado (ausente, válido, inválido) e preservado numa gravação de acesso, em `SRC/remoto/acessos.test.ts`
- [x] T005 Campo opcional `sincronizacaoBancos` no esquema do estado em `SRC/remoto/acessos.ts`

## Fase 3 — História 1: primeira pergunta em segundos (P1) 🎯 MVP

**Teste independente**: `quickstart.md` §A (cronometrar `/saude` após ociosidade e ler `fases_ms`).

### Testes

- [x] T006 [P] [US1] Teste da sonda `/pronto` (segura até assentar, 200 em sucesso e em erro, teto de 15 s, 200 imediato com configuração inválida) em `SRC/remoto/pronto.test.ts`
- [x] T007 [P] [US1] Teste das fases cronometradas e da limpeza (`shutdown`) quando o download falha em `SRC/source.test.ts` (novo)

### Implementação

- [x] T008 [P] [US1] `SRC/remoto/pronto.ts`: sonda que espera a abertura assentar por no máximo 15 s
- [x] T009 [US1] `SRC/source.ts`: cronometrar `preparo` e `recebimento`, devolver `fases_ms`; em falha, desligar o cliente antes de propagar o erro
- [x] T010 [US1] `SRC/remoto/app.ts` e `SRC/remoto/servico.ts`: rota `GET /pronto` antes da autenticação; `orcamento_aberto` com `fases_ms` (a `subida` vem de `process.uptime()` na partida)
- [x] T011 [US1] `infra/mcp-remoto.tf`: `startup_probe` HTTP em `/pronto` (timeout 20 s, período 30 s, 3 falhas); sem mudar tamanho nem mínimo de instâncias

**Checkpoint**: abertura com CPU durante a subida; fases medidas na telemetria.

## Fase 4 — História 2: falha da abertura se recupera (P1)

### Testes

- [x] T012 [P] [US2] Teste de `abrirComRetentativas` (sucesso direto; esperas 5/10/20/40/60/60 s com relógio falso; nunca rejeita; último erro exposto; callback por tentativa; para ao ter sucesso) em `SRC/abertura-resiliente.test.ts`
- [x] T013 [P] [US2] Teste de integração: Actual falha 2 vezes e volta; a consulta seguinte funciona sem reiniciar; quem espera além do limite recebe o último erro (ou "carregando" se ainda não houve) em `SRC/remoto/servidor-remoto.smoke.test.ts`

### Implementação

- [x] T014 [US2] `SRC/abertura-resiliente.ts`
- [x] T015 [US2] `SRC/remoto/servico.ts` e `SRC/source-refresh.ts`: usar a abertura resiliente; `esperarAbertura` devolve o último erro quando houver; auditar cada tentativa (`orcamento_aberto` com `tentativa`)

**Checkpoint**: um Actual que cai e volta não exige reiniciar o serviço.

## Fase 5 — História 3: dados atualizados sozinhos, sem travar a resposta (P1)

**Teste independente**: `quickstart.md` §B.

### Testes

- [ ] T016 [P] [US3] Teste do verificador OIDC (válido; assinatura trocada; `aud`, `iss`, e-mail, `email_verified`, `exp`, `kid` desconhecido; cache das chaves; token nunca no log) com par de chaves gerado no teste, em `SRC/remoto/oidc-agendador.test.ts`
- [ ] T017 [P] [US3] Teste do sincronizador (trava, intervalo mínimo, desligada, sucesso, falha preservando o último sucesso, espera da abertura, sincronização do orçamento ao final, falha de gravação do estado) com relógio e fonte falsos, em `SRC/remoto/sincronizador.test.ts`
- [ ] T018 [P] [US3] Teste da rota (`401` sem/ruim token, `404` sem e-mail configurado, `405`, corpo só `{resultado, duracao_ms}`, `502` em erro) em `SRC/remoto/interno.test.ts`
- [ ] T019 [P] [US3] Teste: `sincronizarBancos()` chama `runBankSync` e depois `sync`, e propaga o erro, em `SRC/source.test.ts`

### Implementação

- [ ] T020 [P] [US3] `SRC/remoto/oidc-agendador.ts` (RS256 por `node:crypto` com JWK; cache respeitando `max-age`; sem dependência)
- [ ] T021 [US3] `SRC/source.ts` e `SRC/source-refresh.ts`: `sincronizarBancos()` (`runBankSync` + `sync`) no contrato `FonteComSync`
- [ ] T022 [US3] `SRC/remoto/sincronizador.ts`
- [ ] T023 [US3] `SRC/remoto/interno.ts` e fiação em `SRC/remoto/app.ts` / `SRC/remoto/servico.ts` / `bin/servidor-remoto.mjs`
- [ ] T024 [P] [US3] `infra/mcp-remoto-sync.tf`: conta de serviço `mcp-scheduler`, job (`0 7,12,18,22 * * *`, `America/Sao_Paulo`, `attempt_deadline` 300 s, sem retentativa), variável `mcp_sync_ativo`/`mcp_sync_cron`
- [ ] T025 [US3] `infra/mcp-remoto.tf`: `timeout` 300 s, envs novas, `cloudscheduler.googleapis.com`, papel `roles/cloudscheduler.admin` do `tf-deployer`
- [ ] T026 [US3] `.github/workflows/deploy-mcp.yml`: smoke test — `POST /interno/sincronizar` sem token → 401; `GET /pronto` → 200

**Checkpoint**: o job agendado sincroniza; consultas seguem imediatas durante a sincronização.

## Fase 6 — História 4: a resposta diz quão atuais são os dados (P2)

### Testes

- [ ] T027 [P] [US4] Teste dos campos de atualidade em `SRC/server.test.ts` (idade; desconhecido; última falhou; aviso > 12 h; consulta não espera o sincronizador; falha de leitura do estado → desconhecido)
- [ ] T028 [P] [US4] Teste: `INSTRUCTIONS` manda informar a idade e o aviso, em `SRC/protocol.test.ts`

### Implementação

- [ ] T029 [US4] `SRC/server.ts`: campos `sincronizado_bancos_*` e `aviso_atualidade` em `respond`; fonte opcional `sincronizacaoBancos()`
- [ ] T030 [US4] `SRC/protocol.ts`: linha nova em `INSTRUCTIONS`
- [ ] T031 [US4] `SRC/remoto/servico.ts`: alimentar a fonte com o estado (cache de 30 s), sem I/O na consulta além disso

## Fase 7 — História 5: custo e prova (P2) e Polimento

- [ ] T032 [P] [US5] Teste e2e `SRC/remoto/sincronizacao.e2e.test.ts` (agendador simulado → sincroniza → consulta mostra a idade; consulta durante a sincronização responde na hora; duas chamadas seguidas → 1 execução)
- [ ] T033 [P] `infra/README.md`: declarar Cloud Scheduler como terceiro novo (RF-021) e acrescentar runbook (desligar a sincronização, rodar uma manual, ver o histórico)
- [ ] T034 Atualizar `specs/010-acesso-remoto-mcp/spec.md` (nota apontando para a 012 nas pendências de partida a frio) e `specs/010-acesso-remoto-mcp/contracts/auditoria.md`
- [ ] T035 Portão: `yarn typecheck && yarn lint && yarn test` verdes
- [ ] T036 `[MANUAL]` Depois do merge e do `terraform apply` revisado pelo Pedro: rodar `quickstart.md` §A (depois da mudança), §B, §C (custo na fatura do mês seguinte, CS-007) e anotar os números no relatório

---

## Dependências

```
T001 ─┐
T002→T003 ─┼─▶ US1 (T006…T011) ─▶ US2 (T012…T015) ─▶ US3 (T016…T026) ─▶ US4 (T027…T031) ─▶ Polimento
T004→T005 ─┘
```

US1 e US2 mexem em `servico.ts`: sequenciais. T016 e T020, T017 e T022 e T018 e T023 são pares teste→código.
