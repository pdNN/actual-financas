# Modelo de Dados: MCP remoto ágil e dados atualizados

**Sem migração SQL.** O banco do Actual não é tocado por esta feature além do que o próprio `bank-sync` do Actual já faz.

## 1. `estado.json` — campo novo (opcional)

```jsonc
{
  "versao": 1,
  // ...campos da 010 inalterados...
  "sincronizacaoBancos": {
    "ultimaTentativaEm": "2026-12-04T15:00:07.120Z", // ISO-8601 UTC
    "resultado": "ok", // "ok" | "erro"
    "ultimoSucessoEm": "2026-12-04T15:00:07.120Z", // null se nunca deu certo
    "origem": "agendada", // "agendada" (hoje a única)
    "duracaoMs": 41230,
  },
}
```

- Ausente = "desconhecido" (RF-017). `versao` continua 1 (o campo é opcional; leitores antigos o ignoram).
- **Nunca** entram: nome de conta, valor, descrição, e-mail, mensagem de erro (o erro bruto vai só para a auditoria, já sanitizado).
- Escrita pelo caminho único do gerenciador de estado (releitura em conflito, até 5 tentativas). Falha ao gravar **não** derruba o resultado da sincronização: vai para a auditoria como `estado_conflito`.

## 2. Memória da instância (não persiste)

| Dado                   | Uso                                                                                       |
| ---------------------- | ----------------------------------------------------------------------------------------- |
| `emAndamento`          | promessa da sincronização corrente; a trava (RF-009)                                      |
| último resultado local | responde a consulta sem I/O quando já houve sincronização nesta instância                 |
| `ultimoErroAbertura`   | último erro da abertura do orçamento, entregue a quem espera além do limite (R-2)         |
| JWKS do Google         | chaves públicas para verificar o token do agendador, em cache até o `max-age` da resposta |

## 3. Telemetria (contrato em `contracts/auditoria-e-resposta.md`)

- `orcamento_aberto` ganha `fases_ms` e `tentativa`.
- Evento novo `sync_bancos`: `origem`, `resultado` (`ok`/`erro`/`desligado`/`limitado`), `duracao_ms`, `erro` (sanitizado, só em falha).
