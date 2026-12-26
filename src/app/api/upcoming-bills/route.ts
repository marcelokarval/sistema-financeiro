import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { activeConsortium, activePlan, dueDay, dueOrder, localDay, openStatuses } from '@/lib/quiet-due';
import { computeEndOfWeek, resolveCardDueDate } from '@/lib/api-validation';
import {
  apiErrorResponse,
  resolveRequestLocale,
  translateApiMessage,
} from '@/lib/server-i18n';

export async function GET(request?: NextRequest) {
  const locale = resolveRequestLocale(request);
  try {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const today = localDay(now);

    // End of this week (Sunday)
    const endOfWeek = computeEndOfWeek(now);

    // End of this month
    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

    // 30 days from now
    const in30Days = new Date(now);
    in30Days.setDate(in30Days.getDate() + 30);
    in30Days.setHours(23, 59, 59, 999);

    // ─── Parallel fetches ──────────────────────────────────────────
    const [
      pendingInstallments,
      pendingConsortiumInstallments,
      activeCards,
      recurringTransactions,
    ] = await Promise.all([
      // 1. Pending installments due within 30 days
      db.installment.findMany({
        where: {
          status: { in: openStatuses },
          installmentPlan: activePlan,
          dueDate: { lte: in30Days },
        },
        include: {
          installmentPlan: {
            select: { description: true, type: true, installmentCount: true, status: true },
          },
        },
        orderBy: dueOrder,
      }),

      // 2. Pending consortium installments due within 30 days
      db.consortiumInstallment.findMany({
        where: {
          status: { in: openStatuses },
          consortium: activeConsortium,
          dueDate: { lte: in30Days },
        },
        include: {
          consortium: { select: { description: true, installmentCount: true, status: true } },
        },
        orderBy: dueOrder,
      }),

      // 3. Active credit cards (to calculate closing/due dates)
      db.card.findMany({
        where: { isActive: true, type: 'CREDIT' },
        orderBy: { dueDay: 'asc' },
      }),

      // 4. Active recurring expenses with nextDate within 30 days
      db.recurringTransaction.findMany({
        where: {
          isActive: true,
          type: 'EXPENSE',
          nextDate: { lte: in30Days },
        },
        orderBy: { nextDate: 'asc' },
      }),
    ]);

    // ─── Normalize bills into unified array ────────────────────────
    type Bill = {
      id: string;
      recordId: string;
      childId?: string;
      installmentNumber?: number;
      installmentCount?: number;
      parentStatus?: string;
      type: 'installment' | 'consortium' | 'card' | 'recurring';
      title: string;
      amount: number;
      dueDate: string;
      daysUntilDue: number;
      status: 'overdue' | 'urgent' | 'upcoming' | 'later';
      source: string;
    };

    const bills: Bill[] = [];

    function addBill(date: Date, bill: Omit<Bill, 'dueDate' | 'daysUntilDue' | 'status'>) {
      const daysUntilDue = dueDay(date) - today;
      // Midnight UTC on day 31 may still fall within the local query window.
      if (daysUntilDue > 30) return;
      const status = daysUntilDue < 0 ? 'overdue' : daysUntilDue <= 3 ? 'urgent' : daysUntilDue <= 7 ? 'upcoming' : 'later';
      bills.push({ ...bill, dueDate: date.toISOString(), daysUntilDue, status });
    }

    // 1. Installments
    for (const inst of pendingInstallments) {
      addBill(inst.dueDate, {
        id: inst.id,
        recordId: inst.installmentPlanId,
        childId: inst.id,
        installmentNumber: inst.number,
        installmentCount: inst.installmentPlan.installmentCount,
        parentStatus: inst.installmentPlan.status,
        type: 'installment',
        title: inst.installmentPlan.description,
        amount: inst.amount,
        source: inst.installmentPlan.type || translateApiMessage(locale, 'bills.installmentSource'),
      });
    }

    // 2. Consortium installments
    for (const ci of pendingConsortiumInstallments) {
      addBill(ci.dueDate, {
        id: ci.id,
        recordId: ci.consortiumId,
        childId: ci.id,
        installmentNumber: ci.number,
        installmentCount: ci.consortium.installmentCount,
        parentStatus: ci.consortium.status,
        type: 'consortium',
        title: ci.consortium.description,
        amount: ci.amount,
        source: translateApiMessage(locale, 'bills.consortiumSource'),
      });
    }

    // 3. Credit cards - closing date = when statement closes, due day = when payment is due
    // We show the payment due date as the "bill"
    for (const card of activeCards) {
      if (card.currentBalance <= 0) continue;

      const dueDateThisMonth = resolveCardDueDate(
        now.getFullYear(),
        now.getMonth(),
        card.dueDay,
        todayStart
      );

      addBill(dueDateThisMonth, {
        id: `card-${card.id}`,
        recordId: card.id,
        type: 'card',
        title: translateApiMessage(locale, 'bills.cardBillTitle', { name: card.name }),
        amount: card.currentBalance,
        source: `${card.brand} ****${card.lastFourDigits}`,
      });
    }

    // 4. Recurring transactions
    for (const rt of recurringTransactions) {
      addBill(rt.nextDate, {
        id: rt.id,
        recordId: rt.id,
        type: 'recurring',
        title: rt.description,
        amount: rt.amount,
        source: translateApiMessage(locale, 'bills.recurringSource'),
      });
    }

    // Stable sort preserves dueOrder for installments on the same civil day.
    bills.sort((a, b) => a.daysUntilDue - b.daysUntilDue);

    // ─── Calculate summary ─────────────────────────────────────────
    const overdueBills = bills.filter((b) => b.status === 'overdue');
    const urgentBills = bills.filter((b) => b.status === 'urgent');
    const upcomingBills = bills.filter((b) => b.status === 'upcoming');
    const laterBills = bills.filter((b) => b.status === 'later');

    // This week: due by end of week (overdue + urgent + some upcoming)
    const thisWeekBills = bills.filter((b) => b.daysUntilDue <= localDay(endOfWeek) - today);

    // This month: due by end of month
    const thisMonthBills = bills.filter((b) => b.daysUntilDue <= localDay(endOfMonth) - today);

    const summary = {
      thisWeek: {
        count: thisWeekBills.length,
        amount: Math.round(thisWeekBills.reduce((s, b) => s + b.amount, 0) * 100) / 100,
      },
      thisMonth: {
        count: thisMonthBills.length,
        amount: Math.round(thisMonthBills.reduce((s, b) => s + b.amount, 0) * 100) / 100,
      },
      totalAmount: Math.round(bills.reduce((s, b) => s + b.amount, 0) * 100) / 100,
      overdueCount: overdueBills.length,
      urgentCount: urgentBills.length,
      upcomingCount: upcomingBills.length,
      laterCount: laterBills.length,
    };

    return NextResponse.json({ bills, summary });
  } catch (error) {
    console.error('Erro ao buscar próximos pagamentos:', error);
    return apiErrorResponse(
      'INTERNAL_ERROR',
      translateApiMessage(locale, 'bills.fetchFailed'),
      500
    );
  }
}
