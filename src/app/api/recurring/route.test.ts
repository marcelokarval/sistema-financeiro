/// <reference types="bun-types" />

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, mock, setSystemTime, test } from "bun:test";
import { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { parseCivilDay, type CivilDay } from "@/lib/recurring-calendar";
import {
  effectiveRecurringDays, normalizeRecurringPauses, persistRecurringAdvance, planRecurringAdvance,
  readRecurringSchedule, validateRecurringPosting,
} from "@/lib/recurring-store";
import { createRecurringSqlite } from "@/test-utils/recurring-sqlite";
import ptApi from "@/messages/pt/api.json";
import esApi from "@/messages/es/api.json";
import enApi from "@/messages/en/api.json";

function day(value: string): CivilDay {
  const parsed = parseCivilDay(value);
  if (!parsed) throw new Error("Dia inválido na fixture");
  return parsed;
}

function request(method: string, payload?: object, locale = "pt"): NextRequest {
  return new NextRequest(`http://localhost/api/recurring?locale=${locale}`, {
    method, body: payload === undefined ? undefined : JSON.stringify(payload),
  });
}

describe("POST, PUT e DELETE /api/recurring - validação JSON, domínio e FKs", () => {
  let fixture: Awaited<ReturnType<typeof createRecurringSqlite>>;
  let localDb: PrismaClient;
  let GET: typeof import("./route").GET;
  let POST: typeof import("./route").POST;
  let PUT: typeof import("./route").PUT;
  let DELETE: typeof import("./route").DELETE;

  beforeAll(async () => {
    fixture = await createRecurringSqlite({ schema: "current" });
    localDb = fixture.db;
    mock.module("@/lib/db", () => ({ db: localDb }));
    ({ GET, POST, PUT, DELETE } = await import("./route"));
  });

  beforeEach(async () => {
    await localDb.recurringProcessReceipt.deleteMany();
    await localDb.recurringOccurrence.deleteMany();
    await localDb.recurringTransaction.deleteMany();
    await localDb.transaction.deleteMany();
    await localDb.card.deleteMany();
    await localDb.account.deleteMany();
    await localDb.category.deleteMany();

    await localDb.card.create({
      data: { id: "card-1", name: "Cartão", lastFourDigits: "1111" },
    });
    await localDb.account.create({
      data: { id: "acc-1", name: "Conta", balance: 1000 },
    });
    await localDb.category.create({
      data: { id: "cat-1", name: "Assinaturas" },
    });
    await localDb.category.create({
      data: { id: "cat-income", name: "Receitas", type: "INCOME" },
    });
    await localDb.recurringTransaction.create({
      data: {
        id: "rec-1",
        description: "Streaming",
        amount: 55,
        type: "EXPENSE",
        frequency: "MONTHLY",
        nextDate: new Date("2026-12-01"),
        accountId: "acc-1",
        categoryId: "cat-1",
        expectedAccountId: "acc-1",
        expectedCategoryId: "cat-1",
      },
    });
  });

  afterAll(async () => {
    await fixture?.close();
  });

  afterEach(() => setSystemTime());

  test.each([
    ["POST", "{malformed"],
    ["POST", ""],
    ["POST", "null"],
    ["PUT", "{malformed"],
    ["PUT", "[]"],
    ["DELETE", "{malformed"],
    ["DELETE", "true"],
  ] as const)("%s rejeita JSON inválido (%s) com HTTP 400", async (method, rawBody) => {
    const req = new NextRequest("http://localhost/api/recurring", {
      method,
      body: rawBody,
    });
    const handler = method === "POST" ? POST : method === "PUT" ? PUT : DELETE;
    const res = await handler(req);
    expect(res.status).toBe(400);
  });

  test("POST rejeita campos inválidos e FKs inexistentes com HTTP 400", async () => {
    const base = {
      description: "Academia",
      amount: 120,
      type: "EXPENSE",
      frequency: "MONTHLY",
      nextDate: "2026-12-05",
    };

    for (const payload of [
      { ...base, description: "   " },
      { ...base, amount: 0 },
      { ...base, amount: -20 },
      { ...base, amount: "NaN" },
      { ...base, type: "TRANSFER" },
      { ...base, frequency: "DAILY" },
      { ...base, nextDate: "2026-02-30" },
      { ...base, nextDate: "invalida" },
      { ...base, categoryId: "cat-inexistente" },
      { ...base, accountId: "acc-inexistente" },
      { ...base, cardId: "card-inexistente" },
    ]) {
      const req = new NextRequest("http://localhost/api/recurring", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      const res = await POST(req);
      expect(res.status).toBe(400);
    }

    expect(await localDb.recurringTransaction.count()).toBe(1);
  });

  test("PUT rejeita dados inválidos e FKs inexistentes com HTTP 400 sem alterar registro", async () => {
    for (const payload of [
      { id: "rec-1", description: "   " },
      { id: "rec-1", amount: "NaN" },
      { id: "rec-1", amount: -10 },
      { id: "rec-1", amount: 0 },
      { id: "rec-1", type: "INVALID" },
      { id: "rec-1", frequency: "HOURLY" },
      { id: "rec-1", nextDate: "2026-02-30" },
      { id: "rec-1", isActive: "true" },
      { id: "rec-1", categoryId: "cat-inexistente" },
      { id: "rec-1", accountId: "acc-inexistente" },
      { id: "rec-1", cardId: "card-inexistente" },
    ]) {
      const req = new NextRequest("http://localhost/api/recurring", {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      const res = await PUT(req);
      expect(res.status).toBe(400);
    }

    const stored = await localDb.recurringTransaction.findUniqueOrThrow({ where: { id: "rec-1" } });
    expect(stored.description).toBe("Streaming");
    expect(stored.amount).toBe(55);
  });

  test("POST, PUT e DELETE funcionam com dados e FKs válidas", async () => {
    const postRes = await POST(
      new NextRequest("http://localhost/api/recurring", {
        method: "POST",
        body: JSON.stringify({
          description: "Salário",
          amount: "5000",
          type: "INCOME",
          frequency: "MONTHLY",
          nextDate: "2026-12-01",
          accountId: "acc-1",
          categoryId: "cat-income",
          cardId: "card-1",
        }),
      })
    );
    expect(postRes.status).toBe(201);
    const created = await postRes.json();

    const putRes = await PUT(
      new NextRequest("http://localhost/api/recurring", {
        method: "PUT",
        body: JSON.stringify({
          id: created.id,
          amount: 5500,
          isActive: false,
        }),
      })
    );
    expect(putRes.status).toBe(200);
    const updated = await putRes.json();
    expect(updated.amount).toBe(5500);
    expect(updated.isActive).toBe(false);

    const delRes = await DELETE(
      new NextRequest("http://localhost/api/recurring", {
        method: "DELETE",
        body: JSON.stringify({ id: created.id }),
      })
    );
    expect(delRes.status).toBe(200);
    expect(await localDb.recurringTransaction.findUnique({ where: { id: created.id } })).toBeNull();
  });

  test("a retomada de uma pausa legada exige data explícita e não lança", async () => {
    setSystemTime(new Date("2027-01-25T12:00:00Z"));
    const where = { id: "rec-1" };
    const before = await localDb.recurringTransaction.update({
      where,
      data: { isActive: false, legacyPauseWithoutStart: true, nextDate: new Date("2027-01-11T00:00:00Z") },
    });
    expect(before.isActive).toBe(false);
    expect(before.nextDate.toISOString()).toBe("2027-01-11T00:00:00.000Z");
    expect((await localDb.account.findUniqueOrThrow({ where: { id: "acc-1" } })).balance).toBe(1000);
    expect(await localDb.transaction.count()).toBe(0);

    const response = await PUT(new NextRequest("http://localhost/api/recurring", {
      method: "PUT",
      body: JSON.stringify({ id: where.id, isActive: true }),
    }));
    const after = await localDb.recurringTransaction.findUniqueOrThrow({ where });
    expect({ status: response.status, active: after.isActive }).toEqual({ status: 400, active: false });
    expect(response.headers.get("X-Error-Code")).toBe("RECURRING_RESUME_DATE_REQUIRED");
    expect(after).toEqual(before);
    expect((await localDb.account.findUniqueOrThrow({ where: { id: "acc-1" } })).balance).toBe(1000);
    expect(await localDb.transaction.count()).toBe(0);

    const known = await localDb.recurringTransaction.create({ data: {
      id: "known", description: "Pausa conhecida", type: "EXPENSE", amount: 55,
      frequency: "WEEKLY", nextDate: new Date("2027-01-11T03:00:00Z"),
      scheduleAnchorDay: "2027-01-11", isActive: false,
      openPause: { create: { fromDay: "2027-01-11" } },
    } });
    const get = await GET(request("GET"));
    expect(get.status).toBe(200);
    const items = await get.json();
    expect(items.find((item: { id: string }) => item.id === where.id)).toMatchObject({
      cursorDay: "2027-01-11", nextDay: null, requiresResumeDate: true,
    });
    expect(items.find((item: { id: string }) => item.id === known.id)).toMatchObject({
      cursorDay: "2027-01-11", nextDay: null, requiresResumeDate: false,
    });
    const edit = await PUT(request("PUT", { id: where.id, description: "Novo texto" }));
    expect(await edit.json()).toMatchObject({ requiresResumeDate: true, isActive: false });
    await localDb.recurringOccurrence.create({ data: {
      recurringId: where.id, civilDay: "2027-01-18", financialDay: "2027-01-18",
      transactionId: "historical", commandId: "historical-command",
    } });
    const frozen = await localDb.recurringTransaction.findUniqueOrThrow({ where });
    for (const [locale, messages] of [["pt", ptApi], ["es", esApi], ["en", enApi]] as const) {
      const missingDate = await PUT(request("PUT", { id: where.id, isActive: true }, locale));
      expect(missingDate.status).toBe(400);
      expect(await missingDate.json()).toEqual({
        code: "RECURRING_RESUME_DATE_REQUIRED", error: messages.crud.recurring.resumeDateRequired,
      });
    }
    for (const [nextDate, status, code] of [
      ["2027-01-32", 400, "VALIDATION_ERROR"],
      ["2027-01-04", 409, "RECURRING_DATE_CONFLICT"],
      ["2027-01-18", 409, "RECURRING_DATE_CONFLICT"],
    ] as const) {
      const refused = await PUT(request("PUT", { id: where.id, isActive: true, nextDate }));
      expect(refused.status).toBe(status);
      expect(refused.headers.get("X-Error-Code")).toBe(code);
      expect(await localDb.recurringTransaction.findUniqueOrThrow({ where })).toEqual(frozen);
    }
    const resumed = await PUT(request("PUT", { id: where.id, isActive: true, nextDate: "2027-01-25" }));
    expect(resumed.status).toBe(200);
    expect(await resumed.json()).toMatchObject({
      isActive: true, cursorDay: "2027-01-25", nextDay: "2027-01-25", requiresResumeDate: false,
    });
    await localDb.recurringOccurrence.create({ data: {
      recurringId: known.id, civilDay: "2027-01-04", financialDay: "2027-01-04",
      transactionId: "known-historical", commandId: "historical-command",
    } });
    const knownResume = await PUT(request("PUT", { id: known.id, isActive: true }));
    expect(knownResume.status).toBe(200);
    expect(await knownResume.json()).toMatchObject({
      cursorDay: "2027-01-11", nextDay: "2027-01-25", requiresResumeDate: false,
    });
    expect(await localDb.recurringPause.findMany({ where: { recurringId: known.id } })).toMatchObject([
      { fromDay: "2027-01-11", untilDay: "2027-01-25" },
    ]);
    expect(await localDb.recurringOpenPause.count()).toBe(0);
    expect(await localDb.recurringOccurrence.count()).toBe(2);
    await localDb.$disconnect();
    const reopened = await GET(request("GET"));
    expect(await reopened.json()).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: known.id, cursorDay: "2027-01-11", nextDay: "2027-01-25", requiresResumeDate: false }),
      expect.objectContaining({ id: where.id, cursorDay: "2027-01-25", nextDay: "2027-01-25", requiresResumeDate: false }),
    ]));
    await noEconomicEffects();
  });

  async function noEconomicEffects() {
    expect(await localDb.transaction.count()).toBe(0);
    expect(await localDb.purchase.count()).toBe(0);
    expect((await localDb.account.findUniqueOrThrow({ where: { id: "acc-1" } })).balance).toBe(1000);
    expect((await localDb.card.findUniqueOrThrow({ where: { id: "card-1" } })).currentBalance).toBe(0);
  }

  async function getSchedule(id = "rec-1") {
    const row = await localDb.recurringTransaction.findUniqueOrThrow({
      where: { id }, include: { pauses: true, openPause: true },
    });
    const pauses = normalizeRecurringPauses(row);
    const schedule = pauses && readRecurringSchedule(row, pauses.windows);
    if (!schedule) throw new Error("Agenda inválida na fixture");
    return { row, schedule };
  }

  async function editSeries(changes: object) {
    const response = await PUT(request("PUT", { id: "rec-1", ...changes }));
    expect(response.status).toBe(200);
    return await response.json();
  }

  async function pauseD7(cursor = "2026-12-28") {
    await localDb.recurringTransaction.update({ where: { id: "rec-1" }, data: {
      nextDate: new Date(`${cursor}T00:00:00Z`), frequency: "WEEKLY",
    } });
    setSystemTime(new Date("2027-01-11T12:00:00Z"));
    await editSeries({ isActive: false });
  }

  const combined = { isActive: true, frequency: "BIWEEKLY" };
  const d7Days = ["2026-12-28", "2027-01-04", "2027-02-01", "2027-02-15", "2027-03-01"];

  test.each([
    { name: "combinada", updates: [combined] },
    { name: "retomada depois troca", updates: [{ isActive: true }, { frequency: "BIWEEKLY" }] },
    { name: "troca depois retomada", updates: [{ frequency: "BIWEEKLY" }, { isActive: true }] },
  ])("D7: ordem $name preserva as duas pendências e a nova grade", async ({ updates }) => {
    await pauseD7();
    setSystemTime(new Date("2027-01-27T12:00:00Z"));
    for (const changes of updates) await editSeries(changes);
    await localDb.$disconnect();
    const { row, schedule } = await getSchedule();
    expect(row.legacyFloorDay).toBe("2026-12-28");
    expect(row.scheduleAnchorDay).toBe("2027-02-01");
    expect<string[]>(effectiveRecurringDays(schedule, day("2027-03-01"), { limit: 8 })).toEqual(d7Days);
    expect<string[]>(effectiveRecurringDays(schedule, day("2027-02-26"), {
      fromInclusive: day("2027-01-27"), limit: 8,
    })).toEqual(["2027-02-01", "2027-02-15"]);
    await noEconomicEffects();
  });

  test.each([
    ["2026-12-28", "2027-01-25", "2027-01-25", ["2026-12-28", "2027-01-04", "2027-01-25", "2027-02-08", "2027-02-22"]],
    ["2026-12-28", "2027-01-27", "2027-02-03", ["2026-12-28", "2027-01-04", "2027-02-01", "2027-02-08", "2027-02-22"]],
    ["2027-01-04", "2027-01-27", "2027-01-27", ["2027-01-04", "2027-02-01", "2027-02-15", "2027-03-01"]],
  ] as const)("D7: preserva a fase para cursor %s, retomada %s, troca %s", async (cursor, resume, change, expected) => {
    await pauseD7(cursor);
    setSystemTime(new Date(`${resume}T12:00:00Z`));
    await editSeries({ isActive: true });
    setSystemTime(new Date(`${change}T12:00:00Z`));
    await editSeries({ frequency: "BIWEEKLY" });
    await localDb.$disconnect();
    expect<string[]>(effectiveRecurringDays((await getSchedule()).schedule, day("2027-03-01"), { limit: 8 })).toEqual([...expected]);
    await noEconomicEffects();
  });

  test("D7: recusa retomada conhecida que mistura frequência e data, mas aceita reagendamento separado", async () => {
    await pauseD7();
    setSystemTime(new Date("2027-01-27T12:00:00Z"));
    const { row: before } = await getSchedule();
    for (const [locale, messages] of [["pt", ptApi], ["es", esApi], ["en", enApi]] as const) {
      const rejected = await PUT(request("PUT", { id: before.id, ...combined, nextDate: "2027-01-27" }, locale));
      expect(rejected.status).toBe(400);
      expect(rejected.headers.get("X-Error-Code")).toBe("RECURRING_RESCHEDULE_SEPARATELY");
      expect((await rejected.json()).error).toBe(messages.crud.recurring.rescheduleSeparately);
      expect((await getSchedule()).row).toEqual(before);
    }
    await editSeries(combined);
    await editSeries({ nextDate: "2027-02-03" });
    expect<string[]>(effectiveRecurringDays((await getSchedule()).schedule, day("2027-03-01"), { limit: 8 })).toEqual([
      "2027-02-03", "2027-02-17",
    ]);
    await noEconomicEffects();
  });

  test.each([
    { name: "frequência omitida", frequency: {} },
    { name: "frequência efetiva repetida", frequency: { frequency: "BIWEEKLY" } },
  ])("D7: retomada com troca pendente recusa data explícita com $name", async ({ frequency }) => {
    await pauseD7();
    setSystemTime(new Date("2027-01-20T12:00:00Z"));
    await editSeries({ frequency: "BIWEEKLY" });
    const historical = await localDb.transaction.create({ data: {
      id: "historical-d7", description: "Lançamento histórico", type: "EXPENSE", amount: 15,
      date: new Date("2026-12-21T03:00:00Z"), accountId: "acc-1",
    } });
    const occurrence = await localDb.recurringOccurrence.create({ data: {
      recurringId: "rec-1", civilDay: "2026-12-21", financialDay: "2026-12-21",
      transactionId: historical.id, liveTransactionId: historical.id, commandId: "historical-command",
    } });
    await localDb.$disconnect();
    const before = await getSchedule();
    expect(before.row).toMatchObject({
      isActive: false, frequency: "BIWEEKLY", pausedPreviousFrequency: "WEEKLY",
      openPause: { fromDay: "2027-01-11" },
    });
    const account = await localDb.account.findUniqueOrThrow({ where: { id: "acc-1" } });
    const card = await localDb.card.findUniqueOrThrow({ where: { id: "card-1" } });
    const assertHistory = async () => {
      expect(await localDb.recurringOccurrence.findMany()).toEqual([occurrence]);
      expect(await localDb.transaction.findMany()).toEqual([historical]);
      expect(await localDb.account.findUniqueOrThrow({ where: { id: account.id } })).toEqual(account);
      expect(await localDb.card.findUniqueOrThrow({ where: { id: card.id } })).toEqual(card);
      expect(await localDb.purchase.count()).toBe(0);
    };

    setSystemTime(new Date("2027-01-27T12:00:00Z"));
    for (const [locale, messages] of [["pt", ptApi], ["es", esApi], ["en", enApi]] as const) {
      const rejected = await PUT(request("PUT", {
        id: before.row.id, isActive: true, nextDate: "2027-02-03", ...frequency,
      }, locale));
      expect({ status: rejected.status, code: rejected.headers.get("X-Error-Code") }).toEqual({
        status: 400, code: "RECURRING_RESCHEDULE_SEPARATELY",
      });
      expect((await rejected.json()).error).toBe(messages.crud.recurring.rescheduleSeparately);
      expect(await getSchedule()).toEqual(before);
      await assertHistory();
    }

    await editSeries({ isActive: true });
    await localDb.$disconnect();
    const resumed = await getSchedule();
    expect(resumed.row.openPause).toBeNull();
    expect(resumed.row.pauses).toMatchObject([{ fromDay: "2027-01-11", untilDay: "2027-01-27" }]);
    expect<string[]>(effectiveRecurringDays(resumed.schedule, day("2027-03-01"), { limit: 8 })).toEqual(d7Days);
    await editSeries({ nextDate: "2027-02-03" });
    expect<string[]>(effectiveRecurringDays((await getSchedule()).schedule, day("2027-03-01"), { limit: 8 })).toEqual([
      "2027-02-03", "2027-02-17",
    ]);
    await assertHistory();
  });

  test("N01: troca de frequência não dispensa nem impede a data explícita de retomada legada", async () => {
    const { row: before } = await getSchedule();
    await localDb.recurringTransaction.update({ where: { id: before.id }, data: {
      isActive: false, legacyPauseWithoutStart: true, nextDate: new Date("2027-01-11T00:00:00Z"),
    } });
    setSystemTime(new Date("2027-01-25T12:00:00Z"));
    const refused = await PUT(request("PUT", { id: before.id, ...combined }));
    expect(refused.status).toBe(400);
    expect(refused.headers.get("X-Error-Code")).toBe("RECURRING_RESUME_DATE_REQUIRED");
    expect(await editSeries({ ...combined, nextDate: "2027-01-25" })).toMatchObject({
      isActive: true, requiresResumeDate: false, frequency: "BIWEEKLY", cursorDay: "2027-01-25", nextDay: "2027-01-25",
    });
    expect(await localDb.recurringPause.count()).toBe(0);
    expect(await localDb.recurringOpenPause.count()).toBe(0);
    await noEconomicEffects();
  });

  test("D7: desistir da frequência prospectiva na retomada conserva o dia-base mensal", async () => {
    await localDb.recurringTransaction.update({ where: { id: "rec-1" }, data: {
      frequency: "MONTHLY", scheduleAnchorDay: "2026-01-31", nextDate: new Date("2026-02-28T03:00:00Z"),
    } });
    setSystemTime(new Date("2026-02-23T12:00:00Z"));
    await editSeries({ isActive: false });
    await editSeries({ frequency: "QUARTERLY" });
    setSystemTime(new Date("2026-02-25T12:00:00Z"));
    await editSeries({ frequency: "MONTHLY", isActive: true });
    const { row, schedule } = await getSchedule();
    expect(row.scheduleAnchorDay).toBe("2026-01-31");
    expect<string[]>(effectiveRecurringDays(schedule, day("2026-04-30"), { limit: 4 })).toEqual([
      "2026-02-28", "2026-03-31", "2026-04-30",
    ]);
  });

  test("D7: duas trocas e avanços com reabertura mantêm todos os segmentos e o piso inicial", async () => {
    await pauseD7();
    setSystemTime(new Date("2027-01-27T12:00:00Z"));
    await editSeries(combined);
    setSystemTime(new Date("2027-02-16T12:00:00Z"));
    await editSeries({ frequency: "WEEKLY" });

    const days = ["2026-12-28", "2027-01-04", "2027-02-01", "2027-02-15", "2027-03-01", "2027-03-08"];
    for (let step = 0; step < days.length - 1; step += 1) {
      await localDb.$disconnect();
      const consumed = new Set(days.slice(0, step).map(day));
      const { row, schedule } = await getSchedule();
      expect(row.legacyFloorDay).toBe("2026-12-28");
      expect<string[]>(effectiveRecurringDays(schedule, day("2027-03-08"), { limit: 8, consumed })).toEqual(days.slice(step));
      expect(planRecurringAdvance(schedule, day(days[step + 1]), consumed)).toBeNull();
      if (step > 0) expect(planRecurringAdvance(schedule, day(days[step - 1]), consumed)).toBeNull();
      const advance = planRecurringAdvance(schedule, day(days[step]), consumed);
      expect<string | undefined>(advance?.nextEffectiveDay).toBe(days[step + 1]);
      if (!advance) throw new Error("Avanço esperado na fixture");
      await localDb.$transaction(async tx => {
        await tx.recurringOccurrence.create({ data: {
          recurringId: row.id, civilDay: days[step], financialDay: days[step],
          transactionId: `historical-${step}`, commandId: `command-${step}`,
        } });
        expect(await persistRecurringAdvance(tx, row, advance)).toBe(true);
      });
    }
    await localDb.$disconnect();
    const { row: before } = await getSchedule();
    expect(before.nextDate.toISOString()).toBe("2027-03-08T03:00:00.000Z");
    expect(before.scheduleAnchorDay).toBe("2027-03-01");
    expect(await localDb.recurringOccurrence.count()).toBe(5);
    for (const nextDate of ["2026-12-27", "2027-01-04"]) {
      const rejected = await PUT(request("PUT", { id: before.id, nextDate }));
      expect(rejected.status).toBe(409);
      expect(rejected.headers.get("X-Error-Code")).toBe("RECURRING_DATE_CONFLICT");
      expect((await getSchedule()).row).toEqual(before);
    }
    const edit = await editSeries({ description: "Só texto" });
    expect(edit.cursorDay).toBe("2027-03-08");
    expect((await getSchedule()).row.scheduleAnchorDay).toBe("2027-03-01");
    expect((await getSchedule()).row.revision).toBe(before.revision + 1);
    await editSeries({ nextDate: "2027-02-22" });
    expect((await getSchedule()).row.legacyFloorDay).toBe("2026-12-28");
    await noEconomicEffects();
  });

  test.each(["cursor", "revision"] as const)("D7: par antigo concordante perde guarda após alteração só de %s", async field => {
    await pauseD7();
    setSystemTime(new Date("2027-01-27T12:00:00Z"));
    await editSeries(combined);
    const { row: oldRow, schedule: oldSchedule } = await getSchedule();
    const advance = planRecurringAdvance(oldSchedule, day("2026-12-28"), new Set());
    if (!advance) throw new Error("Avanço inicial esperado");

    const other = new PrismaClient({ datasources: { db: { url: fixture.url } } });
    try {
      if (field === "cursor") {
        await other.$executeRaw`UPDATE "RecurringTransaction" SET "nextDate" = ${new Date("2027-01-04T03:00:00Z")} WHERE "id" = ${oldRow.id}`;
      } else {
        await other.$executeRaw`UPDATE "RecurringTransaction" SET "revision" = "revision" + 1 WHERE "id" = ${oldRow.id}`;
      }
    } finally {
      await other.$disconnect();
    }
    await localDb.$disconnect();
    const { row: freshRow, schedule: freshSchedule } = await getSchedule();
    expect(freshRow).toEqual({ ...oldRow, ...(field === "cursor"
      ? { nextDate: new Date("2027-01-04T03:00:00Z") }
      : { revision: oldRow.revision + 1 }) });
    for (const expected of [oldRow, freshRow]) {
      expect(await localDb.$transaction(tx => persistRecurringAdvance(tx, expected, advance))).toBe(false);
      expect((await getSchedule()).row).toEqual(freshRow);
    }
    expect(await localDb.recurringOccurrence.count()).toBe(0);
    await noEconomicEffects();
    const freshDay = field === "cursor" ? "2027-01-04" : "2026-12-28";
    const freshAdvance = planRecurringAdvance(freshSchedule, day(freshDay), new Set());
    if (!freshAdvance) throw new Error("Avanço fresco esperado");
    expect(await localDb.$transaction(tx => persistRecurringAdvance(tx, freshRow, freshAdvance))).toBe(true);
    expect((await getSchedule()).row.legacyFloorDay).toBe("2026-12-28");
    expect((await getSchedule()).row.nextDate.toISOString()).toBe(field === "cursor"
      ? "2027-02-01T03:00:00.000Z" : "2027-01-04T03:00:00.000Z");
    expect(await localDb.recurringOccurrence.count()).toBe(0);
    await noEconomicEffects();
  });

  test("D7: token de A não avança B persistida com o mesmo cursor bruto e revisão", async () => {
    await pauseD7();
    setSystemTime(new Date("2027-01-27T12:00:00Z"));
    await editSeries(combined);
    const { pauses, openPause, ...seriesA } = (await getSchedule()).row;
    expect(openPause).toBeNull();
    expect(seriesA.retainedScheduleJson).not.toBeNull();
    await localDb.recurringTransaction.create({ data: {
      ...seriesA, id: "rec-b", pauses: { create: pauses.map(({ fromDay, untilDay }) => ({ fromDay, untilDay })) },
    } });
    await localDb.$disconnect();
    const origin = await getSchedule(seriesA.id);
    const other = await getSchedule("rec-b");
    expect(other.row.isActive).toBe(true);
    expect(other.row.revision).toBe(origin.row.revision);
    expect(other.row.nextDate.toISOString()).toBe(origin.row.nextDate.toISOString());
    const advance = planRecurringAdvance(origin.schedule, day("2026-12-28"), new Set());
    if (!advance) throw new Error("Token de A não foi gerado");

    expect(await localDb.$transaction(tx => persistRecurringAdvance(tx, other.row, advance))).toBe(false);
    expect(await getSchedule(seriesA.id)).toEqual(origin);
    expect(await getSchedule("rec-b")).toEqual(other);
    expect(await localDb.recurringOccurrence.count()).toBe(0);
    await noEconomicEffects();

    const ownAdvance = planRecurringAdvance(other.schedule, day("2026-12-28"), new Set());
    if (!ownAdvance) throw new Error("Token próprio de B não foi gerado");
    expect(await localDb.$transaction(tx => persistRecurringAdvance(tx, other.row, ownAdvance))).toBe(true);
    expect((await getSchedule("rec-b")).row.nextDate.toISOString()).toBe("2027-01-04T03:00:00.000Z");
    expect(await getSchedule(seriesA.id)).toEqual(origin);
    expect(await localDb.recurringOccurrence.count()).toBe(0);
    await noEconomicEffects();
  });

  test("a última data interpretável pode ser elegível sem avanço persistível", async () => {
    await localDb.recurringTransaction.update({ where: { id: "rec-1" }, data: {
      frequency: "WEEKLY", nextDate: new Date("9999-12-31T00:00:00Z"),
    } });
    const { row, schedule } = await getSchedule();
    expect<string[]>(effectiveRecurringDays(schedule, day("9999-12-31"), { limit: 2 })).toEqual(["9999-12-31"]);
    expect(planRecurringAdvance(schedule, day("9999-12-31"), new Set())).toBeNull();
    expect((await getSchedule()).row).toEqual(row);
    await noEconomicEffects();
  });

  test.each([
    ["2026-01-31", "2026-01-31", "2026-01-31T03:00:00.000Z"],
    ["2026-01-31T01:00:00", "2026-01-31", "2026-01-31T03:00:00.000Z"],
    ["2026-01-31T01:00:00Z", "2026-01-30", "2026-01-30T03:00:00.000Z"],
    ["2026-01-31T00:00:00Z", "2026-01-31", "2026-01-31T03:00:00.000Z"],
    ["2026-01-30T21:00:00-03:00", "2026-01-31", "2026-01-31T03:00:00.000Z"],
    ["2011-10-16", "2011-10-16", "2011-10-16T03:00:00.000Z"],
  ])("POST e PUT interpretam %s como dia %s de Bahia", async (nextDate, civil, instant) => {
    const expected = { nextDate: instant, cursorDay: civil, nextDay: civil, requiresResumeDate: false };
    const created = await POST(request("POST", {
      description: "Civil", amount: 12, type: "EXPENSE", frequency: "MONTHLY", nextDate,
    }));
    expect(created.status).toBe(201);
    expect(await created.json()).toMatchObject(expected);
    const edited = await PUT(request("PUT", { id: "rec-1", nextDate }));
    // A série nova pode escolher qualquer dia, e esta série legada tem piso em dezembro.
    expect(edited.status).toBe(409);
    const { id } = await localDb.recurringTransaction.create({ data: {
      description: "Canônica", type: "EXPENSE", amount: 12, frequency: "MONTHLY",
      scheduleAnchorDay: "2027-01-01", nextDate: new Date("2027-01-01T03:00:00Z"),
    } });
    const updated = await PUT(request("PUT", { id, nextDate }));
    expect(updated.status).toBe(200);
    expect(await updated.json()).toMatchObject(expected);
  });

  test("pausa na virada Bahia conserva cursor legado e repetição não apaga o início", async () => {
    await localDb.recurringTransaction.update({ where: { id: "rec-1" }, data: {
      nextDate: new Date("2026-01-31T00:00:00Z"),
    } });
    const text = await editSeries({ description: "Texto" });
    expect(text).toMatchObject({ cursorDay: "2026-01-31", nextDate: "2026-01-31T00:00:00.000Z" });
    expect((await getSchedule()).row.scheduleAnchorDay).toBeNull();
    setSystemTime(new Date("2026-01-31T01:00:00Z"));
    expect(await editSeries({ isActive: false })).toMatchObject({ nextDay: null, requiresResumeDate: false });
    const { row: paused } = await getSchedule();
    expect(paused.openPause?.fromDay).toBe("2026-01-30");
    await editSeries({ isActive: false });
    expect((await getSchedule()).row).toEqual(paused);
    await editSeries({ isActive: true });
    expect((await getSchedule()).row.pauses).toMatchObject([{ fromDay: "2026-01-30", untilDay: "2026-01-30" }]);
    expect((await getSchedule()).row.nextDate).toEqual(paused.nextDate);
    expect(await editSeries({ nextDate: "2026-02-01" })).toMatchObject({ cursorDay: "2026-02-01" });
    expect((await getSchedule()).row).toMatchObject({
      nextDate: new Date("2026-02-01T03:00:00Z"), scheduleAnchorDay: "2026-02-01", legacyFloorDay: "2026-01-31",
    });
    await noEconomicEffects();
  });

  test("fechar hoje uma pausa aberta hoje mantém a ocorrência de hoje elegível", async () => {
    await pauseD7("2027-01-11");
    const paused = await getSchedule();
    expect(paused.row.openPause).toMatchObject({ fromDay: "2027-01-11" });
    expect<string[]>(effectiveRecurringDays(paused.schedule, day("2027-01-11"), { limit: 1 })).toEqual([]);
    expect(await editSeries({ isActive: true })).toMatchObject({
      isActive: true, cursorDay: "2027-01-11", nextDay: "2027-01-11", requiresResumeDate: false,
    });
    const resumed = await getSchedule();
    expect(resumed.row.openPause).toBeNull();
    expect(resumed.row.pauses).toMatchObject([{ fromDay: "2027-01-11", untilDay: "2027-01-11" }]);
    expect<string[]>(effectiveRecurringDays(resumed.schedule, day("2027-01-11"), { limit: 1 })).toEqual(["2027-01-11"]);
    await noEconomicEffects();
  });

  test("store normaliza pausas do snapshot e prepara fechamento sem modificar a entrada", () => {
    const closed = { fromDay: "2027-01-04", untilDay: "2027-01-08" };
    const open = { fromDay: "2027-01-11" };
    const snapshot = { pauses: [closed], openPause: open };
    expect<unknown>(normalizeRecurringPauses(snapshot)).toEqual({
      windows: [closed, { fromDay: "2027-01-11", untilDay: null }], closing: null,
    });
    const closedToday = { fromDay: "2027-01-11", untilDay: "2027-01-11" };
    expect<unknown>(normalizeRecurringPauses(snapshot, day("2027-01-11"))).toEqual({
      windows: [closed, closedToday], closing: closedToday,
    });
    const closedLater = { fromDay: "2027-01-11", untilDay: "2027-01-27" };
    expect<unknown>(normalizeRecurringPauses(snapshot, day("2027-01-27"))).toEqual({
      windows: [closed, closedLater], closing: closedLater,
    });
    expect(snapshot).toEqual({ pauses: [{ fromDay: "2027-01-04", untilDay: "2027-01-08" }], openPause: { fromDay: "2027-01-11" } });
    expect<unknown>(normalizeRecurringPauses({ pauses: [closedToday], openPause: null })).toEqual({
      windows: [closedToday], closing: null,
    });
    expect(normalizeRecurringPauses(snapshot, day("2027-01-10"))).toBeNull();
    expect(normalizeRecurringPauses({ ...snapshot, openPause: { fromDay: "2027-02-30" } })).toBeNull();
    expect(normalizeRecurringPauses({ ...snapshot, pauses: [{ fromDay: "2027-01-11", untilDay: "2027-01-10" }] })).toBeNull();
    expect(normalizeRecurringPauses({ ...snapshot, pauses: [{ fromDay: "2027-01-11", untilDay: "2027-01-32" }] })).toBeNull();
  });

  test.each(["início aberto inválido", "intervalo fechado invertido", "retomada anterior ao início"] as const)(
    "retomada recusa %s sem mudar a pausa persistida", async invalid => {
      await pauseD7();
      setSystemTime(new Date("2027-01-27T12:00:00Z"));
      const where = { recurringId: "rec-1" };
      if (invalid === "início aberto inválido") {
        await localDb.recurringOpenPause.update({ where, data: { fromDay: "2027-02-30" } });
      } else if (invalid === "intervalo fechado invertido") {
        await localDb.recurringPause.create({ data: { ...where, fromDay: "2027-01-09", untilDay: "2027-01-08" } });
      } else {
        setSystemTime(new Date("2027-01-10T12:00:00Z"));
      }
      const read = () => localDb.recurringTransaction.findUniqueOrThrow({
        where: { id: where.recurringId }, include: { openPause: true, pauses: true },
      });
      const before = await read();
      const rejected = await PUT(request("PUT", { id: before.id, isActive: true }));
      expect(rejected.status).toBe(500);
      expect(rejected.headers.get("X-Error-Code")).toBe("INTERNAL_ERROR");
      expect(await read()).toEqual(before);
      expect(await localDb.recurringOccurrence.count()).toBe(0);
      await noEconomicEffects();
    },
  );

  test("perda referencial mantém expectativa e só a limpeza explícita libera o vínculo", async () => {
    const { row: before } = await getSchedule();
    const forbidden = await PUT(request("PUT", { id: before.id, type: "INCOME" }));
    expect(forbidden.status).toBe(400);
    expect((await getSchedule()).row).toEqual(before);

    await localDb.category.delete({ where: { id: "cat-1" } });
    const { row: missing } = await getSchedule();
    expect(missing.categoryId).toBeNull();
    expect(missing.expectedCategoryId).toBe("cat-1");
    expect(missing.revision).toBe(before.revision);
    const list = await GET(request("GET"));
    const dto = (await list.json()).find((item: { id: string }) => item.id === before.id);
    expect(dto.missingLinks).toEqual(["category"]);
    expect(dto).not.toHaveProperty("expectedCategoryId");
    expect(dto).not.toHaveProperty("revision");
    expect(await editSeries({ description: "Rascunho" })).toMatchObject({ missingLinks: ["category"] });
    const { row: edited } = await getSchedule();
    expect(edited.expectedCategoryId).toBe("cat-1");
    expect(await localDb.$transaction(tx => validateRecurringPosting(tx, edited))).toBe("INVALID_CATEGORY");
    expect(await editSeries({ categoryId: null })).toMatchObject({ missingLinks: [] });
    const { row: cleared } = await getSchedule();
    expect(cleared.expectedCategoryId).toBeNull();
    expect(cleared.revision).toBe(edited.revision + 1);
    expect(await localDb.$transaction(tx => validateRecurringPosting(tx, cleared))).toBeNull();
    await noEconomicEffects();
  });

  test("conta e cartão removidos não são redirecionados e a limpeza não move saldo", async () => {
    await localDb.account.create({ data: { id: "removed-account", name: "Conta removível", balance: 120 } });
    await localDb.card.create({ data: { id: "removed-card", name: "Cartão removível", lastFourDigits: "1111" } });
    await editSeries({ accountId: "removed-account", cardId: "removed-card" });
    const { row: before } = await getSchedule();
    await localDb.account.delete({ where: { id: "removed-account" } });
    await localDb.card.delete({ where: { id: "removed-card" } });
    const { row: after } = await getSchedule();
    expect(after).toMatchObject({
      accountId: null, cardId: null, expectedAccountId: "removed-account", expectedCardId: "removed-card",
      revision: before.revision,
    });
    expect(await localDb.$transaction(tx => validateRecurringPosting(tx, after))).toBe("INVALID_ACCOUNT");
    expect(await editSeries({ accountId: null })).toMatchObject({ missingLinks: ["card"] });
    const { row: onlyCard } = await getSchedule();
    expect(await localDb.$transaction(tx => validateRecurringPosting(tx, onlyCard))).toBe("INVALID_CARD");
    expect(await editSeries({ cardId: null })).toMatchObject({ missingLinks: [] });
    expect((await getSchedule()).row.revision).toBe(before.revision + 2);
    await noEconomicEffects();
  });

  test("validação reutilizável lê saldo atual e rejeita soma infinita sem impor saldo mínimo", async () => {
    const { row } = await getSchedule();
    await localDb.account.update({ where: { id: "acc-1" }, data: { balance: 1 } });
    expect(await localDb.$transaction(tx => validateRecurringPosting(tx, row))).toBeNull();
    await localDb.account.update({ where: { id: "acc-1" }, data: { balance: 1.6e308 } });
    expect(await localDb.$transaction(tx => validateRecurringPosting(tx, { ...row, amount: 6e307, type: "INCOME",
      categoryId: null, expectedCategoryId: null,
    }))).toBe("INVALID_ACCOUNT");
    expect((await localDb.account.findUniqueOrThrow({ where: { id: "acc-1" } })).balance).toBe(1.6e308);
    expect(await localDb.transaction.count()).toBe(0);
  });

  test("falha depois de mover a pausa reverte o intervalo e a ativação no mesmo PUT", async () => {
    await pauseD7();
    setSystemTime(new Date("2027-01-27T12:00:00Z"));
    const { row: before } = await getSchedule();
    await localDb.$executeRaw`CREATE TRIGGER stop_resume BEFORE UPDATE OF "isActive" ON "RecurringTransaction"
      WHEN NEW."isActive" = true BEGIN SELECT RAISE(ABORT, 'technical fixture'); END`;
    try {
      const failed = await PUT(request("PUT", { id: before.id, isActive: true }));
      expect((await getSchedule()).row).toEqual(before);
      await noEconomicEffects();
      expect({ status: failed.status, code: failed.headers.get("X-Error-Code") }).toEqual({
        status: 500, code: "INTERNAL_ERROR",
      });
    } finally {
      await localDb.$executeRaw`DROP TRIGGER stop_resume`;
    }
    expect(await editSeries({ isActive: true })).toMatchObject({ isActive: true });
  });

  test("esgotamento da guarda retorna 503 e só um novo PUT posterior edita", async () => {
    const { row: before } = await getSchedule();
    // Outro processo garante arbitragem de locks entre as duas implementações SQLite.
    const writer = Bun.spawn([process.execPath, "--no-env-file", "-e", `
      import { Database } from "bun:sqlite";
      using db = new Database(process.argv.at(-1));
      db.exec("BEGIN IMMEDIATE");
      try {
        process.stdout.write("locked\\n");
        await Bun.stdin.text();
      } finally {
        db.exec("ROLLBACK");
      }
    `, fixture.url.slice("file:".length)], { stdin: "pipe", stdout: "pipe" });
    const ready = writer.stdout.getReader();
    try {
      expect(new TextDecoder().decode((await ready.read()).value)).toBe("locked\n");
      const busy = await PUT(request("PUT", { id: before.id, description: "Depois da guarda" }, "es"));
      expect(busy.status).toBe(503);
      expect(await busy.json()).toEqual({ code: "RECURRING_BUSY", error: esApi.crud.recurring.busy });
    } finally {
      ready.releaseLock();
      writer.stdin.end();
      expect(await writer.exited).toBe(0);
    }
    expect((await getSchedule()).row).toEqual(before);
    expect(await editSeries({ description: "Depois da guarda" })).toMatchObject({ description: "Depois da guarda" });
    expect((await getSchedule()).row.revision).toBe(before.revision + 1);
    await noEconomicEffects();
  }, 30_000);
});
