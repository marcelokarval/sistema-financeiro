import { Database } from "bun:sqlite";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";

const repo = new URL("../../", import.meta.url);

// Subschema congelado do Prisma em 938d867, anterior aos dois upgrades.
// Inclui todos os escalares e FKs das tabelas que a prova de upgrade usa.
const legacySql = `
CREATE TABLE "Account" (
  "id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "type" TEXT NOT NULL DEFAULT 'CASH',
  "balance" REAL NOT NULL DEFAULT 0, "color" TEXT NOT NULL DEFAULT '#6366f1', "icon" TEXT NOT NULL DEFAULT 'wallet',
  "isActive" BOOLEAN NOT NULL DEFAULT true, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL
);
CREATE TABLE "Card" (
  "id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "type" TEXT NOT NULL DEFAULT 'CREDIT',
  "brand" TEXT NOT NULL DEFAULT 'VISA', "lastFourDigits" TEXT NOT NULL, "creditLimit" REAL NOT NULL DEFAULT 0,
  "currentBalance" REAL NOT NULL DEFAULT 0, "closingDay" INTEGER NOT NULL DEFAULT 1, "dueDay" INTEGER NOT NULL DEFAULT 10,
  "color" TEXT NOT NULL DEFAULT '#8b5cf6', "flag" TEXT NOT NULL DEFAULT '', "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL
);
CREATE TABLE "Category" (
  "id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "icon" TEXT NOT NULL DEFAULT 'tag', "type" TEXT NOT NULL DEFAULT 'EXPENSE',
  "color" TEXT NOT NULL DEFAULT '#6b7280', "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL
);
CREATE TABLE "Transaction" (
  "id" TEXT NOT NULL PRIMARY KEY, "type" TEXT NOT NULL, "amount" REAL NOT NULL, "description" TEXT NOT NULL,
  "date" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "notes" TEXT NOT NULL DEFAULT '',
  "categoryId" TEXT, "accountId" TEXT, "cardId" TEXT, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "Transaction_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "Transaction_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "Transaction_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "Card" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "Transaction_date_idx" ON "Transaction" ("date");
CREATE INDEX "Transaction_type_date_idx" ON "Transaction" ("type", "date");
CREATE INDEX "Transaction_accountId_idx" ON "Transaction" ("accountId");
CREATE INDEX "Transaction_categoryId_idx" ON "Transaction" ("categoryId");
CREATE INDEX "Transaction_cardId_idx" ON "Transaction" ("cardId");
CREATE TABLE "RecurringTransaction" (
  "id" TEXT NOT NULL PRIMARY KEY, "description" TEXT NOT NULL, "amount" REAL NOT NULL,
  "type" TEXT NOT NULL, "frequency" TEXT NOT NULL, "nextDate" DATETIME NOT NULL,
  "categoryId" TEXT, "accountId" TEXT, "cardId" TEXT, "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "RecurringTransaction_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "RecurringTransaction_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "RecurringTransaction_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "Card" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "RecurringTransaction_isActive_nextDate_idx" ON "RecurringTransaction" ("isActive", "nextDate");
CREATE INDEX "RecurringTransaction_accountId_idx" ON "RecurringTransaction" ("accountId");
CREATE INDEX "RecurringTransaction_categoryId_idx" ON "RecurringTransaction" ("categoryId");
CREATE INDEX "RecurringTransaction_cardId_idx" ON "RecurringTransaction" ("cardId");
CREATE TABLE "SavingsGoal" (
  "id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "description" TEXT NOT NULL DEFAULT '',
  "type" TEXT NOT NULL DEFAULT 'SAVINGS', "targetAmount" REAL NOT NULL, "currentAmount" REAL NOT NULL DEFAULT 0,
  "monthlyContribution" REAL NOT NULL DEFAULT 0, "yieldRate" REAL NOT NULL DEFAULT 0,
  "startDate" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "targetDate" DATETIME, "accountId" TEXT,
  "isCompleted" BOOLEAN NOT NULL DEFAULT false, "color" TEXT NOT NULL DEFAULT '#22c55e',
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "SavingsGoal_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
`;

let currentSql: string | undefined;

function getCurrentSql(): string {
  if (currentSql === undefined) {
    // O lado "vazio" não usa nenhum banco nem SQL de upgrade como entrada.
    const result = Bun.spawnSync([
      process.execPath, "--no-env-file", "./node_modules/.bin/prisma", "migrate", "diff",
      "--from-empty", "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: fileURLToPath(repo), timeout: 10_000 });
    if (result.exitCode !== 0) throw new Error(`Falha ao gerar a DDL do fixture (Prisma: ${result.exitCode})`);
    currentSql = result.stdout.toString();
  }
  return currentSql;
}

export async function createRecurringSqlite({ schema }: { schema: "current" | "legacy" }): Promise<{
  url: string;
  db: PrismaClient;
  close: () => Promise<void>;
}> {
  const directory = mkdtempSync(join(tmpdir(), "recurring-test-"));
  const path = join(directory, "fixture.sqlite");
  const url = `file:${path}`;
  try {
    using sqlite = new Database(path, { strict: true });
    sqlite.exec("PRAGMA foreign_keys = ON");
    sqlite.exec(schema === "current" ? getCurrentSql() : legacySql);
  } catch (error) {
    rmSync(directory, { recursive: true });
    throw error;
  }
  const db = new PrismaClient({ datasources: { db: { url } } });
  return {
    url,
    db,
    close: async () => {
      await db.$disconnect();
      rmSync(directory, { recursive: true, force: true });
    },
  };
}

// Para suítes que precisam manter as tabelas de controle próprias de outro recurso.
export async function installRecurringScheduleFixture(db: PrismaClient): Promise<void> {
  const names = ["RecurringTransaction", "RecurringOpenPause", "RecurringPause", "RecurringOccurrence", "RecurringProcessReceipt"];
  const ddl = getCurrentSql().split(";").map(part => part.replace(/^--[^\n]*$/gm, "").trim());
  const statements = ddl.filter(statement => names.some(table =>
    statement.startsWith(`CREATE TABLE "${table}" (`) ||
    (/^CREATE (?:UNIQUE )?INDEX /.test(statement) && statement.includes(` ON "${table}" (`)),
  ));
  if (statements.filter(statement => statement.startsWith("CREATE TABLE ")).length !== names.length) {
    throw new Error("DDL Prisma do fixture de recorrências incompleta");
  }
  await db.$transaction(statements.map(statement => db.$executeRawUnsafe(statement)));
}

export async function installRecurringOccurrenceFixture(db: PrismaClient): Promise<void> {
  const sql = readFileSync(new URL("prisma/recurring-processing-upgrade.sql", repo), "utf8");
  const block = /^-- BEGIN RECURRING OCCURRENCE DDL\n([\s\S]+?)^-- END RECURRING OCCURRENCE DDL$/m.exec(sql);
  if (!block) throw new Error("DDL canônica de ocorrência não encontrada");
  const statements = block[1].split(";").map(statement => statement.trim()).filter(Boolean);
  await db.$transaction(statements.map(statement => db.$executeRawUnsafe(statement)));
}
