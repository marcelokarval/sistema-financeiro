import type { Prisma, RecurringTransaction } from "@prisma/client";
import {
  normalizeRecurringDay,
  parseCivilDay,
  recurringPostingDate,
  scheduledDays,
  type CivilDay,
  type RecurringFrequency,
} from "@/lib/recurring-calendar";

export interface RecurringPauseWindow {
  fromDay: CivilDay;
  untilDay: CivilDay | null;
}

interface StoredRecurringPauses {
  pauses: readonly { fromDay: string; untilDay: string }[];
  openPause: { fromDay: string } | null;
}

export function normalizeRecurringPauses(
  snapshot: StoredRecurringPauses,
  closingDay?: CivilDay,
): { windows: RecurringPauseWindow[]; closing: { fromDay: CivilDay; untilDay: CivilDay } | null } | null {
  const windows: RecurringPauseWindow[] = [];
  for (const pause of snapshot.pauses) {
    const fromDay = parseCivilDay(pause.fromDay);
    const untilDay = parseCivilDay(pause.untilDay);
    if (!fromDay || !untilDay || untilDay < fromDay) return null;
    windows.push({ fromDay, untilDay });
  }
  if (!snapshot.openPause) return { windows, closing: null };

  const fromDay = parseCivilDay(snapshot.openPause.fromDay);
  if (!fromDay) return null;
  if (closingDay === undefined) {
    windows.push({ fromDay, untilDay: null });
    return { windows, closing: null };
  }

  const untilDay = parseCivilDay(closingDay);
  if (!untilDay || untilDay < fromDay) return null;
  // A visão e a escrita do fechamento usam o mesmo intervalo semiaberto.
  const closing = { fromDay, untilDay };
  windows.push(closing);
  return { windows, closing };
}

interface ScheduleSegment {
  from: CivilDay;
  anchor: CivilDay;
  frequency: RecurringFrequency;
}

interface RetainedSegment extends ScheduleSegment {
  until: CivilDay;
}

export interface RecurringScheduleView {
  readonly active: boolean;
  readonly cursor: CivilDay;
  readonly pauses: readonly RecurringPauseWindow[];
  readonly retained: readonly RetainedSegment[];
  readonly current: ScheduleSegment;
  readonly legacyFloor: CivilDay | null;
  readonly source: { readonly id: string; readonly revision: number; readonly cursorMs: number };
}

interface EffectiveDayOptions {
  fromInclusive?: CivilDay;
  consumed?: ReadonlySet<CivilDay>;
  limit: number;
}

export const LAST_RECURRING_DAY = "9999-12-31" as CivilDay;
const frequencies: readonly string[] = ["WEEKLY", "BIWEEKLY", "MONTHLY", "QUARTERLY", "YEARLY"];

export function isRecurringFrequency(value: unknown): value is RecurringFrequency {
  return typeof value === "string" && frequencies.includes(value);
}

export function recurringCursorDay(row: RecurringTransaction): CivilDay | null {
  return normalizeRecurringDay(row.nextDate, row.scheduleAnchorDay === null ? "legacy" : "bahia");
}

export function recurringLegacyFloor(row: RecurringTransaction): CivilDay | null {
  if (row.legacyFloorDay !== null) return parseCivilDay(row.legacyFloorDay);
  return row.scheduleAnchorDay === null ? recurringCursorDay(row) : null;
}

function readRetainedSegments(value: string | null): RetainedSegment[] | null {
  if (value === null) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed)) return null;

  const segments: RetainedSegment[] = [];
  for (const segment of parsed as unknown[]) {
    if (!segment || typeof segment !== "object") return null;
    const { from, until, anchor, frequency } = segment as Record<string, unknown>;
    const startDay = parseCivilDay(from);
    const endDay = parseCivilDay(until);
    const anchorDay = parseCivilDay(anchor);
    if (!startDay || !endDay || !anchorDay || !isRecurringFrequency(frequency) ||
      startDay >= endDay || (segments.length > 0 && segments[segments.length - 1].until > startDay)) return null;
    segments.push({ from: startDay, until: endDay, anchor: anchorDay, frequency });
  }
  return segments;
}

export function readRecurringSchedule(
  row: RecurringTransaction,
  pauses: readonly RecurringPauseWindow[],
): RecurringScheduleView | null {
  const cursor = recurringCursorDay(row);
  const anchor = row.scheduleAnchorDay === null ? cursor : parseCivilDay(row.scheduleAnchorDay);
  const frequency = row.pausedPreviousFrequency ?? row.frequency;
  const retained = readRetainedSegments(row.retainedScheduleJson);
  const legacyFloor = recurringLegacyFloor(row);
  if (!cursor || !anchor || !isRecurringFrequency(frequency) || retained === null ||
    (retained.length > 0 && retained[retained.length - 1].until > anchor) ||
    (row.legacyFloorDay !== null && legacyFloor === null)) return null;

  return {
    active: row.isActive, cursor, pauses, retained, legacyFloor,
    current: { from: anchor, anchor, frequency },
    source: { id: row.id, revision: row.revision, cursorMs: row.nextDate.getTime() },
  };
}

function previousCivilDay(day: CivilDay): CivilDay | null {
  const date = new Date(`${day}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return parseCivilDay(date.toISOString().split("T")[0]);
}

export function effectiveRecurringDays(
  schedule: RecurringScheduleView,
  toInclusive: CivilDay,
  { fromInclusive, consumed, limit }: EffectiveDayOptions,
): CivilDay[] {
  if (!schedule.active || !Number.isInteger(limit) || limit <= 0) return [];
  const from = fromInclusive && fromInclusive > schedule.cursor ? fromInclusive : schedule.cursor;
  const pauseWindows = schedule.pauses.map(({ fromDay, untilDay }) => ({ from: fromDay, until: untilDay }));
  const days: CivilDay[] = [];
  for (const segment of [...schedule.retained, { ...schedule.current, until: null }]) {
    const to = segment.until && segment.until <= toInclusive ? previousCivilDay(segment.until) : toInclusive;
    if (!to || to < from || to < segment.from) continue;
    for (const day of scheduledDays({
      active: true, cursor: segment.from, anchor: segment.anchor, frequency: segment.frequency, pauseWindows,
    }, to, { fromInclusive: from, consumed, limit: limit - days.length })) days.push(day);
    if (days.length === limit) break;
  }
  return days;
}

interface PersistedSchedule {
  nextDate: Date;
  scheduleAnchorDay: CivilDay;
  legacyFloorDay: CivilDay | null;
  retainedScheduleJson: string | null;
}

function writeSchedule(
  cursor: CivilDay,
  anchor: CivilDay,
  floor: CivilDay | null,
  retained: readonly RetainedSegment[],
): PersistedSchedule | null {
  const nextDate = recurringPostingDate(cursor);
  if (!nextDate) return null;
  const pending = retained.filter(segment => segment.until > cursor);
  return {
    nextDate, scheduleAnchorDay: anchor, legacyFloorDay: floor,
    retainedScheduleJson: pending.length ? JSON.stringify(pending) : null,
  };
}

export function changeRecurringFrequency(
  schedule: RecurringScheduleView,
  cutoff: CivilDay,
  consumed: ReadonlySet<CivilDay>,
): PersistedSchedule | null {
  const active = { ...schedule, active: true };
  const [anchor] = effectiveRecurringDays(active, LAST_RECURRING_DAY, { fromInclusive: cutoff, consumed, limit: 1 });
  if (!anchor) return null;
  const dayBeforeCutoff = previousCivilDay(cutoff);
  const [firstPending] = dayBeforeCutoff ? effectiveRecurringDays(active, dayBeforeCutoff, { consumed, limit: 1 }) : [];

  // Cada grade anterior conserva os dias que governava; o corte é exclusivo.
  const retained: RetainedSegment[] = [];
  for (const segment of [...schedule.retained, { ...schedule.current, until: cutoff }]) {
    const until = segment.until < cutoff ? segment.until : cutoff;
    if (segment.from < until) retained.push({ ...segment, until });
  }
  return writeSchedule(firstPending ?? anchor, anchor, schedule.legacyFloor, retained);
}

declare const advanceBrand: unique symbol;
export interface RecurringAdvance {
  readonly [advanceBrand]: true;
  readonly nextEffectiveDay: CivilDay;
}

const advanceWrites = new WeakMap<RecurringAdvance, {
  source: RecurringScheduleView["source"];
  selectedDay: CivilDay;
  write: PersistedSchedule;
}>();

export function planRecurringAdvance(
  schedule: RecurringScheduleView,
  selectedDay: CivilDay,
  consumed: ReadonlySet<CivilDay>,
): RecurringAdvance | null {
  const [first, nextEffectiveDay] = effectiveRecurringDays(schedule, LAST_RECURRING_DAY, { limit: 2, consumed });
  if (first !== selectedDay || !nextEffectiveDay) return null;
  const write = writeSchedule(nextEffectiveDay, schedule.current.anchor, schedule.legacyFloor, schedule.retained);
  if (!write) return null;
  const advance = Object.freeze({ nextEffectiveDay }) as RecurringAdvance;
  advanceWrites.set(advance, { source: { ...schedule.source }, selectedDay, write });
  return advance;
}

export async function persistRecurringAdvance(
  tx: Prisma.TransactionClient,
  expected: RecurringTransaction,
  advance: RecurringAdvance,
): Promise<boolean> {
  const plan = advanceWrites.get(advance);
  if (!plan || expected.id !== plan.source.id || expected.revision !== plan.source.revision ||
    expected.nextDate.getTime() !== plan.source.cursorMs || !expected.isActive) return false;

  const result = await tx.recurringTransaction.updateMany({
    where: { id: expected.id, revision: expected.revision, nextDate: expected.nextDate, isActive: true },
    data: plan.write,
  });
  return result.count === 1;
}

export type RecurringIssue = "INVALID_SCHEDULE" | "INVALID_AMOUNT" | "INVALID_TYPE" |
  "INVALID_CATEGORY" | "INVALID_ACCOUNT" | "INVALID_CARD";

export function isRecurringType(type: unknown): type is "INCOME" | "EXPENSE" {
  return type === "INCOME" || type === "EXPENSE";
}

export function recurringMissingLinks(row: RecurringTransaction): Array<"category" | "account" | "card"> {
  const links: Array<"category" | "account" | "card"> = [];
  if (row.expectedCategoryId !== null && row.categoryId !== row.expectedCategoryId) links.push("category");
  if (row.expectedAccountId !== null && row.accountId !== row.expectedAccountId) links.push("account");
  if (row.expectedCardId !== null && row.cardId !== row.expectedCardId) links.push("card");
  return links;
}

export async function validateRecurringPosting(
  tx: Prisma.TransactionClient,
  row: RecurringTransaction,
): Promise<RecurringIssue | null> {
  if (!readRecurringSchedule(row, [])) return "INVALID_SCHEDULE";
  if (!isRecurringType(row.type)) return "INVALID_TYPE";
  if (!Number.isFinite(row.amount) || row.amount <= 0) return "INVALID_AMOUNT";
  const lost = recurringMissingLinks(row);
  if (lost.includes("category")) return "INVALID_CATEGORY";
  if (row.categoryId !== null) {
    const category = await tx.category.findUnique({ where: { id: row.categoryId }, select: { type: true, isActive: true } });
    if (!category?.isActive || category.type !== row.type) return "INVALID_CATEGORY";
  }
  if (lost.includes("account")) return "INVALID_ACCOUNT";
  if (row.accountId !== null) {
    const account = await tx.account.findUnique({ where: { id: row.accountId }, select: { balance: true, isActive: true } });
    const delta = row.type === "INCOME" ? row.amount : -row.amount;
    if (!account?.isActive || !Number.isFinite(account.balance) || !Number.isFinite(account.balance + delta)) return "INVALID_ACCOUNT";
  }
  if (lost.includes("card")) return "INVALID_CARD";
  if (row.cardId !== null) {
    const card = await tx.card.findUnique({ where: { id: row.cardId }, select: { isActive: true } });
    if (!card?.isActive) return "INVALID_CARD";
  }
  return null;
}
