import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import {
  parseCivilDateEnd,
  parseCivilDateStart,
  parseJsonBodyLocalized,
  parsePositiveFiniteNumber,
} from "@/lib/api-validation";
import { parseCivilDay, recurringPostingDate } from "@/lib/recurring-calendar";
import {
  assertValidRecurringDays,
  transactionDayBoundary,
  transactionDayWhere,
  transactionOrigin,
  withTransactionDay,
} from "@/lib/transaction-day";
import {
  apiErrorResponse,
  apiSuccessMessage,
  resolveRequestLocale,
  translateApiMessage,
  type SupportedLocale,
} from "@/lib/server-i18n";

class TransactionDomainError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number
  ) {
    super(message);
  }
}

async function readMutableTransaction(
  tx: Prisma.TransactionClient,
  id: string,
  locale: SupportedLocale,
  requestedType?: string
) {
  const existing = await tx.transaction.findUnique({ where: { id } });
  if (!existing) {
    throw new TransactionDomainError(
      "NOT_FOUND",
      translateApiMessage(locale, "crud.transactions.notFound"),
      404
    );
  }
  if (existing.type === "TRANSFER" || requestedType === "TRANSFER") {
    throw new TransactionDomainError(
      "TRANSFER_PROTECTED",
      translateApiMessage(locale, "crud.transactions.transferProtected"),
      409
    );
  }
  return existing;
}

async function validateTransactionRefs(
  tx: Prisma.TransactionClient,
  refs: { accountId?: unknown; categoryId?: unknown; cardId?: unknown },
  type: string,
  accountMissingStatus: number,
  locale: SupportedLocale
): Promise<void> {
  if (typeof refs.accountId === "string" && refs.accountId) {
    const account = await tx.account.findUnique({ where: { id: refs.accountId } });
    if (!account) {
      throw new TransactionDomainError(
        accountMissingStatus === 404 ? "NOT_FOUND" : "FOREIGN_KEY_ERROR",
        accountMissingStatus === 404
          ? translateApiMessage(locale, "crud.transactions.accountNotFound")
          : translateApiMessage(locale, "validation.invalidAccount"),
        accountMissingStatus
      );
    }
  }
  if (typeof refs.categoryId === "string" && refs.categoryId) {
    const category = await tx.category.findUnique({ where: { id: refs.categoryId } });
    if (!category) {
      throw new TransactionDomainError(
        "FOREIGN_KEY_ERROR",
        translateApiMessage(locale, "crud.transactions.invalidCategory"),
        400
      );
    }
    if (category.type !== type) {
      throw new TransactionDomainError(
        "VALIDATION_ERROR",
        translateApiMessage(locale, "crud.transactions.incompatibleCategory"),
        400
      );
    }
  }
  if (typeof refs.cardId === "string" && refs.cardId) {
    const card = await tx.card.findUnique({ where: { id: refs.cardId } });
    if (!card) {
      throw new TransactionDomainError(
        "FOREIGN_KEY_ERROR",
        translateApiMessage(locale, "crud.transactions.invalidCard"),
        400
      );
    }
  }
}

function isValidOptionalId(value: unknown): value is string | null | undefined {
  return value === undefined || value === null || typeof value === "string";
}

// GET /api/transactions - List transactions with optional filters
export async function GET(request: NextRequest) {
  const locale = resolveRequestLocale(request);

  try {
    const { searchParams } = new URL(request.url);

    const accountId = searchParams.get("accountId");
    const cardId = searchParams.get("cardId");
    const type = searchParams.get("type");
    const categoryId = searchParams.get("categoryId");
    const from = searchParams.get("from");
    const to = searchParams.get("to");

    const scope: Prisma.TransactionWhereInput = {};

    if (accountId) scope.accountId = accountId;
    if (cardId) scope.cardId = cardId;
    if (type) scope.type = type;
    if (categoryId) scope.categoryId = categoryId;
    const gte = from === null ? null : parseCivilDateStart(from);
    const lte = to === null ? null : parseCivilDateEnd(to);
    const firstDay = from !== null && gte ? transactionDayBoundary(from, gte) : null;
    const lastDay = to !== null && lte ? transactionDayBoundary(to, lte) : null;
    if (from !== null && !firstDay) {
      return apiErrorResponse("VALIDATION_ERROR", translateApiMessage(locale, "errors.invalidStartDate"), 400);
    }
    if (to !== null && !lastDay) {
      return apiErrorResponse("VALIDATION_ERROR", translateApiMessage(locale, "errors.invalidEndDate"), 400);
    }
    if ((gte && lte && gte > lte) || (firstDay && lastDay && firstDay > lastDay)) {
      return apiErrorResponse("VALIDATION_ERROR", translateApiMessage(locale, "errors.invalidDateRange"), 400);
    }

    const range = gte || lte ? transactionDayWhere({
      civil: { gte: firstDay ?? undefined, lte: lastDay ?? undefined },
      legacy: { gte: gte ?? undefined, lte: lte ?? undefined },
    }) : undefined;
    const transactions = await db.$transaction(async tx => {
      await assertValidRecurringDays(tx, scope);
      return tx.transaction.findMany({
        where: range ? { AND: [scope, range] } : scope,
        orderBy: { date: "desc" },
        include: { category: true, account: true, card: true, recurringOrigin: transactionOrigin },
      });
    });

    return NextResponse.json(transactions.map(withTransactionDay));
  } catch (error) {
    console.error("Error fetching transactions:", error);
    return apiErrorResponse(
      "INTERNAL_ERROR",
      translateApiMessage(locale, "crud.transactions.fetchFailed"),
      500
    );
  }
}

// POST /api/transactions - Create transaction
export async function POST(request: NextRequest) {
  const locale = resolveRequestLocale(request);

  try {
    const parsedBody = await parseJsonBodyLocalized(request, { locale });
    if (!parsedBody.ok) {
      return parsedBody.response;
    }

    const { type, amount, description, date, notes, categoryId, accountId, cardId } =
      parsedBody.data;

    if (typeof type !== "string" || !["INCOME", "EXPENSE", "TRANSFER"].includes(type)) {
      return apiErrorResponse(
        "VALIDATION_ERROR",
        translateApiMessage(locale, "crud.transactions.typeRequired"),
        400
      );
    }

    const parsedAmount = parsePositiveFiniteNumber(amount);
    if (parsedAmount === null) {
      return apiErrorResponse(
        "VALIDATION_ERROR",
        translateApiMessage(locale, "crud.transactions.validAmountRequired"),
        400
      );
    }

    if (typeof description !== "string" || description.trim() === "") {
      return apiErrorResponse(
        "VALIDATION_ERROR",
        translateApiMessage(locale, "crud.transactions.descriptionRequired"),
        400
      );
    }

    if (!isValidOptionalId(categoryId) || !isValidOptionalId(accountId) || !isValidOptionalId(cardId)) {
      return apiErrorResponse(
        "VALIDATION_ERROR",
        translateApiMessage(locale, "crud.transactions.invalidReference"),
        400
      );
    }

    let resolvedDate = new Date();
    if (date !== undefined && date !== null) {
      if (typeof date !== "string") {
        return apiErrorResponse(
          "VALIDATION_ERROR",
          translateApiMessage(locale, "crud.transactions.invalidDate"),
          400
        );
      }
      const parsedDate = parseCivilDateStart(date);
      if (!parsedDate) {
        return apiErrorResponse(
          "VALIDATION_ERROR",
          translateApiMessage(locale, "crud.transactions.invalidDate"),
          400
        );
      }
      resolvedDate = parsedDate;
    }

    const transaction = await db.$transaction(async (tx) => {
      await validateTransactionRefs(
        tx,
        { accountId, categoryId, cardId },
        type,
        404,
        locale
      );

      const created = await tx.transaction.create({
        data: {
          type,
          amount: parsedAmount,
          description: description.trim(),
          date: resolvedDate,
          notes: typeof notes === "string" ? notes : "",
          categoryId: categoryId || null,
          accountId: accountId || null,
          cardId: cardId || null,
        },
        include: {
          category: true,
          account: true,
          card: true,
        },
      });

      // Update account balance if account is specified
      if (accountId) {
        if (type === "INCOME") {
          await tx.account.update({
            where: { id: accountId },
            data: { balance: { increment: parsedAmount } },
          });
        } else if (type === "EXPENSE") {
          await tx.account.update({
            where: { id: accountId },
            data: { balance: { decrement: parsedAmount } },
          });
        }
      }

      return created;
    });

    return NextResponse.json(withTransactionDay(transaction), { status: 201 });
  } catch (error) {
    if (error instanceof TransactionDomainError) {
      return apiErrorResponse(error.code, error.message, error.status);
    }
    console.error("Error creating transaction:", error);
    return apiErrorResponse(
      "INTERNAL_ERROR",
      translateApiMessage(locale, "crud.transactions.createFailed"),
      500
    );
  }
}

// PUT /api/transactions - Update transaction
export async function PUT(request: NextRequest) {
  const locale = resolveRequestLocale(request);

  try {
    const parsedBody = await parseJsonBodyLocalized(request, { locale });
    if (!parsedBody.ok) {
      return parsedBody.response;
    }

    const { id, type, amount, description, date, notes, categoryId, accountId, cardId } =
      parsedBody.data;

    if (typeof id !== "string" || !id.trim()) {
      return apiErrorResponse(
        "VALIDATION_ERROR",
        translateApiMessage(locale, "crud.transactions.idRequired"),
        400
      );
    }

    if (type !== undefined && (typeof type !== "string" || !["INCOME", "EXPENSE", "TRANSFER"].includes(type))) {
      return apiErrorResponse(
        "VALIDATION_ERROR",
        translateApiMessage(locale, "crud.transactions.typeRequired"),
        400
      );
    }

    let parsedPutAmount: number | undefined;
    if (amount !== undefined) {
      const parsed = parsePositiveFiniteNumber(amount);
      if (parsed === null) {
        return apiErrorResponse(
          "VALIDATION_ERROR",
          translateApiMessage(locale, "crud.transactions.validAmountRequired"),
          400
        );
      }
      parsedPutAmount = parsed;
    }

    if (description !== undefined && (typeof description !== "string" || description.trim() === "")) {
      return apiErrorResponse(
        "VALIDATION_ERROR",
        translateApiMessage(locale, "crud.transactions.descriptionRequired"),
        400
      );
    }

    if (!isValidOptionalId(categoryId) || !isValidOptionalId(accountId) || !isValidOptionalId(cardId)) {
      return apiErrorResponse(
        "VALIDATION_ERROR",
        translateApiMessage(locale, "crud.transactions.invalidReference"),
        400
      );
    }

    let legacyDate: Date | undefined;
    if (date !== undefined) {
      const parsed = date === null ? new Date() : typeof date === "string" ? parseCivilDateStart(date) : null;
      if (!parsed) {
        return apiErrorResponse("VALIDATION_ERROR", translateApiMessage(locale, "crud.transactions.invalidDate"), 400);
      }
      legacyDate = parsed;
    }

    const transaction = await db.$transaction(async (tx) => {
      const existing = await readMutableTransaction(tx, id, locale, type);
      const origin = await tx.recurringOccurrence.findUnique({ where: { liveTransactionId: id }, ...transactionOrigin });
      const financialDay = origin && date !== undefined ? parseCivilDay(date) : null;
      if (origin && date !== undefined && !financialDay) {
        throw new TransactionDomainError("VALIDATION_ERROR", translateApiMessage(locale, "crud.transactions.invalidDate"), 400);
      }
      const parsedPutDate = financialDay ? recurringPostingDate(financialDay) : legacyDate;
      const newType = type ?? existing.type;
      const categoryToValidate = categoryId === undefined && newType !== existing.type ? existing.categoryId : categoryId;
      await validateTransactionRefs(
        tx,
        { accountId, categoryId: categoryToValidate, cardId },
        newType,
        400,
        locale
      );

      const newAmount = parsedPutAmount !== undefined ? parsedPutAmount : existing.amount;
      const newAccountId = accountId !== undefined ? accountId || null : existing.accountId;

      const affectsBalance = newType !== existing.type || newAmount !== existing.amount || newAccountId !== existing.accountId;
      if (affectsBalance) {
        // Revert the old balance change if account is involved
        if (existing.accountId && existing.amount) {
          if (existing.type === "INCOME") {
            await tx.account.update({
              where: { id: existing.accountId },
              data: { balance: { decrement: existing.amount } },
            });
          } else if (existing.type === "EXPENSE") {
            await tx.account.update({
              where: { id: existing.accountId },
              data: { balance: { increment: existing.amount } },
            });
          }
        }

        // Apply the new balance change if account is involved
        if (newAccountId) {
          if (newType === "INCOME") {
            await tx.account.update({
              where: { id: newAccountId },
              data: { balance: { increment: newAmount } },
            });
          } else if (newType === "EXPENSE") {
            await tx.account.update({
              where: { id: newAccountId },
              data: { balance: { decrement: newAmount } },
            });
          }
        }
      }

      // Load the included account only after both sides of the reconciliation.
      const updated = await tx.transaction.update({
        where: { id },
        data: {
          ...(type !== undefined && { type }),
          ...(parsedPutAmount !== undefined && { amount: parsedPutAmount }),
          ...(description !== undefined && { description: description.trim() }),
          ...(parsedPutDate && { date: parsedPutDate }),
          ...(notes !== undefined && typeof notes === "string" && { notes }),
          ...(categoryId !== undefined && { categoryId: categoryId || null }),
          ...(accountId !== undefined && { accountId: accountId || null }),
          ...(cardId !== undefined && { cardId: cardId || null }),
        },
        include: {
          category: true,
          account: true,
          card: true,
        },
      });
      const updatedOrigin = financialDay
        ? await tx.recurringOccurrence.update({ where: { liveTransactionId: id }, data: { financialDay }, ...transactionOrigin })
        : origin;
      return withTransactionDay({ ...updated, recurringOrigin: updatedOrigin });
    });

    return NextResponse.json(transaction);
  } catch (error) {
    if (error instanceof TransactionDomainError) {
      return apiErrorResponse(error.code, error.message, error.status);
    }
    console.error("Error updating transaction:", error);
    return apiErrorResponse(
      "INTERNAL_ERROR",
      translateApiMessage(locale, "crud.transactions.updateFailed"),
      500
    );
  }
}

// DELETE /api/transactions - Delete transaction
export async function DELETE(request: NextRequest) {
  const locale = resolveRequestLocale(request);

  try {
    let id = new URL(request.url).searchParams.get("id");
    if (!id) {
      const rawBody = await request.text();
      if (rawBody.trim()) {
        try {
          const parsed: unknown = JSON.parse(rawBody);
          if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
            return apiErrorResponse(
              "INVALID_JSON",
              translateApiMessage(locale, "validation.invalidJson"),
              400
            );
          }
          const rawId = (parsed as { id?: unknown }).id;
          id = typeof rawId === "string" ? rawId : null;
        } catch {
          return apiErrorResponse(
            "INVALID_JSON",
            translateApiMessage(locale, "validation.invalidJson"),
            400
          );
        }
      }
    }

    if (!id) {
      return apiErrorResponse(
        "VALIDATION_ERROR",
        translateApiMessage(locale, "crud.transactions.idRequired"),
        400
      );
    }

    await db.$transaction(async (tx) => {
      const existing = await readMutableTransaction(tx, id, locale);
      // Revert the balance change if account is involved
      if (existing.accountId && existing.amount) {
        if (existing.type === "INCOME") {
          await tx.account.update({
            where: { id: existing.accountId },
            data: { balance: { decrement: existing.amount } },
          });
        } else if (existing.type === "EXPENSE") {
          await tx.account.update({
            where: { id: existing.accountId },
            data: { balance: { increment: existing.amount } },
          });
        }
      }

      await tx.transaction.delete({ where: { id } });
    });

    return apiSuccessMessage(
      translateApiMessage(locale, "crud.transactions.deleted")
    );
  } catch (error) {
    if (error instanceof TransactionDomainError) {
      return apiErrorResponse(error.code, error.message, error.status);
    }
    console.error("Error deleting transaction:", error);
    return apiErrorResponse(
      "INTERNAL_ERROR",
      translateApiMessage(locale, "crud.transactions.deleteFailed"),
      500
    );
  }
}
