import { describe, expect, it } from 'vitest';

import { maskDeep, maskPii } from './mask-pii';

describe('maskPii', () => {
  it('deixa o CPF passar (constituição 2.1.0, princípio VIII.a)', () => {
    expect(maskPii('PIX de 123.456.789-09 recebido')).toBe(
      'PIX de 123.456.789-09 recebido',
    );
    expect(maskPii('doc 12345678909 ok')).toBe('doc 12345678909 ok');
  });

  it('mascara CNPJ com e sem pontuação', () => {
    expect(maskPii('12.345.678/0001-95')).toBe('[CNPJ]');
    expect(maskPii('cnpj 12345678000195')).toBe('cnpj [CNPJ]');
  });

  it('mascara cartão que passa em Luhn e deixa intacto o que não passa', () => {
    expect(maskPii('cartão 4539 1488 0343 6467 fim')).toBe(
      'cartão [CARTAO] fim',
    );
    expect(maskPii('4539148803436467')).toBe('[CARTAO]');
    expect(maskPii('1234 5678 9012 3456')).toBe('1234 5678 9012 3456');
  });

  it('mascara número de agência e conta quando rotulado', () => {
    expect(maskPii('ag 1234 conta 56789-0')).toBe('ag [NUM] conta [NUM]');
    expect(maskPii('Agência: 0001, CC 123456-7')).toBe(
      'Agência: [NUM], CC [NUM]',
    );
  });

  it('não corrompe id com cartão Luhn embutido em hex nem grupo -cc', () => {
    // 4539148803436467 é Luhn-válido (mesmo do teste de cartão); flanqueado por hex.
    const comCartaoNoMeio = '9108d4539148803436467ebb9c6a1d81';
    const comCc = '55320844-cc1234e7-927b-5f0e6f546cee';
    expect(maskPii(comCartaoNoMeio)).toBe(comCartaoNoMeio);
    expect(maskPii(comCc)).toBe(comCc);
    expect(maskPii('55320844-cce7-927b-5f0e6f546cee')).toBe(
      '55320844-cce7-927b-5f0e6f546cee',
    );
  });

  it('não mascara id de operação longo que não passa Luhn', () => {
    expect(maskPii('op Mercado Pago 1738023123456')).toBe(
      'op Mercado Pago 1738023123456',
    );
  });

  it('não altera valores monetários, datas, ids e texto comum', () => {
    const inputs = [
      'R$ 1.234,56',
      '-12345',
      '1234567',
      '2026-10-18',
      '18/10/2026',
      '3f2b8c1e-9d4a-4e7b-8c21-5a6f7e8d9c0b',
      'MERCADO CENTRAL 12/10',
      'Parcela 3/12 de 123,45',
    ];
    for (const input of inputs) {
      expect(maskPii(input)).toBe(input);
    }
  });

  it('é idempotente', () => {
    const once = maskPii('CNPJ 12.345.678/0001-95 e cartão 4539148803436467');
    expect(maskPii(once)).toBe(once);
  });

  it('não lança com entrada inesperada', () => {
    for (const input of [null, undefined, 42, {}, [], true]) {
      expect(() => maskPii(input as unknown as string)).not.toThrow();
    }
  });
});

describe('maskDeep', () => {
  it('mascara toda string, preservando a estrutura', () => {
    const input = {
      content: [{ type: 'text', text: 'CNPJ 12.345.678/0001-95' }],
      n: 7,
      ok: true,
      nested: { list: ['12.345.678/0001-95', 3] },
    };
    expect(maskDeep(input)).toEqual({
      content: [{ type: 'text', text: 'CNPJ [CNPJ]' }],
      n: 7,
      ok: true,
      nested: { list: ['[CNPJ]', 3] },
    });
  });

  it('nunca mascara id, account_id nem category_id', () => {
    const id = '9108d453914880343ebb9c6a1d81';
    const input = {
      id,
      account_id: '55320844-cce7-927b-5f0e6f546cee',
      category_id: 'aaaa1111-bbbb-cccc-dddd-eeeeeeeeeeee',
      accountId: 'conta-hex-4539148803436467',
      notes: 'cartão 4539148803436467',
      nested: { transacao_id: id, text: 'CNPJ 12.345.678/0001-95' },
    };
    expect(maskDeep(input)).toEqual({
      id,
      account_id: '55320844-cce7-927b-5f0e6f546cee',
      category_id: 'aaaa1111-bbbb-cccc-dddd-eeeeeeeeeeee',
      accountId: 'conta-hex-4539148803436467',
      notes: 'cartão [CARTAO]',
      nested: { transacao_id: id, text: 'CNPJ [CNPJ]' },
    });
  });

  it('não muta o original', () => {
    const input = { text: 'CNPJ 12.345.678/0001-95' };
    maskDeep(input);
    expect(input.text).toBe('CNPJ 12.345.678/0001-95');
  });

  it('aguenta referência circular sem lançar', () => {
    const a: Record<string, unknown> = { text: '12345678000195' };
    a.self = a;
    expect(() => maskDeep(a)).not.toThrow();
  });
});
