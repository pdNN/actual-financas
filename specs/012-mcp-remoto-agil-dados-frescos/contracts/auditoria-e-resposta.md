# Contrato: auditoria e campos de atualidade da resposta

## Auditoria (acrescenta à lista fechada da 010, `specs/010-acesso-remoto-mcp/contracts/auditoria.md`)

| Campo / evento       | Quando                                 | Valores                                                                                                               |
| -------------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| evento `sync_bancos` | cada chamada ao `/interno/sincronizar` | `resultado`: `ok` · `erro` · `desligado` · `limitado` (trava ou intervalo mínimo)                                     |
| `origem`             | em `sync_bancos`                       | `agendada`                                                                                                            |
| `duracao_ms`         | em `sync_bancos` e `orcamento_aberto`  | inteiro                                                                                                               |
| `fases_ms`           | em `orcamento_aberto`                  | objeto fechado: `subida`, `preparo`, `recebimento`, `total` (inteiros em ms; `subida` = uptime do processo no início) |
| `tentativa`          | em `orcamento_aberto`                  | inteiro ≥ 1 (1 = primeira)                                                                                            |
| `erro`               | em falhas                              | como na 010: resumo sanitizado (máx. 240)                                                                             |

Nunca: token do agendador, e-mail da conta de serviço, nome de conta, valor, descrição. Teste de injeção da 010 estendido para os campos novos.

## Resposta de consulta (acrescenta a `atualizado_em`, já existente)

```json
{
  "...": "campos da ferramenta",
  "atualizado_em": "2026-12-04T15:02:11.000Z",
  "sincronizado_bancos_em": "2026-12-04T15:00:07.120Z",
  "sincronizado_bancos_idade_min": 134,
  "sincronizado_bancos_resultado": "ok",
  "aviso_atualidade": "Os dados dos bancos têm mais de 12 horas."
}
```

| Campo                           | Regra                                                                                                                               |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `sincronizado_bancos_em`        | `ultimoSucessoEm`; `null` se não há registro (então `sincronizado_bancos_resultado = "desconhecido"`)                               |
| `sincronizado_bancos_idade_min` | minutos desde `ultimoSucessoEm`; omitido se `null`                                                                                  |
| `sincronizado_bancos_resultado` | `ok` · `erro` (a **última tentativa** falhou, embora haja `…_em` anterior) · `desconhecido`                                         |
| `aviso_atualidade`              | presente só se idade > 12 h (`SYNC_BANCOS_ALERTA_HORAS`) **ou** a última tentativa falhou **ou** desconhecido; texto curto em pt-BR |

- A consulta lê o estado do cache de 30 s; **nunca** aguarda o sincronizador. Se a leitura do estado falhar, os campos viram "desconhecido" e a consulta segue.
- As instruções do servidor MCP (`INSTRUCTIONS`) ganham uma linha: informar a idade dos dados dos bancos e avisar quando `aviso_atualidade` existir.
