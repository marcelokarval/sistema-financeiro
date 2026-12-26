import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { toLocalCivilDateKey } from "@/lib/api-validation";
import { bahiaToday } from "@/lib/recurring-calendar";
import { readTransactionSnapshot, recurringMonthRange, transactionDayWhere } from "@/lib/transaction-day";
import {
  apiErrorResponse,
  formatServerCurrencyBRL,
  resolveRequestLocale,
  translateApiMessage,
} from "@/lib/server-i18n";

// GET /api/savings-challenge — Compute savings data for gamified challenges
export async function GET(request?: NextRequest) {
  const locale = resolveRequestLocale(request);

  try {
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    // Date boundaries for current month
    const monthStart = new Date(currentYear, currentMonth, 1);
    const monthEnd = new Date(currentYear, currentMonth + 1, 0, 23, 59, 59, 999);

    // Today boundaries
    const todayStart = new Date(currentYear, currentMonth, now.getDate());
    const todayEnd = new Date(currentYear, currentMonth, now.getDate(), 23, 59, 59, 999);

    // Days in current month
    const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
    const daysElapsed = now.getDate(); // 1-indexed, so today = days elapsed
    const daysRemaining = daysInMonth - daysElapsed;
    const localCutoffDay = toLocalCivilDateKey(now);
    const recurringCutoffDay = bahiaToday(now);
    const activeMonthKey = localCutoffDay.slice(0, 7);
    const recurringMonth = recurringCutoffDay.slice(0, 7);
    const recurringRange = recurringMonthRange(recurringMonth, 0);
    const sameMonth = activeMonthKey === recurringMonth;
    const legacyMonth = { gte: monthStart, lte: monthEnd };
    const legacyToday = { gte: todayStart, lte: todayEnd };
    const activeRange = sameMonth ? transactionDayWhere({ civil: recurringRange, legacy: legacyMonth })
      : { recurringOrigin: { is: null }, date: legacyMonth };
    const todayRange = sameMonth ? transactionDayWhere({ civil: { gte: recurringCutoffDay, lte: recurringCutoffDay }, legacy: legacyToday })
      : { recurringOrigin: { is: null }, date: legacyToday };
    const scope = { type: { in: ["INCOME", "EXPENSE"] } };

    // Parallel fetch: current month transactions + purchases + today's expenses
    const [
      monthIncomeTxns,
      monthExpenseTxns,
      monthPurchases,
      todayExpenseTxns,
      todayPurchases,
      otherMonthTotals,
    ] = await readTransactionSnapshot(db, scope, tx => Promise.all([
      // Current month INCOME transactions
      tx.transaction.aggregate({
        where: { AND: [{ type: "INCOME" }, activeRange] },
        _sum: { amount: true },
      }),
      // Current month EXPENSE transactions
      tx.transaction.aggregate({
        where: { AND: [{ type: "EXPENSE" }, activeRange] },
        _sum: { amount: true },
      }),
      // Current month purchases (all are expenses)
      tx.purchase.aggregate({
        where: { date: legacyMonth },
        _sum: { totalAmount: true },
      }),
      // Today's EXPENSE transactions
      tx.transaction.aggregate({
        where: { AND: [{ type: "EXPENSE" }, todayRange] },
        _sum: { amount: true },
      }),
      // Today's purchases
      tx.purchase.aggregate({
        where: { date: legacyToday },
        _sum: { totalAmount: true },
      }),
      sameMonth ? null : tx.transaction.groupBy({
        by: ["type"], where: { ...scope, recurringOrigin: { is: { financialDay: recurringRange } } }, _sum: { amount: true },
      }),
    ]));

    const income = monthIncomeTxns._sum.amount || 0;
    const totalExpenses = (monthExpenseTxns._sum.amount || 0) + (monthPurchases._sum.totalAmount || 0);
    const todaySpending = (todayExpenseTxns._sum.amount || 0) + (todayPurchases._sum.totalAmount || 0);
    const otherIncome = otherMonthTotals?.find(row => row.type === "INCOME")?._sum.amount ?? 0;
    const otherExpense = otherMonthTotals?.find(row => row.type === "EXPENSE")?._sum.amount ?? 0;

    // Core metrics
    const currentMonthSavings = income - totalExpenses;
    const dailyAverageExpense = daysElapsed > 0 ? totalExpenses / daysElapsed : 0;
    const projectedMonthExpense = dailyAverageExpense * daysInMonth;
    const projectedSavings = income - projectedMonthExpense;
    const savingsRate = income > 0 ? (currentMonthSavings / income) * 100 : 0;

    // --- Challenge targets ---
    // Challenge 1: Spend less today (20% under daily average)
    const dailyTarget = Math.round(dailyAverageExpense * 0.8 * 100) / 100;
    const challenge1Progress = dailyTarget > 0 ? Math.min(todaySpending / dailyTarget * 100, 100) : 0;

    // Challenge 2: Save R$500 this month
    const monthlySavingTarget = 500;
    const challenge2Progress = Math.min(Math.max(currentMonthSavings / monthlySavingTarget * 100, 0), 100);

    // Challenge 3: Keep savings rate above 20%
    const savingsRateTarget = 20;
    const challenge3Progress = Math.min(savingsRate / savingsRateTarget * 100, 100);

    const monthlyTargetFormatted = formatServerCurrencyBRL(monthlySavingTarget, locale);
    const currentSavedFormatted = formatServerCurrencyBRL(Math.max(currentMonthSavings, 0), locale);

    const challengeTargets = [
      {
        id: "daily-spend",
        title: translateApiMessage(locale, "savingsChallenge.targets.dailySpendTitle"),
        description: translateApiMessage(locale, "savingsChallenge.targets.dailySpendDescription", {
          target: formatServerCurrencyBRL(dailyTarget, locale),
        }),
        current: todaySpending,
        target: dailyTarget,
        progress: challenge1Progress,
        unit: "currency",
      },
      {
        id: "monthly-save",
        title: translateApiMessage(locale, "savingsChallenge.targets.monthlySaveTitle", {
          target: monthlyTargetFormatted,
        }),
        description: translateApiMessage(locale, "savingsChallenge.targets.monthlySaveDescription", {
          current: currentSavedFormatted,
          target: monthlyTargetFormatted,
        }),
        current: Math.max(currentMonthSavings, 0),
        target: monthlySavingTarget,
        progress: challenge2Progress,
        unit: "currency",
      },
      {
        id: "savings-rate",
        title: translateApiMessage(locale, "savingsChallenge.targets.savingsRateTitle", {
          target: savingsRateTarget,
        }),
        description: translateApiMessage(locale, "savingsChallenge.targets.savingsRateDescription", {
          rate: savingsRate.toFixed(1),
        }),
        current: savingsRate,
        target: savingsRateTarget,
        progress: challenge3Progress,
        unit: "percent",
      },
    ];

    return NextResponse.json({
      activeMonthKey,
      localCutoffDay,
      recurringCutoffDay,
      otherMonth: sameMonth ? null : { monthKey: recurringMonth, income: otherIncome, expense: otherExpense, savings: otherIncome - otherExpense },
      currentMonthSavings,
      dailyAverageExpense,
      projectedMonthExpense,
      projectedSavings,
      savingsRate,
      daysRemaining,
      daysInMonth,
      daysElapsed,
      income,
      totalExpenses,
      todaySpending,
      dailyTarget,
      challengeTargets,
    });
  } catch (error) {
    console.error("Erro ao carregar dados do desafio de economia:", error);
    return apiErrorResponse(
      "INTERNAL_ERROR",
      translateApiMessage(locale, "savingsChallenge.fetchFailed"),
      500
    );
  }
}
