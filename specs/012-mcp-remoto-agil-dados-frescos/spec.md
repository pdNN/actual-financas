# Especificação: MCP remoto ágil e com dados sempre atualizados

**Branch**: `012-mcp-remoto-agil-dados-frescos`
**Criada em**: 2026-12-04
**Status**: Rascunho — esclarecimentos respondidos em 2026-12-04; aguardando aprovação do Pedro para o plano
**Entrada**: Descrição do usuário (Pedro): "melhorar o coldstart da cloud run, deixar algo bem ágil, e schedular ou colocar toda vez que fizer uma chamada ao mcp ele fazer o sync com as contas, pra sempre ter a informação atualizada, porém sem bloquear".

> **Relação com a 010.** Esta spec **continua** a `010-acesso-remoto-mcp` (não a substitui): a 010 entregou o serviço remoto e deixou duas pendências conhecidas — a primeira consulta após ociosidade demora e a abertura do orçamento que falha não é refeita. Aqui elas viram requisitos, junto com o pedido novo de manter os dados das contas atualizados. A 010 já definiu o teto de custo (RF-024, R$ 20/mês) e a disponibilidade 24h (RF-023); ambos continuam valendo. Por ser mudança de comportamento (e não só de `infra/`), ganha spec própria em vez de emenda.

---

## Contexto — o que foi medido

Telemetria de produção de 2026-12-04 (revisão `financas-mcp-00007`), primeira abertura do orçamento depois de uma partida a frio:

| Etapa                                                                | Tempo      |
| -------------------------------------------------------------------- | ---------- |
| Subida do contêiner até aceitar conexão                              | ≈ 3 s      |
| Início da abertura do orçamento até pedir as mudanças ao servidor    | ≈ 0,2 s    |
| **Espera pelas 5.939 mudanças pendentes do orçamento**               | **≈ 31 s** |
| Aplicar as mudanças e deixar o orçamento pronto                      | ≈ 1 s      |
| **Total da abertura (`orcamento_aberto`)**                           | **33,3 s** |
| Mesma operação já com o orçamento aberto (sincronização incremental) | 0,08 s     |

Uma segunda instância, subida pelo mesmo deploy e **sem nenhuma requisição**, levou mais de 2 minutos na mesma etapa. Isso aponta a causa mais provável: **o Cloud Run só entrega CPU enquanto há requisição em andamento**; terminada a subida, o trabalho em segundo plano (a abertura do orçamento) fica praticamente parado até a próxima requisição. O tempo de rede e o trabalho real, medidos com o orçamento já aberto, são de décimos de segundo. Esta spec trata isso como **hipótese a confirmar por medição** antes e depois da mudança (CS-001), não como fato.

O mesmo mecanismo afeta o pedido novo: um sincronismo "em segundo plano depois de responder" **não recebe CPU** no modelo atual, a menos que a sincronização aconteça **dentro** de uma requisição.

---

## Cenários de Usuário e Testes _(obrigatório)_

### História 1 — Primeira pergunta do dia responde em segundos (Prioridade: P1)

Pedro ou Julia abrem o Claude no celular depois de horas sem usar o assistente e perguntam "quanto gastei esta semana?". Hoje a primeira pergunta pode levar ~33 s ou responder "carregando". Passa a responder em poucos segundos.

**Por que essa prioridade**: é a primeira impressão de toda sessão e o motivo declarado do pedido ("algo bem ágil"). Sem custo fixo novo, é a mudança de maior retorno.

**Teste independente**: deixar o serviço ocioso até não haver instância ativa; fazer uma consulta pelo conector; cronometrar da pergunta à resposta; repetir 5 vezes em dias diferentes.

**Cenários de aceitação**:

1. **Dado** que o serviço ficou ocioso e não há instância ativa, **Quando** o casal faz a primeira consulta, **Então** a resposta chega em **menos de 12 s** (hoje ≈ 33 s), sem a mensagem de "orçamento carregando".
2. **Dado** uma instância recém-criada por um deploy (sem nenhuma requisição), **Quando** o orçamento é aberto, **Então** a abertura termina no mesmo tempo de uma instância que recebeu requisição — não fica parada à espera da primeira.
3. **Dado** que a abertura do orçamento demora mais que o esperado, **Quando** chega a consulta, **Então** ela espera dentro do limite e, passado o limite, responde "carregando" de forma distinguível — como hoje (010, RF-022).
4. **Dado** o conector sendo autorizado numa instância fria, **Quando** o Claude faz a descoberta e o login, **Então** nada disso é atrasado pela abertura do orçamento além do limite que o Claude tolera.

---

### História 2 — Falha ao abrir o orçamento se recupera sozinha (Prioridade: P1)

Se a abertura falha (servidor do Actual reiniciando, rede, senha ainda não montada), o serviço tenta de novo sozinho, com espera crescente, em vez de ficar falhando até alguém reiniciá-lo.

**Por que essa prioridade**: hoje uma falha momentânea vira indisponibilidade até intervenção manual, o que quebra a promessa de 24h (010, RF-023).

**Teste independente**: simular o servidor do Actual indisponível na subida e voltando depois de alguns segundos; a próxima consulta deve funcionar sem reiniciar nada.

**Cenários de aceitação**:

1. **Dado** que a abertura falhou, **Quando** o servidor do Actual volta, **Então** a abertura é refeita automaticamente e a consulta seguinte funciona.
2. **Dado** falhas repetidas, **Quando** o serviço tenta de novo, **Então** o intervalo entre tentativas cresce até um teto e cada tentativa fica registrada (sem segredo nem dado financeiro).
3. **Dado** uma abertura que falhou por **configuração errada** (senha incorreta), **Quando** a causa é evidente, **Então** o serviço continua tentando, mas a mensagem ao usuário aponta a causa (010, RF-022), e a tentativa não sobrecarrega o servidor do Actual.

---

### História 3 — Os dados das contas são atualizados sozinhos, sem travar a resposta (Prioridade: P1)

Os lançamentos que chegam dos bancos (Pluggy, via o servidor do Actual que já existe) devem estar no assistente sem que ninguém precise abrir o app e tocar em "sincronizar". A atualização acontece **em segundo plano**, em ritmo regular; a pergunta do casal **nunca espera** por ela.

**Por que essa prioridade**: é o segundo pedido do Pedro e o que faz o assistente refletir a realidade ("sempre ter a informação atualizada").

**Teste independente**: com uma conta de teste que recebeu um lançamento novo no banco, esperar um ciclo de atualização; perguntar pelo lançamento sem abrir o app do Actual.

**Cenários de aceitação**:

1. **Dado** um lançamento novo no banco, **Quando** passa o ciclo de atualização, **Então** o lançamento aparece nas consultas, sem ação do casal.
2. **Dado** uma atualização com os bancos em andamento, **Quando** o casal faz uma consulta, **Então** a resposta sai imediatamente com o que já existe, sem esperar a atualização terminar.
3. **Dado** uma atualização em andamento, **Quando** outra é disparada (agendamento repetido, nova tentativa, duas pessoas), **Então** **nenhuma segunda atualização começa**: há no máximo uma por vez.
4. **Dado** uma atualização recém-concluída, **Quando** outra é pedida antes do intervalo mínimo, **Então** ela é dispensada sem falar com os bancos.
5. **Dado** que o provedor de contas bancárias está fora do ar ou uma conta falha, **Quando** a atualização roda, **Então** as outras contas são atualizadas, o erro é registrado de forma resumida e a próxima tentativa acontece no ciclo seguinte; o uso do assistente não é afetado.
6. **Dado** o casal usando o app do Actual ao mesmo tempo, **Quando** a atualização roda, **Então** nada do que eles fazem é perdido ou duplicado (010, RF-025).

---

### História 4 — A resposta diz quão atuais são os dados (Prioridade: P2)

Toda resposta do assistente informa **quando foi a última atualização com os bancos** e quando foi a última leitura do orçamento, para que quem pergunta (e o próprio Claude) saiba se confia no número ou se avisa "os dados têm 3 horas".

**Por que essa prioridade**: a atualização em segundo plano nunca é instantânea; transparência substitui a ilusão de tempo real. Depende da P1 da História 3, mas já entrega valor sozinha.

**Teste independente**: consultar logo depois de uma atualização e depois de várias horas sem ela; a resposta deve trazer instantes diferentes e, no segundo caso, indicar defasagem.

**Cenários de aceitação**:

1. **Dado** uma atualização concluída às 10:00, **Quando** o casal consulta às 10:20, **Então** a resposta traz o instante da última atualização com os bancos e a idade em minutos.
2. **Dado** que nenhuma atualização com os bancos ocorreu ainda nesta instância e não há registro anterior, **Quando** o casal consulta, **Então** a resposta diz que a última atualização é **desconhecida** — nunca inventa um horário.
3. **Dado** que a última atualização falhou, **Quando** o casal consulta, **Então** a resposta indica que a tentativa mais recente falhou e traz o instante da última que deu certo.
4. **Dado** dados mais velhos que o limite de alerta (padrão: 12 h), **Quando** o casal consulta, **Então** a resposta sinaliza que podem estar desatualizados, para o Claude avisar.

---

### História 5 — O custo continua dentro do teto e dá para provar (Prioridade: P2)

Tudo acima custa o que foi acordado: no máximo **R$ 20/mês** a mais (010, RF-024). O custo é estimado antes e conferido na fatura depois.

**Por que essa prioridade**: é a restrição que descartou "manter uma instância sempre ligada" e que decide qual solução é aceitável.

**Teste independente**: comparar a fatura do mês seguinte à entrada em produção com o teto; conferir o relatório de custo de cada decisão.

**Cenários de aceitação**:

1. **Dado** a solução implantada, **Quando** o mês fecha, **Então** o custo adicional da 012 é **≤ R$ 20** e o total do serviço remoto continua dentro do da 010.
2. **Dado** que alguma opção exceda o teto, **Quando** o plano a avalia, **Então** ela fica **fora do padrão** e só entra com decisão explícita do Pedro.

---

### Casos de Borda

- **Primeira atualização depois de muito tempo parado** (dias): pode trazer muitos lançamentos de uma vez; precisa terminar sem estourar o tempo da requisição nem a memória do serviço.
- **Duas pessoas consultando durante a atualização**: ambas recebem resposta imediata; só uma atualização roda.
- **Deploy no meio de uma atualização**: a atualização interrompida não deixa o orçamento num estado inconsistente; a próxima a retoma.
- **Instância reciclada pela plataforma** (fora do nosso controle): a próxima consulta cai no caminho da História 1; o horário da última atualização com os bancos não é perdido (História 4).
- **Escrita do assistente concorrendo com a atualização** (categorizar, lançar): as duas convivem sem perder nenhuma (010, RF-029).
- **Muitas atualizações seguidas no mesmo dia**: o intervalo mínimo protege cota e limite do provedor de contas bancárias.
- **Pedido de atualização vindo de quem não deveria**: é recusado sem executar nada e sem revelar por quê (010, RF-019).
- **Consentimento do Open Finance vencido**: a atualização falha com mensagem clara para o casal renovar no banco; não há tentativas em laço.

---

## Requisitos _(obrigatório)_

### Requisitos Funcionais

**Partida a frio e abertura do orçamento**

- **RF-001**: Sistema DEVE manter o trabalho de abertura do orçamento com CPU disponível desde a subida da instância, **inclusive quando nenhuma requisição está em andamento** (instância criada por deploy ou escala).
- **RF-002**: A primeira consulta após ociosidade DEVE responder em menos de **12 s** em condições normais (CS-001), sem custo fixo mensal de instância ociosa.
- **RF-003**: Descoberta, registro e login do conector NÃO DEVEM depender da abertura do orçamento além de um limite curto, para respeitar o tempo que o Claude tolera (010, R-12).
- **RF-004**: Sistema DEVE **refazer sozinho** a abertura do orçamento que falhou, com espera crescente entre tentativas e um teto, e registrar cada tentativa com os campos fechados da auditoria (010, `contracts/auditoria.md`).
- **RF-005**: Sistema DEVE registrar o tempo de **cada fase** da abertura (subida, preparo do cliente, recebimento das mudanças, aplicação), para que a próxima medição não dependa de suposição.
- **RF-006**: Enquanto o orçamento não estiver pronto, a resposta ao usuário DEVE continuar distinguindo "carregando" de "indisponível" (010, RF-022).

**Atualização com os bancos**

- **RF-007**: Sistema DEVE atualizar, **em ritmo regular e por conta própria**, os lançamentos que vêm dos bancos pelo mecanismo de sincronização que o servidor do Actual de produção já possui.
- **RF-008**: Nenhuma resposta de ferramenta DEVE esperar a atualização com os bancos terminar.
- **RF-009**: Sistema DEVE garantir **no máximo uma** atualização com os bancos por vez (trava) e DEVE respeitar um **intervalo mínimo** entre atualizações (padrão: 2 h, configurável sem mexer em código).
- **RF-010**: A atualização DEVE ter CPU disponível durante toda a sua execução (RF-001 vale também aqui); ela não pode ficar parada à espera da próxima consulta.
- **RF-011**: Sistema DEVE aceitar o pedido de atualização **apenas** de quem for autorizado a fazê-lo, de forma independente do login do casal, e recusar o restante sem executar nada.
- **RF-012**: A falha de uma conta, do provedor ou do consentimento NÃO DEVE impedir a atualização das demais nem o uso do assistente; DEVE ser registrada com resumo sanitizado.
- **RF-013**: A atualização NÃO DEVE gravar nem registrar credencial: o serviço usa o acesso que já tem ao servidor do Actual, e nenhum segredo bancário ou do provedor passa por argumento, arquivo ou log (010, RF-021; constituição, princípio VIII).
- **RF-014**: Sistema DEVE concluir a atualização com a **sincronização do orçamento**, para que o que foi importado chegue ao app do casal.

**Informação de atualidade**

- **RF-015**: Toda resposta de consulta DEVE trazer, além do `atualizado_em` que já existe, o instante e o resultado (ok, falhou, desconhecido) da **última atualização com os bancos**, e a idade em minutos.
- **RF-016**: Sistema DEVE sinalizar na resposta quando o dado estiver mais velho que um limite configurável (padrão 12 h) ou quando a última tentativa falhou.
- **RF-017**: O instante da última atualização DEVE sobreviver à reciclagem da instância; se não houver registro, a resposta DEVE dizer "desconhecido" (nunca inventar).

**Custo, operação e conformidade**

- **RF-018**: O custo mensal adicional desta spec DEVE ficar dentro de **R$ 20** (010, RF-024) e o plano DEVE apresentar a estimativa de cada opção avaliada, **incluindo as rejeitadas**.
- **RF-019**: Sistema NÃO DEVE degradar o Actual em produção: no máximo uma atualização por vez, com o intervalo mínimo; medir o efeito na VM (010, RF-025).
- **RF-020**: Cada atualização DEVE gerar um evento de auditoria com origem (agendada ou sob demanda), resultado e duração — **sem** valores, descrições, contas, e-mails ou tokens (princípio VIII).
- **RF-021**: Todo terceiro novo que passe a intermediar dados DEVE estar declarado em `infra/README.md` (010, RF-026). O provedor de contas bancárias (Pluggy) já está; o agendador da plataforma é novo e DEVE entrar.
- **RF-022**: Sistema DEVE permitir **desligar** a atualização automática sem novo deploy do código (um interruptor de configuração), para o caso de abuso do provedor ou de consentimento vencido.

### Entidades-Chave

- **Estado da atualização com os bancos**: instante da última tentativa, resultado, instante da última que deu certo, origem. Sobrevive à reciclagem da instância; não contém dado financeiro.
- **Fase da abertura**: nome (subida, preparo, recebimento de mudanças, aplicação) e duração, só para telemetria.
- **Pedido de atualização**: chamada automática do agendador, ou futura chamada sob demanda; carrega apenas a origem.

---

## Critérios de Sucesso _(obrigatório)_

- **CS-001**: A primeira consulta após ociosidade responde em **menos de 12 s**, no 90º percentil de 5 medições (hoje ≈ 33 s). Medição registrada no relatório da implantação, antes e depois.
- **CS-002**: Uma instância criada por deploy abre o orçamento em tempo comparável ao de uma que recebeu requisição (diferença < 2×), e não mais de 2 minutos como foi medido.
- **CS-003**: Depois de uma falha na abertura, o serviço volta a responder **sem intervenção humana** em até 5 minutos, assim que a causa some.
- **CS-004**: Um lançamento novo no banco aparece nas consultas na **próxima das 4 atualizações diárias** (no máximo ≈ 6 h de espera durante o dia), sem o casal abrir o app do Actual.
- **CS-005**: **Zero** consultas atrasadas pela atualização com os bancos: a duração da consulta é a mesma com e sem atualização em andamento (± 1 s).
- **CS-006**: Em 100% das respostas de consulta aparece o instante da última atualização com os bancos ou o aviso de "desconhecido".
- **CS-007**: Custo adicional medido na fatura ≤ **R$ 20/mês** e total do serviço remoto ≤ o teto da 010.
- **CS-008**: Nenhum segredo, valor ou descrição de transação em log ou repositório (revisão e teste automatizado de auditoria).

---

## Fora de Escopo

- Manter **uma instância sempre ligada** para eliminar a partida a frio: foi avaliada na 010 (R-1) e custa, só de instância ociosa, da ordem de **R$ 50/mês** — acima do teto. Só voltaria com decisão explícita do Pedro.
- Guardar uma **cópia do orçamento** fora da instância (por exemplo, no armazenamento de objetos) para acelerar a abertura: duplicaria dados financeiros em claro fora do Actual (privacidade, princípio VIII). Não entra; reavaliar só se a medição mostrar que o recebimento de mudanças é lento mesmo com CPU.
- **Ferramenta para o Claude pedir atualização agora** ("atualiza as contas"): possível evolução (a atualização sob demanda existiria, mas bloqueando só quando o casal pedir). Não está nesta entrega.
- Mudar o provedor de contas bancárias, o conteúdo importado ou as regras de categorização.
- Qualquer mudança no app do Actual, na VM ou no servidor de sincronização.
- Atualizar a **cada consulta** ao assistente (ver Premissas: avaliada e preterida).

---

## Premissas

- **Atualização por agendamento, não por consulta.** Disparar uma atualização a cada consulta, em segundo plano, exigiria CPU depois da resposta — o que o modelo de cobrança atual não dá (Contexto) — e deixaria a **primeira** pergunta do dia sempre com dados velhos, justamente quando mais importa. O agendamento resolve os dois e custa zero. O plano compara as três opções com números (RF-018).
- **Quatro atualizações por dia (decisão do Pedro), em horários fixos de Brasília** — padrão 07:00, 12:00, 18:00 e 22:00, configuráveis. Menos chamadas ao provedor de contas bancárias; dados com até ≈ 6 h de idade durante o dia (CS-004); a resposta sempre informa a idade (História 4). O intervalo mínimo de 2 h só protege contra disparo duplicado, reexecução ou chamada fora de hora.
- **Sem batimento para manter a instância ativa (decisão do Pedro).** O serviço escala a zero entre as atualizações; a partida a frio é tratada pela História 1, não evitada.
- **O mecanismo de sincronização de bancos do Actual é o mesmo que o app usa**, acionado pelo cliente do serviço remoto com o acesso que ele já tem ao servidor do Actual.
- **O limite de 12 s** vem de: subida ≈ 3 s + abertura com CPU ≈ poucos segundos (sem a espera medida). Se a medição pós-mudança mostrar que não é atingível, a spec é reavaliada com os números, não ajustada em silêncio.
- **Custo da 010 é estimado em R$ 0–5/mês**; esta spec deve acrescentar centavos. O número final entra no plano (RF-018).
- **O deploy do serviço continua por workflow e a infraestrutura por Terraform** com plano revisado pelo Pedro; esta spec não aplica nada por conta própria.

---

## Clarificações

### Sessão 2026-12-04

- P: O Pedro autoriza uma identidade própria do agendador (conta de serviço restrita, que só aciona a atualização e não lê dados)? → R: **Sim.** O serviço aceita o pedido dessa identidade, e só dela, num endereço interno que só executa a atualização (RF-011).
- P: Qual ritmo de atualização com os bancos? → R: **Quatro vezes ao dia** (RF-009; Premissas).
- P: Usar o agendamento também como batimento para manter a instância ativa? → R: **Não**; deixar escalar a zero. A partida a frio é resolvida pela História 1.

---

## Impacto na Constituição

- **Princípio I — Spec antes de código**: este documento.
- **Princípio II — Compatibilidade com upstream**: tudo em `packages/custom/` e arquivos novos de `infra/`; nenhum arquivo do upstream.
- **Princípio III — Determinístico antes de IA**: a atualização com os bancos é determinística e não envolve IA.
- **Princípio V — Orçamento da VM**: no máximo uma atualização por vez, com intervalo mínimo; o efeito na VM é medido (RF-019). Nada novo roda na VM.
- **Princípio VII — Teste para lógica custom**: trava, intervalo mínimo, tentativas, estado da atualização e idade dos dados têm teste escrito antes.
- **Princípio VIII — Privacidade**: auditoria de campos fechados (RF-020); nenhuma credencial em argumento, arquivo ou log (RF-013); terceiro novo (agendador da plataforma) declarado em `infra/README.md` (RF-021); o provedor de contas bancárias segue como agregador regulado, sem mudar escopo nem consentimento.
