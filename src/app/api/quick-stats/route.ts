import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { bahiaToday } from "@/lib/recurring-calendar";
import { monthKeysBetween, readTransactionSnapshot, recurringMonthRange, transactionDayWhere, transactionMonthKey, transactionOrigin, unionPeriodKeys } from "@/lib/transaction-day";
import {
  apiErrorResponse,
  resolveRequestLocale,
  toMonthKey,
  translateApiMessage,
} from "@/lib/server-i18n";

// GET /api/quick-stats — compact financial summary with sparkline data
export async function GET(request?: NextRequest) {
  const locale = resolveRequestLocale(request);
  try {
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    // Date range: last 6 months (including current)
    const rangeStart = new Date(currentYear, currentMonth - 5, 1);
    const rangeEnd = new Date(currentYear, currentMonth + 1, 0, 23, 59, 59, 999);
    const localMonth = toMonthKey(now);
    const recurringMonth = bahiaToday(now).slice(0, 7);
    const civil = recurringMonthRange(recurringMonth, -5);
    const range = transactionDayWhere({ civil, legacy: { gte: rangeStart, lte: rangeEnd } });
    const scope = { type: { in: ["INCOME", "EXPENSE"] } };

    // Run all queries in parallel
    const [
      accounts,
      cards,
      investments,
      savingsGoals,
      allTransactions,
      allPurchases,
      investmentTransactions,
    ] = await readTransactionSnapshot(db, scope, tx => Promise.all([
      // Active accounts
      tx.account.findMany({
        where: { isActive: true },
        select: { balance: true },
      }),

      // Active credit cards
      tx.card.findMany({
        where: { isActive: true, type: "CREDIT" },
        select: { id: true, currentBalance: true, creditLimit: true },
      }),

      // Active investments
      tx.investment.findMany({
        where: { isActive: true },
        select: { currentBalance: true },
      }),

      // Savings goals
      tx.savingsGoal.findMany({
        select: { currentAmount: true },
      }),

      // Transactions in last 6 months
      tx.transaction.findMany({
        where: { AND: [scope, range] },
        select: { type: true, amount: true, date: true, cardId: true, recurringOrigin: transactionOrigin },
      }),

      // Purchases in last 6 months
      tx.purchase.findMany({
        where: {
          date: { gte: rangeStart, lte: rangeEnd },
        },
        select: { totalAmount: true, date: true, cardId: true },
      }),

      // Investment transactions in last 6 months (for historical balance reconstruction)
      tx.investmentTransaction.findMany({
        where: {
          investment: { isActive: true },
          date: { gte: rangeStart, lte: rangeEnd },
        },
        select: { type: true, amount: true, date: true },
      }),
    ]));

    // --- Current totals ---
    const totalBalance = accounts.reduce((sum, a) => sum + a.balance, 0);
    const cardDebt = cards.reduce((sum, c) => sum + c.currentBalance, 0);
    const totalInvestments = investments.reduce((sum, i) => sum + i.currentBalance, 0);
    const totalSavingsGoals = savingsGoals.reduce((sum, s) => sum + s.currentAmount, 0);
    const netWorth = totalBalance + totalInvestments + totalSavingsGoals - cardDebt;

    const localTransactions = allTransactions.filter(t => t.recurringOrigin === null);
    const localBuckets = Map.groupBy(localTransactions, transactionMonthKey);
    const recurringBuckets = Map.groupBy(allTransactions.filter(t => t.recurringOrigin !== null), transactionMonthKey);
    const purchases = Map.groupBy(allPurchases, p => toMonthKey(p.date));
    const localKeys = monthKeysBetween(toMonthKey(rangeStart), localMonth);
    const recurringKeys = monthKeysBetween(civil.gte.slice(0, 7), recurringMonth);
    const monthKeys = unionPeriodKeys(localKeys, recurringKeys);
    const flow = (localKey: string, recurringKey: string) => {
      const rows = [...(localBuckets.get(localKey) ?? []), ...(recurringBuckets.get(recurringKey) ?? [])];
      return {
        income: rows.filter(row => row.type === "INCOME").reduce((sum, row) => sum + row.amount, 0),
        expense: rows.filter(row => row.type === "EXPENSE").reduce((sum, row) => sum + row.amount, 0)
          + (purchases.get(localKey) ?? []).reduce((sum, row) => sum + row.totalAmount, 0),
      };
    };
    const monthlyData = monthKeys.map(key => flow(key, key));
    const currentMonthData = flow(localMonth, recurringMonth);
    const lastMonthData = flow(localKeys[localKeys.length - 2], recurringKeys[recurringKeys.length - 2]);
    const monthlyIncome = currentMonthData.income;
    const monthlyExpense = currentMonthData.expense;
    const monthlySavings = monthlyIncome - monthlyExpense;
    const savingsRate = monthlyIncome > 0 ? (monthlySavings / monthlyIncome) * 100 : 0;

    // --- Sparklines ---
    // Reconstruct backwards; the final point is today's net worth regardless of the union length.
    const balanceSparkline = new Array<number>(monthlyData.length);
    let runningBalance = netWorth;
    for (let i = monthlyData.length - 1; i >= 0; i--) {
      balanceSparkline[i] = Math.round(runningBalance * 100) / 100;
      runningBalance -= monthlyData[i].income - monthlyData[i].expense;
    }

    const incomeSparkline = monthlyData.map((m) =>
      Math.round(m.income * 100) / 100
    );
    const expenseSparkline = monthlyData.map((m) =>
      Math.round(m.expense * 100) / 100
    );

    const monthlySavingsHistory = monthlyData.map((m) =>
      Math.round((m.income - m.expense) * 100) / 100
    );

    const investmentDelta = (type: string, amount: number) =>
      type === "VENDA" || type === "TAXA" ? -amount : amount;

    const investmentsHistory = localKeys.map((_, i) => {
      if (i === 5) return Math.round(totalInvestments * 100) / 100;
      const mEnd = new Date(currentYear, currentMonth - 5 + i + 1, 0, 23, 59, 59, 999);
      const afterDelta = investmentTransactions
        .filter((t) => t.date > mEnd)
        .reduce((sum, t) => sum + investmentDelta(t.type, t.amount), 0);
      return Math.round(Math.max(0, totalInvestments - afterDelta) * 100) / 100;
    });

    const creditIds = new Set(cards.map(card => card.id));
    const cardDebtHistory = localKeys.map((_, i) => {
      if (i === 5) return Math.round(cardDebt * 100) / 100;
      const mEnd = new Date(currentYear, currentMonth - 5 + i + 1, 0, 23, 59, 59, 999);
      const laterCardPurchases = allPurchases
        .filter((p) => p.cardId !== null && creditIds.has(p.cardId) && p.date > mEnd)
        .reduce((sum, p) => sum + p.totalAmount, 0);
      const laterCardExpenses = localTransactions
        .filter((t) => t.cardId !== null && creditIds.has(t.cardId) && t.type === "EXPENSE" && t.date > mEnd)
        .reduce((sum, t) => sum + t.amount, 0);
      return Math.round(Math.max(0, cardDebt - laterCardPurchases - laterCardExpenses) * 100) / 100;
    });

    // --- Changes (% vs last month) ---
    const incomeVsLastMonth =
      lastMonthData.income > 0
        ? ((currentMonthData.income - lastMonthData.income) / lastMonthData.income) * 100
        : currentMonthData.income > 0
        ? 100
        : 0;

    const expenseVsLastMonth =
      lastMonthData.expense > 0
        ? ((currentMonthData.expense - lastMonthData.expense) / lastMonthData.expense) * 100
        : currentMonthData.expense > 0
        ? 100
        : 0;

    const lastMonthSavings = lastMonthData.income - lastMonthData.expense;
    const savingsVsLastMonth =
      lastMonthSavings !== 0
        ? ((monthlySavings - lastMonthSavings) / Math.abs(lastMonthSavings)) * 100
        : monthlySavings > 0
        ? 100
        : 0;

    return NextResponse.json({
      flowPeriod: { monthKeys, localMonth, recurringMonth },
      current: {
        totalBalance: Math.round(totalBalance * 100) / 100,
        cardDebt: Math.round(cardDebt * 100) / 100,
        investments: Math.round(totalInvestments * 100) / 100,
        savingsGoals: Math.round(totalSavingsGoals * 100) / 100,
        netWorth: Math.round(netWorth * 100) / 100,
        monthlyIncome: Math.round(monthlyIncome * 100) / 100,
        monthlyExpense: Math.round(monthlyExpense * 100) / 100,
        monthlySavings: Math.round(monthlySavings * 100) / 100,
        savingsRate: Math.round(savingsRate * 10) / 10,
      },
      sparklines: {
        balance: balanceSparkline,
        income: incomeSparkline,
        expense: expenseSparkline,
      },
      changes: {
        incomeVsLastMonth: Math.round(incomeVsLastMonth * 10) / 10,
        expenseVsLastMonth: Math.round(expenseVsLastMonth * 10) / 10,
        savingsVsLastMonth: Math.round(savingsVsLastMonth * 10) / 10,
      },
      monthlySavingsHistory,
      investmentsHistory,
      cardDebtHistory,
    });
  } catch (error) {
    console.error("Erro ao buscar resumo rápido:", error);
    return apiErrorResponse(
      "INTERNAL_ERROR",
      translateApiMessage(locale, "analytics.quickStatsFetchFailed"),
      500
    );
  }
}
