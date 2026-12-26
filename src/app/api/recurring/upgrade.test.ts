import { afterEach, expect, mock, setSystemTime, test } from "bun:test";
import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { Prisma, PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { createRecurringSqlite, installRecurringOccurrenceFixture } from "@/test-utils/recurring-sqlite";

const sqlDirectory = new URL("../../../../prisma/", import.meta.url);

function applyUpgrade(url: string, filename: string) {
  using database = new Database(url.slice("file:".length), { strict: true });
  database.exec("PRAGMA foreign_keys = ON");
  database.exec(readFileSync(new URL(filename, sqlDirectory), "utf8"));
  expect(database.query("PRAGMA foreign_key_check").all()).toEqual([]);
}

function readSchema(url: string) {
  using database = new Database(url.slice("file:".length), { readonly: true });
  const signature = (name: string) => ({
    columns: database.query(`PRAGMA table_info('${name}')`).all(),
    keys: database.query(`PRAGMA foreign_key_list('${name}')`).all(),
    indexes: (database.query(`PRAGMA index_list('${name}')`).all() as {name: string; unique: number}[])
      .map(index => ({
        name: index.name, unique: index.unique,
        columns: database.query(`PRAGMA index_info('${index.name}')`).all(),
      })).sort((a, b) => a.name.localeCompare(b.name)),
  });
  return {
    open: signature("RecurringOpenPause"), closed: signature("RecurringPause"),
    occurrence: signature("RecurringOccurrence"), receipt: signature("RecurringProcessReceipt"),
  };
}

async function expectConstraint(action: PromiseLike<unknown>, code: string, cause?: string) {
  try {
    await action;
    throw new Error(`Restrição esperada: ${code}`);
  } catch (error) {
    expect(error).toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
    expect((error as Prisma.PrismaClientKnownRequestError).code).toBe(code);
    if (cause) expect((error as Error).message).toContain(cause);
  }
}

function reopen(url: string) {
  return new PrismaClient({ datasources: { db: { url } } });
}

let activeDb: PrismaClient;
const routeDb = new Proxy({} as PrismaClient, {
  get(_target, key: keyof PrismaClient) {
    const value = activeDb[key];
    return typeof value === "function" ? value.bind(activeDb) : value;
  },
});

afterEach(() => setSystemTime());

const pauseSeries = {
  amount: 33, type: "EXPENSE", frequency: "WEEKLY", description: "Atraso sintético",
  nextDate: new Date("2027-01-04T03:00:00Z"), scheduleAnchorDay: "2027-01-04", isActive: false,
};

async function exerciseStorage(url: string) {
  let db = reopen(url);
  const where = { recurringId: "pause-a" };
  try {
    await db.recurringTransaction.createMany({ data: [
      { id: "pause-a", ...pauseSeries }, { id: "pause-b", ...pauseSeries },
    ] });
    await db.recurringPause.createMany({ data: [
      { ...where, fromDay: "2027-01-04", untilDay: "2027-01-06" },
      { ...where, fromDay: "2027-01-08", untilDay: "2027-01-10" },
    ] });
    await db.recurringOpenPause.create({ data: { ...where, fromDay: "2027-01-11" } });
    await db.$disconnect();
    db = reopen(url);

    await expectConstraint(db.recurringOpenPause.create({ data: { ...where, fromDay: "2027-01-12" } }), "P2002", "recurringId");
    await db.recurringOpenPause.create({ data: { recurringId: "pause-b", fromDay: "2027-01-12" } });
    await expectConstraint(db.$executeRaw`INSERT INTO "RecurringPause" ("id", "recurringId", "fromDay", "untilDay")
      VALUES ('invalid', ${where.recurringId}, '2027-01-12', NULL)`, "P2010", "NOT NULL constraint failed: RecurringPause.untilDay");
    expect(await db.recurringOpenPause.findUniqueOrThrow({ where })).toMatchObject({ fromDay: "2027-01-11" });
    expect(await db.recurringPause.count({ where })).toBe(2);

    activeDb = db;
    mock.module("@/lib/db", () => ({ db: routeDb }));
    const { PUT, DELETE } = await import("./route");
    const put = (isActive: boolean) => PUT(new NextRequest("http://localhost/api/recurring", {
      method: "PUT", body: JSON.stringify({ id: where.recurringId, isActive }),
    }));
    setSystemTime(new Date("2027-01-25T12:00:00Z"));
    expect((await put(true)).status).toBe(200);
    setSystemTime(new Date("2027-01-27T12:00:00Z"));
    expect((await put(false)).status).toBe(200);
    await db.$disconnect();
    db = reopen(url);
    activeDb = db;
    const closed = await db.recurringPause.findMany({ where, orderBy: { fromDay: "asc" }, select: { fromDay: true, untilDay: true } });
    const open = await db.recurringOpenPause.findMany({ orderBy: { recurringId: "asc" } });
    expect(closed).toEqual([
      { fromDay: "2027-01-04", untilDay: "2027-01-06" },
      { fromDay: "2027-01-08", untilDay: "2027-01-10" },
      { fromDay: "2027-01-11", untilDay: "2027-01-25" },
    ]);
    expect(open).toEqual([
      { ...where, fromDay: "2027-01-27" }, { recurringId: "pause-b", fromDay: "2027-01-12" },
    ]);

    const recorded = { ...where, civilDay: "2027-01-04", financialDay: "2027-01-06",
      transactionId: "linked", liveTransactionId: "linked", commandId: "command" };
    const receipt = { commandId: "command", intentJson: "{}", resultJson: '{"status":"PROCESSED"}' };
    const common = { date: new Date("2027-01-04T03:00:00Z"), description: pauseSeries.description, amount: 33, type: "EXPENSE" };
    await db.transaction.createMany({ data: [{ id: "linked", ...common }, { id: "common", ...common }] });
    await db.recurringProcessReceipt.create({ data: receipt });
    await db.recurringOccurrence.create({ data: recorded });
    await expectConstraint(db.recurringProcessReceipt.create({ data: receipt }), "P2002");
    await expectConstraint(db.recurringOccurrence.create({ data: { ...recorded, liveTransactionId: null } }), "P2002");
    await expectConstraint(db.recurringOccurrence.create({ data: { ...recorded, civilDay: "2027-01-05" } }), "P2002");
    await expectConstraint(db.recurringOccurrence.create({ data: {
      ...recorded, civilDay: "2027-01-05", liveTransactionId: "missing",
    } }), "P2003");
    expect(await db.transaction.findUniqueOrThrow({
      where: { id: "linked" }, select: { recurringOrigin: { select: { financialDay: true } } },
    })).toEqual({ recurringOrigin: { financialDay: "2027-01-06" } });

    const deleted = await DELETE(new NextRequest("http://localhost/api/recurring", {
      method: "DELETE", body: JSON.stringify({ id: where.recurringId }),
    }));
    expect(deleted.status).toBe(200);
    expect(await db.transaction.count({ where: { id: "linked" } })).toBe(1);
    const occurrenceBeforeDelete = await db.recurringOccurrence.findFirstOrThrow({ where });
    await db.transaction.delete({ where: { id: "linked" } });
    await db.$disconnect();
    db = reopen(url);
    const occurrenceAfterDelete = await db.recurringOccurrence.findFirstOrThrow({ where });
    expect(occurrenceAfterDelete).toEqual({ ...occurrenceBeforeDelete, liveTransactionId: null });
    expect(await db.recurringProcessReceipt.findUnique({ where: { commandId: "command" } })).toMatchObject(receipt);
    expect(await db.transaction.findUniqueOrThrow({
      where: { id: "common" }, select: { recurringOrigin: true },
    })).toEqual({ recurringOrigin: null });
    return { closed, open, history: { ...recorded, liveTransactionId: null } };
  } finally {
    await db.$disconnect();
  }
}

test("schema novo e upgrade reaberto concordam em chaves, pausa, unicidades e estorno do vínculo", async () => {
  const current = await createRecurringSqlite({ schema: "current" });
  const legacy = await createRecurringSqlite({ schema: "legacy" });
  try {
    expect(await current.db.recurringTransaction.count()).toBe(0);
    expect(await current.db.recurringOccurrence.count()).toBe(0);
    applyUpgrade(legacy.url, "recurring-processing-upgrade.sql");
    const clean = readSchema(current.url);
    expect(clean).toEqual(readSchema(legacy.url));
    expect(clean.open.columns).toContainEqual(expect.objectContaining({ name: "recurringId", pk: 1 }));
    expect(clean.closed.columns).toContainEqual(expect.objectContaining({ name: "untilDay", notnull: 1 }));
    expect(clean.occurrence.columns).toContainEqual(expect.objectContaining({ name: "financialDay", notnull: 1 }));
    expect(clean.occurrence.indexes.map(({ name }) => name)).toContain("RecurringOccurrence_financialDay_idx");
    expect(clean.occurrence.keys).toEqual([expect.objectContaining({
      table: "Transaction", from: "liveTransactionId", to: "id", on_delete: "SET NULL",
    })]);
    const cleanResults = await exerciseStorage(current.url);
    expect(await exerciseStorage(legacy.url)).toEqual(cleanResults);

    const partial = await createRecurringSqlite({ schema: "legacy" });
    try {
      await installRecurringOccurrenceFixture(partial.db);
      expect(readSchema(partial.url).occurrence).toEqual(clean.occurrence);
      expect(readSchema(partial.url).open.columns).toEqual([]);
    } finally {
      await partial.close();
    }
  } finally {
    await current.close();
    await legacy.close();
  }
}, 20_000);

test.each(["anterior aos dois", "Caixinhas com data", "Caixinhas com data nula"])(
  "upgrade preserva dados preexistentes: %s", async variant => {
    const legacy = await createRecurringSqlite({ schema: "legacy" });
    const { db, url } = legacy;
    let upgraded: PrismaClient | undefined;
    try {
      await db.account.create({ data: { id: "sentinel", name: "Conta sintética", balance: 1000 } });
      await db.category.create({ data: { id: "category", name: "Categoria sintética" } });
      await db.card.create({ data: { id: "card", name: "Cartão sintético", lastFourDigits: "1111", currentBalance: 90 } });
      const cursor = new Date("2027-01-11T00:00:00Z");
      const storedAt = new Date("2027-01-05T10:00:00Z");
      const rows = ["paused", "unlinked"];
      for (const id of rows) {
        const linked = id === "paused";
        await db.$executeRaw`INSERT INTO "RecurringTransaction" ("id", "description", "amount", "type", "frequency", "nextDate", "categoryId", "accountId", "cardId", "isActive", "updatedAt") VALUES
          (${id}, 'Histórico indistinguível', 55, 'EXPENSE', 'WEEKLY', ${cursor}, ${linked ? "category" : null}, ${linked ? "sentinel" : null}, ${linked ? "card" : null}, ${!linked}, ${storedAt})`;
      }
      await db.transaction.createMany({ data: ["manual", "legacy"].map(id => ({
        id, description: "Histórico indistinguível", type: "EXPENSE", amount: 55,
        date: cursor, accountId: "sentinel", categoryId: "category", cardId: "card",
      })) });
      await db.savingsGoal.create({ data: {
        id: "goal", name: "Caixinha sintética", targetAmount: 100, currentAmount: 120,
        isCompleted: true, accountId: "sentinel",
      } });
      const balances = await db.account.findMany();
      const cards = await db.card.findMany();
      const transactions = await db.transaction.findMany({ orderBy: { id: "asc" } });
      const goals = await db.savingsGoal.findMany();
      const date = new Date("2026-12-20T18:00:00Z");
      let milestone = { id: "meta-conquistada", unlockedAt: null as Date | null };
      if (variant !== "anterior aos dois") {
        applyUpgrade(url, "upgrade-savings-achievement.sql");
        if (variant === "Caixinhas com data") {
          milestone = await db.achievementMilestone.update({ where: { id: milestone.id }, data: { unlockedAt: date } });
        }
        expect(await db.achievementMilestone.findUnique({ where: { id: milestone.id } })).toEqual(milestone);
      }
      await db.$disconnect();
      if (variant === "anterior aos dois") applyUpgrade(url, "upgrade-savings-achievement.sql");
      applyUpgrade(url, "recurring-processing-upgrade.sql");
      upgraded = reopen(url);
      expect(await upgraded.account.findMany()).toEqual(balances);
      expect(await upgraded.card.findMany()).toEqual(cards);
      expect(await upgraded.transaction.findMany({ orderBy: { id: "asc" } })).toEqual(transactions);
      expect(await upgraded.savingsGoal.findMany()).toEqual(goals);
      expect(await upgraded.achievementMilestone.findUnique({ where: { id: milestone.id } })).toEqual(milestone);
      expect(await upgraded.recurringTransaction.findMany({ orderBy: { id: "asc" } })).toMatchObject([
        { id: "paused", description: "Histórico indistinguível", amount: 55, nextDate: cursor, updatedAt: storedAt,
          accountId: "sentinel", cardId: "card", categoryId: "category", isActive: false,
          expectedAccountId: "sentinel", expectedCardId: "card", expectedCategoryId: "category",
          revision: 0, legacyPauseWithoutStart: true, scheduleAnchorDay: null, legacyFloorDay: null },
        { id: "unlinked", nextDate: cursor, updatedAt: storedAt, isActive: true,
          accountId: null, categoryId: null, cardId: null, expectedAccountId: null, expectedCardId: null,
          expectedCategoryId: null, revision: 0, legacyPauseWithoutStart: false, scheduleAnchorDay: null, legacyFloorDay: null },
      ]);
      expect(await upgraded.recurringOpenPause.count()).toBe(0);
      expect(await upgraded.recurringPause.count()).toBe(0);
      expect(await upgraded.recurringOccurrence.count()).toBe(0);
      expect(await upgraded.recurringProcessReceipt.count()).toBe(0);
      expect(await upgraded.transaction.count({ where: { recurringOrigin: { isNot: null } } })).toBe(0);
    } finally {
      await upgraded?.$disconnect();
      await legacy.close();
    }
  },
);
