// Diretório de trabalho do cliente do Actual (cache do orçamento). No Cloud Run o /tmp
// começa vazio a cada instância: sem criá-lo, a abertura do orçamento falha com ENOENT.

import { mkdir } from 'node:fs/promises';

export async function garantirDiretorioDeDados(
  diretorio: string,
): Promise<string> {
  await mkdir(diretorio, { recursive: true });
  return diretorio;
}
