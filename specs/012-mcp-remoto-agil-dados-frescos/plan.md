# Plano de Implementação: MCP remoto ágil e com dados sempre atualizados

**Branch**: `012-mcp-remoto-agil-dados-frescos`
**Data**: 2026-12-04
**Spec**: `specs/012-mcp-remoto-agil-dados-frescos/spec.md` (continua a `010-acesso-remoto-mcp`)

---

## Resumo

Quatro peças pequenas, todas em `packages/custom/` e em arquivos de `infra/`:

1. **Abertura do orçamento com CPU garantida e retentativas**: uma sonda de inicialização (`/pronto`) segura a instância "ainda subindo" até a abertura do orçamento terminar (ou até 15 s), porque nesse período o Cloud Run dá CPU; a abertura que falha é refeita sozinha com espera crescente; cada fase é cronometrada na telemetria.
2. **Sincronização com os bancos agendada** (4×/dia): o Cloud Scheduler chama `POST /interno/sincronizar` com um token OIDC de uma conta de serviço própria; a chamada **fica aberta** até a sincronização acabar (é assim que o Cloud Run mantém CPU), com trava, intervalo mínimo e interruptor.
3. **Estado e transparência**: o resultado da última sincronização é gravado no `estado.json` que já existe (sobrevive à reciclagem) e vai em toda resposta de consulta (`sincronizado_bancos_em`, idade, resultado, aviso de defasagem).
4. **Custo e operação**: Terraform novo para o job do Scheduler e a conta de serviço; prazo da requisição sobe de 60 s para 300 s; terceiro novo (Cloud Scheduler) declarado em `infra/README.md`.

Decisões e números em `research.md`. Nada é aplicado automaticamente: o `terraform apply` e o merge são do Pedro.

---

## Contexto Técnico

| Item                        | Valor                                                                                                                                                                                                                                                                                                                      |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Linguagem / versão**      | TypeScript, Node >= 22.18 (executa `.ts` direto, como na 010)                                                                                                                                                                                                                                                              |
| **Dependências principais** | Já existentes (`express`, `zod`, `@modelcontextprotocol/sdk`, cliente do Actual). **Novas: nenhuma** — a verificação do token OIDC usa `node:crypto` e `fetch`                                                                                                                                                             |
| **Armazenamento**           | Objeto `estado.json` do GCS (ganha um campo opcional); sem SQL, sem migração                                                                                                                                                                                                                                               |
| **Testes**                  | Vitest ao lado do fonte; primeiro os testes (vermelhos), depois a lógica                                                                                                                                                                                                                                                   |
| **Plataforma alvo**         | Cloud Run `financas-mcp` (us-east1) + Cloud Scheduler (us-east1)                                                                                                                                                                                                                                                           |
| **Tipo de projeto**         | Pacote custom do monorepo + Terraform novo                                                                                                                                                                                                                                                                                 |
| **Metas de performance**    | 1ª consulta após ociosidade < 12 s (hoje ≈ 33 s); consulta nunca espera a sincronização                                                                                                                                                                                                                                    |
| **Restrições**              | Custo adicional ≤ R$ 20/mês; zero impacto na VM; nenhum segredo em arquivo, argumento ou log                                                                                                                                                                                                                               |
| **Escala / escopo**         | 2 pessoas; 4 sincronizações/dia                                                                                                                                                                                                                                                                                            |
| **Pacotes tocados**         | `packages/custom/mcp-financeiro` (código novo e 4 arquivos já custom da 005/010: `source.ts`, `source-refresh.ts`, `server.ts`, `remoto/{app,servico,config,acessos,auditoria}.ts`); `infra/` (arquivo novo `mcp-remoto-sync.tf`, edição em `mcp-remoto.tf`, `README.md`); `.github/workflows/deploy-mcp.yml` (smoke test) |

### Impacto de memória, disco e custo (princípio V)

- **VM `e2-micro`**: nenhum processo novo. O serviço remoto já é cliente do Actual; passa a fazer, no máximo, **uma** sincronização com bancos por vez e **4 por dia**. O servidor do Actual recebe o mesmo `bank-sync` que o app dispara quando o casal toca em "sincronizar". Medição obrigatória no quickstart (CPU/memória da VM durante uma execução).
- **Cloud Run**: sem mudança de tamanho (1 vCPU, 512 MiB). A sincronização usa o mesmo cliente já aberto (≈ 114 MiB em repouso; teto de 512 MiB com folga).
- **Custo** (detalhe em `research.md` R-5; US$ 1 = R$ 5,50 como premissa): Cloud Scheduler 1 job (3 grátis por conta de faturamento) = **R$ 0**; Cloud Run +4 execuções/dia × ≈ 60 s de CPU ≈ 7.200 vCPU-s/mês, **dentro da cota gratuita** (R$ 0; sem a cota, ≈ R$ 1); sonda e retentativas: centavos. **Total adicional esperado: R$ 0–2/mês.** Alternativas rejeitadas: instância mínima ≈ R$ 53/mês; CPU sempre alocada ≈ R$ 3–28/mês conforme o uso.

---

## Verificação da Constituição

- [x] **I — Especificação antes de código**: `spec.md` (esclarecimentos respondidos pelo Pedro em 2026-12-04); aprovação do plano pelo Pedro é pré-requisito do `/speckit.implement`.
- [x] **II — Compatibilidade com upstream**: todo código em `packages/custom/`; arquivos novos de `infra/`. **Nenhum arquivo do upstream é editado.** Arquivos _do fork_ editados: `infra/mcp-remoto.tf`, `infra/README.md`, `.github/workflows/deploy-mcp.yml` (todos já custom/fork).
- [x] **III — Determinístico antes de IA**: a sincronização com bancos é determinística e agendada; **nenhuma IA** é chamada. A IA só _lê_ a idade dos dados.
- [x] **IV — IA plugável e barata**: custo de IA zero; sem provider.
- [x] **V — Orçamento da VM**: ver acima; nada pesado, nada novo na VM.
- [x] **VI — pt-BR e BRL**: mensagens ao usuário e campos de resposta em português; sem UI.
- [x] **VII — Teste para lógica custom**: lista em "Plano de testes".
- [x] **VIII — Privacidade explícita**: auditoria de campos fechados (novo evento `sync_bancos` e campo `fases_ms`, sem valor, descrição, conta ou e-mail); credencial só por Secret Manager, como já é; o token do agendador é de identidade (não de banco) e nunca é logado; Cloud Scheduler declarado em `infra/README.md`. O Pluggy segue como está (agregador regulado, consentimento no banco).

**Resultado da 1ª avaliação (pré-Fase 0)**: PASSOU
**Resultado da 2ª avaliação (pós-Fase 1)**: PASSOU — o desenho final não introduziu dependência, arquivo do upstream, dado financeiro novo em log nem custo fora do teto. Ponto de atenção registrado, sem violação: a spec 010 afirma "Cloud Run fica público; autenticação é nossa" — o novo endpoint `/interno/sincronizar` é a única rota além do OAuth que aceita outra identidade (conta de serviço do agendador), autorizada pelo Pedro nas clarificações.

---

## Estrutura do Projeto

### Documentação desta feature

```
specs/012-mcp-remoto-agil-dados-frescos/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── interno-sincronizar.md
│   └── auditoria-e-resposta.md
├── tasks.md
└── checklists/requirements.md
```

### Código-fonte

```
packages/custom/mcp-financeiro/
├── bin/servidor-remoto.mjs                  # EDIÇÃO — liga as novas peças
└── src/
    ├── source.ts                            # EDIÇÃO — fases cronometradas; sincronizarBancos(); limpeza em falha
    ├── source-refresh.ts                    # EDIÇÃO — contrato da fonte (sincronizarBancos opcional)
    ├── server.ts                            # EDIÇÃO — campos de atualidade na resposta
    ├── abertura-resiliente.ts (+ .test.ts)  # NOVO — retentativas com espera crescente
    └── remoto/
        ├── pronto.ts (+ .test.ts)           # NOVO — sonda de inicialização (segura até a abertura assentar)
        ├── oidc-agendador.ts (+ .test.ts)   # NOVO — verifica o token OIDC do agendador (node:crypto)
        ├── sincronizador.ts (+ .test.ts)    # NOVO — trava, intervalo mínimo, interruptor, estado, auditoria
        ├── interno.ts (+ .test.ts)          # NOVO — rota POST /interno/sincronizar
        ├── acessos.ts / estado-store        # EDIÇÃO — campo opcional `sincronizacaoBancos` no estado
        ├── auditoria.ts                     # EDIÇÃO — evento `sync_bancos`, campos `fases_ms`, `origem`, `tentativa`
        ├── config.ts                        # EDIÇÃO — variáveis novas (todas com padrão)
        ├── app.ts / servico.ts              # EDIÇÃO — rotas `/pronto` e `/interno/*`; fiação
        └── sincronizacao.e2e.test.ts        # NOVO — ponta a ponta com agendador simulado
infra/
├── mcp-remoto.tf                            # EDIÇÃO — timeout 300 s, startup_probe, envs, APIs, papel do deployer
├── mcp-remoto-sync.tf                       # NOVO — conta de serviço do agendador + job
└── README.md                                # EDIÇÃO — terceiro novo + runbook
```

**Decisão de estrutura**: o novo código mora ao lado do que a 010 já criou (`remoto/`), para que o caminho local (stdio, 005) **não mude**. O Terraform do agendador fica em arquivo novo para o diff do CI ser pequeno e legível.

---

## Plano de testes (princípio VII — escrever primeiro, ver falhar)

| Módulo                | O que o teste exige                                                                                                                                                                                                                                                                                                                                                          |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `abertura-resiliente` | sucesso de primeira; falha → nova tentativa com esperas 5, 10, 20, 40, 60, 60… s (relógio falso); nunca rejeita; expõe último erro; cada tentativa é reportada; para ao ter sucesso                                                                                                                                                                                          |
| `pronto`              | segura até a abertura assentar (ok ou erro); devolve 200 também no erro; devolve 200 após o teto (15 s) sem esperar mais; instância com configuração inválida responde 200 na hora                                                                                                                                                                                           |
| `oidc-agendador`      | aceita token válido (assinatura RS256 com chave de teste); recusa: assinatura trocada, `aud` errada, `iss` errada, e-mail diferente, `email_verified` falso, expirado, formato inválido, chave desconhecida; reaproveita o cache das chaves; nunca registra o token                                                                                                          |
| `sincronizador`       | trava (2 chamadas simultâneas → 1 execução, a outra `em_andamento`); intervalo mínimo (`dispensada`); `desligada`; sucesso grava estado e audita; falha grava estado (`erro`, último sucesso preservado) e audita; espera a abertura (e responde "carregando" distinguível se não abrir); chama sincronização do orçamento ao final; falha do estado não derruba o resultado |
| `interno`             | sem `Authorization` → 401 sem executar; token inválido → 401; token válido → executa e devolve só `{resultado, duracao_ms}`; método errado → 405; nada de dado financeiro na resposta; `Cache-Control: no-store`                                                                                                                                                             |
| `server` (respond)    | resposta traz `sincronizado_bancos_em`, `…_idade_min`, `…_resultado`; "desconhecido" sem registro; aviso de defasagem acima de 12 h; aviso se a última falhou; a consulta **não** espera o sincronizador                                                                                                                                                                     |
| `auditoria`           | evento `sync_bancos` e `fases_ms` aceitos; campo extra descartado; injeção de e-mail/token/valores não aparece                                                                                                                                                                                                                                                               |
| `source` (fases)      | `fases_ms` soma ≈ total; falha no `downloadBudget` desliga o cliente antes da nova tentativa                                                                                                                                                                                                                                                                                 |
| e2e                   | agendador simulado → sincroniza → consulta mostra a idade; consulta durante a sincronização responde na hora; duas chamadas seguidas do agendador → 1 execução                                                                                                                                                                                                               |

---

## Rastreamento de Complexidade

Nenhuma violação.
