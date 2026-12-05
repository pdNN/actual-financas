# Modelo de dados: 013 slim

Sem tabelas novas, sem migração SQL. Estado só em memória durante a operação.

## Entidades de execução

### Item de categorização

| Campo         | Tipo   | Notas                     |
| ------------- | ------ | ------------------------- |
| `id`          | string | Id da transação no Actual |
| `categoriaId` | string | Id da categoria destino   |

### Snapshot para rollback

| Campo      | Tipo           | Notas                            |
| ---------- | -------------- | -------------------------------- |
| `id`       | string         | Transação já alterada neste lote |
| `category` | string \| null | Categoria **antes** do lote      |

Vive só durante `escritor.categorizar`. Descartado ao sucesso ou após rollback.

## Constantes

| Nome                | Valor  | Uso                                   |
| ------------------- | ------ | ------------------------------------- |
| Tamanho do pedaço   | 100    | Itens por onda de `updateTransaction` |
| Teto da ferramenta  | 500    | Já em `categorizar_transacoes` (Zod)  |
| Tentativas de retry | 3      | Criações / taxa limitada              |
| Backoff base        | 200 ms | × 2^(tentativa−1)                     |

## Máscara — chaves preservadas

Valores destas chaves **não** passam por `maskPii` em `maskDeep`:

`id`, `account_id`, `category_id`, `accountId`, `categoryId`, `transacao_id`
