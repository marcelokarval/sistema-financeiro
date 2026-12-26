import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { bahiaToday } from '@/lib/recurring-calendar';
import { monthKeysBetween, readTransactionSnapshot, recurringMonthRange, transactionDayWhere, transactionMonthKey, transactionOrigin, unionPeriodKeys } from '@/lib/transaction-day';
import {
  apiErrorResponse,
  formatServerMonthLabel,
  resolveRequestLocale,
  toMonthKey,
  translateApiMessage,
} from '@/lib/server-i18n';

export async function GET(request?: Request | NextRequest) {
  const locale = resolveRequestLocale(request);
  try {
    const { searchParams } = new URL(request?.url ?? 'http://localhost');
    const monthsParam = searchParams.get('months');
    const months = Math.min(Math.max(parseInt(monthsParam || '6', 10) || 6, 1), 24);

    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();
    const localMonth = toMonthKey(now);
    const recurringMonth = bahiaToday(now).slice(0, 7);
    const legacy = { gte: new Date(currentYear, currentMonth - (months - 1), 1), lte: new Date(currentYear, currentMonth + 1, 0, 23, 59, 59, 999) };
    const civil = recurringMonthRange(recurringMonth, 1 - months);
    const range = transactionDayWhere({ civil, legacy });
    const scope = { type: { in: ['INCOME', 'EXPENSE'] } };

    // ─── Fetch current balances ─────────────────────────────────────
    const [
      accounts,
      cards,
      investments,
      savingsGoals,
      installmentPlans,
      consortiums,
      allTransactions,
      allPurchases,
    ] = await readTransactionSnapshot(db, scope, tx => Promise.all([
      // Accounts: sum of balances
      tx.account.findMany({
        where: { isActive: true },
        select: { id: true, balance: true },
      }),
      // Cards: sum of currentBalance (debt)
      tx.card.findMany({
        where: { isActive: true, type: "CREDIT" },
        select: { id: true, currentBalance: true },
      }),
      // Investments: sum of currentBalance (asset)
      tx.investment.findMany({
        where: { isActive: true },
        select: { id: true, currentBalance: true, investedAmount: true },
      }),
      // SavingsGoals: sum of currentAmount (asset)
      tx.savingsGoal.findMany({
        select: { id: true, currentAmount: true, targetAmount: true },
      }),
      // InstallmentPlans: sum of PENDING and OVERDUE installments
      tx.installmentPlan.findMany({
        where: { isActive: true, status: { notIn: ['COMPLETED', 'CANCELLED'] } },
        select: {
          id: true,
          installments: {
            where: { status: { in: ['PENDING', 'OVERDUE'] } },
            select: { amount: true },
          },
        },
      }),
      // Consortiums: remaining = totalAmount - fundedAmount
      tx.consortium.findMany({
        where: { isActive: true, status: { notIn: ['COMPLETED', 'CANCELLED'] } },
        select: { id: true, totalAmount: true, fundedAmount: true },
      }),
      // Transactions for historical flow estimation (exclude TRANSFER)
      tx.transaction.findMany({
        where: { AND: [scope, range] },
        select: { type: true, amount: true, date: true, recurringOrigin: transactionOrigin },
        orderBy: { date: 'asc' },
      }),
      // Purchases for historical flow estimation
      tx.purchase.findMany({
        where: { date: legacy },
        select: { totalAmount: true, date: true },
        orderBy: { date: 'asc' },
      }),
    ]));

    // ─── Current snapshot ───────────────────────────────────────────
    const accountBalances = accounts.reduce((sum, a) => sum + a.balance, 0);
    const cardDebt = cards.reduce((sum, c) => sum + c.currentBalance, 0);
    const investmentValues = investments.reduce((sum, inv) => sum + inv.currentBalance, 0);
    const savingsValues = savingsGoals.reduce((sum, sg) => sum + sg.currentAmount, 0);

    const installmentDebt = installmentPlans.reduce(
      (sum, ip) => sum + ip.installments.reduce((s, inst) => s + inst.amount, 0),
      0
    );

    const consortiumDebt = consortiums.reduce(
      (sum, c) => sum + Math.max(0, c.totalAmount - c.fundedAmount),
      0
    );

    const currentAssets = accountBalances + investmentValues + savingsValues;
    const currentLiabilities = cardDebt + installmentDebt + consortiumDebt;
    const currentNetWorth = currentAssets - currentLiabilities;

    // ─── Monthly transaction flows ──────────────────────────────────
    // For each past month, compute net flow = income - (expense + purchases)
    const transactionBuckets = Map.groupBy(allTransactions, transactionMonthKey);
    const purchaseBuckets = Map.groupBy(allPurchases, row => toMonthKey(row.date));
    const keys = unionPeriodKeys(monthKeysBetween(toMonthKey(legacy.gte), localMonth), monthKeysBetween(civil.gte.slice(0, 7), recurringMonth));
    const monthlyFlows = keys.map(key => {
      const monthTransactions = transactionBuckets.get(key) ?? [];

      const monthTxnIncome = monthTransactions
        .filter((t) => t.type === 'INCOME')
        .reduce((s, t) => s + t.amount, 0);

      const monthTxnExpense = monthTransactions
        .filter((t) => t.type === 'EXPENSE')
        .reduce((s, t) => s + t.amount, 0);

      const monthPurchaseExpense = (purchaseBuckets.get(key) ?? [])
        .reduce((s, p) => s + p.totalAmount, 0);

      return monthTxnIncome - monthTxnExpense - monthPurchaseExpense;
    });

    // ─── Build monthly data ─────────────────────────────────────────
    // Current month = current net worth
    // Past months = current net worth - cumulative future flows
    const monthlyData: {
      month: string;
      monthKey: string;
      netWorth: number;
      assets: number;
      liabilities: number;
      changePercent: number;
      changeAmount: number;
    }[] = [];
    for (const [i, monthKey] of keys.entries()) {
      const label = formatServerMonthLabel(new Date(`${monthKey}-01`), locale, { month: 'short', year: '2-digit', timeZone: 'UTC' });

      // Net worth for this month: subtract all flows from (month+1) to current
      let netWorth = currentNetWorth;
      for (let j = i + 1; j < keys.length; j++) {
        netWorth -= monthlyFlows[j];
      }

      // Preserve coherent positive liabilities even when historical netWorth <= -currentLiabilities
      const liabilities = netWorth < -currentLiabilities
        ? Math.abs(netWorth)
        : currentLiabilities;
      const assets = Math.max(0, netWorth + liabilities);

      // Change from previous month
      const prevNetWorth = i > 0
        ? (() => {
            let prev = currentNetWorth;
            for (let j = i; j < keys.length; j++) {
              prev -= monthlyFlows[j];
            }
            return prev;
          })()
        : null;

      const changeAmount = prevNetWorth !== null ? netWorth - prevNetWorth : 0;
      const changePercent = prevNetWorth !== null && prevNetWorth !== 0
        ? ((changeAmount / Math.abs(prevNetWorth)) * 100)
        : 0;

      monthlyData.push({
        month: label,
        monthKey,
        netWorth: Math.round(netWorth * 100) / 100,
        assets: Math.round(assets * 100) / 100,
        liabilities: Math.round(liabilities * 100) / 100,
        changePercent: Math.round(changePercent * 100) / 100,
        changeAmount: Math.round(changeAmount * 100) / 100,
      });
    }

    return NextResponse.json({ monthlyData });
  } catch (error) {
    console.error('Erro ao buscar dados de patrimônio:', error);
    return apiErrorResponse(
      'INTERNAL_ERROR',
      translateApiMessage(locale, 'analytics.networthFetchFailed'),
      500
    );
  }
}
