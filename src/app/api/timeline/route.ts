import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { toLocalCivilDateKey } from '@/lib/api-validation';
import { bahiaToday } from '@/lib/recurring-calendar';
import { assertValidRecurringDays, offsetCivilDay, transactionDayWhere, transactionOrigin, unionPeriodKeys, withTransactionDay } from '@/lib/transaction-day';
import {
  apiErrorResponse,
  resolveRequestLocale,
  translateApiMessage,
} from '@/lib/server-i18n';

interface TimelineItem {
  id: string;
  type: 'transaction' | 'purchase';
  description: string;
  amount: number;
  category: string;
}

interface TimelineDay {
  date: string;
  dateKey: string;
  income: number;
  expense: number;
  net: number;
  count: number;
  runningBalance: number;
  items: TimelineItem[];
}

export async function GET(request?: NextRequest) {
  const locale = resolveRequestLocale(request);
  const uncategorizedLabel = translateApiMessage(locale, 'common.uncategorized');
  try {
    const { searchParams } = new URL(request?.url ?? 'http://localhost');
    const daysParam = searchParams.get('days');
    let days = parseInt(daysParam || '30', 10);

    if (isNaN(days) || days < 1) days = 30;
    if (days > 90) days = 90;

    const now = new Date();
    const startDate = new Date(now);
    startDate.setDate(startDate.getDate() - days + 1);
    startDate.setHours(0, 0, 0, 0);

    const endDate = new Date(now);
    endDate.setHours(23, 59, 59, 999);
    const lastDay = bahiaToday(now);
    const firstDay = offsetCivilDay(lastDay, 1 - days);
    const scope = { type: { in: ['INCOME', 'EXPENSE'] } };
    const legacy = { gte: startDate, lte: endDate };
    const range = transactionDayWhere({ civil: { gte: firstDay, lte: lastDay }, legacy });

    const [transactions, purchases] = await db.$transaction(async tx => {
      await assertValidRecurringDays(tx, scope);
      return Promise.all([
        tx.transaction.findMany({
          where: { AND: [scope, range] },
          include: { category: true, recurringOrigin: transactionOrigin },
          orderBy: { date: 'desc' },
        }),
        tx.purchase.findMany({ where: { date: legacy }, include: { category: true }, orderBy: { date: 'desc' } }),
      ]);
    });

    // Build a map of date -> items
    const dateMap = new Map<string, TimelineItem[]>();

    for (const tx of transactions) {
      const dateKey = withTransactionDay(tx).civilDay;
      const items = dateMap.get(dateKey) || [];
      const isIncome = tx.type === 'INCOME';
      items.push({
        id: tx.id,
        type: 'transaction',
        description: tx.description,
        amount: isIncome ? tx.amount : -tx.amount,
        category: tx.category?.name || uncategorizedLabel,
      });
      dateMap.set(dateKey, items);
    }

    for (const p of purchases) {
      const dateKey = toLocalCivilDateKey(p.date);
      const items = dateMap.get(dateKey) || [];
      items.push({
        id: p.id,
        type: 'purchase',
        description: p.merchant,
        amount: -p.totalAmount,
        category: p.category?.name || uncategorizedLabel,
      });
      dateMap.set(dateKey, items);
    }

    // Build array of all dates in range
    const result: TimelineDay[] = [];
    let runningBalance = 0;

    // We need to go from oldest to newest for running balance, then reverse for desc output
    const localKeys: string[] = [];
    const cursor = new Date(startDate);
    while (cursor <= endDate) {
      localKeys.push(toLocalCivilDateKey(cursor));
      cursor.setDate(cursor.getDate() + 1);
    }
    const recurringKeys = Array.from({ length: days }, (_, index) => offsetCivilDay(firstDay, index));
    for (const dateKey of unionPeriodKeys(localKeys, recurringKeys)) {
      const items = dateMap.get(dateKey) || [];

      let income = 0;
      let expense = 0;

      for (const item of items) {
        if (item.amount > 0) {
          income += item.amount;
        } else {
          expense += Math.abs(item.amount);
        }
      }

      const net = income - expense;
      runningBalance += net;

      result.push({
        date: dateKey,
        dateKey,
        income: Math.round(income * 100) / 100,
        expense: Math.round(expense * 100) / 100,
        net: Math.round(net * 100) / 100,
        count: items.length,
        runningBalance: Math.round(runningBalance * 100) / 100,
        items,
      });

    }

    return NextResponse.json(result.reverse());
  } catch (error) {
    console.error('Erro ao buscar linha do tempo:', error);
    return apiErrorResponse(
      'INTERNAL_ERROR',
      translateApiMessage(locale, 'analytics.timelineFetchFailed'),
      500
    );
  }
}
