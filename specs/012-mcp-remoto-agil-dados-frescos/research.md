# Pesquisa: MCP remoto ágil e com dados sempre atualizados

Fatos medidos em 2026-12-04 (telemetria de produção, revisão `financas-mcp-00007`) e leitura do código. Onde a conclusão é hipótese, está marcado.

## Fatos

| #   | Fato                                                                                                                                                                                                                                                                                                                                                                            | Fonte                                                    |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| F-1 | Partida a frio da instância que atendeu o casal: nova instância às 12:17:16,0 → "ouvindo" às 12:17:19,25 (**3,2 s**); "Syncing since 2026-11-10…" às 12:17:20,07 → "Got messages from server 5939" às 12:17:51,43 (**31,4 s**); `orcamento_aberto` = 33.276 ms                                                                                                                  | Cloud Logging (`stdout`, `stderr`, `system`)             |
| F-2 | O orçamento local nasce do _snapshot_ de 2026-11-10 e reaplica **5.939 mudanças** desde então. Aplicar leva ≈ 1 s (51,4 → 52,5 s)                                                                                                                                                                                                                                               | idem                                                     |
| F-3 | Com o orçamento aberto, `actual.sync()` leva **79 ms** (`orcamento_sync`) e uma consulta 16–220 ms                                                                                                                                                                                                                                                                              | `orcamento_sync`, `consulta`                             |
| F-4 | Um deploy criou **duas** instâncias: a que atendeu requisição e uma (motivo `DEPLOYMENT_ROLLOUT`) **sem requisição**. A segunda levou **> 2 min** nas mesmas etapas (linhas de log com 10–96 s entre passos que, na primeira, levaram 0,1 s)                                                                                                                                    | idem (`labels.instanceId`)                               |
| F-5 | O serviço usa `cpu_idle = true` (anotação `cpu-throttling: true`): **CPU só durante requisição, inicialização e encerramento**; `startup_cpu_boost` já está ligado; mínimo 0, máximo 1 instância; sonda de inicialização padrão = TCP (passou na 1ª tentativa)                                                                                                                  | `gcloud run services describe`                           |
| F-6 | A imagem tem 660 MB; a subida do contêiner (F-1) é ≈ 3 s                                                                                                                                                                                                                                                                                                                        | 010 (S-6), F-1                                           |
| F-7 | O `sync()` já existente do serviço é o do **orçamento** (`actual.sync()`, CRDT com o servidor do Actual). A sincronização com **bancos** é outra: `actual.runBankSync()` (API `api/bank-sync`) → `accounts-bank-sync` do `loot-core` → servidor do Actual → Pluggy. A credencial do Pluggy fica **no servidor do Actual**; o serviço remoto só usa o token de sessão que já tem | `packages/api/methods.ts`, `loot-core/src/server/api.ts` |
| F-8 | `api/bank-sync` tenta todas as contas e, havendo falha, lança o erro da **primeira** depois de processar as outras                                                                                                                                                                                                                                                              | `loot-core/src/server/api.ts:286-323`                    |

## Hipóteses sobre a causa dos 31 s (a confirmar por medição — RF-005, CS-001/002)

- **H2 — CPU estrangulada** (mais provável): a instância B fechou o único pedido que a acordou (`recusado`, 401, instantâneo) e ficou sem requisição por ≈ 32 s enquanto o casal fazia o login Google; a abertura é trabalho em segundo plano e o Cloud Run não dá CPU fora de requisição. Apoios: F-4 (instância sem requisição ficou > 2 min), F-3 (o mesmo trabalho com CPU leva décimos de segundo) e o fim da espera (51,4 s) coincidir com a próxima requisição (52,8 s).
- **H1 — servidor do Actual lento** para devolver as 5.939 mudanças (e2-micro). Contra: os 10 s seguintes à subida têm CPU de _boost_ e a resposta ainda não tinha chegado aos 29 s; **não elimina H1**. A VM responde `/info` em ≈ 0,5 s (rede incluída), mas isso não mede o endpoint de sincronização.
- O plano **funciona sob as duas**: sob H2 as sondas/retentativas resolvem; sob H1, as `fases_ms` mostrarão "recebimento de mudanças" alto **com CPU**, e a próxima ação é do lado do servidor do Actual (ex.: renovar o _snapshot_ do orçamento para zerar o reaplicar de mudanças) — registrada como pendência condicional, não implementada às cegas.

---

## R-1 — Como dar CPU à abertura do orçamento sem custo fixo

- **Decisão**: **sonda de inicialização HTTP** em `/pronto`. O handler espera a abertura **assentar** (sucesso ou erro) por no máximo **15 s** e responde `200` sempre. O Cloud Run mantém CPU (com _boost_) até a sonda passar, e o _boost_ segue por mais ≈ 10 s depois. Vale também para a instância criada por deploy, que não recebe requisição (F-4).
- **Justificativa**: custo zero; só Terraform (`startup_probe`) + uma rota; efeito previsível; funciona para qualquer instância nova. O teto de 15 s impede que um Actual fora do ar bloqueie a subida (o deploy não falha, e a instância sobe "não pronta" só do ponto de vista do orçamento — as consultas respondem "carregando", como hoje).
- **Custo da escolha**: o primeiro pedido que acorda a instância espera o término da sonda (subida ≈ 3 s + abertura). Se a abertura levar ≤ 8 s o Claude (limite 10 s na descoberta, 010 F-3) não percebe. Se passar disso, o teto de 15 s limita o dano; o RF-003 fica atendido por **medição** (quickstart) e, se falhar, o teto cai.
- **Alternativas**:
  | Alternativa                                                     | Por que não                                                                                                                                                                                                                                                                                                               |
  | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | `min-instances = 1` (CPU só em requisição)                      | ≈ US$ 9,7/mês ≈ **R$ 53** (idle vCPU 2,592 M s × US$ 0,0000025 + 0,5 GiB × idem). Estoura o teto (R$ 20). **Não resolve** F-4 (a instância ociosa continua sem CPU)                                                                                                                                                       |
  | CPU sempre alocada (`cpu_idle = false`), `min = 0`              | Cobra a vida inteira da instância (≈ 15 min após o último uso): R$ 0,09 por uso isolado → R$ 3 a R$ 28/mês conforme o número de usos distantes ≥ 15 min (3 a 30/dia); acima da cota gratuita fica sem teto previsível. Resolveria também "segundo plano depois da resposta", mas o agendamento já cobre isso a custo zero |
  | Autochamada HTTP da instância a si mesma para "segurar" CPU     | Hack que depende do domínio público e de autenticação interna; a sonda faz o mesmo sem superfície nova                                                                                                                                                                                                                    |
  | Segurar **cada** requisição até a abertura terminar (sem sonda) | Não cobre instância sem requisição (F-4) e atrasa descoberta/login                                                                                                                                                                                                                                                        |
  | Cache do orçamento em disco / objeto no GCS                     | `/tmp` do Cloud Run é memória e some na partida a frio (não ajuda); copiar o orçamento em claro para um bucket duplica dado financeiro fora do Actual (princípio VIII). Fora de escopo                                                                                                                                    |
  | Imagem menor / carregar menos módulos                           | A subida é ≈ 3 s (10% do total); ganho esperado < 1 s. Não vale o risco                                                                                                                                                                                                                                                   |

## R-2 — Abertura que falha é refeita

- **Decisão**: módulo `abertura-resiliente`: laço de tentativas com espera **5, 10, 20, 40, 60 s (teto 60 s)**, nunca rejeita (a promessa só resolve no sucesso); guarda o último erro; antes de cada nova tentativa o cliente do Actual é **desligado** (`shutdown`) para não reaproveitar estado quebrado. Quem espera além do limite recebe o **último erro** (mensagem já mapeada pelo `describeError`), ou "carregando" se ainda não houve erro.
- **Justificativa**: recupera de queda do Actual, rede ou senha ainda não propagada sem reiniciar; o teto de 60 s limita carga no servidor do Actual (RF-019); sem dependência.
- **Alternativas**: confiar no Cloud Run reiniciar o contêiner (só reinicia se o processo cair; a falha deixa o processo vivo — foi o caso do ENOENT); `process.exit` na falha (derruba instância saudável e aumenta a partida a frio).

## R-3 — Como sincronizar com os bancos: (a) por consulta, (b) agendada, (c) as duas

|                    | (a) a cada consulta, em segundo plano                                                                                        | (b) agendada (**escolhida**)                                                                       | (c) as duas                                       |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| **CPU**            | **Falha no modelo atual:** depois da resposta a instância fica sem CPU (F-5); precisaria de `cpu_idle = false` (R$ 3–28/mês) | A sincronização roda **dentro** de uma requisição do agendador, que a mantém aberta: CPU garantida | Herda o problema de (a)                           |
| **Frescor**        | A 1ª pergunta do dia sempre pega dado velho (justo quando se abre o app); atualiza para a **próxima** pergunta               | Dado novo **antes** de o casal perguntar; idade máxima ≈ 6 h de dia (4×/dia, decisão do Pedro)     | Melhor frescor possível, mas custo e risco de (a) |
| **Custo**          | R$ 3–28/mês (CPU sempre) ou nada funciona                                                                                    | **R$ 0–2/mês**                                                                                     | R$ 3–30/mês                                       |
| **Complexidade**   | Trava + intervalo + fila de fundo; falhas invisíveis ao usuário; mais difícil de testar                                      | Um endpoint + um job + verificação do token; falha visível no Scheduler e na auditoria             | Soma das duas                                     |
| **Risco**          | Várias pessoas/aparelhos disparando; cota do provedor; trabalho "órfão" quando a instância dorme no meio                     | Nova identidade que pode acionar a sincronização (autorizada pelo Pedro; só aciona, não lê)        | Os dois                                           |
| **Acompanhamento** | Só nos logs                                                                                                                  | Painel do Scheduler + auditoria `sync_bancos`                                                      | —                                                 |

- **Recomendação**: **(b) agendada**. Para "atualizar agora" depois, o caminho é uma ferramenta explícita que **bloqueia só quando o casal pede** (fora desta entrega, ver spec "Fora de Escopo").
- **Decisão do Pedro (2026-12-04)**: 4×/dia, sem batimento; identidade do agendador autorizada.

## R-4 — Autenticação do agendador

- **Decisão**: o Scheduler envia `Authorization: Bearer <ID token OIDC>` de uma conta de serviço **dedicada** (`mcp-scheduler`), com `aud` = URL pública do serviço. O serviço verifica **assinatura RS256** contra as chaves públicas do Google (`https://www.googleapis.com/oauth2/v3/certs`, com cache respeitando `max-age`), `iss`, `aud`, `exp`, `email_verified` e `email == SINCRONIZADOR_EMAIL`. Só `POST /interno/sincronizar` aceita isso; `/mcp` continua só com o OAuth do casal.
- **Justificativa**: o Cloud Run está público por desenho (010), então IAM de invocador não protege a rota; a verificação tem de ser nossa. `node:crypto` verifica RS256 a partir de JWK, sem biblioteca nova. Conta de serviço dedicada: sem papel algum no projeto — só existe para assinar o token (princípio do menor privilégio; RF-011).
- **Alternativas**: segredo compartilhado em cabeçalho (segredo a mais para guardar e rotacionar; vaza em log de qualquer intermediário); trocar o serviço para exigir IAM e usar um segundo serviço público só para OAuth (dobra a infraestrutura); confiar em `X-CloudScheduler` (cabeçalho forjável).

## R-5 — Custo (premissa: US$ 1 = R$ 5,50; preços Cloud Run, nível 1, cobrança por requisição: US$ 0,000024/vCPU-s, US$ 0,0000025/GiB-s; cota gratuita mensal ≈ 180.000 vCPU-s e 360.000 GiB-s; ocioso de instância mínima US$ 0,0000025/s)

| Item                                                                    | Conta                                                                           | US$/mês     | R$/mês                                               |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ----------- | ---------------------------------------------------- |
| Cloud Scheduler, 1 job                                                  | 3 jobs grátis por conta de faturamento                                          | 0           | 0                                                    |
| Execuções agendadas: 4/dia × ≈ 60 s (subida + abertura + bancos) × 30 d | 7.200 vCPU-s + 3.600 GiB-s; dentro da cota gratuita (sem cota: US$ 0,17 + 0,01) | 0 (≈ 0,18)  | 0 (≈ 1)                                              |
| Sonda de inicialização (≤ 15 s por partida)                             | desprezível                                                                     | ≈ 0         | ≈ 0                                                  |
| Consultas do casal (já existiam)                                        | inalterado                                                                      | —           | —                                                    |
| **Total adicional esperado**                                            |                                                                                 | **≈ 0–0,2** | **R$ 0–2**                                           |
| _Rejeitado:_ `min-instances = 1` (ociosa)                               | 2,592 M s × (0,0000025 + 0,5 × 0,0000025)                                       | 9,72        | **53**                                               |
| _Rejeitado:_ CPU sempre alocada, `min = 0`                              | ≈ 900 s/uso × 0,000019 × usos/mês (90 a 900)                                    | 1,5 – 15    | 8 – 85 (cota gratuita de instância pode zerar parte) |
| _Rejeitado:_ `min-instances = 1` + CPU sempre                           | 2,592 M s × 0,000019                                                            | ≈ 49        | **≈ 270**                                            |

**Estimativas; confirmar na fatura do mês seguinte** (CS-007). O alerta de orçamento de faturamento ainda está desligado (`billing_account`/`alert_email` comentados em `infra/terraform.tfvars`) — recomendável ligar.

## R-6 — Onde guardar "quando foi a última sincronização"

- **Decisão**: campo opcional `sincronizacaoBancos` no `estado.json` já existente (GCS, versionado), gravado pelo mesmo gerenciador (escrita otimista com releitura em conflito). Em memória, o sincronizador também guarda o resultado para responder sem I/O.
- **Justificativa**: sobrevive à reciclagem (RF-017) sem recurso novo (sem Firestore, sem banco); o objeto tem poucos KB; a leitura já tem cache de 30 s; a 010 já provou o padrão.
- **Alternativas**: só memória (perde na partida a frio); `last_sync` do Actual por conta (não exposto pela API de leitura e mistura "baixou" com "importou"); novo bucket/objeto (mais um recurso para nada).

## R-7 — Prazo da requisição

- **Decisão**: `timeout` do serviço de 60 s → **300 s**; `attempt_deadline` do job = 300 s. A sincronização dos bancos de 15 contas pode passar de 60 s; as consultas normais continuam em segundos (o prazo é só um teto).
- **Alternativas**: sincronizar conta a conta em chamadas separadas (mais jobs/estado); resposta imediata + processamento posterior (volta ao problema de CPU, F-5).

## R-8 — O que o Terraform plan deve mostrar (para o Pedro conferir)

Novos: `google_service_account.mcp_scheduler`, `google_cloud_scheduler_job.mcp_sync`, `google_project_service` (`cloudscheduler.googleapis.com`), papel `roles/cloudscheduler.admin` do `tf-deployer`. Alterados: `google_cloud_run_v2_service.mcp` (timeout, `startup_probe`, três variáveis de ambiente). Nenhum recurso destruído. (Pendência da 010: o `scaling` aparecer indo a `null` no plano parece ruído do provedor — conferir no plano do CI; este PR não mexe nisso.)

## Spikes / verificações abertas

| #   | Pergunta                                                                                                                   | Quando                                | Se falhar                                                                                       |
| --- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- | ----------------------------------------------------------------------------------------------- |
| S-1 | A sonda `/pronto` de fato libera a abertura em segundos? (`orcamento_aberto.fases_ms` da primeira instância após o deploy) | Depois do deploy (quickstart)         | Se "recebimento de mudanças" continuar ≈ 30 s **com** CPU → H1: investigar o servidor do Actual |
| S-2 | `runBankSync()` no cliente em Node funciona com o orçamento criptografado e contas Pluggy e termina em quanto tempo?       | Primeira execução manual (quickstart) | Ajustar prazo/estratégia; falha vira `erro` no estado, sem afetar consultas                     |
| S-3 | O Cloud Run valida/ignora o `Authorization: Bearer <OIDC>` em serviço público e entrega o cabeçalho ao app?                | Primeira execução do job              | Se o cabeçalho for consumido, usar `X-Serverless-Authorization` (suportado pelo Cloud Run)      |
