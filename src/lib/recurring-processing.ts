import { Prisma, type PrismaClient, type RecurringTransaction } from "@prisma/client";
import { bahiaToday, parseCivilDay, recurringPostingDate, type CivilDay } from "@/lib/recurring-calendar";
import {
  effectiveRecurringDays, normalizeRecurringPauses, persistRecurringAdvance, planRecurringAdvance,
  readRecurringSchedule, validateRecurringPosting, type RecurringIssue,
} from "@/lib/recurring-store";

interface RecurringTarget {
  recurringId: string;
  revision: number;
  expectedDay: CivilDay | null;
}

export interface RecurringPreview {
  cutoffDay: CivilDay;
  selection: Array<RecurringTarget & { issue?: RecurringIssue }>;
  remaining: boolean;
}

export interface RecurringCommand {
  commandId: string;
  cutoffDay: CivilDay;
  selection: RecurringTarget[];
}

type RecurringResult = Pick<RecurringTarget, "recurringId" | "expectedDay"> & (
  | { status: "ALREADY_POSTED" }
  | { status: "STALE"; reason: "STALE_SELECTION" }
  | { status: "BLOCKED"; reason: RecurringIssue }
  | { status: "POSTED"; transactionId: string }
);

type ProcessedFacts = { processed: number; results: RecurringResult[]; remaining: boolean };
type StoredOutcome = ({ kind: "PROCESSED" } & ProcessedFacts) | { kind: "CLOSED_CUTOFF" };
export type RecurringReceipt = RecurringCommand & ProcessedFacts & { success: true };
export type RecurringClosure = RecurringCommand & { code: "RECURRING_INTENT_CLOSED" };

export interface RecurringProcessor {
  preview(): Promise<RecurringPreview>;
  confirm(command: RecurringCommand, mode: "initial" | "retry"): Promise<RecurringReceipt | RecurringClosure>;
  lookup(commandId: string): Promise<RecurringReceipt | RecurringClosure | null>;
}

export class RecurringProcessingError extends Error {
  constructor(readonly code: "RECURRING_COMMAND_CONFLICT" | "RECURRING_CUTOFF_MISMATCH" | "RECURRING_BUSY") {
    super(code);
  }
}

function compareLexical(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function compareTargets(a: RecurringTarget, b: RecurringTarget) {
  if (a.expectedDay === b.expectedDay) return compareLexical(a.recurringId, b.recurringId);
  if (a.expectedDay === null) return 1;
  if (b.expectedDay === null) return -1;
  return compareLexical(a.expectedDay, b.expectedDay);
}

export function isRecurringCommandId(id: unknown): id is string {
  return typeof id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function parseRecurringCommand(body: unknown): RecurringCommand | null {
  if (!isRecord(body) || Object.keys(body).length !== 3) return null;
  const { commandId, selection } = body;
  const cutoffDay = parseCivilDay(body.cutoffDay);
  if (!isRecurringCommandId(commandId) || !cutoffDay || !Array.isArray(selection) || !selection.length) return null;

  const targets: RecurringTarget[] = [];
  const ids = new Set<string>();
  for (const item of selection as unknown[]) {
    if (!isRecord(item) || Object.keys(item).length !== 3) return null;
    const { recurringId, revision } = item;
    const expectedDay = parseCivilDay(item.expectedDay);
    if (typeof recurringId !== "string" || !recurringId.trim() || ids.has(recurringId) ||
        typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 0 ||
        (item.expectedDay !== null && !expectedDay)) return null;
    ids.add(recurringId);
    targets.push({ recurringId, revision, expectedDay });
  }
  return { commandId: commandId.toLowerCase(), cutoffDay, selection: targets };
}

type ScheduleRow = RecurringTransaction & { closedJson: string; openDay: string | null; consumedJson: string };

// Uma instrução de leitura dá à prévia um snapshot sem abrir a transação de
// escrita interativa do driver. Os intervalos e tombstones são da mesma leitura.
function readSchedules(tx: Prisma.TransactionClient, scope: Prisma.Sql, consumedThrough: Prisma.Sql) {
  return tx.$queryRaw<ScheduleRow[]>`
    SELECT r."id", r."description", r."type", r."frequency", r."nextDate", r."categoryId",
           r."accountId", r."cardId", r."isActive", r."createdAt", r."updatedAt", r."revision",
           r."scheduleAnchorDay", r."legacyFloorDay", r."legacyPauseWithoutStart", r."expectedAccountId",
           r."expectedCategoryId", r."expectedCardId", r."pausedPreviousFrequency", r."retainedScheduleJson",
           CASE WHEN r."amount" > 0 AND r."amount" < 1e999 THEN r."amount" ELSE 0.0 END AS "amount",
           (SELECT json_group_array(json_object('fromDay', p."fromDay", 'untilDay', p."untilDay"))
             FROM "RecurringPause" p WHERE p."recurringId" = r."id") AS "closedJson",
           (SELECT p."fromDay" FROM "RecurringOpenPause" p WHERE p."recurringId" = r."id") AS "openDay",
           (SELECT json_group_array(o."civilDay") FROM "RecurringOccurrence" o
             WHERE o."recurringId" = r."id" ${consumedThrough}) AS "consumedJson"
      FROM "RecurringTransaction" r WHERE ${scope}`;
}

function interpret(row: ScheduleRow) {
  const pauses = normalizeRecurringPauses({
    pauses: JSON.parse(row.closedJson),
    openPause: row.openDay === null ? null : { fromDay: row.openDay },
  });
  return {
    schedule: pauses ? readRecurringSchedule(row, pauses.windows) : null,
    consumed: new Set<CivilDay>(JSON.parse(row.consumedJson)),
  };
}

function exposeOutcome(intentJson: string, resultJson: string): RecurringReceipt | RecurringClosure {
  const intent = parseRecurringCommand(JSON.parse(intentJson));
  const outcome = JSON.parse(resultJson) as StoredOutcome;
  if (!intent) throw new Error("Invalid stored recurring intent");
  if (outcome.kind === "CLOSED_CUTOFF") return { ...intent, code: "RECURRING_INTENT_CLOSED" };
  if (outcome.kind !== "PROCESSED") throw new Error("Invalid stored recurring outcome");
  const { processed, results, remaining } = outcome;
  return { ...intent, success: true, processed, results, remaining };
}

function existingOutcome(row: { intentJson: string; resultJson: string }, intentJson: string) {
  if (row.intentJson !== intentJson) throw new RecurringProcessingError("RECURRING_COMMAND_CONFLICT");
  return exposeOutcome(row.intentJson, row.resultJson);
}

function isAbortedContention(error: unknown, acquiredWriter: boolean) {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  const native = String(error.meta?.code ?? "");
  const nativeLock = error.code === "P2010" && (native === "5" || native === "6");
  return error.code === "P2034" || (!acquiredWriter && (error.code === "P1008" || nativeLock));
}

async function processTarget(tx: Prisma.TransactionClient, command: RecurringCommand, target: RecurringTarget): Promise<RecurringResult> {
  const { recurringId, expectedDay } = target;
  const result = { recurringId, expectedDay };
  if (expectedDay !== null && await tx.recurringOccurrence.findUnique({
    where: { recurringId_civilDay: { recurringId, civilDay: expectedDay } }, select: { id: true },
  })) return { ...result, status: "ALREADY_POSTED" };

  const stale = { ...result, status: "STALE", reason: "STALE_SELECTION" } as const;
  const [row] = await readSchedules(tx, Prisma.sql`r."id" = ${recurringId}`, Prisma.empty);
  if (!row?.isActive || row.revision !== target.revision) return stale;

  const { schedule, consumed } = interpret(row);
  const first = schedule ? effectiveRecurringDays(schedule, command.cutoffDay, { consumed, limit: 1 })[0] : null;
  if (first !== expectedDay) return stale;
  const invalidSchedule = { ...result, status: "BLOCKED", reason: "INVALID_SCHEDULE" } as const;
  if (!schedule || !expectedDay) return invalidSchedule;

  // Prisma não decodifica infinitos como Float. Os limites abertos do próprio
  // SQLite (±1e999) excluem os não finitos sem excluir o maior Float finito.
  if (row.accountId !== null) {
    const invalidAccount = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "Account" WHERE "id" = ${row.accountId} AND
        NOT ("balance" > -1e999 AND "balance" < 1e999)`;
    if (invalidAccount.length) return { ...result, status: "BLOCKED", reason: "INVALID_ACCOUNT" };
  }
  const issue = await validateRecurringPosting(tx, row);
  if (issue) return { ...result, status: "BLOCKED", reason: issue };
  const advance = planRecurringAdvance(schedule, expectedDay, consumed);
  const date = recurringPostingDate(expectedDay);
  if (!advance || !date) return invalidSchedule;

  const transaction = await tx.transaction.create({
    data: {
      type: row.type, amount: row.amount, description: `${row.description} (Recorrente)`, date,
      categoryId: row.categoryId, accountId: row.accountId, cardId: row.cardId,
    },
    select: { id: true },
  });
  if (row.accountId !== null) {
    const delta = row.type === "INCOME" ? row.amount : -row.amount;
    const updated = await tx.account.updateMany({
      where: { id: row.accountId, isActive: true }, data: { balance: { increment: delta } },
    });
    if (updated.count !== 1) throw new Error("Recurring account write lost its guard");
  }
  await tx.recurringOccurrence.create({ data: {
    recurringId, civilDay: expectedDay, financialDay: expectedDay, commandId: command.commandId,
    transactionId: transaction.id, liveTransactionId: transaction.id,
  } });
  if (!await persistRecurringAdvance(tx, row, advance)) throw new Error("Recurring advance lost its guard");
  return { ...result, status: "POSTED", transactionId: transaction.id };
}

async function remainingAfter(tx: Prisma.TransactionClient, command: RecurringCommand) {
  for (const { recurringId, expectedDay } of command.selection) {
    if (!expectedDay) continue;
    const [row] = await readSchedules(tx, Prisma.sql`r."id" = ${recurringId} AND r."isActive" = 1`, Prisma.sql`AND o."civilDay" <= ${command.cutoffDay}`);
    if (!row) continue;
    const { schedule, consumed } = interpret(row);
    if (schedule && effectiveRecurringDays(schedule, command.cutoffDay, { consumed, fromInclusive: expectedDay, limit: 2 })
      .some(day => day > expectedDay)) return true;
  }
  return false;
}

export function createRecurringProcessor({ db, now }: { db: PrismaClient; now: () => Date }): RecurringProcessor {
  return {
    async preview() {
      const cutoffDay = bahiaToday(now());
      const rows = await readSchedules(db, Prisma.sql`r."isActive" = 1`, Prisma.sql`AND o."civilDay" <= ${cutoffDay}`);
      const selection: RecurringPreview["selection"] = [];
      let remaining = false;
      for (const row of rows) {
        const { schedule, consumed } = interpret(row);
        if (!schedule) {
          selection.push({ recurringId: row.id, revision: row.revision, expectedDay: null, issue: "INVALID_SCHEDULE" });
          continue;
        }
        const days = effectiveRecurringDays(schedule, cutoffDay, { consumed, limit: 2 });
        if (days.length) selection.push({ recurringId: row.id, revision: row.revision, expectedDay: days[0] });
        remaining ||= days.length > 1;
      }
      return { cutoffDay, selection: selection.sort(compareTargets), remaining };
    },

    async confirm(command, mode) {
      const canonical = {
        commandId: command.commandId.toLowerCase(),
        cutoffDay: command.cutoffDay,
        selection: [...command.selection].sort((a, b) => compareLexical(a.recurringId, b.recurringId)),
      };
      const intentJson = JSON.stringify(canonical);
      const where = { commandId: canonical.commandId };
      for (let attempt = 0; attempt < 3; attempt += 1) {
        let acquiredWriter = false;
        try {
          return await db.$transaction(async tx => {
            const inserted = await tx.$executeRaw`
              INSERT INTO "RecurringProcessReceipt" ("commandId", "intentJson", "resultJson")
              VALUES (${canonical.commandId}, ${intentJson}, '') ON CONFLICT ("commandId") DO NOTHING`;
            acquiredWriter = true;
            if (inserted === 0) return existingOutcome(await tx.recurringProcessReceipt.findUniqueOrThrow({ where }), intentJson);

            let outcome: StoredOutcome;
            if (canonical.cutoffDay !== bahiaToday(now())) {
              if (mode === "initial") throw new RecurringProcessingError("RECURRING_CUTOFF_MISMATCH");
              outcome = { kind: "CLOSED_CUTOFF" };
            } else {
              const results: RecurringResult[] = [];
              let processed = 0;
              for (const target of [...canonical.selection].sort(compareTargets)) {
                const result = await processTarget(tx, canonical, target);
                results.push(result);
                if (result.status === "POSTED") processed += 1;
              }
              outcome = { kind: "PROCESSED", results, processed, remaining: await remainingAfter(tx, canonical) };
            }
            const resultJson = JSON.stringify(outcome);
            await tx.recurringProcessReceipt.update({ where, data: { resultJson } });
            return exposeOutcome(intentJson, resultJson);
          });
        } catch (error) {
          if (!isAbortedContention(error, acquiredWriter)) throw error;
          const receipt = await db.recurringProcessReceipt.findUnique({ where });
          if (receipt) return existingOutcome(receipt, intentJson);
        }
      }
      throw new RecurringProcessingError("RECURRING_BUSY");
    },

    async lookup(commandId) {
      const stored = await db.recurringProcessReceipt.findUnique({ where: { commandId: commandId.toLowerCase() } });
      return stored ? exposeOutcome(stored.intentJson, stored.resultJson) : null;
    },
  };
}
