import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  createRecurringProcessor, isRecurringCommandId, parseRecurringCommand, RecurringProcessingError,
  type RecurringClosure, type RecurringReceipt,
} from "@/lib/recurring-processing";
import { apiErrorResponse, resolveRequestLocale, translateApiMessage, type SupportedLocale } from "@/lib/server-i18n";

const noStore = { "Cache-Control": "no-store" };

function invalidConfirmation(locale: SupportedLocale) {
  return apiErrorResponse("VALIDATION_ERROR", translateApiMessage(locale, "crud.recurring.invalidConfirmation"), 400, { headers: noStore });
}

function outcomeResponse(locale: SupportedLocale, outcome: RecurringReceipt | RecurringClosure) {
  if ("code" in outcome) {
    const { code, commandId, cutoffDay, selection } = outcome;
    return apiErrorResponse(code, translateApiMessage(locale, "crud.recurring.intentClosed"), 409, {
      headers: noStore, extra: { commandId, cutoffDay, selection },
    });
  }
  return NextResponse.json({ ...outcome,
    message: translateApiMessage(locale, "crud.recurring.processedCount", { count: outcome.processed }),
  }, { headers: noStore });
}

function processError(locale: SupportedLocale, error: unknown) {
  const options = { headers: noStore };
  if (error instanceof RecurringProcessingError) {
    switch (error.code) {
      case "RECURRING_BUSY":
        return apiErrorResponse(error.code, translateApiMessage(locale, "crud.recurring.busy"), 503, options);
      case "RECURRING_COMMAND_CONFLICT":
        return apiErrorResponse(error.code, translateApiMessage(locale, "crud.recurring.commandConflict"), 409, options);
      case "RECURRING_CUTOFF_MISMATCH":
        return apiErrorResponse(error.code, translateApiMessage(locale, "crud.recurring.cutoffMismatch"), 409, options);
    }
  }
  return apiErrorResponse("INTERNAL_ERROR", translateApiMessage(locale, "crud.recurring.processFailed"), 500, options);
}

export async function GET(request: NextRequest) {
  const locale = resolveRequestLocale(request);
  const commandIds = request.nextUrl.searchParams.getAll("commandId");
  const processor = createRecurringProcessor({ db, now: () => new Date() });
  try {
    if (!commandIds.length) return NextResponse.json(await processor.preview(), { headers: noStore });
    const [commandId] = commandIds;
    if (commandIds.length !== 1 || !isRecurringCommandId(commandId)) return invalidConfirmation(locale);
    const outcome = await processor.lookup(commandId);
    return outcome ? outcomeResponse(locale, outcome) : apiErrorResponse(
      "NOT_FOUND", translateApiMessage(locale, "crud.recurring.outcomeNotFound"), 404, { headers: noStore },
    );
  } catch (error) {
    return processError(locale, error);
  }
}

export async function POST(request: NextRequest) {
  const locale = resolveRequestLocale(request);
  const recovery = request.headers.get("X-Recurring-Recovery");
  if (recovery !== null && recovery !== "retry") return invalidConfirmation(locale);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return invalidConfirmation(locale);
  }
  const command = parseRecurringCommand(body);
  if (!command) return invalidConfirmation(locale);

  try {
    const processor = createRecurringProcessor({ db, now: () => new Date() });
    const outcome = await processor.confirm(command, recovery === "retry" ? "retry" : "initial");
    return outcomeResponse(locale, outcome);
  } catch (error) {
    return processError(locale, error);
  }
}
