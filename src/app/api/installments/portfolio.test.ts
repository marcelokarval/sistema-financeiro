import { afterAll, beforeAll, beforeEach, expect, mock, setSystemTime, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { dateFmt } from "@/lib/helpers";

let dir: string;
let db: PrismaClient;
let route: typeof import("./route");
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "installments-portfolio-"));
  db = new PrismaClient({ datasources: { db: { url: `file:${join(dir, "fixture.sqlite")}` } } });
  for (const ddl of [
      `CREATE TABLE "Account" ("id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "type" TEXT NOT NULL DEFAULT 'CASH', "balance" REAL NOT NULL DEFAULT 0, "color" TEXT NOT NULL DEFAULT '#6366f1', "icon" TEXT NOT NULL DEFAULT 'wallet', "isActive" BOOLEAN NOT NULL DEFAULT true, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
      `CREATE TABLE "Card" ("id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "type" TEXT NOT NULL DEFAULT 'CREDIT', "brand" TEXT NOT NULL DEFAULT 'VISA', "lastFourDigits" TEXT NOT NULL, "creditLimit" REAL NOT NULL DEFAULT 0, "currentBalance" REAL NOT NULL DEFAULT 0, "closingDay" INTEGER NOT NULL DEFAULT 1, "dueDay" INTEGER NOT NULL DEFAULT 10, "color" TEXT NOT NULL DEFAULT '#8b5cf6', "flag" TEXT NOT NULL DEFAULT '', "isActive" BOOLEAN NOT NULL DEFAULT true, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
      `CREATE TABLE "Category" ("id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "icon" TEXT NOT NULL DEFAULT 'tag', "type" TEXT NOT NULL DEFAULT 'EXPENSE', "color" TEXT NOT NULL DEFAULT '#6b7280', "isActive" BOOLEAN NOT NULL DEFAULT true, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
      `CREATE TABLE "InstallmentPlan" ("id" TEXT NOT NULL PRIMARY KEY, "description" TEXT NOT NULL, "totalAmount" REAL NOT NULL, "installmentCount" INTEGER NOT NULL, "paidInstallments" INTEGER NOT NULL DEFAULT 0, "monthlyValue" REAL NOT NULL, "interestRate" REAL NOT NULL DEFAULT 0, "startDate" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "nextPaymentDate" DATETIME, "type" TEXT NOT NULL DEFAULT 'FINANCING', "status" TEXT NOT NULL DEFAULT 'ACTIVE', "cardId" TEXT REFERENCES "Card"("id"), "accountId" TEXT, "categoryId" TEXT REFERENCES "Category"("id"), "isActive" BOOLEAN NOT NULL DEFAULT true, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
      `CREATE TABLE "Installment" ("id" TEXT NOT NULL PRIMARY KEY, "number" INTEGER NOT NULL, "amount" REAL NOT NULL, "dueDate" DATETIME NOT NULL, "paidDate" DATETIME, "status" TEXT NOT NULL DEFAULT 'PENDING', "notes" TEXT NOT NULL DEFAULT '', "installmentPlanId" TEXT NOT NULL REFERENCES "InstallmentPlan"("id") ON DELETE CASCADE, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  ]) await db.$executeRawUnsafe(ddl);
  mock.module("@/lib/db", () => ({ db }));
  route = await import("./route");
});
beforeEach(async () => {
  await db.installment.deleteMany();
  await db.installmentPlan.deleteMany();
  setSystemTime(new Date(2026, 1, 20, 14));
});
afterAll(async () => {
  setSystemTime();
  await db?.$disconnect();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

const get = async (query = "") => {
  const response = await route.GET(new NextRequest(`http://fixture.invalid/api/installments${query}`));
  expect(response.status).toBe(200);
  return response.json();
};

test("soma os valores reais sem confundir principal, parcelas pagas e saldo em aberto", async () => {
  await db.installmentPlan.create({ data: {
    id: "a", description: "Plano sintético", totalAmount: 1000, installmentCount: 10, monthlyValue: 120, paidInstallments: 9,
    installments: { create: Array.from({ length: 10 }, (_, index) => ({
      number: index + 1, amount: index === 0 ? 100 : 120, status: index === 9 ? "PENDING" : "PAID", dueDate: new Date(2026, 1, 19),
    })) },
  } });
  const [plan] = await get();
  const expected = { totalAmount: 1000, metrics: { paidAmount: 1060, remainingAmount: 120 } };
  expect(plan).toMatchObject(expected);
  expect(plan).not.toHaveProperty("installments");
  expect(await get("?id=a")).toMatchObject(expected);
  await db.installment.updateMany({ where: { installmentPlanId: "a" }, data: { status: "PAID" } });
  await db.installmentPlan.update({ where: { id: "a" }, data: { status: "COMPLETED", paidInstallments: 10 } });
  const complete = { totalAmount: 1000, metrics: { paidAmount: 1180, remainingAmount: 0, overdueCount: 0 } };
  expect((await get())[0]).toMatchObject(complete);
  expect(await get("?id=a")).toMatchObject(complete);
});

test("atraso civil ignora hoje, futuras e pagas mesmo com status legado divergente", async () => {
  await db.installmentPlan.create({ data: {
    id: "a", description: "Plano sintético", totalAmount: 400, installmentCount: 4, monthlyValue: 100,
    installments: { create: [
      { number: 1, dueDate: new Date(2026, 1, 19, 23, 59), status: "PENDING", amount: 100 },
      { number: 2, dueDate: new Date("2026-02-20T00:00:00Z"), status: "PENDING", amount: 100 },
      { number: 3, dueDate: new Date(2026, 1, 21), status: "OVERDUE", amount: 100 },
      { number: 4, dueDate: new Date(2026, 1, 19), status: "PAID", amount: 100 },
    ] },
  } });
  await db.installmentPlan.create({ data: {
    id: "b", status: "OVERDUE", description: "Plano com status antigo", totalAmount: 100, installmentCount: 1, monthlyValue: 100,
    installments: { create: { number: 1, dueDate: new Date(2026, 1, 21), status: "PENDING", amount: 100 } },
  } });
  expect((await get("?status=OVERDUE")).map((plan: { id: string }) => plan.id)).toEqual(["a"]);
  const detail = await get("?id=a");
  expect(detail.metrics.overdueCount).toBe(1);
  expect(detail.installments.map((row: { isOverdue: boolean }) => row.isOverdue)).toEqual([true, false, false, false]);
  const plan = (await get()).find((row: { id: string }) => row.id === "a");
  expect(plan.metrics.overdueCount).toBe(1);
  expect(plan).not.toHaveProperty("installments");
});

test.each([
  ['2026-01-31', '2026', '28', '00:00:00'],
  [' 2026-01-31 ', '2026', '28', '00:00:00'],
  ['2026-01-31T00:00:00Z', '2026', '28', '00:00:00'],
  ['2026-01-31T09:45:00Z', '2026', '28', '09:45:00'],
  ['2024-01-31T00:00:00.000Z', '2024', '29', '00:00:00'],
] as const)('POST/GET e apresentação preservam dia-base para %s', async (startDate, year, endOfFebruary, time) => {
  const response = await route.POST(new NextRequest("http://fixture.invalid/api/installments", {
    method: "POST", body: JSON.stringify({ description: "Plano sintético", totalAmount: 360, installmentCount: 3, startDate }),
  }));
  expect(response.status).toBe(201);
  const { id } = await response.json();
  const detail = await get(`?id=${id}`);
  const dueDates = detail.installments.map((row: { dueDate: string }) => row.dueDate);
  expect(dueDates.map((date: string) => dateFmt(date, 'pt'))).toEqual([
    `31/01/${year}`, `${endOfFebruary}/02/${year}`, `31/03/${year}`,
  ]);
  expect(dueDates).toEqual([`${year}-01-31`, `${year}-02-${endOfFebruary}`, `${year}-03-31`].map((day) => `${day}T${time}.000Z`));
});
