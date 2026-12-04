# Quickstart: medir e validar (012)

Tudo com `--account pedrolucho02@gmail.com --project actual-financas`. Nenhum comando abaixo imprime segredo.

## A. Partida a frio — antes e depois

**Antes (medido em 2026-12-04, revisão 00007):** abertura do orçamento 33,3 s (subida 3,2 s + recebimento de mudanças 31,4 s + aplicação ≈ 1 s); instância de deploy sem requisição > 2 min.

**Depois** (revisão com esta mudança, instância fria):

1. Forçar instância fria: deixar ≥ 20 min sem uso, ou fazer o deploy de uma revisão nova.
2. Cronometrar a partida **sem autenticação** (a sonda inclui a abertura):
   ```bash
   curl -s -o /dev/null -w 'pronta em %{time_total}s (HTTP %{http_code})\n' https://mcp.actual-financas.fglivraria.com/saude
   ```
3. Ler as fases da abertura:
   ```bash
   gcloud logging read 'resource.type="cloud_run_revision" AND resource.labels.service_name="financas-mcp" AND jsonPayload.evento="orcamento_aberto"' --freshness=1h --limit=5 --format='value(timestamp,jsonPayload.resultado,jsonPayload.duracao_ms,jsonPayload.fases_ms,jsonPayload.tentativa)'
   ```
4. Primeira consulta pelo Claude (celular): cronometrar da pergunta à resposta (meta CS-001: < 12 s). Repetir 5 vezes em dias diferentes e registrar.
5. Interpretar: se `recebimento` continuar ≈ 30 s **com** a sonda (CPU garantida), a causa é o servidor do Actual (H1): registrar e abrir spec própria.

## B. Sincronização agendada

1. `terraform plan` (CI): conferir só recursos novos + alteração do serviço (research R-8). Pedro aplica.
2. Disparar uma execução sem esperar o horário:
   ```bash
   gcloud scheduler jobs run financas-mcp-sync --location us-east1
   ```
3. Ver o resultado:
   ```bash
   gcloud logging read 'resource.type="cloud_run_revision" AND resource.labels.service_name="financas-mcp" AND jsonPayload.evento="sync_bancos"' --freshness=1h --limit=5 --format='value(timestamp,jsonPayload.resultado,jsonPayload.duracao_ms,jsonPayload.erro)'
   ```
4. Durante a execução, consultar pelo Claude: a resposta sai na hora e traz `sincronizado_bancos_em`.
5. Disparar de novo em seguida: deve voltar `dispensada` (intervalo mínimo). Disparar duas vezes ao mesmo tempo: uma `em_andamento`.
6. Efeito na VM durante a execução (RF-019): CPU e memória do contêiner do Actual (`docker stats` pela sessão IAP, ou gráfico da VM no console).

## C. Custo

- Cloud Scheduler: 1 job (grátis). Cloud Run: conferir na fatura do mês seguinte o item "Cloud Run" do projeto contra a estimativa (`research.md` R-5). Meta: adicional ≤ R$ 20/mês.
- Recomendado: ligar o alerta de orçamento (`billing_account`/`alert_email` em `infra/terraform.tfvars`).

## D. Reverter

- Desligar só a sincronização: `SYNC_BANCOS_ATIVA=false` no serviço (revisão nova) ou pausar o job: `gcloud scheduler jobs pause financas-mcp-sync --location us-east1`.
- Voltar a sonda ao padrão: remover o `startup_probe` do Terraform.
