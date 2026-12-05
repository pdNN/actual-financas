// >>> CUSTOM: actual-financas — fetch Pluggy investments for an item

import { filterEligibleHoldings } from './aggregate-holdings';
import type { PluggyInvestmentHolding } from './aggregate-holdings';

export type PluggyInvestmentsPage = {
  results?: PluggyInvestmentHolding[];
  totalPages?: number;
};

export type PluggyInvestmentsClient = {
  /** One page of holdings (1-based). */
  fetchInvestments: (
    itemId: string,
    page: number,
  ) => Promise<PluggyInvestmentsPage | PluggyInvestmentHolding[]>;
};

// Safety stop against a misbehaving `totalPages`; 500 holdings per page.
const MAX_PAGES = 20;

export async function fetchInvestmentsForItem(
  client: PluggyInvestmentsClient,
  itemId: string,
): Promise<PluggyInvestmentHolding[]> {
  // Pluggy pages results (default 20 per page). Reading only the first page
  // would silently under-report the aggregate balance.
  const results: PluggyInvestmentHolding[] = [];
  let page = 1;
  let totalPages = 1;
  do {
    const response = await client.fetchInvestments(itemId, page);
    if (Array.isArray(response)) {
      results.push(...response);
      break;
    }
    results.push(...(response.results ?? []));
    totalPages = response.totalPages ?? 1;
    page += 1;
  } while (page <= totalPages && page <= MAX_PAGES);

  return filterEligibleHoldings(
    (results as RawHolding[])
      .map(normalizeHolding)
      .filter((h): h is PluggyInvestmentHolding => h != null),
  );
}

type RawHolding = Omit<PluggyInvestmentHolding, 'institutionName'> & {
  institution?: { name?: string | null } | null;
  institutionName?: string;
  owner?: string | null;
  ownerName?: string;
};

export function normalizeHolding(
  raw: RawHolding,
): PluggyInvestmentHolding | null {
  if (!raw || typeof raw.id !== 'string') {
    return null;
  }
  const balance = Number(raw.balance);
  if (!Number.isFinite(balance)) {
    return null;
  }
  return {
    id: raw.id,
    name: raw.name ?? raw.id,
    type: raw.type,
    subtype: raw.subtype,
    balance,
    status: raw.status,
    currencyCode: raw.currencyCode ?? 'BRL',
    institutionName:
      raw.institutionName ?? (raw.institution?.name?.trim() || undefined),
    ownerName: raw.ownerName ?? (raw.owner?.trim() || undefined),
  };
}

// <<< CUSTOM
