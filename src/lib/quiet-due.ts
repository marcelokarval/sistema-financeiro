import type { Prisma } from "@prisma/client";

const MS_PER_DAY = 86_400_000;

export function localDay(date: Date) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / MS_PER_DAY;
}

// Date-only values are stored at midnight UTC; timestamps follow the local calendar.
export function dueDay(date: Date) {
  return date.getTime() % MS_PER_DAY === 0 ? date.getTime() / MS_PER_DAY : localDay(date);
}

export const openStatuses = ["PENDING", "OVERDUE"];
export const activePlan = { isActive: true, status: { in: ["ACTIVE", "OVERDUE"] } };
export const activeConsortium = { isActive: true, status: { in: ["ACTIVE", "CONTEMPLATED"] } };

export function hasActiveSchedule(parent: { isActive: boolean; status: string }, scope: typeof activePlan) {
  return parent.isActive && scope.status.in.includes(parent.status);
}

// Stable tie-breakers within a civil day, shared with the feed.
export const dueOrder = [
  { dueDate: "asc" }, { number: "asc" }, { id: "asc" },
] satisfies Prisma.InstallmentOrderByWithRelationInput[];

// Only a date-only midnight can sort ahead of an earlier civil day. In that case
// the next distinct instant is the earliest possible timestamp on that day.
// Deduplicate before limiting so simultaneous installments cannot hide it.
export const nextCandidates = {
  where: { status: { in: openStatuses } },
  orderBy: dueOrder,
  distinct: "dueDate",
  take: 2,
  select: { id: true, number: true, dueDate: true, amount: true },
} satisfies Prisma.InstallmentPlan$installmentsArgs;

type Candidate = { id: string; number: number; dueDate: Date; amount: number };

export function nextInstallment([first, second]: Candidate[]) {
  if (!first) return null;
  const next = second && dueDay(second.dueDate) < dueDay(first.dueDate) ? second : first;
  return { id: next.id, dueDate: next.dueDate, amount: next.amount, installmentNumber: next.number };
}
