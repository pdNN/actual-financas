import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { garantirDiretorioDeDados } from './diretorio-dados';

let raiz: string | undefined;

afterEach(async () => {
  if (raiz) await rm(raiz, { recursive: true, force: true });
  raiz = undefined;
});

describe('garantirDiretorioDeDados', () => {
  it('cria o diretório (e os pais) que ainda não existe, e devolve o caminho', async () => {
    raiz = await mkdtemp(join(tmpdir(), 'financas-teste-'));
    const alvo = join(raiz, 'a', 'b');
    await expect(garantirDiretorioDeDados(alvo)).resolves.toBe(alvo);
    expect((await stat(alvo)).isDirectory()).toBe(true);
  });

  it('não falha quando o diretório já existe', async () => {
    raiz = await mkdtemp(join(tmpdir(), 'financas-teste-'));
    await garantirDiretorioDeDados(raiz);
    await expect(garantirDiretorioDeDados(raiz)).resolves.toBe(raiz);
  });
});
