# Handoff: MCP Actual Finanças — livro de categorização + correções

**Para:** quem for implementar no repositório do MCP (Cursor)
**Contexto:** em 04/12/2026, usei o MCP para categorizar 1.244 transações do orçamento do casal (dez/2025 a dez/2026), criar a estrutura de categorias, mover lançamentos para uma conta de empréstimo e marcar compras antigas com tag. Funcionou, mas precisou de cerca de 120 chamadas de ferramenta, lotes montados à mão e vários contornos. Este documento lista o que quebrou e propõe uma ferramenta única de "livro de categorização".

**Speckit:** `specs/013-livro-categorizacao-mcp/` (branch `013-livro-categorizacao-mcp`).

> **Escopo slim (Pedro, 2026-12-05):** a spec 013 desta entrega cobre só **categorização em lote** + bloqueadores **1.3** (máscara de ID) e **1.4** (503 em lote). Livro versionado, bugs 1.1/1.2/1.6/1.7, lacunas 2.x e CSV ficam follow-up. O texto abaixo é o handoff completo original (contexto); a fonte de verdade do que entra agora é `spec.md`.

---

## 1. Bugs encontrados (corrigir primeiro)

### 1.1 `fluxo_e_sobra` e `gasto_por_categoria` não reconhecem categorias de receita criadas depois do start

- **O que acontece:** as categorias `Salário Júlia`, `Renda PJ e freelance`, `Rendimentos`, `Outras receitas` e `Saldos iniciais` foram criadas no grupo `Income`, e a ferramenta `categorias` mostra todas com `isIncome: true`. Mesmo assim, `fluxo_e_sobra` de 01/09 a 30/11/2026 devolve receita de **R$ 73.295,39**, que é só o `Salário`. As outras entram em `gasto_por_categoria` como **despesa negativa**:
  - Renda PJ: −R$ 16.283,05
  - Salário Júlia: −R$ 15.144,08
  - Rendimentos: −R$ 4.242,48
- **Efeito:** a despesa sai **subestimada** (R$ 31.234,02 no relatório) e a "sobra" fica errada. O erro continuou depois de chamar `categorias` de novo, então o conjunto de categorias de receita deve ser carregado uma vez e guardado em cache.
- **Correção:** descobrir as categorias de receita a cada chamada (ou invalidar o cache em `criar_categoria`, `criar_grupo`, `renomear_*` e `apagar_*`). Incluir um teste: criar uma categoria de receita, lançar R$ 100 nela e conferir que `income` sobe R$ 100 e `expense` não muda.

### 1.2 Os relatórios não excluem "movimentações"

- O grupo `Movimentações (não é gasto)` tem as categorias `Transferência entre contas`, `Aplicações e resgates` e `Pagamento de fatura`. Hoje elas entram como despesa em `gasto_por_categoria` e `fluxo_e_sobra`.
- **Correção:** permitir marcar um grupo como "neutro" (por configuração ou convenção de nome) e excluí-lo de receita e despesa, como já é feito com as transferências nativas do Actual.

### 1.3 A máscara de privacidade corrompe IDs

- O filtro que troca números por `[CARTAO]`/`[NUM]`/`[CNPJ]` também roda **dentro dos UUIDs**. Exemplos: `9108d[CARTAO]ebb9c6a1d81` e `55320844-cc[NUM]e7-927b-5f0e6f546cee`.
- **Efeito:** 9 transações não podem ser editadas pelo MCP, porque o ID devolvido não existe.
- O mesmo filtro também apaga IDs numéricos de operação do Mercado Pago no campo `notes` (por exemplo `1738023...` vira `[CARTAO]`).
- **Correção:** nunca mascarar os campos `id`, `account_id` e `category_id`. No texto livre, só mascarar quando a sequência for de fato um cartão (Luhn válido, 13–19 dígitos) ou uma conta com contexto ("Agência", "Conta"). Adicionar teste com UUIDs que contêm sequências de 12+ dígitos hex.

### 1.4 Lotes grandes caem com 503

- `categorizar_transacoes` com 420 itens devolveu `Service Unavailable` e não gravou nada. Com 200 itens funcionou.
- **Correção:** dividir em pedaços no servidor (por exemplo, 100 por vez) e manter a semântica tudo-ou-nada do lote com rollback. Ou documentar o limite real e rejeitar antes de enviar.

### 1.5 Limite de chamadas (429) em criações paralelas

- 18 `criar_categoria` em paralelo fizeram 5 voltarem `Too Many Requests`.
- **Correção:** retry com backoff no cliente HTTP do MCP. Melhor ainda, criar em lote (ver 2.3).

### 1.6 Erro genérico ao criar um grupo que já existe

- `criar_grupo("Moradia")` devolveu "O Actual recusou o grupo" porque já existia um grupo vazio com esse nome. A ferramenta `categorias` não lista grupos vazios, então não dava para ver isso.
- **Correção:** mensagem explícita ("grupo já existe") e um modo `garantir`, que é idempotente: devolve o existente em vez de falhar. Fazer `categorias` listar também os grupos vazios.

### 1.7 Dados de leitura desatualizados

- `contas` às vezes devolve um `atualizado_em` anterior a escritas que acabaram de ser sincronizadas.
- **Correção:** depois de qualquer escrita, forçar sync/refresh antes da próxima leitura, ou devolver `stale: true`.

---

## 2. Lacunas de ferramenta

1. **Marcar transferência.** Hoje o único caminho é `editar_transacao(estabelecimento = "<nome da conta>")`, que cria o lançamento espelho na outra conta. Funciona quando o outro lado não existe, mas não serve para pares já importados nas duas pontas (Itaú → Mercado Pago): ligar os dois duplica o valor. Proposta:
   - `vincular_transferencia(id_saida, id_entrada)`: liga dois lançamentos existentes como uma transferência nativa, sem criar nada.
   - `marcar_transferencia(id, conta_destino)`: cria o espelho, que é o caso de hoje.
2. **Nota com append e tags.** `editar_transacao` troca a nota inteira. Para adicionar `#antes-casal` foi preciso reenviar o texto original, e notas com conteúdo mascarado não puderam ser tocadas sem perder dados. Proposta: `campos.nota_append` e/ou `campos.tags_add` / `tags_remove`.
3. **Criação em lote.** `garantir_estrutura({grupos: [{nome, receita, categorias: [...]}]})`, idempotente, em uma chamada.
4. **Aplicar regras a transações existentes.** `criar_regra` só vale para transações futuras. Falta um `aplicar_regras(periodo, simular)`.
5. **Paginação.** `sem_categoria` devolveu 160 KB em uma linha e estourou o limite de resposta. `transacoes` tem teto de 200 e não tem cursor. Proposta: `cursor`, `limite` e `campos` (para pedir só `id, date, amount, notes, payee, account`).
6. **Detectar duplicados.** O pagamento de fatura de 01/10/2026 foi importado duas vezes no cartão ("PAGAMENTO DEBITO AUTOMATICO" e "Pagamento recebido", mesmo valor e mesma data). Proposta: `detectar_duplicadas(periodo, conta)` só leitura, com o par e uma sugestão.

**Prioridade na spec 013:** P2; o livro pode absorver parte (estrutura, tags, aplicar regras). Escopo da mesma entrega vs entrega seguinte = esclarecimento aberto.

---

## 3. Proposta principal: livro de categorização

Uma única ferramenta substitui as cerca de 120 chamadas: um **livro** versionado de regras que o servidor simula e aplica sozinho, em lotes, com relatório.

### 3.1 Ferramentas

| Ferramenta                                                        | Risco  | O que faz                                                                                                                                                                                                                                                    |
| ----------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `livro_ler()`                                                     | nenhum | Devolve o livro atual (regras, versão, data).                                                                                                                                                                                                                |
| `livro_editar(operacoes)`                                         | médio  | Adiciona, edita, remove ou reordena regras. Valida se a categoria ou a conta existe. Sobe a versão.                                                                                                                                                          |
| `livro_simular(inicio, fim, contas?, somente_sem_categoria=true)` | nenhum | Roda o livro sem gravar. Devolve: total por categoria (qtde e R$), transferências que seriam criadas, tags que seriam aplicadas, **conflitos** (quando mais de uma regra casa), **não casadas** agrupadas por descrição normalizada, e um `token_simulacao`. |
| `livro_aplicar(token_simulacao)`                                  | alto   | Grava exatamente o que foi simulado. Recusa se os dados mudaram desde a simulação. Lotes internos de 100, retry e backoff. Relatório final e `id_execucao` para desfazer.                                                                                    |
| `livro_desfazer(id_execucao)`                                     | alto   | Restaura categoria, nota e estabelecimento anteriores, que ficam salvos na execução.                                                                                                                                                                         |
| `livro_sincronizar_regras()`                                      | médio  | Converte as regras simples do livro em regras nativas do Actual, para a importação futura já cair categorizada.                                                                                                                                              |

### 3.2 Formato do livro (JSON, guardado no servidor por orçamento)

Regras com:

- `quando` — condições (estabelecimento, descrição/padrão, conta, parcela `NN/MM`, etc.)
- `entao` — ações (categoria, tags, transferência, campos derivados)
- `prioridade` — ordem de avaliação
- `continuar` — se true, permite aplicar tags mesmo depois de categorizar (ou encadear ações não excludentes)

Versão monotônica a cada `livro_editar`. Detalhe de schema = `/speckit.plan`.

### 3.3 Lógica de parcelas (já validada à mão)

- Padrão no fim da descrição do cartão: `NN/MM`.
- `data_compra = mês da cobrança − (NN − 1) meses`
- `total_compra ≈ valor_parcela × MM`

### 3.4 Enriquecimento com o extrato do Mercado Livre (opcional, fase 2)

`importar_compras_mercado_livre(csv)` — fora do MVP se Speckit marcar como fase 2 (esclarecimento aberto no 013).

### 3.5 Regras sensíveis ficam fora do repositório

Regras que citam pessoas **não** entram em fixtures versionadas. Ficam só no servidor do orçamento.

---

## 4. Seed de categorias (fixtures de teste — sem dados pessoais)

Usar nomes sintéticos no repositório. No orçamento real os nomes podem diferir.

| Grupo                       | Categorias (exemplos)                                                               | Papel   |
| --------------------------- | ----------------------------------------------------------------------------------- | ------- |
| Income                      | Salário A, Salário B, Renda variável, Rendimentos, Outras receitas, Saldos iniciais | receita |
| Moradia                     | Aluguel, Condomínio, Luz                                                            | despesa |
| Alimentação                 | Mercado, Restaurante                                                                | despesa |
| Movimentações (não é gasto) | Transferência entre contas, Aplicações e resgates, Pagamento de fatura              | neutro  |

---

## 5. Regras de estabelecimento (seed)

Regras de teste com estabelecimentos fictícios (`Padaria Centro`, `Mercado Sul`, etc.). Regras do orçamento real que citam pessoas **não** vão para o git.

---

## 6. Critérios de aceite

1. Recriar categorização equivalente à de 04/12 (em fixture) com **≤ 5** chamadas.
2. `livro_aplicar` ~1300 txs sem 503/429 + relatório.
3. `livro_desfazer` restaura estado (categoria, nota, estabelecimento).
4. `fluxo_e_sobra` conta receitas novas e exclui grupo neutro.
5. Nenhum id / account_id / category_id mascarado.
6. Simulação lista conflitos e não casados agrupados.

---

## 7. Pendências / esclarecimentos na spec 013

1. Lacunas 2.1–2.6 na **mesma entrega** que o livro ou numa entrega seguinte?
2. Grupo neutro: convenção de nome, flag explícita, ou ambos?
3. Fase 2 CSV Mercado Livre: P3 desta feature ou fora do 013?

Próximo Speckit: `/speckit.clarify` (se responder os três) ou `/speckit.plan` se Pedro fechar escopo nas premissas.
