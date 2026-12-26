import { afterAll, beforeAll, beforeEach, describe, expect, mock, setSystemTime, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { installRecurringOccurrenceFixture } from "@/test-utils/recurring-sqlite";
import { formatServerCurrencyBRL } from "@/lib/server-i18n";

type AchievementResponse = {
  id: string;
  title: string;
  description: string;
  icon: string;
  category: string;
  unlocked: boolean;
  currentValue: number;
  targetValue: number;
  progress: number;
  unlockedAt: string | null;
};

describe("GET /api/achievements - i18n (pt/es/en) e compatibilidade", () => {
  let tempDir: string;
  let localDb: PrismaClient;
  let GET: typeof import("./route").GET;

  beforeAll(async () => {
    tempDir = mkdtempSync(join(tmpdir(), "achievements-test-"));
    const dbPath = join(tempDir, "test.sqlite");
    localDb = new PrismaClient({ datasources: { db: { url: `file:${dbPath}` } } });

    const ddl = [
      `CREATE TABLE "AchievementMilestone" ("id" TEXT NOT NULL PRIMARY KEY, "unlockedAt" DATETIME)`,
      `CREATE TABLE "Account" ("id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "type" TEXT NOT NULL DEFAULT 'CASH', "balance" REAL NOT NULL DEFAULT 0, "color" TEXT NOT NULL DEFAULT '#6366f1', "icon" TEXT NOT NULL DEFAULT 'wallet', "isActive" BOOLEAN NOT NULL DEFAULT true, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
      `CREATE TABLE "Card" ("id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "type" TEXT NOT NULL DEFAULT 'CREDIT', "brand" TEXT NOT NULL DEFAULT 'VISA', "lastFourDigits" TEXT NOT NULL, "creditLimit" REAL NOT NULL DEFAULT 0, "currentBalance" REAL NOT NULL DEFAULT 0, "closingDay" INTEGER NOT NULL DEFAULT 1, "dueDay" INTEGER NOT NULL DEFAULT 10, "color" TEXT NOT NULL DEFAULT '#8b5cf6', "flag" TEXT NOT NULL DEFAULT '', "isActive" BOOLEAN NOT NULL DEFAULT true, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
      `CREATE TABLE "Category" ("id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "icon" TEXT NOT NULL DEFAULT 'tag', "type" TEXT NOT NULL DEFAULT 'EXPENSE', "color" TEXT NOT NULL DEFAULT '#6b7280', "isActive" BOOLEAN NOT NULL DEFAULT true, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
      `CREATE TABLE "Transaction" ("id" TEXT NOT NULL PRIMARY KEY, "type" TEXT NOT NULL, "amount" REAL NOT NULL, "description" TEXT NOT NULL, "date" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "notes" TEXT NOT NULL DEFAULT '', "categoryId" TEXT, "accountId" TEXT, "cardId" TEXT, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
      `CREATE TABLE "Purchase" ("id" TEXT NOT NULL PRIMARY KEY, "merchant" TEXT NOT NULL, "totalAmount" REAL NOT NULL, "date" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "notes" TEXT NOT NULL DEFAULT '', "installmentNumber" INTEGER NOT NULL DEFAULT 1, "installmentTotal" INTEGER NOT NULL DEFAULT 1, "cardId" TEXT, "accountId" TEXT, "categoryId" TEXT, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
      `CREATE TABLE "SavingsGoal" ("id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "description" TEXT NOT NULL DEFAULT '', "type" TEXT NOT NULL DEFAULT 'SAVINGS', "targetAmount" REAL NOT NULL, "currentAmount" REAL NOT NULL DEFAULT 0, "monthlyContribution" REAL NOT NULL DEFAULT 0, "yieldRate" REAL NOT NULL DEFAULT 0, "startDate" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "targetDate" DATETIME, "accountId" TEXT, "isCompleted" BOOLEAN NOT NULL DEFAULT false, "color" TEXT NOT NULL DEFAULT '#22c55e', "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
      `CREATE TABLE "Investment" ("id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "type" TEXT NOT NULL DEFAULT 'STOCK', "description" TEXT NOT NULL DEFAULT '', "currentBalance" REAL NOT NULL DEFAULT 0, "investedAmount" REAL NOT NULL DEFAULT 0, "yieldRate" REAL NOT NULL DEFAULT 0, "brokerage" TEXT NOT NULL DEFAULT '', "ticker" TEXT NOT NULL DEFAULT '', "accountId" TEXT, "categoryId" TEXT, "isActive" BOOLEAN NOT NULL DEFAULT true, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
      `CREATE TABLE "InstallmentPlan" ("id" TEXT NOT NULL PRIMARY KEY, "description" TEXT NOT NULL, "totalAmount" REAL NOT NULL, "installmentCount" INTEGER NOT NULL, "paidInstallments" INTEGER NOT NULL DEFAULT 0, "monthlyValue" REAL NOT NULL, "interestRate" REAL NOT NULL DEFAULT 0, "startDate" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "nextPaymentDate" DATETIME, "type" TEXT NOT NULL DEFAULT 'FINANCING', "status" TEXT NOT NULL DEFAULT 'ACTIVE', "cardId" TEXT, "accountId" TEXT, "categoryId" TEXT, "isActive" BOOLEAN NOT NULL DEFAULT true, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
    ];
    for (const sql of ddl) {
      await localDb.$executeRawUnsafe(sql);
    }

    await installRecurringOccurrenceFixture(localDb);
    mock.module("@/lib/db", () => ({ db: localDb }));
    ({ GET } = await import("./route"));
  });

  beforeEach(async () => {
    setSystemTime(new Date("2026-11-15T12:00:00Z"));
    await localDb.achievementMilestone.deleteMany();
    await localDb.installmentPlan.deleteMany();
    await localDb.investment.deleteMany();
    await localDb.savingsGoal.deleteMany();
    await localDb.purchase.deleteMany();
    await localDb.transaction.deleteMany();
    await localDb.category.deleteMany();
    await localDb.card.deleteMany();
    await localDb.account.deleteMany();
  });

  afterAll(async () => {
    setSystemTime();
    await localDb?.$disconnect();
    if (tempDir) rmSync(tempDir, { recursive: true, force: true });
  });

  test('F1 conquistas de dívida e patrimônio usam só crédito ativo', async () => {
    await localDb.card.createMany({ data: [
      { name: 'Crédito', lastFourDigits: '1111', currentBalance: 258 },
      { name: 'Legado', lastFourDigits: '2222', type: 'DEBIT', currentBalance: 987.65 },
      { name: 'Inativo', lastFourDigits: '3333', isActive: false, currentBalance: 70 },
    ] });
    const { achievements } = await (await GET()).json();
    expect(achievements).toContainEqual(expect.objectContaining({ id: 'patrimonio-crescendo', currentValue: -258 }));
    expect(achievements).toContainEqual(expect.objectContaining({ id: 'sem-dividas', targetValue: 1, unlocked: false }));
  });

  test("GET() sem argumentos retorna conquistas em pt preservando id, icon, category e BRL", async () => {
    await localDb.account.create({
      data: { id: "acc-1", name: "Conta", balance: 1500 },
    });

    const res = await GET();
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      achievements: Array<{
        id: string;
        title: string;
        description: string;
        icon: string;
        category: string;
        unlocked: boolean;
      }>;
    };

    expect(data.achievements).toHaveLength(12);
    const first = data.achievements.find((a) => a.id === "primeira-economia");
    expect(first?.title).toBe("Primeira Economia");
    expect(first?.icon).toBe("PiggyBank");
    expect(first?.category).toBe("poupanca");

    const netWorth = data.achievements.find((a) => a.id === "patrimonio-crescendo");
    expect(netWorth?.title).toBe("Patrimônio Crescendo");
    expect(netWorth?.category).toBe("investimento");
    expect(netWorth?.description).toBe(
      `Patrimônio líquido positivo e acima de ${formatServerCurrencyBRL(1000, "pt")}`
    );
    expect(netWorth?.unlocked).toBe(true);
  });

  test("GET(req) traduz 12 conquistas para en e es preservando id, icon, category e BRL", async () => {
    const resEn = await GET(new NextRequest("http://localhost/api/achievements?locale=en"));
    expect(resEn.status).toBe(200);
    const dataEn = (await resEn.json()) as {
      achievements: Array<{
        id: string;
        title: string;
        description: string;
        icon: string;
        category: string;
      }>;
    };

    expect(dataEn.achievements).toHaveLength(12);
    expect(dataEn.achievements.find((a) => a.id === "primeira-economia")?.title).toBe("First Savings");
    expect(dataEn.achievements.find((a) => a.id === "sem-dividas")?.category).toBe("controle");
    expect(dataEn.achievements.find((a) => a.id === "financeiro-completo")?.category).toBe("exploracao");
    expect(dataEn.achievements.find((a) => a.id === "patrimonio-crescendo")?.description).toBe(
      `Positive net worth above ${formatServerCurrencyBRL(1000, "en")}`
    );
    expect(dataEn.achievements.find((a) => a.id === "financeiro-completo")?.title).toBe("Complete Finance");

    const resEs = await GET(new NextRequest("http://localhost/api/achievements?locale=es"));
    expect(resEs.status).toBe(200);
    const dataEs = (await resEs.json()) as {
      achievements: Array<{
        id: string;
        title: string;
        description: string;
        icon: string;
        category: string;
      }>;
    };

    expect(dataEs.achievements).toHaveLength(12);
    expect(dataEs.achievements.find((a) => a.id === "primeira-economia")?.title).toBe("Primer Ahorro");
    expect(dataEs.achievements.find((a) => a.id === "patrimonio-crescendo")?.description).toBe(
      `Patrimonio neto positivo y superior a ${formatServerCurrencyBRL(1000, "es")}`
    );
    expect(dataEs.achievements.find((a) => a.id === "financeiro-completo")?.title).toBe("Finanzas Completas");
  });

  test.each([
    { locale: "pt", title: "Meta Conquistada", description: "Complete qualquer meta de poupança" },
    { locale: "es", title: "Meta Alcanzada", description: "Complete cualquier meta de ahorro" },
    { locale: "en", title: "Goal Achieved", description: "Complete any savings goal" },
  ])("AC-SAV-LEGACY $locale: marco sem data preserva os outros onze badges", async ({ locale, title, description }) => {
    const id = "meta-conquistada";
    const request = new NextRequest(`http://localhost/api/achievements?locale=${locale}`);
    const read = async () => {
      const response = await GET(request);
      expect(response.status).toBe(200);
      const { achievements } = await response.json() as { achievements: AchievementResponse[] };
      expect(achievements).toHaveLength(12);
      return achievements;
    };
    await localDb.savingsGoal.create({ data: { name: "Meta em andamento", targetAmount: 100, currentAmount: 80 } });
    const before = await read();
    const base = { id, title, description, category: "poupanca", icon: "Award", targetValue: 1, unlockedAt: null };
    expect(before.find(item => item.id === id)).toEqual({ ...base, unlocked: false, currentValue: 0, progress: 0 });
    expect(before.find(item => item.id === "financeiro-completo")).toMatchObject({ currentValue: 1, targetValue: 3, unlocked: false });
    expect(await localDb.achievementMilestone.count()).toBe(0);

    await localDb.achievementMilestone.create({ data: { id, unlockedAt: null } });
    const after = await read();
    expect(after.find(item => item.id === id)).toEqual({ ...base, unlocked: true, currentValue: 1, progress: 100 });
    expect(after.filter(item => item.id !== id)).toEqual(before.filter(item => item.id !== id));

    await localDb.savingsGoal.deleteMany();
    const afterDelete = await read();
    expect(afterDelete.find(item => item.id === id)).toEqual({ ...base, unlocked: true, currentValue: 1, progress: 100 });
    expect(afterDelete.find(item => item.id === "financeiro-completo")).toMatchObject({ currentValue: 0, targetValue: 3, unlocked: false });
  });

  test("retorna erro 500 localizado com code e X-Error-Code em falha inesperada", async () => {
    const failing = localDb.$extends({ query: { account: { findMany() { throw new Error("db down"); } } } });
    mock.module("@/lib/db", () => ({ db: failing }));
    try {
      const resEn = await GET(new NextRequest("http://localhost/api/achievements?locale=en"));
      expect(resEn.status).toBe(500);
      expect(resEn.headers.get("X-Error-Code")).toBe("INTERNAL_ERROR");
      expect(await resEn.json()).toEqual({
        error: "Internal server error",
        code: "INTERNAL_ERROR",
      });
    } finally {
      mock.module("@/lib/db", () => ({ db: localDb }));
    }
  });
});
