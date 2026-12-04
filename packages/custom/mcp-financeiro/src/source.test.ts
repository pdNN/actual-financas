import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openBudget } from './source';

const {
  mockInit,
  mockDownloadBudget,
  mockShutdown,
  mockSync,
  mockRunBankSync,
  mockGetAccounts,
  mockGetCategoryGroups,
  mockAqlQuery,
  mockQ,
} = vi.hoisted(() => ({
  mockInit: vi.fn(),
  mockDownloadBudget: vi.fn(),
  mockShutdown: vi.fn(),
  mockSync: vi.fn(),
  mockRunBankSync: vi.fn(),
  mockGetAccounts: vi.fn(),
  mockGetCategoryGroups: vi.fn(),
  mockAqlQuery: vi.fn(),
  mockQ: vi.fn(),
}));

vi.mock('actual-api-client', () => ({
  init: (...args: unknown[]) => mockInit(...args),
  downloadBudget: (...args: unknown[]) => mockDownloadBudget(...args),
  shutdown: (...args: unknown[]) => mockShutdown(...args),
  sync: (...args: unknown[]) => mockSync(...args),
  runBankSync: (...args: unknown[]) => mockRunBankSync(...args),
  getAccounts: (...args: unknown[]) => mockGetAccounts(...args),
  getAccountBalance: vi.fn(async () => 0),
  getCategoryGroups: (...args: unknown[]) => mockGetCategoryGroups(...args),
  aqlQuery: (...args: unknown[]) => mockAqlQuery(...args),
  q: (...args: unknown[]) => mockQ(...args),
}));

const config = {
  url: 'https://actual.exemplo.com',
  token: 'token',
  syncId: 'sync-id',
  dataDir: '/tmp/financas-test',
};

describe('openBudget (fases e limpeza)', () => {
  beforeEach(() => {
    mockInit.mockReset().mockResolvedValue(undefined);
    mockDownloadBudget.mockReset().mockResolvedValue(undefined);
    mockShutdown.mockReset().mockResolvedValue(undefined);
    mockSync.mockReset().mockResolvedValue(undefined);
    mockRunBankSync.mockReset().mockResolvedValue(undefined);
    mockGetAccounts.mockReset().mockResolvedValue([]);
    mockGetCategoryGroups.mockReset().mockResolvedValue([]);
    mockAqlQuery.mockReset().mockResolvedValue({ data: [] });
    mockQ.mockReset().mockReturnValue({
      filter: () => ({ select: () => ({ limit: () => ({}) }) }),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('cronometra preparo e recebimento; fases_ms.total ≈ soma', async () => {
    vi.useFakeTimers();
    mockInit.mockImplementation(async () => {
      await Promise.resolve();
      vi.advanceTimersByTime(100);
    });
    mockDownloadBudget.mockImplementation(async () => {
      await Promise.resolve();
      vi.advanceTimersByTime(250);
    });

    const inicio = Date.now();
    const fonte = await openBudget(config);
    const decorrido = Date.now() - inicio;

    expect(fonte.fases_ms.preparo).toBeGreaterThanOrEqual(0);
    expect(fonte.fases_ms.recebimento).toBeGreaterThanOrEqual(0);
    expect(fonte.fases_ms.total).toBe(
      fonte.fases_ms.preparo + fonte.fases_ms.recebimento,
    );
    expect(fonte.fases_ms.total).toBeLessThanOrEqual(decorrido + 5);
    expect(mockInit).toHaveBeenCalledOnce();
    expect(mockDownloadBudget).toHaveBeenCalledOnce();
    await fonte.close();
  });

  it('em falha no downloadBudget desliga o cliente antes de propagar o erro', async () => {
    mockDownloadBudget.mockRejectedValue(new Error('download falhou'));
    await expect(openBudget(config)).rejects.toThrow('download falhou');
    expect(mockShutdown).toHaveBeenCalledOnce();
    expect(mockInit).toHaveBeenCalledOnce();
  });

  it('sincronizarBancos chama runBankSync e depois sync', async () => {
    const ordem: string[] = [];
    mockRunBankSync.mockImplementation(async () => {
      ordem.push('runBankSync');
    });
    mockSync.mockImplementation(async () => {
      ordem.push('sync');
    });
    const fonte = await openBudget(config);
    await fonte.sincronizarBancos();
    expect(ordem).toEqual(['runBankSync', 'sync']);
  });

  it('sincronizarBancos propaga o erro de runBankSync', async () => {
    mockRunBankSync.mockRejectedValue(new Error('pluggy fora'));
    const fonte = await openBudget(config);
    await expect(fonte.sincronizarBancos()).rejects.toThrow('pluggy fora');
    expect(mockSync).not.toHaveBeenCalled();
  });
});
