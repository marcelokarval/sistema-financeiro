import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { installRecurringOccurrenceFixture } from "@/test-utils/recurring-sqlite";

describe("POST, PUT e DELETE /api/transactions - validação e reconciliação de saldo", () => {
  let tempDir: string;
  let localDb: PrismaClient;
  let GET: typeof import("./route").GET;
  let POST: typeof import("./route").POST;
  let PUT: typeof import("./route").PUT;
  let DELETE: typeof import("./route").DELETE;

  beforeAll(async () => {
    tempDir = mkdtempSync(join(tmpdir(), "transactions-test-"));
    const dbPath = join(tempDir, "test.sqlite");
    localDb = new PrismaClient({ datasources: { db: { url: `file:${dbPath}` } } });

    const ddl = [
      `CREATE TABLE "Account" ("id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "type" TEXT NOT NULL DEFAULT 'CASH', "balance" REAL NOT NULL DEFAULT 0, "color" TEXT NOT NULL DEFAULT '#6366f1', "icon" TEXT NOT NULL DEFAULT 'wallet', "isActive" BOOLEAN NOT NULL DEFAULT true, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
      `CREATE TABLE "Card" ("id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "type" TEXT NOT NULL DEFAULT 'CREDIT', "brand" TEXT NOT NULL DEFAULT 'VISA', "lastFourDigits" TEXT NOT NULL, "creditLimit" REAL NOT NULL DEFAULT 0, "currentBalance" REAL NOT NULL DEFAULT 0, "closingDay" INTEGER NOT NULL DEFAULT 1, "dueDay" INTEGER NOT NULL DEFAULT 10, "color" TEXT NOT NULL DEFAULT '#8b5cf6', "flag" TEXT NOT NULL DEFAULT '', "isActive" BOOLEAN NOT NULL DEFAULT true, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
      `CREATE TABLE "Category" ("id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "icon" TEXT NOT NULL DEFAULT 'tag', "type" TEXT NOT NULL DEFAULT 'EXPENSE', "color" TEXT NOT NULL DEFAULT '#6b7280', "isActive" BOOLEAN NOT NULL DEFAULT true, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
      `CREATE TABLE "Transaction" ("id" TEXT NOT NULL PRIMARY KEY, "type" TEXT NOT NULL, "amount" REAL NOT NULL, "description" TEXT NOT NULL, "date" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "notes" TEXT NOT NULL DEFAULT '', "categoryId" TEXT REFERENCES "Category"("id"), "accountId" TEXT REFERENCES "Account"("id"), "cardId" TEXT REFERENCES "Card"("id"), "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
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
    await localDb.category.deleteMany();
    await localDb.account.deleteMany();
    await localDb.account.create({
      data: { id: "acc-1", name: "Conta Corrente", balance: 900 },
    });
    await localDb.transaction.create({
      data: {
        id: "tx-1",
        type: "EXPENSE",
        amount: 100,
        description: "Mercado",
        accountId: "acc-1",
      },
    });
  });

  afterAll(async () => {
    await localDb?.$disconnect();
    if (tempDir) rmSync(tempDir, { recursive: true, force: true });
  });

  test("DELETE aceita id via query param (?id=...) sem body JSON e reverte o saldo da conta", async () => {
    const req = new NextRequest("http://localhost/api/transactions?id=tx-1", {
      method: "DELETE",
    });

    const res = await DELETE(req);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ success: true });

    const acc = await localDb.account.findUniqueOrThrow({ where: { id: "acc-1" } });
    expect(acc.balance).toBe(1000);
    expect(await localDb.transaction.findUnique({ where: { id: "tx-1" } })).toBeNull();
  });

  test("POST/PUT validam categoria pelo tipo efetivo antes de alterar registro e saldo", async () => {
    await localDb.category.createMany({ data: [
      { id: "e", name: "Despesa sintética", type: "EXPENSE" },
      { id: "i", name: "Receita sintética", type: "INCOME" },
    ] });
    await localDb.transaction.update({ where: { id: "tx-1" }, data: { categoryId: "e" } });
    const call = (method: "POST" | "PUT", payload: object, locale = "pt") => (method === "POST" ? POST : PUT)(new NextRequest(`http://fixture.invalid/api/transactions?locale=${locale}`, { method, body: JSON.stringify(payload) }));
    const snapshot = () => localDb.transaction.findUniqueOrThrow({ where: { id: "tx-1" } });
    const original = await snapshot();
    const entry = { type: "INCOME", categoryId: "e", amount: 25, description: "Sintética", accountId: "acc-1" };
    const errors: string[] = [];
    for (const locale of ["pt", "es", "en"]) {
      const response = await call("POST", entry, locale);
      expect(response.status).toBe(400);
      errors.push((await response.json()).error);
    }
    expect(new Set(errors).size).toBe(3);
    expect((await call("PUT", { id: "tx-1", categoryId: "i" })).status).toBe(400);
    expect((await call("PUT", { id: "tx-1", type: "INCOME" })).status).toBe(400);
    expect(await snapshot()).toEqual(original);
    expect(await localDb.transaction.count()).toBe(1);
    expect((await localDb.account.findUniqueOrThrow({ where: { id: "acc-1" } })).balance).toBe(900);
    expect((await call("PUT", { id: "tx-1", notes: "Edição compatível" })).status).toBe(200);
    expect((await snapshot()).categoryId).toBe("e");
    expect((await call("PUT", { id: "tx-1", type: "INCOME", categoryId: null })).status).toBe(200);
    expect((await snapshot()).categoryId).toBeNull();
    expect((await call("PUT", { id: "tx-1", categoryId: "i" })).status).toBe(200);
    expect((await call("POST", { ...entry, categoryId: "i" })).status).toBe(201);

    // Dado histórico incoerente: PUT sem categoria não faz uma reassociação.
    await localDb.transaction.update({ where: { id: "tx-1" }, data: { categoryId: "e" } });
    const balance = async () => (await localDb.account.findUniqueOrThrow({ where: { id: "acc-1" } })).balance;
    const before = await balance();
    expect((await call("PUT", { id: "tx-1", type: "INCOME", notes: "Só notas" })).status).toBe(200);
    expect(await snapshot()).toMatchObject({ type: "INCOME", categoryId: "e", notes: "Só notas" });
    expect(await balance()).toBe(before);
  });

  const put = (fields: object) => PUT(new NextRequest("http://fixture.invalid/api/transactions", {
    method: "PUT", body: JSON.stringify({ id: "tx-1", ...fields }),
  }));
  const account = (id = "acc-1") => localDb.account.findUniqueOrThrow({ where: { id } });
  test.each([
    ["TRANSFER", "PUT", { notes: "Alterar apenas notas" }],
    ["TRANSFER", "PUT", { type: "INCOME", amount: 50 }],
    ["EXPENSE", "PUT", { type: "TRANSFER" }],
    ["TRANSFER", "DELETE", {}],
  ] as const)("%s: %s não altera ponta de transferência nem cria uma por conversão (%o)", async (type, method, fields) => {
    await localDb.transaction.update({ where: { id: "tx-1" }, data: { type } });
    const before = await localDb.transaction.findMany();
    const balanceBefore = await account();
    const errors = new Set<string>();
    for (const locale of ["pt", "es", "en"]) {
      const response = await (method === "PUT" ? PUT : DELETE)(new NextRequest(`http://fixture.invalid/api/transactions?locale=${locale}`, {
        method, body: JSON.stringify({ id: "tx-1", ...fields }),
      }));
      expect(response.status).toBe(409);
      expect(response.headers.get("X-Error-Code")).toBe("TRANSFER_PROTECTED");
      errors.add((await response.json()).error);
      expect(await localDb.transaction.findMany()).toEqual(before);
      expect(await account()).toEqual(balanceBefore);
    }
    expect(errors.size).toBe(3);
  });

  test("POST genérico mantém TRANSFER sem movimentar saldo e DELETE de ID ausente retorna 404", async () => {
    const before = await account();
    const created = await POST(new NextRequest("http://fixture.invalid/api/transactions", {
      method: "POST", body: JSON.stringify({ type: "TRANSFER", amount: 15, description: "Registro", accountId: "acc-1" }),
    }));
    expect(created.status).toBe(201);
    const transfer = await created.json();
    expect(transfer).toMatchObject({ type: "TRANSFER", amount: 15 });
    const rows = await (await GET(new NextRequest('http://fixture.invalid/api/transactions'))).json();
    expect(rows).toContainEqual(transfer);
    expect((await DELETE(new NextRequest("http://fixture.invalid/api/transactions?id=missing", { method: "DELETE" }))).status).toBe(404);
    expect(await account()).toEqual(before);
  });

  const readTransaction = async () => {
    const response = await GET(new NextRequest("http://fixture.invalid/api/transactions"));
    expect(response.status).toBe(200);
    return (await response.json()).find((row: { id: string }) => row.id === "tx-1");
  };

  test("PUT só de notas preserva saldo exato e não toca na conta nem no vínculo legado", async () => {
    await localDb.category.create({ data: { id: "legacy", name: "Receita antiga", type: "INCOME" } });
    await localDb.transaction.update({ where: { id: "tx-1" }, data: { amount: 0.20, categoryId: "legacy" } });
    await localDb.account.update({ where: { id: "acc-1" }, data: { balance: 0.10, updatedAt: new Date("2025-01-01T00:00:00Z") } });
    const before = await account();

    const response = await put({ notes: "Só notas" });
    expect(response.status).toBe(200);
    const payload = await response.json();
    const stored = await account();
    expect(payload.account.balance).toBe(stored.balance);
    expect(stored).toEqual(before);
    expect(payload).toMatchObject({ notes: "Só notas", categoryId: "legacy", category: { id: "legacy" } });
    expect(payload).toEqual(await readTransaction());
  });

  test("PUT com tipo, valor e conta iguais não movimenta saldo; null limpa somente a categoria", async () => {
    await localDb.category.create({ data: { id: "expense", name: "Despesa", type: "EXPENSE" } });
    await localDb.transaction.update({ where: { id: "tx-1" }, data: { categoryId: "expense" } });
    await localDb.account.update({ where: { id: "acc-1" }, data: { updatedAt: new Date("2025-01-01T00:00:00Z") } });
    const before = await account();
    const response = await put({ type: "EXPENSE", amount: 100, accountId: "acc-1", categoryId: null });
    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload).toMatchObject({ categoryId: null, category: null, account: { balance: 900 } });
    expect(payload).toEqual(await readTransaction());
    expect(await account()).toEqual(before);
  });

  test.each([
    ["valor", { amount: 80 }, 920, "acc-1", 920, 500],
    ["tipo", { type: "INCOME", categoryId: null }, 1100, "acc-1", 1100, 500],
    ["conta", { accountId: "acc-2" }, 400, "acc-2", 1000, 400],
  ] as const)("PUT de %s retorna saldo final e confere as duas contas", async (_name, fields, final, id, source, destination) => {
    await localDb.account.create({ data: { id: "acc-2", name: "Conta destino", balance: 500 } });
    await localDb.category.create({ data: { id: "expense", name: "Despesa", type: "EXPENSE" } });
    await localDb.transaction.update({ where: { id: "tx-1" }, data: { categoryId: "expense" } });
    const response = await put(fields);
    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload.account).toMatchObject({ id, balance: final });
    expect(payload.categoryId).toBe(_name === "tipo" ? null : "expense");
    expect(payload).toEqual(await readTransaction());
    expect((await account()).balance).toBe(source);
    expect((await account("acc-2")).balance).toBe(destination);
  });

  test("PUT inválido ou abortado no SQLite não grava o lançamento nem os saldos", async () => {
    await localDb.account.create({ data: { id: "acc-2", name: "Conta destino", balance: 500 } });
    await localDb.category.create({ data: { id: "expense", name: "Despesa", type: "EXPENSE" } });
    await localDb.transaction.update({ where: { id: "tx-1" }, data: { categoryId: "expense" } });
    const before = [await readTransaction(), await account(), await account("acc-2")];
    expect((await put({ accountId: "acc-2", type: "INCOME", amount: 80 })).status).toBe(400);
    expect([await readTransaction(), await account(), await account("acc-2")]).toEqual(before);
    await localDb.$executeRawUnsafe(`CREATE TRIGGER "fail_edit" BEFORE UPDATE ON "Transaction" WHEN NEW.notes = 'Falha simulada' BEGIN SELECT RAISE(ABORT, 'fixture'); END`);
    try {
      expect((await put({ accountId: "acc-2", type: "INCOME", amount: 80, categoryId: null, notes: "Falha simulada" })).status).toBe(500);
      expect([await readTransaction(), await account(), await account("acc-2")]).toEqual(before);
    } finally {
      await localDb.$executeRawUnsafe(`DROP TRIGGER "fail_edit"`);
    }
  });

  test("PUT rejeita amount <= 0, description vazia e type inválido com 400 sem alterar saldo", async () => {
    for (const payload of [
      { id: "tx-1", amount: 0 },
      { id: "tx-1", amount: -50 },
      { id: "tx-1", description: "   " },
      { id: "tx-1", type: "INVALID" },
    ]) {
      const req = new NextRequest("http://localhost/api/transactions", {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      const res = await PUT(req);
      expect(res.status).toBe(400);
    }

    const acc = await localDb.account.findUniqueOrThrow({ where: { id: "acc-1" } });
    expect(acc.balance).toBe(900);
  });

  test("PUT atualiza transação e reconcilia saldo atomicamente", async () => {
    const req = new NextRequest("http://localhost/api/transactions", {
      method: "PUT",
      body: JSON.stringify({ id: "tx-1", type: "INCOME", amount: 250, description: "Reembolso" }),
    });
    const res = await PUT(req);
    expect(res.status).toBe(200);

    const acc = await localDb.account.findUniqueOrThrow({ where: { id: "acc-1" } });
    // 900 + 100 (revert EXPENSE) + 250 (apply INCOME) = 1250
    expect(acc.balance).toBe(1250);
  });

  test("POST rejeita type inválido, amount <= 0, NaN, Infinity e date inválida com 400 sem persistir", async () => {
    for (const payload of [
      { type: "INVALID", amount: 50, description: "Teste" },
      { type: "EXPENSE", amount: 0, description: "Teste" },
      { type: "EXPENSE", amount: -10, description: "Teste" },
      { type: "EXPENSE", amount: "NaN", description: "Teste" },
      { type: "EXPENSE", amount: "Infinity", description: "Teste" },
      { type: "EXPENSE", amount: 50, description: "Teste", date: "data-invalida" },
    ]) {
      const req = new NextRequest("http://localhost/api/transactions", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      const res = await POST(req);
      expect(res.status).toBe(400);
    }

    expect(await localDb.transaction.count()).toBe(1);
    const acc = await localDb.account.findUniqueOrThrow({ where: { id: "acc-1" } });
    expect(acc.balance).toBe(900);
  });

  test("POST faz rollback completo sem deixar transação órfã se atualização de conta falhar ou accountId não existir", async () => {
    const missingAccReq = new NextRequest("http://localhost/api/transactions", {
      method: "POST",
      body: JSON.stringify({
        type: "EXPENSE",
        amount: 100,
        description: "Conta inexistente",
        accountId: "acc-inexistente",
      }),
    });
    const missingRes = await POST(missingAccReq);
    expect([400, 404]).toContain(missingRes.status);
    expect(await localDb.transaction.count()).toBe(1);

    await localDb.$executeRawUnsafe(
      `CREATE TRIGGER fail_tx_acc_update BEFORE UPDATE ON "Account" WHEN NEW.id = 'acc-1' BEGIN SELECT RAISE(ABORT, 'simulated failure'); END;`
    );
    try {
      const failReq = new NextRequest("http://localhost/api/transactions", {
        method: "POST",
        body: JSON.stringify({
          type: "INCOME",
          amount: 200,
          description: "Falha parcial",
          accountId: "acc-1",
        }),
      });
      const failRes = await POST(failReq);
      expect(failRes.status).toBe(500);
      expect(await localDb.transaction.count()).toBe(1);
      const acc = await localDb.account.findUniqueOrThrow({ where: { id: "acc-1" } });
      expect(acc.balance).toBe(900);
    } finally {
      await localDb.$executeRawUnsafe(`DROP TRIGGER IF EXISTS fail_tx_acc_update;`);
    }
  });

  test('R2 F4 GET projeta o dia do servidor sem alterar a hora ou regravar o histórico', async () => {
    const midnight = new Date('2026-12-01T00:00:00.000Z');
    const historicalDay = midnight.getDate() === 1 ? '2026-12-01' : '2026-11-30';
    await localDb.transaction.createMany({ data: [
      { id: 'nova', type: 'TRANSFER', amount: 15, description: 'Nova', date: new Date(2026, 11, 1) },
      { id: 'legado', type: 'TRANSFER', amount: 10, description: 'Legado', date: midnight },
    ] });
    const before = await localDb.transaction.findMany({ orderBy: { id: 'asc' } });
    const response = await GET(new NextRequest('http://localhost/api/transactions?from=2026-11-30&to=2026-12-01'));
    const items = await response.json();
    expect(items).toContainEqual(expect.objectContaining({ id: 'nova', civilDay: '2026-12-01', date: new Date(2026, 11, 1).toISOString() }));
    expect(items).toContainEqual(expect.objectContaining({ id: 'legado', civilDay: historicalDay, date: midnight.toISOString() }));
    expect(await localDb.transaction.findMany({ orderBy: { id: 'asc' } })).toEqual(before);
  });

  test('F4 GET de dia 01 inclui as pontas locais sem deslocar o histórico', async () => {
    await localDb.transaction.createMany({ data: [
      { id: 'nova', type: 'TRANSFER', amount: 15, description: 'Nova', date: new Date(2026, 10, 1) },
      { id: 'legado', type: 'TRANSFER', amount: 10, description: 'Antiga', date: new Date('2026-11-01T00:00:00Z') },
    ] });
    const response = await GET(new NextRequest('http://localhost/api/transactions?from=2026-11-01&to=2026-11-01'));
    const items = await response.json() as Array<{ id: string }>;
    expect(items.some(tx => tx.id === 'nova')).toBe(true);
    expect(items.some(tx => tx.id === 'legado')).toBe(new Date('2026-11-01T00:00:00Z').getDate() === 1);
  });

  test("GET interpreta from/to no fuso civil local sem truncar fim do dia e rejeita datas inválidas com 400", async () => {
    await localDb.transaction.createMany({
      data: [
        {
          id: "tx-before",
          type: "EXPENSE",
          amount: 10,
          description: "Antes do intervalo",
          date: new Date(2026, 9, 31, 23, 59, 59),
        },
        {
          id: "tx-end-day",
          type: "EXPENSE",
          amount: 25,
          description: "Noite do último dia",
          date: new Date(2026, 10, 25, 23, 30, 0),
        },
        {
          id: "tx-after",
          type: "EXPENSE",
          amount: 40,
          description: "Depois do intervalo",
          date: new Date(2026, 10, 26, 0, 0, 0),
        },
      ],
    });

    const res = await GET(new NextRequest("http://localhost/api/transactions?from=2026-11-01&to=2026-11-25"));
    expect(res.status).toBe(200);
    const items = (await res.json()) as Array<{ id: string }>;
    expect(items.map((i) => i.id)).toContain("tx-end-day");
    expect(items.map((i) => i.id)).not.toContain("tx-before");
    expect(items.map((i) => i.id)).not.toContain("tx-after");

    for (const badQuery of ["from=2026-02-30", "to=abc", "from=2026-11-01&to=2026-02-30"]) {
      const badRes = await GET(new NextRequest(`http://localhost/api/transactions?${badQuery}`));
      expect(badRes.status).toBe(400);
    }
  });

  test("POST e PUT retornam 400 para JSON malformado, data inválida (2026-02-30) e FK inexistente", async () => {
    const badJsonPost = new NextRequest("http://localhost/api/transactions", {
      method: "POST",
      body: "{invalid-json",
    });
    expect((await POST(badJsonPost)).status).toBe(400);

    const badJsonPut = new NextRequest("http://localhost/api/transactions", {
      method: "PUT",
      body: "{invalid-json",
    });
    expect((await PUT(badJsonPut)).status).toBe(400);

    const badDatePost = new NextRequest("http://localhost/api/transactions", {
      method: "POST",
      body: JSON.stringify({
        type: "EXPENSE",
        amount: 50,
        description: "Data inexistente",
        date: "2026-02-30",
      }),
    });
    expect((await POST(badDatePost)).status).toBe(400);

    const badFkPost = new NextRequest("http://localhost/api/transactions", {
      method: "POST",
      body: JSON.stringify({
        type: "EXPENSE",
        amount: 50,
        description: "Categoria inexistente",
        categoryId: "cat-inexistente",
      }),
    });
    expect((await POST(badFkPost)).status).toBe(400);

    const badFkPut = new NextRequest("http://localhost/api/transactions", {
      method: "PUT",
      body: JSON.stringify({
        id: "tx-1",
        categoryId: "cat-inexistente",
      }),
    });
    expect((await PUT(badFkPut)).status).toBe(400);

    const badAccPut = new NextRequest("http://localhost/api/transactions", {
      method: "PUT",
      body: JSON.stringify({
        id: "tx-1",
        accountId: "acc-inexistente",
      }),
    });
    expect((await PUT(badAccPut)).status).toBe(400);
  });
});
