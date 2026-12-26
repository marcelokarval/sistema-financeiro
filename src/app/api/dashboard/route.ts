import { NextResponse, NextRequest } from "next/server";
import { db } from "@/lib/db";
import { parseCivilDateEnd, parseCivilDateStart } from "@/lib/api-validation";
import { bahiaToday } from "@/lib/recurring-calendar";
import {
  assertValidRecurringDays, civilMonthEdge, monthKeysBetween, transactionDayBoundary,
  transactionDayWhere, transactionMonthKey, transactionOrigin, unionPeriodKeys, withTransactionDay,
} from "@/lib/transaction-day";
import {
  apiErrorResponse,
  formatServerMonthLabel,
  resolveRequestLocale,
  toMonthKey,
  translateApiMessage,
} from "@/lib/server-i18n";

// GET /api/dashboard - Aggregated dashboard data with optional date range filter
export async function GET(request?: NextRequest) {
  const locale = resolveRequestLocale(request);
  try {
    const searchParams =
      request?.nextUrl?.searchParams ??
      new URL(request?.url ?? "http://localhost").searchParams;
    const fromParam = searchParams.get('from');
    const toParam = searchParams.get('to');

    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    const recurringMonth = bahiaToday(now).slice(0, 7);
    const isCustomRange = fromParam !== null || toParam !== null;
    const rangeStart = fromParam === null ? new Date(currentYear, currentMonth, 1) : parseCivilDateStart(fromParam);
    const rangeEnd = toParam === null ? new Date(currentYear, currentMonth + 1, 0, 23, 59, 59, 999) : parseCivilDateEnd(toParam);
    const firstDay = fromParam === null ? civilMonthEdge(recurringMonth, 0) : rangeStart && transactionDayBoundary(fromParam, rangeStart);
    const lastDay = toParam === null ? civilMonthEdge(recurringMonth, 0, 'end') : rangeEnd && transactionDayBoundary(toParam, rangeEnd);
    if (!rangeStart || !rangeEnd || !firstDay || !lastDay) {
      return apiErrorResponse("INVALID_DATE_FORMAT", translateApiMessage(locale, "errors.invalidDateFormat"), 400);
    }
    if (rangeStart > rangeEnd || firstDay > lastDay) {
      return apiErrorResponse("INVALID_DATE_RANGE", translateApiMessage(locale, "errors.invalidDateRange"), 400);
    }

    const trendStart = new Date(rangeStart.getFullYear(), rangeStart.getMonth(), 1);
    const recurringTrendStart = civilMonthEdge(firstDay.slice(0, 7), 0);
    const range = transactionDayWhere({ civil: { gte: firstDay, lte: lastDay }, legacy: { gte: rangeStart, lte: rangeEnd } });
    const trendRange = transactionDayWhere({ civil: { gte: recurringTrendStart, lte: lastDay }, legacy: { gte: trendStart, lte: rangeEnd } });

    // Run all queries in parallel for performance
    const [
      accounts,
      cards,
      monthIncomeTransactions,
      monthExpenseTransactions,
      monthPurchases,
      recentTransactions,
      recentPurchases,
      monthlyTransactions,
      categoryExpenseTransactions,
      monthlyPurchases,
      categoryExpensePurchases,
      allBudgetGoals,
    ] = await db.$transaction(async tx => {
      // Recentes e tendência leem todos os tipos (inclusive transferências).
      await assertValidRecurringDays(tx, {});
      return Promise.all([
      // 1. All accounts for totalBalance and accountBalances
      tx.account.findMany({
        where: { isActive: true },
        select: { id: true, name: true, color: true, balance: true },
      }),

      // 2. Active credit cards only; legacy debit balances are not credit.
      tx.card.findMany({
        where: { isActive: true, type: "CREDIT" },
        select: {
          id: true,
          creditLimit: true,
          currentBalance: true,
        },
      }),

      // 3. Income transactions in date range
      tx.transaction.aggregate({
        where: { AND: [{ type: "INCOME" }, range] },
        _sum: { amount: true },
      }),

      // 4. Expense transactions in date range
      tx.transaction.aggregate({
        where: { AND: [{ type: "EXPENSE" }, range] },
        _sum: { amount: true },
      }),

      // 5. Purchases in date range
      tx.purchase.aggregate({
        where: {
          date: { gte: rangeStart, lte: rangeEnd },
        },
        _sum: { totalAmount: true },
      }),

      // 6. Recent 10 transactions (filtered by date range if custom)
      tx.transaction.findMany({
        take: 10,
        orderBy: { date: "desc" },
        where: isCustomRange ? range : undefined,
        include: {
          category: true,
          account: true,
          card: true,
          recurringOrigin: transactionOrigin,
        },
      }),

      // 7. Recent 10 purchases (filtered by date range if custom)
      tx.purchase.findMany({
        take: 10,
        orderBy: { date: "desc" },
        where: isCustomRange ? { date: { gte: rangeStart, lte: rangeEnd } } : undefined,
        include: {
          items: { orderBy: { createdAt: "asc" } },
          card: true,
          category: true,
        },
      }),

      // 8. Transactions for monthly trend (from trendStart to rangeEnd)
      tx.transaction.findMany({
        where: trendRange,
        select: {
          type: true,
          amount: true,
          date: true,
          recurringOrigin: transactionOrigin,
        },
      }),

      // 9. Expense transactions grouped by category in date range
      tx.transaction.findMany({
        where: { AND: [{ type: "EXPENSE", categoryId: { not: null } }, range] },
        select: {
          categoryId: true,
          amount: true,
        },
      }),

      // 10. Purchases for monthly trend (from trendStart to rangeEnd)
      tx.purchase.findMany({
        where: {
          date: {
            gte: trendStart,
            lte: rangeEnd,
          },
        },
        select: {
          totalAmount: true,
          date: true,
        },
      }),

      // 11. Purchases grouped by category in date range
      tx.purchase.findMany({
        where: {
          date: { gte: rangeStart, lte: rangeEnd },
          categoryId: { not: null },
        },
        select: {
          categoryId: true,
          totalAmount: true,
        },
      }),

      // 12. All budget goals with category
      tx.budgetGoal.findMany({
        include: { category: true },
        orderBy: { createdAt: "desc" },
      }),
      ]);
    });

    // Calculate totals
    const totalBalance = accounts.reduce((sum, acc) => sum + acc.balance, 0);
    const totalCardBalance = cards.reduce((sum, card) => sum + card.currentBalance, 0);
    const totalCardLimit = cards.reduce((sum, card) => sum + card.creditLimit, 0);
    const monthIncome = monthIncomeTransactions._sum.amount || 0;
    const expenseTransactions = monthExpenseTransactions._sum.amount ?? 0;
    const expensePurchases = monthPurchases._sum.totalAmount ?? 0;
    const monthExpense = expenseTransactions + expensePurchases;

    // Account balances
    const accountBalances = accounts.map((acc) => ({
      accountId: acc.id,
      accountName: acc.name,
      accountColor: acc.color,
      balance: acc.balance,
    }));

    // Monthly trend - trim leading empty months for long ranges (> 12 months) while preserving full totals
    const transactionsByMonth = Map.groupBy(monthlyTransactions, transactionMonthKey);
    const purchasesByMonth = Map.groupBy(monthlyPurchases, p => toMonthKey(p.date));
    const localMonthKeys = monthKeysBetween(toMonthKey(trendStart), toMonthKey(rangeEnd));
    const recurringMonthKeys = monthKeysBetween(recurringTrendStart.slice(0, 7), lastDay.slice(0, 7));
    let trendKeys = unionPeriodKeys(localMonthKeys, recurringMonthKeys);
    if (Math.max(localMonthKeys.length, recurringMonthKeys.length) > 12) {
      const firstActiveMonth = trendKeys.find(key => transactionsByMonth.has(key) || purchasesByMonth.has(key));
      trendKeys = firstActiveMonth ? trendKeys.filter(key => key >= firstActiveMonth) : trendKeys.slice(-1);
    }

    // Monthly trend - iterate through each month in the effective trend range
    const monthlyTrend: {
      month: string;
      monthKey: string;
      income: number;
      expense: number;
    }[] = [];
    for (const key of trendKeys) {
      const monthLabel = formatServerMonthLabel(new Date(`${key}-01`), locale, { month: "short", year: "2-digit", timeZone: "UTC" });
      const monthTxns = transactionsByMonth.get(key) ?? [];
      const monthPurchasesInPeriod = purchasesByMonth.get(key) ?? [];

      const income = monthTxns
        .filter((t) => t.type === "INCOME")
        .reduce((sum, t) => sum + t.amount, 0);

      const txnExpense = monthTxns
        .filter((t) => t.type === "EXPENSE")
        .reduce((sum, t) => sum + t.amount, 0);

      const purchaseExpense = monthPurchasesInPeriod.reduce(
        (sum, p) => sum + p.totalAmount,
        0
      );

      monthlyTrend.push({
        month: monthLabel,
        monthKey: key,
        income,
        expense: txnExpense + purchaseExpense,
      });
    }

    // Expense by category - within date range (includes both transactions and purchases)
    const allCategoryIds = [
      ...new Set([
        ...categoryExpenseTransactions.map((t) => t.categoryId!),
        ...categoryExpensePurchases.map((p) => p.categoryId!),
      ]),
    ];
    const expenseByCategory: {
      categoryId: string;
      categoryName: string;
      categoryColor: string;
      total: number;
    }[] = [];

    if (allCategoryIds.length > 0) {
      const categories = await db.category.findMany({
        where: { id: { in: allCategoryIds } },
        select: { id: true, name: true, color: true },
      });

      for (const catId of allCategoryIds) {
        const cat = categories.find((c) => c.id === catId);
        if (!cat) continue;

        const txnTotal = categoryExpenseTransactions
          .filter((t) => t.categoryId === catId)
          .reduce((sum, t) => sum + t.amount, 0);

        const purchaseTotal = categoryExpensePurchases
          .filter((p) => p.categoryId === catId)
          .reduce((sum, p) => sum + p.totalAmount, 0);

        expenseByCategory.push({
          categoryId: cat.id,
          categoryName: cat.name,
          categoryColor: cat.color,
          total: txnTotal + purchaseTotal,
        });
      }

      // Sort by total descending
      expenseByCategory.sort((a, b) => b.total - a.total);
    }

    // Budget goal stats
    const activeGoals = allBudgetGoals.filter((g) => !g.isCompleted).length;
    const completedGoals = allBudgetGoals.filter((g) => g.isCompleted).length;
    const budgetGoals = allBudgetGoals.slice(0, 3).map((g) => ({
      id: g.id,
      name: g.name,
      targetAmount: g.targetAmount,
      currentAmount: g.currentAmount,
      isCompleted: g.isCompleted,
      category: g.category ? { id: g.category.id, name: g.category.name, color: g.category.color } : null,
    }));

    return NextResponse.json({
      totalBalance,
      totalCardBalance,
      totalCardLimit,
      monthIncome,
      monthExpense,
      expenseTransactions,
      expensePurchases,
      recentTransactions: recentTransactions.map(withTransactionDay),
      recentPurchases,
      expenseByCategory,
      monthlyTrend,
      accountBalances,
      activeGoals,
      completedGoals,
      budgetGoals,
    });
  } catch (error) {
    console.error("Error fetching dashboard data:", error);
    return apiErrorResponse(
      "INTERNAL_ERROR",
      translateApiMessage(locale, "analytics.dashboardFetchFailed"),
      500
    );
  }
}
