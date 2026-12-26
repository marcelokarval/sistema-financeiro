import { afterAll, beforeAll, beforeEach, describe, expect, mock, setSystemTime, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { installRecurringScheduleFixture } from "@/test-utils/recurring-sqlite";

describe("GET /api/upcoming-bills - vencimento de cartão, domingo e fatura zerada", () => {
  let tempDir: string;
  let localDb: PrismaClient;
  let GET: typeof import("./route").GET;

  beforeAll(async () => {
    tempDir = mkdtempSync(join(tmpdir(), "upcoming-bills-test-"));
    const dbPath = join(tempDir, "test.sqlite");
    localDb = new PrismaClient({ datasources: { db: { url: `file:${dbPath}` } } });

    const ddl = [
      `CREATE TABLE "Account" ("id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "type" TEXT NOT NULL DEFAULT 'CASH', "balance" REAL NOT NULL DEFAULT 0, "color" TEXT NOT NULL DEFAULT '#6366f1', "icon" TEXT NOT NULL DEFAULT 'wallet', "isActive" BOOLEAN NOT NULL DEFAULT true, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
      `CREATE TABLE "Card" ("id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "type" TEXT NOT NULL DEFAULT 'CREDIT', "brand" TEXT NOT NULL DEFAULT 'VISA', "lastFourDigits" TEXT NOT NULL, "creditLimit" REAL NOT NULL DEFAULT 0, "currentBalance" REAL NOT NULL DEFAULT 0, "closingDay" INTEGER NOT NULL DEFAULT 1, "dueDay" INTEGER NOT NULL DEFAULT 10, "color" TEXT NOT NULL DEFAULT '#8b5cf6', "flag" TEXT NOT NULL DEFAULT '', "isActive" BOOLEAN NOT NULL DEFAULT true, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
      `CREATE TABLE "Category" ("id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "icon" TEXT NOT NULL DEFAULT 'tag', "type" TEXT NOT NULL DEFAULT 'EXPENSE', "color" TEXT NOT NULL DEFAULT '#6b7280', "isActive" BOOLEAN NOT NULL DEFAULT true, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
      `CREATE TABLE "InstallmentPlan" ("id" TEXT NOT NULL PRIMARY KEY, "description" TEXT NOT NULL, "totalAmount" REAL NOT NULL, "installmentCount" INTEGER NOT NULL, "paidInstallments" INTEGER NOT NULL DEFAULT 0, "monthlyValue" REAL NOT NULL, "interestRate" REAL NOT NULL DEFAULT 0, "startDate" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "nextPaymentDate" DATETIME, "type" TEXT NOT NULL DEFAULT 'FINANCING', "status" TEXT NOT NULL DEFAULT 'ACTIVE', "cardId" TEXT REFERENCES "Card"("id"), "accountId" TEXT, "categoryId" TEXT REFERENCES "Category"("id"), "isActive" BOOLEAN NOT NULL DEFAULT true, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
      `CREATE TABLE "Installment" ("id" TEXT NOT NULL PRIMARY KEY, "number" INTEGER NOT NULL, "amount" REAL NOT NULL, "dueDate" DATETIME NOT NULL, "paidDate" DATETIME, "status" TEXT NOT NULL DEFAULT 'PENDING', "notes" TEXT NOT NULL DEFAULT '', "installmentPlanId" TEXT NOT NULL REFERENCES "InstallmentPlan"("id") ON DELETE CASCADE, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
      `CREATE TABLE "Consortium" ("id" TEXT NOT NULL PRIMARY KEY, "description" TEXT NOT NULL, "group" TEXT NOT NULL DEFAULT '', "quota" TEXT NOT NULL DEFAULT '', "administrator" TEXT NOT NULL DEFAULT '', "totalAmount" REAL NOT NULL, "fundedAmount" REAL NOT NULL DEFAULT 0, "monthlyPayment" REAL NOT NULL, "installmentCount" INTEGER NOT NULL, "paidInstallments" INTEGER NOT NULL DEFAULT 0, "startDate" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "endDate" DATETIME, "nextAssemblyDate" DATETIME, "assembliesAttended" INTEGER NOT NULL DEFAULT 0, "status" TEXT NOT NULL DEFAULT 'ACTIVE', "categoryId" TEXT REFERENCES "Category"("id"), "accountId" TEXT, "isActive" BOOLEAN NOT NULL DEFAULT true, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
      `CREATE TABLE "ConsortiumInstallment" ("id" TEXT NOT NULL PRIMARY KEY, "number" INTEGER NOT NULL, "amount" REAL NOT NULL, "dueDate" DATETIME NOT NULL, "paidDate" DATETIME, "status" TEXT NOT NULL DEFAULT 'PENDING', "notes" TEXT NOT NULL DEFAULT '', "assemblyDate" DATETIME, "assemblyResult" TEXT NOT NULL DEFAULT '', "consortiumId" TEXT NOT NULL REFERENCES "Consortium"("id") ON DELETE CASCADE, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
    ];
    for (const sql of ddl) {
      await localDb.$executeRawUnsafe(sql);
    }
    await installRecurringScheduleFixture(localDb);

    mock.module("@/lib/db", () => ({ db: localDb }));
    ({ GET } = await import("./route"));
  });

  beforeEach(async () => {
    await localDb.recurringTransaction.deleteMany();
    await localDb.consortiumInstallment.deleteMany();
    await localDb.consortium.deleteMany();
    await localDb.installment.deleteMany();
    await localDb.installmentPlan.deleteMany();
    await localDb.card.deleteMany();
  });

  afterAll(async () => {
    setSystemTime();
    await localDb?.$disconnect();
    if (tempDir) rmSync(tempDir, { recursive: true, force: true });
  });

  test.each(["installments", "consortiums"] as const)("%s: primeira aberta coincide com a agenda por dia civil, instante, número e ID", async (resource) => {
    setSystemTime(new Date(2026, 1, 28, 12));
    const portfolio = resource === "installments" ? await import("../installments/route") : await import("../consortiums/route");
    const timed = new Date("2026-02-28T02:59:00Z");
    const midnight = new Date("2026-02-28T00:00:00Z");
    const lateFebruary = new Date("2026-03-01T02:59:00Z");
    // The same stored instant is Feb 27 in Bahia and Feb 28 in UTC.
    const west = timed.getDate() === 27;
    const children = [
      { id: "timed", number: 1, dueDate: timed, amount: 91 },
      { id: "z", number: 4, dueDate: midnight, amount: 104 },
      { id: "b", number: 2, dueDate: midnight, amount: 102 },
      { id: "a", number: 2, dueDate: midnight, amount: 101 },
      { id: "march", number: 5, dueDate: new Date("2026-03-01"), amount: 105 },
      { id: "boundary", number: 6, dueDate: lateFebruary, amount: 106 },
    ];
    const parent = { id: "p", description: "Contrato", totalAmount: 600, installmentCount: 6, installments: { create: children } };
    // Another parent shares exactly the same timestamp. Distinct dates are per parent.
    const sibling = { ...parent, id: "sibling", installments: { create: [{ id: "only", number: 1, dueDate: midnight, amount: 40 }] } };
    for (const data of [parent, sibling]) {
      if (resource === "installments") await localDb.installmentPlan.create({ data: { ...data, monthlyValue: 100 } });
      else await localDb.consortium.create({ data: { ...data, monthlyPayment: 100 } });
    }
    const response = await portfolio.GET(new NextRequest(`http://fixture.invalid/api/${resource}`));
    expect(response.status).toBe(200);
    const rows = await response.json();
    const row = rows.find((item: { id: string }) => item.id === "p");
    expect(row).not.toHaveProperty("installments");
    expect(row._count.installments).toBe(6);
    const expected = west
      ? { id: "timed", installmentNumber: 1, amount: 91, dueDate: "2026-02-28T02:59:00.000Z" }
      : { id: "a", installmentNumber: 2, amount: 101, dueDate: "2026-02-28T00:00:00.000Z" };
    expect(row.nextInstallment).toEqual(expected);
    expect(rows.find((item: { id: string }) => item.id === "sibling").nextInstallment.id).toBe("only");
    const { bills, summary } = await (await GET()).json();
    const agenda = bills.filter((bill: { recordId: string }) => bill.recordId === "p");
    expect(agenda[0]).toMatchObject({ ...expected, childId: expected.id, daysUntilDue: west ? -1 : 0 });
    expect(agenda.map((bill: { id: string }) => bill.id)).toEqual(west
      ? ["timed", "a", "b", "z", "boundary", "march"]
      : ["a", "b", "z", "timed", "march", "boundary"]);
    expect(summary.thisMonth.count).toBe(west ? 6 : 5);
  });

  test("agenda civil preserva pai e filho e distingue ontem à noite, hoje e amanhã no fim do mês", async () => {
    setSystemTime(new Date(2026, 1, 28, 12));
    await localDb.installmentPlan.create({ data: {
      id: "plan", description: "Financiamento", totalAmount: 600, installmentCount: 6, monthlyValue: 100,
      installments: { create: [
        { id: "yesterday", number: 1, amount: 90, dueDate: new Date(2026, 1, 27, 23, 59) },
        { id: "today", number: 2, amount: 110, status: "OVERDUE", dueDate: new Date("2026-02-28") },
        { id: "tomorrow", number: 3, amount: 85, dueDate: new Date(2026, 2, 1, 19) },
        { id: "last", number: 4, amount: 100, dueDate: new Date("2026-03-30") },
        { id: "outside", number: 5, amount: 100, dueDate: new Date("2026-03-31") },
        { id: "paid", number: 6, amount: 100, dueDate: new Date("2026-02-24"), status: "PAID" },
      ] },
    } });
    const { bills, summary } = await (await GET()).json();
    expect(bills).toMatchObject([
      { id: "yesterday", daysUntilDue: -1, status: "overdue", amount: 90 },
      { id: "today", daysUntilDue: 0, status: "urgent", amount: 110, dueDate: "2026-02-28T00:00:00.000Z" },
      { id: "tomorrow", daysUntilDue: 1, status: "urgent", amount: 85 },
      { id: "last", daysUntilDue: 30, status: "later", amount: 100 },
    ]);
    expect(bills).toHaveLength(4);
    for (const [index, childId] of ["yesterday", "today", "tomorrow", "last"].entries()) {
      expect(bills[index]).toMatchObject({ recordId: "plan", childId, installmentNumber: index + 1, installmentCount: 6, parentStatus: "ACTIVE" });
    }
    expect(summary).toMatchObject({ overdueCount: 1, totalAmount: 385, thisMonth: { count: 2, amount: 200 } });
  });

  test("consórcio preserva identidade da parcela selecionada e estado cadastrado do pai", async () => {
    setSystemTime(new Date(2026, 1, 28, 12));
    await localDb.consortium.create({ data: {
      id: "group", description: "Consórcio", totalAmount: 400, installmentCount: 4, monthlyPayment: 100,
      installments: { create: [
        { id: "past", number: 1, amount: 70, dueDate: new Date("2026-02-27") },
        { id: "current", number: 2, amount: 100, dueDate: new Date(2026, 1, 28, 23) },
        { id: "future", number: 3, amount: 130, dueDate: new Date("2026-03-01") },
        { id: "paid", number: 4, amount: 100, status: "PAID", dueDate: new Date("2026-02-27") },
      ] },
    } });
    const { bills, summary } = await (await GET()).json();
    expect(bills).toHaveLength(3);
    expect(bills).toMatchObject([
      { childId: "past", daysUntilDue: -1, status: "overdue" },
      { childId: "current", daysUntilDue: 0, status: "urgent" },
      { id: "future", childId: "future", recordId: "group", parentStatus: "ACTIVE", installmentNumber: 3, installmentCount: 4, amount: 130, daysUntilDue: 1 },
    ]);
    expect(summary).toMatchObject({ overdueCount: 1, totalAmount: 300, thisMonth: { count: 2, amount: 170 } });
  });

  test("preserva os estados não encerrados do pai sem usá-los para inferir atraso", async () => {
    setSystemTime(new Date(2026, 1, 28, 12));
    const child = { number: 1, amount: 100, dueDate: new Date("2026-03-01") };
    const parent = { description: "Contrato", totalAmount: 100, installmentCount: 1, installments: { create: child } };
    await localDb.installmentPlan.create({ data: { ...parent, id: "p", status: "OVERDUE", monthlyValue: 100 } });
    await localDb.consortium.create({ data: { ...parent, id: "c", status: "CONTEMPLATED", monthlyPayment: 100 } });
    const { bills } = await (await GET()).json();
    expect(bills).toContainEqual(expect.objectContaining({ recordId: "p", parentStatus: "OVERDUE", daysUntilDue: 1, status: "urgent" }));
    expect(bills).toContainEqual(expect.objectContaining({ recordId: "c", parentStatus: "CONTEMPLATED", daysUntilDue: 1, status: "urgent" }));
  });

  test("exclui pais encerrados ou inativos e cartão de débito sem apagar os filhos", async () => {
    setSystemTime(new Date(2026, 1, 28, 12));
    const child = { number: 1, amount: 100, dueDate: new Date("2026-02-28") };
    for (const status of ["CANCELLED", "COMPLETED", "ACTIVE"]) {
      const parent = { status, isActive: status !== "ACTIVE", description: "Encerrado", totalAmount: 100, installmentCount: 1, installments: { create: child } };
      await localDb.installmentPlan.create({ data: { ...parent, monthlyValue: 100 } });
      await localDb.consortium.create({ data: { ...parent, monthlyPayment: 100 } });
    }
    await localDb.card.create({ data: { name: "Débito", type: "DEBIT", lastFourDigits: "1515", currentBalance: 200, dueDay: 28 } });
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ bills: [], summary: { totalAmount: 0 } });
    expect(await localDb.installment.count()).toBe(3);
    expect(await localDb.consortiumInstallment.count()).toBe(3);
  });

  test("recorrência e crédito têm ID direto e dia civil; ciclo já passado avança sem inferir atraso", async () => {
    setSystemTime(new Date(2026, 1, 28, 12));
    await localDb.card.create({ data: { id: "cc", name: "Crédito", lastFourDigits: "4040", currentBalance: 80, dueDay: 27 } });
    await localDb.recurringTransaction.create({ data: {
      id: "rec", description: "Serviço", amount: 40, frequency: "MONTHLY", type: "EXPENSE", nextDate: new Date(2026, 1, 28, 18),
    } });
    const { bills } = await (await GET()).json();
    expect(bills).toMatchObject([
      { type: "recurring", id: "rec", recordId: "rec", daysUntilDue: 0 },
      { type: "card", id: "card-cc", recordId: "cc", daysUntilDue: 27, status: "later" },
    ]);
  });

  test("limita dueDay=31 em fevereiro de 2026 para 2026-02-28 e omite cartões com currentBalance <= 0", async () => {
    setSystemTime(new Date("2026-02-10T12:00:00Z"));

    await localDb.card.createMany({
      data: [
        {
          id: "c31",
          name: "Cartão Dia 31",
          type: "CREDIT",
          brand: "VISA",
          lastFourDigits: "1111",
          creditLimit: 5000,
          currentBalance: 450,
          closingDay: 24,
          dueDay: 31,
          isActive: true,
        },
        {
          id: "czero",
          name: "Cartão Zerado",
          type: "CREDIT",
          brand: "MASTERCARD",
          lastFourDigits: "2222",
          creditLimit: 3000,
          currentBalance: 0,
          closingDay: 8,
          dueDay: 15,
          isActive: true,
        },
      ],
    });

    const res = await GET();
    expect(res.status).toBe(200);
    const data = await res.json();

    const card31Bill = data.bills.find((b: { id: string }) => b.id === "card-c31");
    expect(card31Bill).toBeDefined();
    const due = new Date(card31Bill.dueDate);
    expect(due.getFullYear()).toBe(2026);
    expect(due.getMonth()).toBe(1);
    expect(due.getDate()).toBe(28);

    expect(data.bills.some((b: { id: string }) => b.id === "card-czero")).toBe(false);
  });

  test("em consulta no domingo, summary.thisWeek encerra no próprio domingo às 23:59:59.999 e exclui segunda-feira", async () => {
    // Fixar domingo ao meio-dia civil no fuso do cenário.
    setSystemTime(new Date(2026, 10, 22, 12));

    await localDb.recurringTransaction.createMany({
      data: [
        {
          id: "rec-sun",
          description: "Conta Domingo",
          amount: 200,
          type: "EXPENSE",
          frequency: "MONTHLY",
          nextDate: new Date(2026, 10, 22, 18, 0, 0),
          isActive: true,
        },
        {
          id: "rec-mon",
          description: "Conta Segunda",
          amount: 500,
          type: "EXPENSE",
          frequency: "MONTHLY",
          nextDate: new Date(2026, 10, 23, 10, 0, 0),
          isActive: true,
        },
      ],
    });

    const res = await GET();
    expect(res.status).toBe(200);
    const data = await res.json();

    expect(data.bills).toHaveLength(2);
    expect(data.summary.thisWeek.count).toBe(1);
    expect(data.summary.thisWeek.amount).toBe(200);
  });

  test("próximos vencimentos soma despesas recorrentes sem incluir o salário", async () => {
    setSystemTime(new Date(2026, 10, 10, 12));
    await localDb.recurringTransaction.createMany({ data: [
      { id: "salary", description: "Salário", type: "INCOME", amount: 1500, frequency: "MONTHLY", nextDate: new Date(2026, 10, 11) },
      { id: "internet", description: "Internet", type: "EXPENSE", amount: 100, frequency: "MONTHLY", nextDate: new Date(2026, 10, 11) },
    ] });
    const response = await GET();
    expect(response.status).toBe(200);
    const { bills, summary } = await response.json();
    expect(bills.map((bill: { id: string }) => bill.id)).toEqual(["internet"]);
    expect(summary).toMatchObject({ totalAmount: 100, thisWeek: { amount: 100, count: 1 }, thisMonth: { amount: 100, count: 1 } });
    expect(await localDb.recurringTransaction.count()).toBe(2);
  });

  test.each([
    ["pt", "Parcelamento", "Consórcio", "Recorrente"],
    ["es", "Plan de cuotas", "Consorcio", "Recurrente"],
    ["en", "Installment", "Consortium", "Recurring"],
  ])("%s: mantém o nome do cartão sem inferir fatura e localiza as demais fontes", async (locale, plan, consortium, recurring) => {
    setSystemTime(new Date("2026-11-10T12:00:00Z"));

    await localDb.card.create({
      data: {
        id: "c-i18n",
        name: "Nubank",
        type: "CREDIT",
        brand: "MASTERCARD",
        lastFourDigits: "9999",
        creditLimit: 5000,
        currentBalance: 300,
        closingDay: 10,
        dueDay: 18,
        isActive: true,
      },
    });
    await localDb.installmentPlan.create({
      data: {
        id: "ip-i18n",
        description: "Notebook",
        totalAmount: 1200,
        installmentCount: 6,
        monthlyValue: 200,
        type: "",
      },
    });
    await localDb.installment.create({
      data: {
        id: "inst-i18n",
        number: 1,
        amount: 200,
        dueDate: new Date("2026-11-15T12:00:00Z"),
        status: "PENDING",
        installmentPlanId: "ip-i18n",
      },
    });
    await localDb.consortium.create({
      data: {
        id: "cons-i18n",
        description: "Auto",
        totalAmount: 10000,
        monthlyPayment: 500,
        installmentCount: 20,
      },
    });
    await localDb.consortiumInstallment.create({
      data: {
        id: "ci-i18n",
        number: 1,
        amount: 500,
        dueDate: new Date("2026-11-16T12:00:00Z"),
        status: "PENDING",
        consortiumId: "cons-i18n",
      },
    });
    await localDb.recurringTransaction.create({
      data: {
        id: "rec-i18n",
        description: "Internet",
        amount: 120,
        type: "EXPENSE",
        frequency: "MONTHLY",
        nextDate: new Date("2026-11-17T12:00:00Z"),
        isActive: true,
      },
    });

    const response = locale === "pt" ? await GET() : await GET(new NextRequest(`http://localhost/api/upcoming-bills?locale=${locale}`));
    expect(response.status).toBe(200);
    const { bills } = await response.json();
    const bill = (id: string) => bills.find((row: { id: string }) => row.id === id);
    expect(bill("inst-i18n").source).toBe(plan);
    expect(bill("ci-i18n").source).toBe(consortium);
    expect(bill("rec-i18n").source).toBe(recurring);
    expect(bill("card-c-i18n")).toMatchObject({
      title: "Nubank", amount: 300, recordId: "c-i18n", type: "card", source: "MASTERCARD ****9999",
    });
  });
});
