# Contrato: `POST /interno/sincronizar`

Rota **interna** para o agendador. Não faz parte do MCP e não aparece na descoberta OAuth.

## Pedido

```
POST /interno/sincronizar
Authorization: Bearer <ID token OIDC emitido para a conta de serviço do agendador>
Content-Length: 0
```

Sem corpo. Qualquer parâmetro de consulta ou corpo é ignorado.

## Autenticação (todas obrigatórias; qualquer falha → `401`, sem executar nada)

| Verificação      | Valor esperado                                                           |
| ---------------- | ------------------------------------------------------------------------ |
| Formato          | JWT de três partes, `alg = RS256`, `kid` presente                        |
| Assinatura       | chave pública do Google com o mesmo `kid`                                |
| `iss`            | `https://accounts.google.com`                                            |
| `aud`            | URL pública do serviço (`URL_PUBLICA`)                                   |
| `exp`            | no futuro (tolerância de 60 s para relógio)                              |
| `email_verified` | `true`                                                                   |
| `email`          | exatamente `SINCRONIZADOR_EMAIL` (comparação sem diferenciar maiúsculas) |

Se `SINCRONIZADOR_EMAIL` não estiver definido, a rota responde `404` (desligada). O token **nunca** é registrado.

## Respostas

| Situação                                          | Status | Corpo                                               |
| ------------------------------------------------- | ------ | --------------------------------------------------- |
| Sincronizou                                       | 200    | `{"resultado":"ok","duracao_ms":41230}`             |
| Já há uma em andamento (trava)                    | 200    | `{"resultado":"em_andamento"}`                      |
| Última sincronização recente (intervalo mínimo)   | 200    | `{"resultado":"dispensada"}`                        |
| Interruptor `SYNC_BANCOS_ATIVA=false`             | 200    | `{"resultado":"desligada"}`                         |
| Falhou (banco, provedor, consentimento, abertura) | 502    | `{"resultado":"erro","duracao_ms":1234}`            |
| Sem token / token inválido                        | 401    | `{"error":"unauthorized"}` (sem `WWW-Authenticate`) |
| Método diferente de `POST`                        | 405    | —                                                   |

- **Nunca** no corpo: mensagem de erro, nome de conta, valor, quantidade de transações.
- `Cache-Control: no-store` (herdado do serviço).
- A requisição **fica aberta** até a sincronização terminar (é o que mantém a CPU); limite do serviço e do job: 300 s.

## Efeito

1. Aplica interruptor, trava e intervalo mínimo (ordem: interruptor → trava → intervalo).
2. Espera a abertura do orçamento (até 40 s; se não abrir, `erro`).
3. Executa a sincronização com os bancos do Actual e, em seguida, a sincronização do orçamento.
4. Grava `sincronizacaoBancos` no estado e registra `sync_bancos` na auditoria.

## Segurança

- A rota não lê nem devolve dado financeiro; o pior abuso possível de quem tivesse o token é pedir uma sincronização, contida pela trava e pelo intervalo mínimo.
- Não aceita o token de acesso do OAuth do casal e `/mcp` não aceita o token do agendador.
