import type { Prisma, PrismaClient } from '@prisma/client';
import { toLocalCivilDateKey } from '@/lib/api-validation';
import { normalizeRecurringDay, parseCivilDay, type CivilDay } from '@/lib/recurring-calendar';
import { toMonthKey } from '@/lib/server-i18n';

export const transactionOrigin = { select: { financialDay: true } } as const;
type TransactionOrigin = { financialDay: string } | null;

export class InvalidRecurringDayError extends Error {
  constructor() {
    super('Dia financeiro recorrente inválido');
  }
}

export function recurringFinancialDay(origin?: TransactionOrigin): CivilDay | null {
  if (!origin) return null;
  const day = parseCivilDay(origin.financialDay);
  if (!day) throw new InvalidRecurringDayError();
  return day;
}

/** Projeta o dia de apresentação sem expor a relação ou mudar o instante técnico. */
export function withTransactionDay<T extends { date: Date; recurringOrigin?: TransactionOrigin }>(transaction: T) {
  const { recurringOrigin, ...fields } = transaction;
  return { ...fields, civilDay: recurringFinancialDay(recurringOrigin) ?? toLocalCivilDateKey(transaction.date) };
}

export function transactionDayBoundary(raw: string, legacy: Date): CivilDay | null {
  const value = raw.trim();
  if (value.length > 10 && /(?:z|[+-]\d{2}:?\d{2})$/i.test(value)) {
    return normalizeRecurringDay(legacy, 'bahia');
  }
  return parseCivilDay(value.slice(0, 10));
}

export function offsetCivilDay(day: CivilDay, offset: number): CivilDay {
  const date = new Date(day);
  date.setUTCDate(date.getUTCDate() + offset);
  const result = parseCivilDay(date.toISOString().split('T')[0]);
  if (!result) throw new RangeError('Dia fora do calendário civil');
  return result;
}

export function civilMonthEdge(monthKey: string, offset: number, edge: 'start' | 'end' = 'start'): CivilDay {
  const date = new Date(`${monthKey}-01`);
  if (edge === 'start') date.setUTCMonth(date.getUTCMonth() + offset);
  else date.setUTCMonth(date.getUTCMonth() + offset + 1, 0);
  const result = parseCivilDay(date.toISOString().split('T')[0]);
  if (!result) throw new RangeError('Mês fora do calendário civil');
  return result;
}

export function monthKeysBetween(first: string, last: string): string[] {
  const cursor = new Date(`${first}-01`);
  const end = new Date(`${last}-01`);
  const keys: string[] = [];
  while (cursor <= end) {
    keys.push(cursor.toISOString().slice(0, 7));
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return keys;
}

export function unionPeriodKeys(local: readonly string[], recurring: readonly string[]): string[] {
  return [...new Set([...local, ...recurring])].sort();
}

export function transactionMonthKey(transaction: { date: Date; recurringOrigin?: TransactionOrigin }): string {
  return recurringFinancialDay(transaction.recurringOrigin)?.slice(0, 7) ?? toMonthKey(transaction.date);
}

export function recurringMonthRange(monthKey: string, startOffset: number, endOffset = 0) {
  return { gte: civilMonthEdge(monthKey, startOffset), lte: civilMonthEdge(monthKey, endOffset, 'end') };
}

export type CivilDayFilter = { gte?: CivilDay; lte?: CivilDay; gt?: CivilDay; lt?: CivilDay };

export function transactionDayWhere({ civil, legacy }: {
  civil: CivilDayFilter;
  legacy: Prisma.DateTimeFilter;
}): Prisma.TransactionWhereInput {
  return {
    OR: [
      { recurringOrigin: { is: { financialDay: civil } } },
      { recurringOrigin: { is: null }, date: legacy },
    ],
  };
}

/** Percorre apenas vínculos vivos no escopo, sem faixa temporal nem limite de resultados. */
export async function assertValidRecurringDays(tx: Prisma.TransactionClient, scope: Prisma.TransactionWhereInput): Promise<void> {
  const pageSize = 512;
  let afterId: string | undefined;
  while (true) {
    const page: { id: string; financialDay: string }[] = await tx.recurringOccurrence.findMany({
      where: {
        liveTransactionId: { not: null },
        liveTransaction: { is: scope },
        ...(afterId !== undefined && { id: { gt: afterId } }),
      },
      select: { id: true, financialDay: true },
      orderBy: { id: 'asc' },
      take: pageSize,
    });
    for (const occurrence of page) recurringFinancialDay(occurrence);
    if (page.length < pageSize) return;
    afterId = page[page.length - 1].id;
  }
}

export function readTransactionSnapshot<T>(
  db: Pick<PrismaClient, '$transaction'>,
  scope: Prisma.TransactionWhereInput,
  read: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return db.$transaction(async tx => {
    await assertValidRecurringDays(tx, scope);
    return read(tx);
  });
}
