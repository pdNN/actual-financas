import { describe, expect, it } from 'vitest';

import { criarAuditoria, montarLinha } from './auditoria';

const AGORA = new Date('2026-10-25T18:40:12.345Z');

describe('montarLinha', () => {
  it('emite os campos permitidos em uma linha JSON', () => {
    const linha = montarLinha(
      {
        evento: 'consulta',
        rotulo: 'celular do Pedro',
        ferramenta: 'gasto_por_categoria',
        resultado: 'ok',
        duracao_ms: 412,
      },
      AGORA,
    );
    expect(linha).not.toBeNull();
    expect(JSON.parse(linha as string)).toEqual({
      ts: '2026-10-25T18:40:12.345Z',
      servico: 'financas-mcp',
      evento: 'consulta',
      rotulo: 'celular do Pedro',
      ferramenta: 'gasto_por_categoria',
      resultado: 'ok',
      duracao_ms: 412,
    });
    expect(linha).not.toContain('\n');
  });

  it('DESCARTA qualquer campo fora da lista fechada (e-mail, IP, valor, parâmetros, tokens)', () => {
    const linha = montarLinha(
      {
        evento: 'recusado',
        resultado: 'negado',
        motivo: 'token-invalido',
        email: 'pedro@exemplo.com',
        ip: '203.0.113.9',
        valor: 12345,
        descricao: 'PIX MERCADO',
        parametros: { inicio: '2026-09-01' },
        code: 'abc123',
        state: 'xyz',
        token: 'eyJhbGciOi',
        authorization: 'Bearer eyJhbGciOi',
        userAgent: 'Mozilla',
      },
      AGORA,
    ) as string;
    const obj = JSON.parse(linha);
    expect(Object.keys(obj).sort()).toEqual([
      'evento',
      'motivo',
      'resultado',
      'servico',
      'ts',
    ]);
    for (const proibido of [
      'pedro@exemplo.com',
      '203.0.113.9',
      '12345',
      'PIX MERCADO',
      '2026-09-01',
      'abc123',
      'eyJhbGciOi',
      'Mozilla',
    ]) {
      expect(linha).not.toContain(proibido);
    }
  });

  it('o rótulo livre não pode carregar e-mail, IP, CPF ou cartão', () => {
    const linha = montarLinha(
      {
        evento: 'acesso_concedido',
        resultado: 'ok',
        rotulo:
          'pedro@exemplo.com 203.0.113.9 111.444.777-35 4111 1111 1111 1111',
      },
      AGORA,
    ) as string;
    expect(linha).not.toContain('pedro@exemplo.com');
    expect(linha).not.toContain('203.0.113.9');
    expect(linha).not.toContain('111.444.777-35');
    expect(linha).not.toContain('4111 1111 1111 1111');
  });

  it('trunca textos longos e remove caracteres de controle', () => {
    const linha = montarLinha(
      {
        evento: 'consulta',
        resultado: 'ok',
        rotulo: `${'a'.repeat(200)}\n\rfim`,
      },
      AGORA,
    ) as string;
    const obj = JSON.parse(linha);
    expect(obj.rotulo.length).toBeLessThanOrEqual(60);
    expect(obj.rotulo).not.toMatch(/[\n\r]/);
  });

  it('recusa evento ou resultado fora dos valores do contrato (devolve null)', () => {
    expect(
      montarLinha({ evento: 'inventado', resultado: 'ok' }, AGORA),
    ).toBeNull();
    expect(
      montarLinha({ evento: 'consulta', resultado: 'talvez' }, AGORA),
    ).toBeNull();
    expect(
      montarLinha(
        { evento: 'recusado', resultado: 'negado', motivo: 'inventado' },
        AGORA,
      ),
    ).toBeNull();
  });

  it('em configuracao_invalida só o NOME da variável', () => {
    const linha = montarLinha(
      {
        evento: 'configuracao_invalida',
        resultado: 'erro',
        variavel: 'SEGREDO_MESTRE',
      },
      AGORA,
    ) as string;
    expect(JSON.parse(linha).variavel).toBe('SEGREDO_MESTRE');
  });
});

describe('criarAuditoria', () => {
  it('escreve a linha pelo destino injetado e ignora eventos inválidos', () => {
    const saida: string[] = [];
    const a = criarAuditoria({
      escrever: l => saida.push(l),
      agora: () => AGORA,
    });
    a.registrar({ evento: 'consulta', resultado: 'ok', ferramenta: 'contas' });
    a.registrar({ evento: 'inventado', resultado: 'ok' });
    expect(saida).toHaveLength(1);
    expect(JSON.parse(saida[0]).ferramenta).toBe('contas');
  });
});

describe('evento de escrita (spec 010, história 4)', () => {
  it('aceita operação, quantidade, risco e irreversibilidade, com resultado ok, simulado ou desligado', () => {
    for (const resultado of ['ok', 'simulado', 'desligado', 'erro']) {
      const linha = montarLinha(
        {
          evento: 'escrita',
          resultado,
          rotulo: 'celular do Pedro',
          operacao: 'apagar_transacoes',
          quantidade: 2,
          risco: 'alto',
          irreversivel: true,
        },
        AGORA,
      ) as string;
      expect(JSON.parse(linha)).toMatchObject({
        evento: 'escrita',
        operacao: 'apagar_transacoes',
        quantidade: 2,
        risco: 'alto',
        irreversivel: true,
        resultado,
      });
    }
  });

  it('descarta operação fora do formato e quantidade ou risco inválidos', () => {
    const linha = montarLinha(
      {
        evento: 'escrita',
        resultado: 'ok',
        operacao: 'Apagar Tudo; DROP',
        quantidade: -1,
        risco: 'extremo',
        irreversivel: 'sim',
      },
      AGORA,
    ) as string;
    const obj = JSON.parse(linha);
    expect(obj).not.toHaveProperty('operacao');
    expect(obj).not.toHaveProperty('quantidade');
    expect(obj).not.toHaveProperty('risco');
    expect(obj).not.toHaveProperty('irreversivel');
  });

  it('nunca carrega valor, descrição, ids de transação ou nomes de contas', () => {
    const linha = montarLinha(
      {
        evento: 'escrita',
        resultado: 'ok',
        operacao: 'lancar_transacao',
        quantidade: 1,
        risco: 'baixo',
        valor: -987654,
        descricao: 'Padaria Secreta',
        ids: ['t1'],
        conta: 'Conta Corrente',
      },
      AGORA,
    ) as string;
    for (const proibido of ['987654', 'Padaria', 't1', 'Conta Corrente']) {
      expect(linha).not.toContain(proibido);
    }
  });
});

describe('telemetria do orçamento e das falhas', () => {
  it('aceita os eventos orcamento_aberto, orcamento_sync e falha_ferramenta com erro resumido', () => {
    for (const evento of [
      'orcamento_aberto',
      'orcamento_sync',
      'falha_ferramenta',
    ]) {
      const linha = montarLinha(
        {
          evento,
          resultado: 'erro',
          duracao_ms: 150,
          erro: 'Error network-failure fetch failed',
        },
        AGORA,
      );
      expect(JSON.parse(linha as string)).toMatchObject({
        evento,
        resultado: 'erro',
        duracao_ms: 150,
        erro: 'Error network-failure fetch failed',
      });
    }
  });

  it('o campo erro é limpo: sem quebra de linha, sem e-mail, no máximo 240 caracteres', () => {
    const linha = montarLinha(
      {
        evento: 'falha_ferramenta',
        resultado: 'erro',
        erro: `Error x\npedro@exemplo.com ${'y'.repeat(400)}`,
      },
      AGORA,
    );
    const { erro } = JSON.parse(linha as string) as { erro: string };
    expect(erro).not.toContain('\n');
    expect(erro).not.toContain('@');
    expect(erro.length).toBeLessThanOrEqual(240);
  });
});

describe('telemetria 012 (sync_bancos, fases_ms, origem, tentativa)', () => {
  it('aceita sync_bancos com origem, duracao_ms e resultados permitidos', () => {
    for (const resultado of ['ok', 'erro', 'desligado', 'limitado']) {
      const linha = montarLinha(
        {
          evento: 'sync_bancos',
          resultado,
          origem: 'agendada',
          duracao_ms: 41230,
        },
        AGORA,
      ) as string;
      expect(JSON.parse(linha)).toEqual({
        ts: '2026-10-25T18:40:12.345Z',
        servico: 'financas-mcp',
        evento: 'sync_bancos',
        resultado,
        origem: 'agendada',
        duracao_ms: 41230,
      });
    }
  });

  it('aceita fases_ms e tentativa em orcamento_aberto', () => {
    const linha = montarLinha(
      {
        evento: 'orcamento_aberto',
        resultado: 'ok',
        duracao_ms: 33300,
        tentativa: 2,
        fases_ms: {
          subida: 3200,
          preparo: 800,
          recebimento: 31400,
          total: 33300,
        },
      },
      AGORA,
    ) as string;
    expect(JSON.parse(linha)).toMatchObject({
      evento: 'orcamento_aberto',
      tentativa: 2,
      fases_ms: {
        subida: 3200,
        preparo: 800,
        recebimento: 31400,
        total: 33300,
      },
    });
  });

  it('descarta campo extra e nunca deixa e-mail, token ou valores na linha', () => {
    const linha = montarLinha(
      {
        evento: 'sync_bancos',
        resultado: 'ok',
        origem: 'agendada',
        duracao_ms: 100,
        email: 'mcp-scheduler@exemplo.com',
        token: 'eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.abc',
        valor: -9876.54,
        descricao: 'Padaria XYZ',
        conta: 'Nubank',
        extra: 'lixo',
      },
      AGORA,
    ) as string;
    const obj = JSON.parse(linha) as Record<string, unknown>;
    expect(Object.keys(obj).sort()).toEqual([
      'duracao_ms',
      'evento',
      'origem',
      'resultado',
      'servico',
      'ts',
    ]);
    for (const proibido of [
      'mcp-scheduler@exemplo.com',
      'eyJhbGciOi',
      '9876',
      'Padaria',
      'Nubank',
      'lixo',
    ]) {
      expect(linha).not.toContain(proibido);
    }
  });

  it('descarta fases_ms, origem e tentativa inválidos', () => {
    const linha = montarLinha(
      {
        evento: 'orcamento_aberto',
        resultado: 'ok',
        origem: 'manual',
        tentativa: 0,
        fases_ms: { subida: 1, preparo: 'x', recebimento: 2, total: 3 },
      },
      AGORA,
    ) as string;
    const obj = JSON.parse(linha);
    expect(obj).not.toHaveProperty('origem');
    expect(obj).not.toHaveProperty('tentativa');
    expect(obj).not.toHaveProperty('fases_ms');
  });
});
