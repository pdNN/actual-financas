// Log de auditoria (spec 010, contracts/auditoria.md). Lista FECHADA de campos:
// o que não está aqui não sai, por mais que alguém tente passar (princípio VIII:
// nada de descrição, valor, e-mail, IP, parâmetros, code, state ou token).

const EVENTOS = new Set([
  'acesso_concedido',
  'acesso_renovado',
  'acesso_encerrado',
  'acesso_expirado',
  'consulta',
  'escrita',
  'orcamento_aberto',
  'orcamento_sync',
  'falha_ferramenta',
  'recusado',
  'configuracao_invalida',
  'estado_conflito',
  'sync_bancos',
]);

const ORIGENS = new Set(['agendada']);
const FASES_MS_CAMPOS = ['subida', 'preparo', 'recebimento', 'total'] as const;

const RESULTADOS = new Set([
  'ok',
  'erro',
  'negado',
  'limitado',
  'simulado',
  'desligado',
]);
const RISCOS = new Set(['baixo', 'medio', 'alto']);

const MOTIVOS = new Set([
  'sem-token',
  'token-invalido',
  'audiencia',
  'expirado',
  'encerrado',
  'pessoa-removida',
  'pessoa-nao-autorizada',
  'reuso-de-refresh',
  'limite',
  'manual',
  'todos',
  'teto',
  'redirect-recusado',
  'revogado-em-massa',
  'origem',
]);

const MAX_TEXTO = 60;

/** Rótulo é texto livre do casal: tira e-mail, IP e sequências longas de dígitos. */
function limparRotulo(valor: string): string {
  return valor
    .replace(/\p{Cc}/gu, ' ')
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '[removido]')
    .replace(/\d[\d .-]{5,}\d/g, '[removido]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_TEXTO);
}

/** Resumo de erro (vem de `diagnosticoErro`): reforço contra quebra de linha, e-mail e excesso. */
function limparErro(valor: string): string {
  return valor
    .replace(/\p{Cc}/gu, ' ')
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '[removido]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);
}

/**
 * Monta uma linha JSON ou devolve `null` se o evento não obedece ao contrato.
 * A entrada é deliberadamente `Record<string, unknown>`: vem de código que pode
 * carregar campos extras, e é justamente isso que esta função descarta.
 */
function fasesMsValidas(
  valor: unknown,
): Record<(typeof FASES_MS_CAMPOS)[number], number> | null {
  if (typeof valor !== 'object' || valor === null || Array.isArray(valor)) {
    return null;
  }
  const obj = valor as Record<string, unknown>;
  const saida: Record<string, number> = {};
  for (const campo of FASES_MS_CAMPOS) {
    const n = obj[campo];
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 0) return null;
    saida[campo] = n;
  }
  // Lista fechada: qualquer chave além das quatro invalida o objeto.
  for (const chave of Object.keys(obj)) {
    if (!(FASES_MS_CAMPOS as readonly string[]).includes(chave)) return null;
  }
  return saida as Record<(typeof FASES_MS_CAMPOS)[number], number>;
}

export function montarLinha(
  entrada: Record<string, unknown>,
  agora: Date,
): string | null {
  const {
    evento,
    resultado,
    motivo,
    rotulo,
    ferramenta,
    duracao_ms,
    variavel,
    operacao,
    quantidade,
    risco,
    irreversivel,
    erro,
    origem,
    tentativa,
    fases_ms,
  } = entrada;
  if (typeof evento !== 'string' || !EVENTOS.has(evento)) return null;
  if (typeof resultado !== 'string' || !RESULTADOS.has(resultado)) return null;
  if (
    motivo !== undefined &&
    (typeof motivo !== 'string' || !MOTIVOS.has(motivo))
  ) {
    return null;
  }

  const linha: Record<
    string,
    string | number | boolean | Record<string, number>
  > = {
    ts: agora.toISOString(),
    servico: 'financas-mcp',
    evento,
  };
  if (typeof rotulo === 'string') {
    const limpo = limparRotulo(rotulo);
    if (limpo !== '') linha.rotulo = limpo;
  }
  if (typeof ferramenta === 'string' && /^[a-z0-9_]{1,60}$/.test(ferramenta)) {
    linha.ferramenta = ferramenta;
  }
  linha.resultado = resultado;
  if (typeof motivo === 'string') linha.motivo = motivo;
  if (
    typeof duracao_ms === 'number' &&
    Number.isInteger(duracao_ms) &&
    duracao_ms >= 0
  ) {
    linha.duracao_ms = duracao_ms;
  }
  if (typeof operacao === 'string' && /^[a-z_]{1,60}$/.test(operacao)) {
    linha.operacao = operacao;
  }
  if (
    typeof quantidade === 'number' &&
    Number.isInteger(quantidade) &&
    quantidade >= 0
  ) {
    linha.quantidade = quantidade;
  }
  if (typeof risco === 'string' && RISCOS.has(risco)) {
    linha.risco = risco;
  }
  if (typeof irreversivel === 'boolean') {
    linha.irreversivel = irreversivel;
  }
  if (typeof erro === 'string') {
    const limpo = limparErro(erro);
    if (limpo !== '') linha.erro = limpo;
  }
  if (typeof variavel === 'string' && /^[A-Z0-9_]{1,60}$/.test(variavel)) {
    linha.variavel = variavel;
  }
  if (typeof origem === 'string' && ORIGENS.has(origem)) {
    linha.origem = origem;
  }
  if (
    typeof tentativa === 'number' &&
    Number.isInteger(tentativa) &&
    tentativa >= 1
  ) {
    linha.tentativa = tentativa;
  }
  const fases = fasesMsValidas(fases_ms);
  if (fases !== null) {
    linha.fases_ms = fases;
  }
  return JSON.stringify(linha);
}

export type Auditoria = {
  registrar(evento: Record<string, unknown>): boolean;
};

export function criarAuditoria(
  opcoes: { escrever?: (linha: string) => void; agora?: () => Date } = {},
): Auditoria {
  const escrever =
    opcoes.escrever ??
    ((linha: string) => void process.stdout.write(`${linha}\n`));
  const agora = opcoes.agora ?? (() => new Date());
  return {
    registrar(evento) {
      const linha = montarLinha(evento, agora());
      if (linha === null) return false;
      escrever(linha);
      return true;
    },
  };
}
