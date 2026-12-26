import { z } from 'zod';
import type { SearchResultType } from './global-search-result';

export type Source = Exclude<SearchResultType, 'destinations'>;

export type GlobalSearchStatus = {
  rawData: Record<string, any[]>;
  error: boolean;
  unavailable: Source[];
};

// Validar por coleção antes de publicar. Relação nula é válida, relação sem nome não.
const recordId = z.string().min(1).refine(value => value.trim() === value);
const date = z.string().refine(value => Number.isFinite(Date.parse(value)));
const optionalText = z.string().nullish();
const amount = z.number().nullish();
const named = z.object({ name: z.string() });
const relation = named.nullish();
const base = z.object({ id: recordId, type: optionalText });
export const transactionType = z.enum(['INCOME', 'EXPENSE', 'TRANSFER']);
const sourceRows = {
  transactions: base.extend({ type: transactionType, description: optionalText, amount, date, civilDay: z.iso.date().optional(),
    accountId: recordId.nullish(), account: relation, category: relation }),
  purchases: base.extend({ merchant: optionalText, totalAmount: amount, date, card: relation, category: relation, items: z.array(named).nullish() }),
  accounts: base.extend({ name: optionalText, balance: amount }),
  cards: base.extend({ name: optionalText, brand: optionalText, lastFourDigits: optionalText, currentBalance: amount }),
  categories: base.extend({ name: optionalText }),
  investments: base.extend({ name: optionalText, ticker: optionalText, brokerage: optionalText, currentBalance: amount }),
  installments: base.extend({ description: optionalText, monthlyValue: amount, status: optionalText, card: relation, category: relation,
    installmentCount: z.int().nonnegative().nullish(), paidInstallments: z.int().nonnegative().nullish() }),
  consortiums: base.extend({ description: optionalText, group: optionalText, quota: optionalText, administrator: optionalText, status: optionalText, totalAmount: amount }),
  savings: base.extend({ name: optionalText, currentAmount: amount, account: relation }),
  recurring: base.extend({ description: optionalText, nextDate: date, amount, frequency: optionalText, account: relation, category: relation }),
} satisfies Record<Source, z.ZodType>;

export async function requestGlobalSearch(
  signal: AbortSignal,
  publish: (result: GlobalSearchStatus) => void,
  fetcher: (url: string, init?: RequestInit) => Promise<Response> = fetch,
): Promise<void> {
  const endpoints = [
    ['transactions', '/api/transactions'],
    ['purchases', '/api/purchases'],
    ['accounts', '/api/accounts'],
    ['cards', '/api/cards'],
    ['categories', '/api/categories'],
    ['investments', '/api/investments'],
    ['installments', '/api/installments'],
    ['consortiums', '/api/consortiums'],
    ['savings', '/api/savings'],
    ['recurring', '/api/recurring'],
  ] as const;

  const entries = await Promise.all(
    endpoints.map(async ([key, url]) => {
      try {
        const res = await fetcher(url, { signal });
        const rows: unknown = res.ok ? await res.json() : null;
        const parsed = z.array(sourceRows[key]).safeParse(rows);
        if (parsed.success && new Set(parsed.data.map(row => row.id)).size === parsed.data.length) {
          return [key, parsed.data] as const;
        }
      } catch {
        // Uma fonte inválida não invalida os demais destinos.
      }
      return [key, null] as const;
    }),
  );

  if (!signal.aborted) {
    const unavailable = entries.flatMap(([key, rows]) => rows ? [] : [key]);
    publish({
      rawData: Object.fromEntries(entries.map(([key, rows]) => [key, rows ?? []])),
      error: unavailable.length > 0,
      unavailable,
    });
  }
}
