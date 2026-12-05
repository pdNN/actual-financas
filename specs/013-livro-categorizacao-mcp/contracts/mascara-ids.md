# Contrato: máscara e identificadores

## Regras

1. Em qualquer objeto mascarado com `maskDeep`, os valores das chaves  
   `id` | `account_id` | `category_id` | `accountId` | `categoryId` | `transacao_id`  
   (comparação sem diferenciar maiúsculas) **saem iguais à entrada**.
2. String no formato UUID hex `8-4-4-4-12` **não** é alterada por `maskPii`.
3. Texto livre continua a mascarar:
   - CNPJ válido → `[CNPJ]`
   - cartão 13–19 dígitos com Luhn → `[CARTAO]`
   - `ag` / `agência` / `conta` / `cc` **com separador** antes dos dígitos → `[NUM]`
4. `cc` colado a hex de UUID (ex.: `-cce7-`) **não** mascara.

## Testes de regressão obrigatórios

- UUID com run de 12+ dígitos hex (0-9) no meio.
- Objeto `{ id: '<uuid corrompível>', notes: 'cartão 4539…' }` → id intacto, notes mascarada.
- Nota com id de operação longo que **não** passa Luhn → intacta.
