# Contrato: `categorizar_transacoes` (lote)

Ferramenta MCP já registrada. Este contrato documenta o comportamento **slim 013**.

## Request

```json
{
  "itens": [{ "transacao_id": "<uuid>", "categoria": "<nome ou id>" }]
}
```

- `itens`: 1..500
- `transacao_id`: id devolvido por `transacoes` / `sem_categoria` (**sem máscara**)
- `categoria`: nome ou id resolvido pelo escritor

## Sucesso

- Todas as linhas do lote gravadas.
- Resposta com risco/efeito (padrão 010): `alteradas = N`.
- Implementação interna: pedaços de 100; transparente para o caller.

## Falha (tudo-ou-nada)

| Situação                                        | Comportamento                                                                             |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Categoria ou id inexistente **antes** de gravar | Erro de entrada; **nada** gravado                                                         |
| Actual recusa no meio de um pedaço              | Rollback das categorias já mudadas neste lote; erro claro; estado final = estado pré-lote |
| `itens.length` > 500                            | Rejeição Zod imediata                                                                     |

## Fora deste contrato

Paginação de listagens, livro, `garantir_estrutura`, desfazer por id de execução.
