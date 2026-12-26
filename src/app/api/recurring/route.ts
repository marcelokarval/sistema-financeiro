import { NextRequest, NextResponse } from "next/server";
import { Prisma, type RecurringTransaction } from "@prisma/client";
import { db } from "@/lib/db";
import {
  parseJsonBodyLocalized,
  parsePositiveFiniteNumber,
} from "@/lib/api-validation";
import { bahiaToday, parseCivilDay, parseRecurringInputDay, recurringPostingDate, type CivilDay } from "@/lib/recurring-calendar";
import {
  changeRecurringFrequency, effectiveRecurringDays, isRecurringFrequency, isRecurringType,
  LAST_RECURRING_DAY, normalizeRecurringPauses, readRecurringSchedule, recurringCursorDay, recurringLegacyFloor,
  recurringMissingLinks,
} from "@/lib/recurring-store";
import {
  apiErrorResponse,
  apiSuccessMessage,
  resolveRequestLocale,
  translateApiMessage,
  type SupportedLocale,
} from "@/lib/server-i18n";

const recurringInclude = { category: true, account: true, card: true, openPause: true, pauses: true } as const;
type RecurringRow = Prisma.RecurringTransactionGetPayload<{ include: typeof recurringInclude }>;
type RecurringEdits = Partial<Pick<RecurringTransaction,
  "description" | "amount" | "type" | "frequency" | "isActive" | "categoryId" | "accountId" | "cardId"
>>;

class RecurringRequestError extends Error {
  constructor(readonly code: string, readonly messageKey: string, readonly status: number) {
    super(code);
  }
}

function recurringError(locale: SupportedLocale, error: unknown, fallback: string): NextResponse {
  if (error instanceof RecurringRequestError) {
    return apiErrorResponse(error.code, translateApiMessage(locale, error.messageKey), error.status);
  }
  if (fallback === "deleteFailed" && error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
    return apiErrorResponse("NOT_FOUND", translateApiMessage(locale, "crud.recurring.notFound"), 404);
  }
  // Vínculos de entrada são validados no tx; P2003 não distingue FK de falha técnica em trigger no SQLite.
  console.error("Recurring CRUD failed", fallback);
  return apiErrorResponse("INTERNAL_ERROR", translateApiMessage(locale, `crud.recurring.${fallback}`), 500);
}

function parseOptionalId(
  value: unknown
): { valid: true; value: string | null } | { valid: false } {
  if (value === undefined || value === null) {
    return { valid: true, value: null };
  }
  if (typeof value !== "string") {
    return { valid: false };
  }
  const trimmed = value.trim();
  return { valid: true, value: trimmed || null };
}

async function validateRecurringRelations(tx: Prisma.TransactionClient, edits: RecurringEdits, type: string) {
  if (edits.categoryId) {
    const category = await tx.category.findUnique({ where: { id: edits.categoryId }, select: { type: true, isActive: true } });
    if (!category) throw new RecurringRequestError("FOREIGN_KEY_ERROR", "crud.categories.notFound", 400);
    if (!category.isActive || category.type !== type) {
      throw new RecurringRequestError("VALIDATION_ERROR", "crud.recurring.invalidCategory", 400);
    }
  }
  if (edits.accountId) {
    const account = await tx.account.findUnique({ where: { id: edits.accountId }, select: { isActive: true } });
    if (!account) throw new RecurringRequestError("FOREIGN_KEY_ERROR", "crud.accounts.notFound", 400);
    if (!account.isActive) throw new RecurringRequestError("VALIDATION_ERROR", "crud.recurring.inactiveAccount", 400);
  }
  if (edits.cardId) {
    const card = await tx.card.findUnique({ where: { id: edits.cardId }, select: { isActive: true } });
    if (!card) throw new RecurringRequestError("FOREIGN_KEY_ERROR", "crud.cards.notFound", 400);
    if (!card.isActive) throw new RecurringRequestError("VALIDATION_ERROR", "crud.recurring.inactiveCard", 400);
  }
}

function recurringDto(row: RecurringRow, consumed?: ReadonlySet<CivilDay>) {
  const pauses = normalizeRecurringPauses(row);
  const schedule = pauses && readRecurringSchedule(row, pauses.windows);
  const nextDay = schedule ? effectiveRecurringDays(schedule, LAST_RECURRING_DAY, { consumed, limit: 1 })[0] ?? null : null;
  const { id, description, amount, type, frequency, nextDate, categoryId, category, accountId, account,
    cardId, card, isActive, createdAt, updatedAt } = row;
  return { id, description, amount, type, frequency, nextDate, categoryId, category, accountId, account,
    cardId, card, isActive, createdAt, updatedAt, cursorDay: recurringCursorDay(row), nextDay,
    requiresResumeDate: !row.isActive && row.legacyPauseWithoutStart, missingLinks: recurringMissingLinks(row) };
}

async function consumedRecurringDays(tx: Prisma.TransactionClient, ids: string[]) {
  const bySeries = new Map<string, Set<CivilDay>>();
  if (ids.length === 0) return bySeries;
  const occurrences = await tx.recurringOccurrence.findMany({
    where: { recurringId: { in: ids } }, select: { recurringId: true, civilDay: true },
  });
  for (const occurrence of occurrences) {
    const day = parseCivilDay(occurrence.civilDay);
    if (!day) continue;
    const existing = bySeries.get(occurrence.recurringId);
    if (existing) existing.add(day);
    else bySeries.set(occurrence.recurringId, new Set([day]));
  }
  return bySeries;
}

// GET /api/recurring - List all recurring transactions
export async function GET(request?: NextRequest) {
  const locale = resolveRequestLocale(request);

  try {
    const recurring = await db.$transaction(async tx => {
      const rows = await tx.recurringTransaction.findMany({
        orderBy: { createdAt: "desc" }, include: recurringInclude,
      });
      const consumed = await consumedRecurringDays(tx, rows.filter(row => row.isActive).map(row => row.id));
      return rows.map(row => recurringDto(row, consumed.get(row.id)));
    });

    return NextResponse.json(recurring);
  } catch (error) {
    return recurringError(locale, error, "fetchFailed");
  }
}

// POST /api/recurring - Create recurring transaction
export async function POST(request: NextRequest) {
  const locale = resolveRequestLocale(request);

  try {
    const parsedBody = await parseJsonBodyLocalized(request, { locale });
    if (!parsedBody.ok) {
      return parsedBody.response;
    }

    const {
      description,
      amount,
      type,
      frequency,
      nextDate,
      categoryId,
      accountId,
      cardId,
    } = parsedBody.data;

    if (typeof description !== "string" || description.trim() === "") {
      return apiErrorResponse(
        "VALIDATION_ERROR",
        translateApiMessage(locale, "crud.recurring.descriptionRequired"),
        400
      );
    }

    const parsedAmount = parsePositiveFiniteNumber(amount);
    if (parsedAmount === null) {
      return apiErrorResponse(
        "VALIDATION_ERROR",
        translateApiMessage(locale, "crud.recurring.amountPositive"),
        400
      );
    }

    if (!isRecurringType(type)) {
      return apiErrorResponse(
        "VALIDATION_ERROR",
        translateApiMessage(locale, "crud.recurring.invalidType"),
        400
      );
    }

    if (!isRecurringFrequency(frequency)) {
      return apiErrorResponse(
        "VALIDATION_ERROR",
        translateApiMessage(locale, "crud.recurring.invalidFrequency"),
        400
      );
    }

    if (typeof nextDate !== "string" || !nextDate.trim()) {
      return apiErrorResponse(
        "VALIDATION_ERROR",
        translateApiMessage(locale, "crud.recurring.nextDateRequired"),
        400
      );
    }
    const parsedDay = parseRecurringInputDay(nextDate);
    const parsedNextDate = parsedDay && recurringPostingDate(parsedDay);
    if (!parsedNextDate) {
      return apiErrorResponse(
        "VALIDATION_ERROR",
        translateApiMessage(locale, "crud.recurring.invalidNextDate"),
        400
      );
    }

    const parsedCategoryId = parseOptionalId(categoryId);
    const parsedAccountId = parseOptionalId(accountId);
    const parsedCardId = parseOptionalId(cardId);
    if (!parsedCategoryId.valid || !parsedAccountId.valid || !parsedCardId.valid) {
      return apiErrorResponse(
        "VALIDATION_ERROR",
        translateApiMessage(locale, "validation.invalidLinkId"),
        400
      );
    }

    const recurring = await db.$transaction(async tx => {
      const links = {
        categoryId: parsedCategoryId.value,
        accountId: parsedAccountId.value,
        cardId: parsedCardId.value,
      };
      await validateRecurringRelations(tx, links, type);
      return tx.recurringTransaction.create({
        data: {
          description: description.trim(), amount: parsedAmount, type, frequency,
          nextDate: parsedNextDate, scheduleAnchorDay: parsedDay, ...links,
          expectedCategoryId: links.categoryId, expectedAccountId: links.accountId, expectedCardId: links.cardId,
        },
        include: recurringInclude,
      });
    });

    return NextResponse.json(recurringDto(recurring), { status: 201 });
  } catch (error) {
    return recurringError(locale, error, "createFailed");
  }
}

type EditWrite = RecurringEdits & Partial<Pick<RecurringTransaction,
  "nextDate" | "scheduleAnchorDay" | "legacyFloorDay" | "retainedScheduleJson" | "pausedPreviousFrequency" |
  "legacyPauseWithoutStart" | "expectedCategoryId" | "expectedAccountId" | "expectedCardId"
>>;

async function applyRecurringEdit(
  tx: Prisma.TransactionClient, row: RecurringRow, edits: RecurringEdits, nextDay: CivilDay | undefined,
) {
  const today = bahiaToday(new Date());
  const active = edits.isActive ?? row.isActive;
  const resumes = !row.isActive && active;
  const pausing = row.isActive && !active;
  const legacyResume = resumes && row.legacyPauseWithoutStart;
  const frequency = edits.frequency ?? row.frequency;
  const frequencyChanged = frequency !== row.frequency;
  const previousFrequency = row.pausedPreviousFrequency ?? row.frequency;
  const appliesFrequencyChange = frequency !== previousFrequency;
  const consumed = (await consumedRecurringDays(tx, [row.id])).get(row.id) ?? new Set<CivilDay>();

  if (resumes) {
    if (legacyResume && !nextDay) {
      throw new RecurringRequestError("RECURRING_RESUME_DATE_REQUIRED", "crud.recurring.resumeDateRequired", 400);
    }
    if (!legacyResume && nextDay && (frequencyChanged || appliesFrequencyChange)) {
      throw new RecurringRequestError("RECURRING_RESCHEDULE_SEPARATELY", "crud.recurring.rescheduleSeparately", 400);
    }
    if (!legacyResume && !row.openPause) throw new Error("Pausa conhecida sem início persistido");
  }

  const data: EditWrite = { ...edits };
  const categoryChanged = edits.categoryId !== undefined && edits.categoryId !== row.categoryId;
  const typeChanged = edits.type !== undefined && edits.type !== row.type;
  await validateRecurringRelations(tx, {
    categoryId: categoryChanged || typeChanged ? (edits.categoryId === undefined ? row.categoryId : edits.categoryId) : undefined,
    accountId: edits.accountId !== row.accountId ? edits.accountId : undefined,
    cardId: edits.cardId !== row.cardId ? edits.cardId : undefined,
  }, edits.type ?? row.type);
  if (edits.categoryId !== undefined) data.expectedCategoryId = edits.categoryId;
  if (edits.accountId !== undefined) data.expectedAccountId = edits.accountId;
  if (edits.cardId !== undefined) data.expectedCardId = edits.cardId;

  const pauses = normalizeRecurringPauses(row, resumes ? today : undefined);
  if (resumes && !pauses) throw new Error("Intervalo de retomada inconsistente");
  if (nextDay) {
    const floor = recurringLegacyFloor(row);
    if (row.legacyFloorDay !== null && !floor) throw new Error("Piso legado inválido");
    if ((floor && nextDay < floor) || consumed.has(nextDay)) {
      throw new RecurringRequestError("RECURRING_DATE_CONFLICT", "crud.recurring.dateConflict", 409);
    }
    const date = recurringPostingDate(nextDay);
    if (!date) throw new RecurringRequestError("VALIDATION_ERROR", "crud.recurring.invalidNextDate", 400);
    data.nextDate = date;
    data.scheduleAnchorDay = nextDay;
    data.legacyFloorDay = floor;
    data.retainedScheduleJson = null;
    data.pausedPreviousFrequency = null;
  } else if (active && appliesFrequencyChange) {
    const schedule = pauses && readRecurringSchedule(row, pauses.windows);
    const prospective = schedule && changeRecurringFrequency(schedule, today, consumed);
    if (!prospective) throw new RecurringRequestError("VALIDATION_ERROR", "crud.recurring.invalidScheduleChange", 400);
    Object.assign(data, prospective, { pausedPreviousFrequency: null });
  } else if (!active && frequencyChanged && !row.legacyPauseWithoutStart) {
    data.pausedPreviousFrequency = previousFrequency === frequency ? null : previousFrequency;
  } else if (resumes) {
    data.pausedPreviousFrequency = null;
  }

  if (legacyResume) data.legacyPauseWithoutStart = false;
  if (pauses?.closing) {
    await tx.recurringPause.create({ data: { recurringId: row.id, ...pauses.closing } });
    await tx.recurringOpenPause.delete({ where: { recurringId: row.id } });
  }
  if (pausing) await tx.recurringOpenPause.create({ data: { recurringId: row.id, fromDay: today } });

  const changed = (Object.keys(data) as Array<keyof EditWrite>).some(key => {
    const value = data[key];
    const prior = row[key];
    return value instanceof Date && prior instanceof Date ? value.getTime() !== prior.getTime() : value !== prior;
  });
  const saved = changed ? await tx.recurringTransaction.update({
    where: { id: row.id }, data: { ...data, revision: { increment: 1 } }, include: recurringInclude,
  }) : row;
  return recurringDto(saved, consumed);
}

async function guardedRecurringEdit(id: string, edits: RecurringEdits, nextDay: CivilDay | undefined) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    let acquiredWriter = false;
    try {
      return await db.$transaction(async tx => {
        // A primeira operação antes das leituras decisórias adquire o escritor sem marcar progresso.
        await tx.$executeRaw`UPDATE "RecurringTransaction" SET "revision" = "revision" WHERE "id" = ${id}`;
        acquiredWriter = true;
        const row = await tx.recurringTransaction.findUnique({ where: { id }, include: recurringInclude });
        if (!row) throw new RecurringRequestError("NOT_FOUND", "crud.recurring.notFound", 404);
        return applyRecurringEdit(tx, row, edits, nextDay);
      });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError)) throw error;
      const nativeCode = String(error.meta?.code ?? "");
      const nativeLock = error.code === "P2010" && (nativeCode === "5" || nativeCode === "6");
      // Timeout antes da guarda não pode ter aplicado a intenção. Depois dela,
      // só repetir quando Prisma confirmou que a transação foi abortada.
      const aborted = error.code === "P2034" || (!acquiredWriter && (nativeLock || error.code === "P1008"));
      if (!aborted) throw error;
    }
  }
  throw new RecurringRequestError("RECURRING_BUSY", "crud.recurring.busy", 503);
}

// PUT /api/recurring - Update recurring transaction
export async function PUT(request: NextRequest) {
  const locale = resolveRequestLocale(request);

  try {
    const parsedBody = await parseJsonBodyLocalized(request, { locale });
    if (!parsedBody.ok) {
      return parsedBody.response;
    }

    const { id, ...data } = parsedBody.data;

    if (typeof id !== "string" || id.trim() === "") {
      return apiErrorResponse(
        "VALIDATION_ERROR",
        translateApiMessage(locale, "validation.idRequired"),
        400
      );
    }

    const updateData: RecurringEdits = {};
    if (data.description !== undefined) {
      if (typeof data.description !== "string" || data.description.trim() === "") {
        return apiErrorResponse(
          "VALIDATION_ERROR",
          translateApiMessage(locale, "crud.recurring.descriptionRequired"),
          400
        );
      }
      updateData.description = data.description.trim();
    }
    if (data.amount !== undefined) {
      const parsedAmount = parsePositiveFiniteNumber(data.amount);
      if (parsedAmount === null) {
        return apiErrorResponse(
          "VALIDATION_ERROR",
          translateApiMessage(locale, "crud.recurring.amountPositive"),
          400
        );
      }
      updateData.amount = parsedAmount;
    }
    if (data.type !== undefined) {
      if (!isRecurringType(data.type)) {
        return apiErrorResponse(
          "VALIDATION_ERROR",
          translateApiMessage(locale, "crud.recurring.invalidType"),
          400
        );
      }
      updateData.type = data.type;
    }
    if (data.frequency !== undefined) {
      if (!isRecurringFrequency(data.frequency)) {
        return apiErrorResponse(
          "VALIDATION_ERROR",
          translateApiMessage(locale, "crud.recurring.invalidFrequency"),
          400
        );
      }
      updateData.frequency = data.frequency;
    }
    let explicitDay: CivilDay | undefined;
    if (data.nextDate !== undefined) {
      const parsedDay = parseRecurringInputDay(data.nextDate);
      if (!parsedDay || !recurringPostingDate(parsedDay)) {
        return apiErrorResponse(
          "VALIDATION_ERROR",
          translateApiMessage(locale, "crud.recurring.invalidNextDate"),
          400
        );
      }
      explicitDay = parsedDay;
    }
    if (data.isActive !== undefined) {
      if (typeof data.isActive !== "boolean") {
        return apiErrorResponse(
          "VALIDATION_ERROR",
          translateApiMessage(locale, "validation.invalidActiveFlag"),
          400
        );
      }
      updateData.isActive = data.isActive;
    }

    const parsedCategoryId =
      data.categoryId !== undefined ? parseOptionalId(data.categoryId) : undefined;
    const parsedAccountId =
      data.accountId !== undefined ? parseOptionalId(data.accountId) : undefined;
    const parsedCardId =
      data.cardId !== undefined ? parseOptionalId(data.cardId) : undefined;
    if (
      (parsedCategoryId && !parsedCategoryId.valid) ||
      (parsedAccountId && !parsedAccountId.valid) ||
      (parsedCardId && !parsedCardId.valid) ||
      [data.categoryId, data.accountId, data.cardId].some(value => typeof value === "string" && !value.trim())
    ) {
      return apiErrorResponse(
        "VALIDATION_ERROR",
        translateApiMessage(locale, "validation.invalidLinkId"),
        400
      );
    }

    if (parsedCategoryId && parsedCategoryId.valid) {
      updateData.categoryId = parsedCategoryId.value;
    }
    if (parsedAccountId && parsedAccountId.valid) {
      updateData.accountId = parsedAccountId.value;
    }
    if (parsedCardId && parsedCardId.valid) {
      updateData.cardId = parsedCardId.value;
    }

    return NextResponse.json(await guardedRecurringEdit(id, updateData, explicitDay));
  } catch (error) {
    return recurringError(locale, error, "updateFailed");
  }
}

// DELETE /api/recurring - Delete recurring transaction
export async function DELETE(request: NextRequest) {
  const locale = resolveRequestLocale(request);

  try {
    const parsedBody = await parseJsonBodyLocalized(request, { locale });
    if (!parsedBody.ok) {
      return parsedBody.response;
    }

    const { id } = parsedBody.data;

    if (typeof id !== "string" || id.trim() === "") {
      return apiErrorResponse(
        "VALIDATION_ERROR",
        translateApiMessage(locale, "validation.idRequired"),
        400
      );
    }

    const existing = await db.recurringTransaction.findUnique({
      where: { id },
    });
    if (!existing) {
      return apiErrorResponse(
        "NOT_FOUND",
        translateApiMessage(locale, "crud.recurring.notFound"),
        404
      );
    }

    await db.recurringTransaction.delete({ where: { id } });

    return apiSuccessMessage(
      translateApiMessage(locale, "crud.recurring.deleted")
    );
  } catch (error) {
    return recurringError(locale, error, "deleteFailed");
  }
}
