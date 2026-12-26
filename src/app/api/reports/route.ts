import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { toLocalCivilDateKey } from '@/lib/api-validation';
import { bahiaToday } from '@/lib/recurring-calendar';
import {
  civilMonthEdge, monthKeysBetween, readTransactionSnapshot, recurringFinancialDay,
  recurringMonthRange, transactionDayWhere, transactionMonthKey, transactionOrigin, unionPeriodKeys,
} from '@/lib/transaction-day';
import {
  apiErrorResponse,
  formatServerMonthLabel,
  resolveRequestLocale,
  toMonthKey,
  translateApiMessage,
} from '@/lib/server-i18n';

interface DailySpend {
  monthKey: string;
  origin: 'local' | 'recurring' | 'combined';
  daysElapsed: number;
  avgDailySpend: number;
}

export async function GET(request?: Request | NextRequest) {
  const locale = resolveRequestLocale(request);
  try {
    const { searchParams } = new URL(request?.url ?? 'http://localhost');
    const monthsParam = searchParams.get('months');
    const months = Math.min(Math.max(parseInt(monthsParam || '6', 10) || 6, 1), 24);

    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    // Date range for the requested months
    const startDate = new Date(currentYear, currentMonth - (months - 1), 1);
    const endDate = new Date(currentYear, currentMonth + 1, 0, 23, 59, 59, 999);
    const localDay = toLocalCivilDateKey(now);
    const recurringDay = bahiaToday(now);
    const localMonth = localDay.slice(0, 7);
    const recurringMonth = recurringDay.slice(0, 7);
    const localKeys = monthKeysBetween(toMonthKey(startDate), localMonth);
    const recurringKeys = monthKeysBetween(civilMonthEdge(recurringMonth, 1 - months).slice(0, 7), recurringMonth);
    const legacy = { gte: startDate, lte: endDate };
    const where = transactionDayWhere({ civil: recurringMonthRange(recurringMonth, 1 - months), legacy });

    // Fetch all transactions and purchases in range
    const [allTransactions, allPurchases, allCategories] = await readTransactionSnapshot(db, {}, tx => Promise.all([
      tx.transaction.findMany({
        where,
        select: {
          id: true,
          type: true,
          amount: true,
          date: true,
          description: true,
          categoryId: true,
          recurringOrigin: transactionOrigin,
        },
        orderBy: { date: 'desc' },
      }),
      tx.purchase.findMany({
        where: { date: legacy },
        select: {
          id: true,
          totalAmount: true,
          date: true,
          merchant: true,
          categoryId: true,
        },
        orderBy: { date: 'desc' },
      }),
      tx.category.findMany({
        where: { isActive: true },
        select: { id: true, name: true, color: true },
      }),
    ]));

    const categoryMap = new Map(allCategories.map((c) => [c.id, c]));

    const transactionBuckets = Map.groupBy(allTransactions, transactionMonthKey);
    const purchaseBuckets = Map.groupBy(allPurchases, p => toMonthKey(p.date));
    const references = [
      { origin: 'local' as const, cutoff: localDay, keys: localKeys },
      { origin: 'recurring' as const, cutoff: recurringDay, keys: recurringKeys },
    ].sort((a, b) => a.cutoff.localeCompare(b.cutoff));
    const monthlyData = unionPeriodKeys(localKeys, recurringKeys).map(monthKey => {
      const daysInMonth = Number(civilMonthEdge(monthKey, 0, 'end').slice(8));
      const daysElapsed = monthKey === localMonth ? now.getDate() : daysInMonth;
      const label = formatServerMonthLabel(new Date(`${monthKey}-01`), locale, { month: 'short', year: '2-digit', timeZone: 'UTC' });
      const monthTxns = transactionBuckets.get(monthKey) ?? [];
      const monthPurchases = purchaseBuckets.get(monthKey) ?? [];

      const income = monthTxns
        .filter((t) => t.type === 'INCOME')
        .reduce((sum, t) => sum + t.amount, 0);

      const expenses = monthTxns.filter(t => t.type === 'EXPENSE');
      const txnExpense = expenses.reduce((sum, t) => sum + t.amount, 0);

      const purchaseExpense = monthPurchases.reduce(
        (sum, p) => sum + p.totalAmount, 0
      );

      const expense = txnExpense + purchaseExpense;
      const net = income - expense;
      const transactionCount = monthTxns.length;
      const purchaseCount = monthPurchases.length;
      const savingsRate = income > 0 ? ((income - expense) / income) * 100 : 0;
      const recurringExpense = expenses.filter(t => t.recurringOrigin !== null).reduce((sum, t) => sum + t.amount, 0);
      const dailySpend: DailySpend[] = localDay === recurringDay
        ? [{ monthKey, origin: 'combined', daysElapsed, avgDailySpend: expense / daysElapsed }]
        : references.filter(ref => ref.keys.includes(monthKey)).map(ref => {
            const periodDays = ref.cutoff.slice(0, 7) === monthKey ? Number(ref.cutoff.slice(8)) : daysInMonth;
            const originExpense = ref.origin === 'recurring' ? recurringExpense : expense - recurringExpense;
            return { monthKey, origin: ref.origin, daysElapsed: periodDays, avgDailySpend: originExpense / periodDays };
          });

      return {
        month: label,
        monthKey,
        income,
        expense,
        net,
        transactionCount,
        purchaseCount,
        avgDailySpend: dailySpend.length === 1 ? dailySpend[0].avgDailySpend : null,
        dailySpend,
        savingsRate,
        daysInMonth,
        daysElapsed,
      };
    });

    // Top expense category across the entire period
    const categoryExpenses = new Map<string, { name: string; color: string; total: number; count: number }>();

    for (const t of allTransactions) {
      if (t.type === 'EXPENSE' && t.categoryId && categoryMap.has(t.categoryId)) {
        const cat = categoryMap.get(t.categoryId)!;
        const existing = categoryExpenses.get(t.categoryId) || { name: cat.name, color: cat.color, total: 0, count: 0 };
        existing.total += t.amount;
        existing.count += 1;
        categoryExpenses.set(t.categoryId, existing);
      }
    }

    for (const p of allPurchases) {
      if (p.categoryId && categoryMap.has(p.categoryId)) {
        const cat = categoryMap.get(p.categoryId)!;
        const existing = categoryExpenses.get(p.categoryId) || { name: cat.name, color: cat.color, total: 0, count: 0 };
        existing.total += p.totalAmount;
        existing.count += 1;
        categoryExpenses.set(p.categoryId, existing);
      }
    }

    const sortedCategories = Array.from(categoryExpenses.values()).sort((a, b) => b.total - a.total);
    const topExpenseCategory = sortedCategories[0] || null;
    const topCategories = sortedCategories.slice(0, 3);

    // Average daily spend (current month)
    const dailySpend = monthlyData.flatMap(month => month.dailySpend.filter(spend => (
      spend.origin === 'recurring' ? spend.monthKey === recurringMonth : spend.monthKey === localMonth
    )));
    const avgDailySpend = dailySpend.length === 1 ? dailySpend[0].avgDailySpend : null;

    // Highest expense transaction
    const expenseTransactions = allTransactions.filter((t) => t.type === 'EXPENSE');
    const expensePurchases = allPurchases.map((p) => ({
      id: p.id,
      description: p.merchant,
      amount: p.totalAmount,
      date: p.date,
      civilDay: null,
    }));

    const allExpenses = [
      ...expenseTransactions.map((t) => ({
        id: t.id,
        description: t.description,
        amount: t.amount,
        date: t.date,
        civilDay: recurringFinancialDay(t.recurringOrigin),
      })),
      ...expensePurchases,
    ].sort((a, b) => b.amount - a.amount);

    const highestExpense = allExpenses[0] || null;

    // Lowest income transaction (menor receita)
    const incomeTransactions = allTransactions
      .filter((t) => t.type === 'INCOME')
      .sort((a, b) => a.amount - b.amount);
    const lowest = incomeTransactions[0];
    const lowestIncome = lowest ? {
      id: lowest.id, description: lowest.description, amount: lowest.amount, date: lowest.date,
      categoryId: lowest.categoryId, type: lowest.type, civilDay: recurringFinancialDay(lowest.recurringOrigin),
    } : null;

    // Savings rate trend (per month)
    const savingsRateTrend = monthlyData.map((m) => ({
      month: m.month,
      monthKey: m.monthKey,
      rate: m.savingsRate,
    }));

    // Ticket médio (average expense per transaction/purchase)
    const totalExpenseCount = expenseTransactions.length + allPurchases.length;
    const totalExpenseAmount = expenseTransactions.reduce((s, t) => s + t.amount, 0)
      + allPurchases.reduce((s, p) => s + p.totalAmount, 0);
    const ticketMedio = totalExpenseCount > 0 ? totalExpenseAmount / totalExpenseCount : 0;

    return NextResponse.json({
      monthlyData,
      topExpenseCategory,
      topCategories,
      avgDailySpend,
      dailySpend,
      highestExpense,
      lowestIncome,
      savingsRateTrend,
      ticketMedio,
    });
  } catch (error) {
    console.error('Error fetching reports data:', error);
    return apiErrorResponse(
      'INTERNAL_ERROR',
      translateApiMessage(locale, 'analytics.reportsFetchFailed'),
      500
    );
  }
}
