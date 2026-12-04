# >>> CUSTOM: actual-financas — sincronização agendada com bancos (spec 012)
# Conta de serviço dedicada do Cloud Scheduler + job 4×/dia.
# Sem papéis no projeto: só existe para assinar o ID token OIDC.
# <<< CUSTOM

variable "mcp_sync_ativo" {
  description = "Cria o job do Cloud Scheduler que chama POST /interno/sincronizar (spec 012)"
  type        = bool
  default     = true
}

variable "mcp_sync_cron" {
  description = "Cron do job de sincronização (horário de Brasília). Padrão: 07, 12, 18 e 22 h."
  type        = string
  default     = "0 7,12,18,22 * * *"
}

resource "google_service_account" "mcp_scheduler" {
  count = var.mcp_servico_ativo ? 1 : 0

  project      = var.project_id
  account_id   = "mcp-scheduler"
  display_name = "Agendador da sincronização com bancos (MCP)"
  description  = "Só assina o ID token OIDC para POST /interno/sincronizar; sem papéis no projeto"
}

resource "google_cloud_scheduler_job" "mcp_sync" {
  count = var.mcp_servico_ativo && var.mcp_sync_ativo ? 1 : 0

  project          = var.project_id
  name             = "${local.mcp_nome}-sync"
  description      = "Sincroniza contas bancárias do Actual via MCP remoto (spec 012)"
  region           = var.region
  schedule         = var.mcp_sync_cron
  time_zone        = "America/Sao_Paulo"
  attempt_deadline = "300s"

  retry_config {
    retry_count = 0
  }

  http_target {
    http_method = "POST"
    uri         = "${local.mcp_url_publica}/interno/sincronizar"

    oidc_token {
      service_account_email = google_service_account.mcp_scheduler[0].email
      audience              = local.mcp_url_publica
    }
  }

  depends_on = [
    google_project_service.mcp,
    google_cloud_run_v2_service.mcp,
  ]
}
