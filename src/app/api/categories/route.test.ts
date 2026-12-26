import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";

describe("POST, PUT e DELETE /api/categories - validação JSON e domínio", () => {
  let tempDir: string;
  let localDb: PrismaClient;
  let GET: typeof import("./route").GET;
  let POST: typeof import("./route").POST;
  let PUT: typeof import("./route").PUT;
  let DELETE: typeof import("./route").DELETE;

  beforeAll(async () => {
    tempDir = mkdtempSync(join(tmpdir(), "categories-test-"));
    const dbPath = join(tempDir, "test.sqlite");
    localDb = new PrismaClient({ datasources: { db: { url: `file:${dbPath}` } } });

    await localDb.$executeRawUnsafe(
      `CREATE TABLE "Category" ("id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "icon" TEXT NOT NULL DEFAULT 'tag', "type" TEXT NOT NULL DEFAULT 'EXPENSE', "color" TEXT NOT NULL DEFAULT '#6b7280', "isActive" BOOLEAN NOT NULL DEFAULT true, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`
    );

    // Only the foreign keys participate in the relation counts.
    for (const table of ["Transaction", "Purchase", "BudgetGoal", "RecurringTransaction", "Investment", "InstallmentPlan", "Consortium"]) {
      await localDb.$executeRawUnsafe(`CREATE TABLE "${table}" (id TEXT PRIMARY KEY, categoryId TEXT REFERENCES Category(id) ON DELETE SET NULL)`);
    }
    await localDb.$executeRawUnsafe(`CREATE TABLE MonthlyBudget (id TEXT PRIMARY KEY, categoryId TEXT NOT NULL REFERENCES Category(id) ON DELETE CASCADE, amount REAL, month INTEGER, year INTEGER, createdAt DATETIME DEFAULT CURRENT_TIMESTAMP, updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP)`);
    mock.module("@/lib/db", () => ({ db: localDb }));
    ({ GET, POST, PUT, DELETE } = await import("./route"));
  });

  beforeEach(async () => {
    await localDb.category.deleteMany();
    await localDb.category.create({
      data: { id: "cat-1", name: "Moradia", type: "EXPENSE" },
    });
  });

  afterAll(async () => {
    await localDb?.$disconnect();
    if (tempDir) rmSync(tempDir, { recursive: true, force: true });
  });

  const mutate = (method: "PUT" | "DELETE", fields: object = {}, locale = "pt") =>
    (method === "PUT" ? PUT : DELETE)(new NextRequest(`http://fixture.invalid/api/categories?locale=${locale}`, {
      method, body: JSON.stringify({ id: "cat-1", ...fields }),
    }));

  test("GET diferencia um limite mensal isolado de uma categoria livre entre os oito vínculos", async () => {
    await localDb.monthlyBudget.create({ data: { categoryId: "cat-1", amount: 150, month: 5, year: 2026 } });
    const [category] = await (await GET()).json();
    expect(category._count).toEqual({ transactions: 0, purchases: 0, budgetGoals: 0, recurringTransactions: 0,
      investments: 0, installmentPlans: 0, consortiums: 0, monthlyBudgets: 1 });
  });

  test.each(["PUT", "DELETE"] as const)("%s recusa troca de tipo ou exclusão sem apagar o limite mensal", async (method) => {
    const budget = await localDb.monthlyBudget.create({ data: { categoryId: "cat-1", amount: 150, month: 5, year: 2026 } });
    const before = await localDb.category.findMany();
    const errors = new Set<string>();
    for (const locale of ["pt", "es", "en"]) {
      const response = await mutate(method, method === "PUT" ? { type: "INCOME", name: "Outro" } : {}, locale);
      expect(response.status).toBe(409);
      expect(response.headers.get("X-Error-Code")).toBe("CATEGORY_IN_USE");
      errors.add((await response.json()).error);
      expect(await localDb.category.findMany()).toEqual(before);
      expect(await localDb.monthlyBudget.findMany()).toEqual([budget]);
    }
    expect(errors.size).toBe(3);
  });

  test("uma meta impede exclusão e troca de tipo mas permite renomear com ou sem o mesmo tipo", async () => {
    await localDb.$executeRaw`INSERT INTO BudgetGoal (id, categoryId) VALUES ('goal', 'cat-1')`;
    expect((await mutate("PUT", { name: "Casa" })).status).toBe(200);
    expect((await mutate("PUT", { name: "Aluguel", type: "EXPENSE" })).status).toBe(200);
    expect((await mutate("PUT", { type: "INCOME" })).status).toBe(409);
    expect((await mutate("DELETE")).status).toBe(409);
    expect(await (await GET()).json()).toMatchObject([{ name: "Aluguel", type: "EXPENSE", _count: { budgetGoals: 1 } }]);
  });

  test("categoria livre pode trocar de tipo e ser excluída", async () => {
    expect((await mutate("PUT", { type: "INCOME" })).status).toBe(200);
    expect(await localDb.category.findFirst()).toMatchObject({ type: "INCOME" });
    expect((await mutate("DELETE")).status).toBe(200);
    expect(await localDb.category.count()).toBe(0);
  });

  test("POST, PUT e DELETE retornam HTTP 400 para JSON malformado", async () => {
    for (const raw of ["{invalido", "", "[]"]) {
      expect((await POST(new NextRequest("http://localhost/api/categories", { method: "POST", body: raw }))).status).toBe(400);
      expect((await PUT(new NextRequest("http://localhost/api/categories", { method: "PUT", body: raw }))).status).toBe(400);
      expect((await DELETE(new NextRequest("http://localhost/api/categories", { method: "DELETE", body: raw }))).status).toBe(400);
    }
  });

  test("POST e PUT rejeitam nome vazio e type inválido com HTTP 400", async () => {
    for (const payload of [
      { name: "   ", type: "EXPENSE" },
      { name: "Salário", type: "INVALIDO" },
    ]) {
      const res = await POST(
        new NextRequest("http://localhost/api/categories", { method: "POST", body: JSON.stringify(payload) })
      );
      expect(res.status).toBe(400);
    }

    for (const payload of [
      { id: "cat-1", name: "   " },
      { id: "cat-1", type: "TRANSFER" },
      { id: "cat-1", isActive: "true" },
    ]) {
      const res = await PUT(
        new NextRequest("http://localhost/api/categories", { method: "PUT", body: JSON.stringify(payload) })
      );
      expect(res.status).toBe(400);
    }

    const cat = await localDb.category.findUniqueOrThrow({ where: { id: "cat-1" } });
    expect(cat.name).toBe("Moradia");
  });

  test("PUT atualiza categoria válida e retorna 404 para categoria inexistente", async () => {
    const missing = await PUT(
      new NextRequest("http://localhost/api/categories", {
        method: "PUT",
        body: JSON.stringify({ id: "cat-missing", name: "Nova" }),
      })
    );
    expect(missing.status).toBe(404);

    const ok = await PUT(
      new NextRequest("http://localhost/api/categories", {
        method: "PUT",
        body: JSON.stringify({ id: "cat-1", name: "  Aluguel  ", type: "EXPENSE" }),
      })
    );
    expect(ok.status).toBe(200);
    const updated = await localDb.category.findUniqueOrThrow({ where: { id: "cat-1" } });
    expect(updated.name).toBe("Aluguel");
  });
});
