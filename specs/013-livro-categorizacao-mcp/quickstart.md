# Quickstart: 013 slim — lote + máscara

## Automatizado (obrigatório)

Na raiz do repositório:

```bash
yarn workspace @actual-financas/custom test src/mask-pii.test.ts src/escrita/escritor.test.ts src/escrita/ferramentas.test.ts
# ou o filtro equivalente do pacote mcp-financeiro
yarn typecheck && yarn lint && yarn test
```

Esperado: testes novos de UUID/`id` preservado, pedaços+rollback e retry 429 verdes; portão completo verde.

## Manual (opcional, orçamento de teste)

1. Subir MCP local ou remoto de teste (não produção do casal).
2. Listar `sem_categoria` / `transacoes` e copiar ids — conferir que nenhum id contém `[CARTAO]`/`[NUM]`.
3. Chamar `categorizar_transacoes` com ~200 e depois ~400 itens sintéticos.
4. Conferir relatório e que uma falha forçada (categoria inventada) não deixa metade categorizada.

## Não fazer

- `terraform apply`
- Merge sem o Pedro
- Apontar para o orçamento real com regras pessoais em fixture
