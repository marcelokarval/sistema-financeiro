import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { fetchActivity } from "@/components/finance/dashboard-query";
import { formatPurchaseDate } from "@/lib/purchase-date";
import { installRecurringOccurrenceFixture } from "@/test-utils/recurring-sqlite";

describe("GET /api/purchases - busca case-insensitive em SQLite", () => {
  let tempDir: string;
  let localDb: PrismaClient;
  let GET: typeof import("./route").GET;
  let POST: typeof import("./route").POST;
  let PUT: typeof import("./route").PUT;
  let DELETE: typeof import("./route").DELETE;

  beforeAll(async () => {
    tempDir = mkdtempSync(join(tmpdir(), "purchases-test-"));
    const dbPath = join(tempDir, "test.sqlite");
    localDb = new PrismaClient({ datasources: { db: { url: `file:${dbPath}` } } });

    const ddl = [
      `CREATE TABLE "Transaction" ("id" TEXT NOT NULL PRIMARY KEY, "type" TEXT NOT NULL, "amount" REAL NOT NULL, "description" TEXT NOT NULL, "date" DATETIME NOT NULL, "notes" TEXT NOT NULL DEFAULT '', "categoryId" TEXT, "accountId" TEXT, "cardId" TEXT, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
      `CREATE TABLE "BudgetGoal" ("id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "description" TEXT NOT NULL DEFAULT '', "targetAmount" REAL NOT NULL, "currentAmount" REAL NOT NULL DEFAULT 0, "categoryId" TEXT, "startDate" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "endDate" DATETIME, "isCompleted" BOOLEAN NOT NULL DEFAULT false, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
      `CREATE TABLE "Account" ("id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "type" TEXT NOT NULL DEFAULT 'CASH', "balance" REAL NOT NULL DEFAULT 0, "color" TEXT NOT NULL DEFAULT '#6366f1', "icon" TEXT NOT NULL DEFAULT 'wallet', "isActive" BOOLEAN NOT NULL DEFAULT true, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
      `CREATE TABLE "Card" ("id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "type" TEXT NOT NULL DEFAULT 'CREDIT', "brand" TEXT NOT NULL DEFAULT 'VISA', "lastFourDigits" TEXT NOT NULL, "creditLimit" REAL NOT NULL DEFAULT 0, "currentBalance" REAL NOT NULL DEFAULT 0, "closingDay" INTEGER NOT NULL DEFAULT 1, "dueDay" INTEGER NOT NULL DEFAULT 10, "color" TEXT NOT NULL DEFAULT '#8b5cf6', "flag" TEXT NOT NULL DEFAULT '', "isActive" BOOLEAN NOT NULL DEFAULT true, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
      `CREATE TABLE "Category" ("id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "icon" TEXT NOT NULL DEFAULT 'tag', "type" TEXT NOT NULL DEFAULT 'EXPENSE', "color" TEXT NOT NULL DEFAULT '#6b7280', "isActive" BOOLEAN NOT NULL DEFAULT true, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
      `CREATE TABLE "Purchase" ("id" TEXT NOT NULL PRIMARY KEY, "merchant" TEXT NOT NULL, "totalAmount" REAL NOT NULL, "date" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "notes" TEXT NOT NULL DEFAULT '', "installmentNumber" INTEGER NOT NULL DEFAULT 1, "installmentTotal" INTEGER NOT NULL DEFAULT 1, "cardId" TEXT, "accountId" TEXT, "categoryId" TEXT, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
      `CREATE TABLE "PurchaseItem" ("id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "quantity" INTEGER NOT NULL DEFAULT 1, "unitPrice" REAL NOT NULL, "totalPrice" REAL NOT NULL, "purchaseId" TEXT NOT NULL REFERENCES "Purchase"("id") ON DELETE CASCADE ON UPDATE CASCADE, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
    ];
    for (const sql of ddl) {
      await localDb.$executeRawUnsafe(sql);
    }

    await installRecurringOccurrenceFixture(localDb);
    mock.module("@/lib/db", () => ({ db: localDb }));
    ({ GET, POST, PUT, DELETE } = await import("./route"));
  });

  beforeEach(async () => {
    await localDb.transaction.deleteMany();
    await localDb.purchaseItem.deleteMany();
    await localDb.purchase.deleteMany();
    await localDb.card.deleteMany();
  });

  afterAll(async () => {
    await localDb?.$disconnect();
    if (tempDir) rmSync(tempDir, { recursive: true, force: true });
  });

  test('dashboard, atividade completa e compras usam os mesmos limites locais sem deslocar a data exibida', async () => {
    const { GET: dashboard } = await import('../dashboard/route');
    const { GET: transactions } = await import('../transactions/route');
    const range = { from: '2026-11-01', to: '2026-11-30' };
    const request = (path: string) => new NextRequest(`http://localhost${path}`);
    const first = new Date('2026-11-01T00:00:00.000Z');
    const next = new Date('2026-12-01T00:00:00.000Z');
    await localDb.purchase.createMany({ data: [
      { id: 'utc-primeiro', merchant: 'A', totalAmount: 10, date: first },
      { id: 'inicio', merchant: 'B', totalAmount: 20, date: new Date(2026, 10, 1) },
      { id: 'fim', merchant: 'C', totalAmount: 30, date: new Date(2026, 10, 30, 23, 59, 59, 999) },
      { id: 'utc-posterior', merchant: 'D', totalAmount: 40, date: next },
      { id: 'fora', merchant: 'E', totalAmount: 1000, date: new Date(2026, 11, 1) },
    ] });
    await localDb.transaction.create({ data: { id: 'saída', description: 'Água', type: 'EXPENSE', amount: 5, date: new Date(2026, 10, 30, 23, 59) } });
    const url = `?${new URLSearchParams(range)}`;
    const overview = await dashboard(request(`/api/dashboard${url}`));
    expect(overview.status).toBe(200);
    const totals = await overview.json();
    const activity = await fetchActivity(range, new AbortController().signal, Object.assign(async (input: RequestInfo | URL) => {
      const path = String(input);
      return path.startsWith('/api/transactions?') ? transactions(request(path)) : GET(request(path));
    }, { preconnect() {} }));
    const purchases = await (await GET(request(`/api/purchases${url}`))).json() as { id: string; totalAmount: number; date: string }[];
    const west = first.getTimezoneOffset() > 0;
    const expected = ['fim', 'inicio', west ? 'utc-posterior' : 'utc-primeiro'];
    const sum = west ? 90 : 60;
    expect(totals.recentPurchases.map((row: { id: string }) => row.id).sort()).toEqual(expected);
    expect(totals.expensePurchases).toBe(sum);
    expect(totals.monthExpense).toBe(sum + 5);
    expect(purchases.map(row => row.id).sort()).toEqual(expected);
    expect(purchases.reduce((value, row) => value + row.totalAmount, 0)).toBe(sum);
    expect(activity.filter(row => row.type === 'purchase').map(row => row.id).sort()).toEqual(expected);
    expect(activity.reduce((value, row) => value + row.amount, 0)).toBe(sum + 5);
    const civil = activity.find(row => row.id.startsWith('utc-'))!;
    expect(formatPurchaseDate(civil.date, 'date', 'pt')).toBe(west ? '01/12/2026' : '01/11/2026');
    expect((await localDb.purchase.findUniqueOrThrow({ where: { id: 'utc-posterior' } })).date).toEqual(next);
  });

  test('limites opcionais preservam a lista sem filtro e compõem com cartão e estabelecimento', async () => {
    await localDb.card.create({ data: { id: 'c', name: 'Crédito', lastFourDigits: '0001' } });
    await localDb.purchase.createMany({ data: [
      { id: '1', merchant: 'Café', totalAmount: 12, date: new Date(2026, 9, 31, 23), cardId: 'c' },
      { id: '2', merchant: 'CAFÉ', totalAmount: 34, date: new Date(2026, 10, 1, 12), cardId: 'c' },
      { id: '3', merchant: 'Loja', totalAmount: 56, date: new Date(2026, 10, 2, 12), cardId: 'c' },
      { id: '4', merchant: 'Café', totalAmount: 78, date: new Date(2026, 10, 3, 12) },
    ] });
    const ids = async (query: string) => {
      const response = await GET(new NextRequest(`http://localhost/api/purchases${query}`));
      expect(response.status).toBe(200);
      return (await response.json()).map((row: { id: string }) => row.id);
    };
    expect(await ids('')).toEqual(['4', '3', '2', '1']);
    expect(await ids('?from=2026-11-01&merchant=caf%C3%A9&cardId=c')).toEqual(['2']);
    expect(await ids('?to=2026-11-01')).toEqual(['2', '1']);
    expect(await ids('?from=2026-11-10')).toEqual([]);
  });

  test.each([
    ['from=2026-02-30&locale=pt', 'Data inicial inválida'],
    ['to=abc&locale=es', 'Fecha final inválida'],
    ['from=2026-11-26&to=2026-11-25&locale=en', 'Invalid date range'],
    ['from=&locale=en', 'Invalid start date'],
  ])('recusa intervalo inválido com mensagem localizada: %s', async (query, message) => {
    const response = await GET(new NextRequest(`http://localhost/api/purchases?${query}`));
    expect(response.status).toBe(400);
    expect(response.headers.get('X-Error-Code')).toBe('VALIDATION_ERROR');
    expect((await response.json()).error).toContain(message);
  });

  test("filtra merchant sem erro de Prisma SQLite e com suporte case-insensitive e acentos", async () => {
    await localDb.card.create({
      data: { id: "card-1", name: "Nubank", lastFourDigits: "1234" },
    });
    await localDb.purchase.createMany({
      data: [
        { id: "p1", merchant: "CAFÉ DO PORTO", totalAmount: 25, cardId: "card-1" },
        { id: "p2", merchant: "Mercado Central", totalAmount: 100, cardId: "card-1" },
        { id: "p3", merchant: "Padaria Café Quente", totalAmount: 18, cardId: "card-1" },
      ],
    });

    const req = new NextRequest("http://localhost/api/purchases?cardId=card-1&merchant=caf%C3%A9");
    const response = await GET(req);
    expect(response.status).toBe(200);

    const purchases = (await response.json()) as Array<{ id: string; merchant: string }>;
    expect(purchases.map((p) => p.id).sort()).toEqual(["p1", "p3"]);
  });

  test("filtra merchant ASCII sem diferenciar maiúsculas e minúsculas", async () => {
    await localDb.purchase.createMany({
      data: [
        { id: "p1", merchant: "MERCADO LIVRE", totalAmount: 250 },
        { id: "p2", merchant: "Farmácia Popular", totalAmount: 40 },
      ],
    });

    const req = new NextRequest("http://localhost/api/purchases?merchant=mercado");
    const response = await GET(req);
    expect(response.status).toBe(200);

    const purchases = (await response.json()) as Array<{ id: string }>;
    expect(purchases.map((p) => p.id)).toEqual(["p1"]);
  });

  test("preserva payload legado em PUT/DELETE sem sinal de locale e localiza com ?locale=pt|es|en", async () => {
    const legacyMissingId = await PUT(
      new NextRequest("http://localhost/api/purchases", {
        method: "PUT",
        body: JSON.stringify({}),
      })
    );
    expect(legacyMissingId.status).toBe(400);
    expect(legacyMissingId.headers.get("X-Error-Code")).toBe("VALIDATION_ERROR");
    expect(await legacyMissingId.json()).toEqual({ error: "Purchase id is required" });

    const legacyNotFound = await DELETE(
      new NextRequest("http://localhost/api/purchases", {
        method: "DELETE",
        body: JSON.stringify({ id: "missing" }),
      })
    );
    expect(legacyNotFound.status).toBe(404);
    expect(legacyNotFound.headers.get("X-Error-Code")).toBe("NOT_FOUND");
    expect(await legacyNotFound.json()).toEqual({ error: "Purchase not found" });

    const ptMissingId = await PUT(
      new NextRequest("http://localhost/api/purchases?locale=pt", {
        method: "PUT",
        body: JSON.stringify({}),
      })
    );
    expect(ptMissingId.status).toBe(400);
    expect(ptMissingId.headers.get("X-Error-Code")).toBe("VALIDATION_ERROR");
    expect(await ptMissingId.json()).toEqual({
      error: "ID da compra é obrigatório",
      code: "VALIDATION_ERROR",
    });

    const esMerchantErr = await POST(
      new NextRequest("http://localhost/api/purchases?locale=es", {
        method: "POST",
        body: JSON.stringify({ merchant: "" }),
      })
    );
    expect(esMerchantErr.status).toBe(400);
    expect(esMerchantErr.headers.get("X-Error-Code")).toBe("VALIDATION_ERROR");
    expect(await esMerchantErr.json()).toEqual({
      error: "El nombre del comercio es obligatorio",
      code: "VALIDATION_ERROR",
    });

    const enNotFound = await DELETE(
      new NextRequest("http://localhost/api/purchases?locale=en", {
        method: "DELETE",
        body: JSON.stringify({ id: "missing" }),
      })
    );
    expect(enNotFound.status).toBe(404);
    expect(enNotFound.headers.get("X-Error-Code")).toBe("NOT_FOUND");
    expect(await enNotFound.json()).toEqual({
      error: "Purchase not found",
      code: "NOT_FOUND",
    });
  });
});
