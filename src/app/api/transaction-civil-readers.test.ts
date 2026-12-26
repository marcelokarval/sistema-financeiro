import { afterEach, beforeEach, expect, mock, setSystemTime, test } from "bun:test";
import { createElement } from "react";
import { PrismaClient, type Prisma } from "@prisma/client";
import { NextRequest } from "next/server";
import { createRecurringSqlite } from "@/test-utils/recurring-sqlite";
import { translateApiMessage } from "@/lib/server-i18n";
import { assertValidRecurringDays } from "@/lib/transaction-day";
import { renderWithIntl } from "@/test-utils/intl";

const baseUrl = "http://fixture.invalid/api/";
const instant = new Date("2026-02-04T03:00:00Z");
const manaus = process.env.TZ === "America/Manaus";
const utc = process.env.TZ === "UTC";
const bahia = process.env.TZ === "America/Bahia";

let fixture: Awaited<ReturnType<typeof createRecurringSqlite>>;
let transactions: typeof import("./transactions/route");

beforeEach(async () => {
  fixture = await createRecurringSqlite({ schema: "current" });
  mock.module("@/lib/db", () => ({ db: fixture.db }));
  transactions = await import("./transactions/route");
});

afterEach(async () => {
  setSystemTime();
  await fixture?.close();
});

function request(path: string, init?: ConstructorParameters<typeof NextRequest>[1]) {
  return new NextRequest(`${baseUrl}${path}`, init);
}

async function seedPair(commonDate = instant, financialDay = "2026-02-04") {
  const { db } = fixture;
  await db.account.create({ data: { id: "conta", name: "Conta sintética", balance: 970 } });
  await db.transaction.createMany({ data: [
    { id: "comum", type: "EXPENSE", amount: 10, description: "Comum", date: commonDate, accountId: "conta" },
    { id: "vinculada", type: "EXPENSE", amount: 20, description: "Vinculada", date: instant, accountId: "conta" },
  ] });
  await db.recurringOccurrence.create({ data: {
    id: "ocorrencia", recurringId: "programacao", civilDay: "2026-02-04", financialDay,
    transactionId: "vinculada", liveTransactionId: "vinculada", commandId: "comando",
  } });
  await db.purchase.create({ data: { id: "compra", merchant: "Compra sentinela", totalAmount: 75, date: instant } });
}

async function readStatement(query = "") {
  const result = await transactions.GET(request(`transactions${query}`));
  expect(result.status).toBe(200);
  return await result.json() as Array<{ id: string; amount: number; civilDay: string; date: string }>;
}

test("AC-REC-DAY-LOCAL-EXCEPTION: extrato separa origens com o mesmo instante em Manaus", async () => {
  await seedPair();
  const unfiltered = await readStatement();
  expect(unfiltered.map(row => row.id).sort()).toEqual(["comum", "vinculada"]);
  expect(unfiltered.every(row => row.date === instant.toISOString())).toBe(true);
  const day04 = await readStatement("?from=2026-02-04&to=2026-02-04&type=EXPENSE");
  expect({ ids: day04.map(row => row.id).sort(), total: day04.reduce((sum, row) => sum + row.amount, 0) })
    .toEqual(manaus ? { ids: ["vinculada"], total: 20 } : { ids: ["comum", "vinculada"], total: 30 });
  expect(day04.every(row => row.civilDay === "2026-02-04")).toBe(true);
  const day03 = await readStatement("?from=2026-02-03&to=2026-02-03&type=EXPENSE");
  expect(day03.map(row => [row.id, row.civilDay])).toEqual(manaus ? [["comum", "2026-02-03"]] : []);
});

function changeDay(fields: object) {
  return transactions.PUT(request("transactions", {
    method: "PUT", body: JSON.stringify({ id: "vinculada", ...fields }),
  }));
}

test("AC-REC-EDITOR-FINANCIAL-DAY: edição, extrato, CSV e recibo leem o mesmo dia vigente", async () => {
  await seedPair();
  const { db } = fixture;
  const storedReceipt = await db.recurringProcessReceipt.create({ data: {
    commandId: "comando", intentJson: '{"cutoffDay":"2026-02-04"}', resultJson: '{"transactionId":"vinculada"}',
  } });
  const original = await db.transaction.findUniqueOrThrow({ where: { id: "vinculada" } });
  const account = await db.account.findUniqueOrThrow({ where: { id: "conta" } });
  const edited = await changeDay({ date: "2026-02-06" });
  expect(edited.status).toBe(200);
  expect(await edited.json()).toMatchObject({ id: "vinculada", civilDay: "2026-02-06", date: "2026-02-06T03:00:00.000Z" });
  expect(await db.recurringOccurrence.findUniqueOrThrow({ where: { id: "ocorrencia" } })).toMatchObject({
    civilDay: "2026-02-04", financialDay: "2026-02-06", liveTransactionId: "vinculada", transactionId: "vinculada", commandId: "comando",
  });
  expect(await db.recurringProcessReceipt.findUniqueOrThrow({ where: { commandId: "comando" } })).toEqual(storedReceipt);
  expect(await db.account.findUniqueOrThrow({ where: { id: "conta" } })).toEqual(account);
  expect((await db.transaction.findUniqueOrThrow({ where: { id: "vinculada" } })).createdAt).toEqual(original.createdAt);
  expect((await readStatement("?from=2026-02-06&to=2026-02-06")).map(row => row.id)).toEqual(["vinculada"]);
  expect((await readStatement("?to=2026-02-05")).map(row => row.id)).toEqual(["comum"]);
  const noDate = await changeDay({ description: "Editada" });
  expect(noDate.status).toBe(200);
  expect(await noDate.json()).toMatchObject({ description: "Editada", civilDay: "2026-02-06", date: "2026-02-06T03:00:00.000Z" });
  const row = await db.transaction.findUniqueOrThrow({ where: { id: "vinculada" } });
  for (const date of [null, "", "2026-02-30", "2026-02-07T03:00:00Z"]) {
    expect((await changeDay({ date })).status).toBe(400);
    expect(await db.transaction.findUniqueOrThrow({ where: { id: "vinculada" } })).toEqual(row);
  }
  expect((await db.recurringOccurrence.findUniqueOrThrow({ where: { id: "ocorrencia" } })).financialDay).toBe("2026-02-06");

  const exportRoute = await import("./export/route");
  const csv = await exportRoute.GET(request("export?type=transactions&format=csv&startDate=2026-02-05&endDate=2026-02-06"));
  expect(csv.status).toBe(200);
  expect(csv.headers.get("Content-Disposition")).toStartWith("attachment;");
  const bytes = new Uint8Array(await csv.arrayBuffer());
  expect(Array.from(bytes.subarray(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
  expect(new TextDecoder().decode(bytes).split("\n").slice(1)).toEqual([
    "vinculada;Despesa;20,00;Editada;06/02/2026;;Conta sintética;",
  ]);
  const old = await exportRoute.GET(request("export?type=transactions&format=csv&endDate=2026-02-05"));
  expect(old.status).toBe(200);
  expect(await old.text()).not.toContain("vinculada;");

  const receipt = await import("./receipt/route");
  setSystemTime(new Date("2026-02-09T23:14:00.000Z"));
  const result = await receipt.GET(request("receipt?type=transaction&id=vinculada"));
  expect(result.status).toBe(200);
  expect(await result.json()).toMatchObject({ issuedAt: "2026-02-09T23:14:00.000Z", data: { id: "vinculada", date: "06/02/2026" } });
});

test("AC-REC-EDITOR-FINANCIAL-DAY: PUT comum preserva precedência do formato e aceita instante explícito", async () => {
  await seedPair();
  const edit = (id: string, date: string) => transactions.PUT(request("transactions", {
    method: "PUT", body: JSON.stringify({ id, date }),
  }));
  const invalid = await edit("inexistente", "2026-02-30");
  expect(invalid.status).toBe(400);
  expect(await invalid.json()).toEqual({ code: "VALIDATION_ERROR", error: translateApiMessage("pt", "crud.transactions.invalidDate") });
  const ordinary = await edit("comum", "2026-02-06T23:34:15.000Z");
  expect(ordinary.status).toBe(200);
  expect(await ordinary.json()).toMatchObject({ id: "comum", date: "2026-02-06T23:34:15.000Z", civilDay: "2026-02-06" });
});

test("AC-REC-EDITOR-FINANCIAL-DAY: trigger reverte o par instante/dia financeiro", async () => {
  await seedPair();
  const { db } = fixture;
  const snapshot = () => Promise.all([db.transaction.findMany(), db.recurringOccurrence.findMany(), db.account.findMany()]);
  const before = await snapshot();
  await db.$executeRawUnsafe(`CREATE TRIGGER fixture_abort_day BEFORE UPDATE OF financialDay ON RecurringOccurrence
    BEGIN SELECT RAISE(ABORT, 'fixture rollback'); END`);
  try {
    const response = await changeDay({ date: "2026-02-06" });
    expect(response.status).toBe(500);
    expect(await snapshot()).toEqual(before);
  } finally {
    await db.$executeRawUnsafe("DROP TRIGGER fixture_abort_day");
  }
  expect((await changeDay({ date: "2026-02-06" })).status).toBe(200);
});

test.each(["2026-02-30", "?"])("AC-REC-FINANCIAL-DAY-CORRUPT: %s invalida só o escopo potencial", async financialDay => {
  await seedPair(new Date("2026-02-04T12:00:00Z"), financialDay);
  const { db } = fixture;
  const query = "?from=2026-02-04&to=2026-02-04&type=EXPENSE";
  const transactionResponse = await transactions.GET(request(`transactions${query}&locale=es`));
  expect(transactionResponse.status).toBe(500);
  expect(await transactionResponse.json()).toEqual({ code: "INTERNAL_ERROR", error: translateApiMessage("es", "crud.transactions.fetchFailed") });
  await db.account.create({ data: {id: "distinta", name: "Conta distinta"} });
  await db.transaction.update({ where: { id: "comum" }, data: { accountId: "distinta" } });
  expect((await readStatement(`${query}&accountId=distinta`)).map(row => row.amount)).toEqual([10]);

  const exportRoute = await import("./export/route");
  const exported = await exportRoute.GET(request("export?type=transactions&format=csv&startDate=2026-02-04&endDate=2026-02-04&locale=en"));
  expect(exported.status).toBe(500);
  expect(exported.headers.get("Content-Disposition")).toBeNull();
  const exportBytes = new Uint8Array(await exported.arrayBuffer());
  expect(Array.from(exportBytes.subarray(0, 3))).not.toEqual([0xef, 0xbb, 0xbf]);
  expect(JSON.parse(new TextDecoder().decode(exportBytes))).toEqual({ code: "INTERNAL_ERROR", error: translateApiMessage("en", "export.fetchFailed") });

  const receipt = await import("./receipt/route");
  const invalidReceipt = await receipt.GET(request("receipt?type=transaction&id=vinculada&locale=pt"));
  expect(invalidReceipt.status).toBe(500);
  expect(await invalidReceipt.json()).toEqual({ code: "INTERNAL_ERROR", error: translateApiMessage("pt", "receipt.fetchFailed") });
  expect((await receipt.GET(request("receipt?type=transaction&id=comum"))).status).toBe(200);

  await db.recurringOccurrence.update({ where: { id: "ocorrencia" }, data: { financialDay: "2026-02-04" } });
  expect((await readStatement(query)).map(row => row.amount).sort()).toEqual([10, 20]);
  await db.recurringOccurrence.update({ where: { id: "ocorrencia" }, data: { financialDay: "2026-02-05" } });
  expect((await readStatement(query)).map(row => row.amount)).toEqual([10]);
  await db.recurringOccurrence.update({ where: { id: "ocorrencia" }, data: { liveTransactionId: null, financialDay } });
  expect((await readStatement(query)).map(row => row.amount).sort()).toEqual(manaus ? [10] : [10, 20]);
});

test("AC-REC-FINANCIAL-DAY-CORRUPT: o GET valida a página seguinte mesmo fora da faixa", async () => {
  const { db } = fixture;
  const ids = Array.from({ length: 513 }, (_, index) => `página-${String(index).padStart(4, "0")}`);
  await db.transaction.createMany({ data: ids.map(id => ({ id, type: "EXPENSE", amount: 1, description: id, date: new Date("2025-01-04T12:00Z") })) });
  await db.recurringOccurrence.createMany({ data: ids.map((id, index) => ({
    id, recurringId: id, civilDay: "2025-01-04", financialDay: index === 512 ? "?" : "2025-01-04", transactionId: id, liveTransactionId: id, commandId: id,
  })) });
  const query = () => transactions.GET(request("transactions?from=2026-02-04&to=2026-02-04"));
  const invalid = await query();
  expect(invalid.status).toBe(500);
  expect(await invalid.json()).toMatchObject({ code: "INTERNAL_ERROR" });
  await db.recurringOccurrence.update({ where: { id: ids[512] }, data: { financialDay: "2025-01-04" } });
  const valid = await query();
  expect(valid.status).toBe(200);
  expect(await valid.json()).toEqual([]);
});

test.skipIf(!manaus)("AC-REC-FINANCIAL-DAY-CORRUPT: snapshot do GET resiste a escrita efetiva entre guarda e recorte", async () => {
  await seedPair(new Date("2026-02-04T12:00:00Z"));
  const query = "?from=2026-02-04&to=2026-02-04&type=EXPENSE";
  const scope = { type: "EXPENSE" } satisfies Prisma.TransactionWhereInput;
  const summarize = (rows: { id: string; amount: number }[]) => ({
    ids: rows.map(row => row.id).sort(), total: rows.reduce((sum, row) => sum + row.amount, 0),
  });
  const both = { ids: ["comum", "vinculada"], total: 30 };
  expect(summarize(await readStatement(query))).toEqual(both);

  const reader = new PrismaClient({ datasources: { db: { url: fixture.url } }, log: [{ emit: "event", level: "query" }] });
  const events: string[] = [];
  const sql: string[] = [];
  const boundary = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  let observedWhere: Prisma.TransactionWhereInput | undefined;
  let armed = true;
  reader.$on("query", event => sql.push(event.query));

  const observed = reader.$extends({ query: {
    recurringOccurrence: {
      async findMany({ args, query: delegate }) {
        const page = await delegate(args);
        if (armed) {
          expect(page).toEqual([{ id: "ocorrencia", financialDay: "2026-02-04" }]);
          events.push("A precheck real retornou 04");
        }
        return page;
      },
    },
    transaction: {
      async findMany({ args, query: delegate }) {
        if (armed && !observedWhere && args.where) {
          const clauses = args.where.AND;
          expect(Array.isArray(clauses) && clauses[0]?.type === "EXPENSE" && Array.isArray(clauses[1]?.OR)).toBe(true);
          observedWhere = args.where;
          expect(events).toEqual(["A precheck real retornou 04"]);
          events.push("A atingiu barreira antes de consultar a faixa");
          boundary.resolve();
          await release.promise;
          events.push("A enviou consulta de faixa ao engine");
        }
        return delegate(args);
      },
    },
  } });

  function writeInvalidDay() {
    // Outro PID: bibliotecas SQLite independentes no mesmo processo podem compartilhar
    // locks POSIX do processo, deixando o testemunho de contenção ambíguo.
    const source = `
      import { Database, SQLiteError } from 'bun:sqlite';
      using db = new Database(process.argv.at(-1), { strict: true, create: false });
      db.exec('PRAGMA busy_timeout=100');
      const { journal_mode: journal } = db.query('PRAGMA journal_mode').get();
      const read = () => db.query('SELECT financialDay FROM RecurringOccurrence WHERE id=?').get('ocorrencia').financialDay;
      const before = read();
      db.exec('BEGIN');
      let phase = 'UPDATE';
      try {
        const { changes } = db.query('UPDATE RecurringOccurrence SET financialDay = ? WHERE id = ?').run('?', 'ocorrencia');
        if (changes !== 1) throw new Error('Escritor não atingiu a ocorrência');
        phase = 'COMMIT';
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        if (!(error instanceof SQLiteError) || !/^SQLITE_(BUSY|LOCKED)(?:_|$)/.test(error.code)) throw error;
        console.log(JSON.stringify({ journal, before, phase, code: error.code, after: read(), committed: false }));
        process.exit(0);
      }
      console.log(JSON.stringify({ journal, before, after: read(), committed: true }));
    `;
    const writer = Bun.spawnSync([process.execPath, "--no-env-file", "-e", source, fixture.url.slice("file:".length)], { timeout: 1500 });
    expect({ exit: writer.exitCode, stderr: writer.stderr.toString() }).toEqual({ exit: 0, stderr: "" });
    const outcome = JSON.parse(writer.stdout.toString()) as {
      journal: string; before: string; after: string; phase?: string; code?: string; committed: boolean;
    };
    expect(outcome.journal).toBeTruthy();
    expect(outcome.before).toBe("2026-02-04");
    expect(outcome.after).toBe(outcome.committed ? "?" : "2026-02-04");
    events.push(outcome.committed
      ? `B journal=${outcome.journal} UPDATE + COMMIT (readback ?)`
      : `B journal=${outcome.journal} ${outcome.phase} nativo ${outcome.code}; ROLLBACK`);
    return outcome.committed;
  }

  let pending: Promise<Response> | undefined;
  let waitLimit: ReturnType<typeof setTimeout> | undefined;
  try {
    mock.module("@/lib/db", () => ({ db: observed }));
    pending = transactions.GET(request(`transactions${query}`));
    await Promise.race([
      boundary.promise,
      pending.then(response => { throw new Error(`GET terminou antes da barreira: HTTP ${response.status}`); }),
      new Promise<never>((_, reject) => { waitLimit = setTimeout(() => reject(new Error("Barreira de faixa não observada")), 2000); }),
    ]);
    if (waitLimit) clearTimeout(waitLimit);
    const committedBeforeRange = writeInvalidDay();
    expect(events).toHaveLength(3);
    release.resolve();
    const stableResponse = await pending;
    expect(stableResponse.status).toBe(200);
    expect(summarize(await stableResponse.json())).toEqual(both);
    events.push("A HTTP 200 com comum + vinculada = 30");
    const begin = sql.findIndex(statement => /^BEGIN\b/.test(statement));
    const precheck = sql.findIndex(statement => statement.includes("FROM `main`.`RecurringOccurrence`"));
    const range = sql.findIndex(statement => statement.includes("FROM `main`.`Transaction`") && statement.includes("`date`"));
    const commit = sql.findIndex(statement => /^COMMIT\b/.test(statement));
    expect(begin).toBeGreaterThanOrEqual(0);
    expect(begin).toBeLessThan(precheck);
    expect(precheck).toBeLessThan(range);
    expect(range).toBeLessThan(commit);
    if (!committedBeforeRange) expect(writeInvalidDay()).toBe(true);

    armed = false;
    const nextResponse = await transactions.GET(request(`transactions${query}&locale=en`));
    expect(nextResponse.status).toBe(500);
    expect(await nextResponse.json()).toEqual({ code: "INTERNAL_ERROR", error: translateApiMessage("en", "crud.transactions.fetchFailed") });
    events.push("Novo GET HTTP 500 INTERNAL_ERROR após commit de B");

    await fixture.db.recurringOccurrence.update({ where: { id: "ocorrencia" }, data: { financialDay: "2026-02-04" } });
    await fixture.db.$transaction(tx => assertValidRecurringDays(tx, scope));
    expect(writeInvalidDay()).toBe(true);
    expect(observedWhere).toBeDefined();
    const separateRead = await fixture.db.transaction.findMany({ where: observedWhere });
    expect(summarize(separateRead)).toEqual({ ids: ["comum"], total: 10 });
    events.push("Contraprova: validação separada → commit de B → mesmo recorte real, só comum = 10");
    console.log(`Snapshot SQLite: A ${sql[begin]} → precheck → faixa → ${sql[commit]}: ${events.join(" → ")}`);
  } finally {
    if (waitLimit) clearTimeout(waitLimit);
    release.resolve();
    try { await pending; } finally { await reader.$disconnect(); }
  }
}, 10_000);

test.skipIf(!manaus)("AC-REC-MIXED-HTTP: ambas as ordens inversas são recusadas antes do delegado", async () => {
  const { db } = fixture;
  let delegated = 0;
  const observed = db.$extends({ query: { async $allOperations({ args, query }) {
    delegated++;
    return query(args);
  } } });
  mock.module("@/lib/db", () => ({ db: observed }));
  const { GET: exportGet } = await import("./export/route");
  const { GET: dashboardGet } = await import("./dashboard/route");
  const matrix = [
    { handler: transactions.GET, url: "transactions?", start: "from", end: "to", code: "VALIDATION_ERROR", key: "errors.invalidDateRange" },
    { handler: dashboardGet, url: "dashboard?", start: "from", end: "to", code: "INVALID_DATE_RANGE", key: "errors.invalidDateRange" },
    { handler: exportGet, url: "export?type=transactions&format=csv&", start: "startDate", end: "endDate", code: "VALIDATION_ERROR", key: "export.invalidDateRange" },
  ];
  for (const populated of [false, true]) {
    if (populated) await seedPair();
    for (const { handler, url, start, end, code, key } of matrix) {
      for (const [from, to] of [["2026-02-04", "2026-02-04T03%3A00%3A00Z"], ["2026-02-04T03%3A00%3A00Z", "2026-02-03"]]) {
        for (const locale of ["pt", "es", "en"] as const) {
          delegated = 0;
          const response = await handler(request(`${url}${start}=${from}&${end}=${to}`, { headers: { "Accept-Language": locale } }));
          expect({ status: response.status, delegated }).toEqual({ status: 400, delegated: 0 });
          expect(response.headers.get("Content-Disposition")).toBeNull();
          expect(response.headers.get("Content-Type")).toStartWith("application/json");
          const bytes = new Uint8Array(await response.arrayBuffer());
          expect(Array.from(bytes.subarray(0, 3))).not.toEqual([0xef, 0xbb, 0xbf]);
          expect(JSON.parse(new TextDecoder().decode(bytes))).toEqual({ code, error: translateApiMessage(locale, key) });
        }
      }
    }
  }
  const response = await exportGet(request("export?type=transactions&format=csv&startDate=2026-02-03&endDate=2026-02-04T03%3A00%3A00Z"));
  expect(response.status).toBe(200);
  expect(delegated).toBeGreaterThan(0);
  const bytes = new Uint8Array(await response.arrayBuffer());
  expect(Array.from(bytes.subarray(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
  const rows = new TextDecoder().decode(bytes).split("\n");
  expect(rows[0]).toStartWith("ID;Tipo;");
  expect(rows.slice(1).map(row => row.split(";")[0]).sort()).toEqual(["comum", "vinculada"]);
});

test.skipIf(!manaus)("AC-REC-MIXED-HTTP-DEFAULT: apenas Dashboard preenche a segunda borda antes da validação", async () => {
  setSystemTime(new Date("2026-02-01T03:30:00Z"));
  const { db } = fixture;
  const calls = { transactions: 0, delegates: [] as string[] };
  const observed = db.$extends({ query: { $allOperations({ model, operation, args, query }) {
    calls.delegates.push(`${model}.${operation}`);
    return query(args);
  } } });
  const trackedDb = {
    $transaction(...args: unknown[]) {
      calls.transactions++;
      return Reflect.apply(observed.$transaction, observed, args);
    },
  };
  const { GET: dashboardGet } = await import("./dashboard/route");
  const { GET: exportGet } = await import("./export/route");
  const assertD9 = async () => {
    for (const locale of ["pt", "es", "en"] as const) {
      const response = await dashboardGet(request("dashboard?from=2026-02-01", { headers: { "Accept-Language": locale } }));
      expect(response.status).toBe(400);
      expect(response.headers.get("X-Error-Code")).toBe("INVALID_DATE_RANGE");
      expect(await response.json()).toEqual({ code: "INVALID_DATE_RANGE", error: translateApiMessage(locale, "errors.invalidDateRange") });
      expect(calls).toEqual({ transactions: 0, delegates: [] });
    }
  };

  mock.module("@/lib/db", () => ({ db: trackedDb }));
  try {
    expect(await db.transaction.count()).toBe(0);
    await assertD9();
    const boundaryInstant = "2026-02-01T03:00:00Z";
    await seedPosting("janeiro-local", "EXPENSE", 10, boundaryInstant);
    await seedPosting("fevereiro-bahia", "EXPENSE", 20, boundaryInstant, "2026-02-01");
    await assertD9();

    const where = { liveTransactionId: "fevereiro-bahia" };
    await db.recurringOccurrence.update({ where, data: { financialDay: "?" } });
    expect(await db.recurringOccurrence.findUniqueOrThrow({ where })).toMatchObject({ financialDay: "?", liveTransactionId: "fevereiro-bahia" });
    await assertD9();

    const validRequest = () => request("dashboard?from=2026-01-31", { headers: { "Accept-Language": "en" } });
    const corrupted = await dashboardGet(validRequest());
    expect(corrupted.status).toBe(500);
    expect(corrupted.headers.get("X-Error-Code")).toBe("INTERNAL_ERROR");
    expect(await corrupted.json()).toEqual({ code: "INTERNAL_ERROR", error: translateApiMessage("en", "analytics.dashboardFetchFailed") });
    expect(calls).toEqual({ transactions: 1, delegates: ["RecurringOccurrence.findMany"] });

    await db.recurringOccurrence.update({ where, data: { financialDay: "2026-02-01" } });
    calls.transactions = 0;
    calls.delegates.length = 0;
    const repaired = await dashboardGet(validRequest());
    expect(repaired.status).toBe(200);
    expect(calls.transactions).toBe(1);
    expect(calls.delegates).toContain("Transaction.findMany");
    expect(calls.delegates).toContain("Transaction.aggregate");
    const payload = await repaired.json() as { expenseTransactions: number; recentTransactions: Array<{ id: string; amount: number; civilDay: string }> };
    expect(payload.expenseTransactions).toBe(30);
    expect(payload.recentTransactions.map(({ id, amount, civilDay }) => [id, amount, civilDay]).sort()).toEqual([
      ["fevereiro-bahia", 20, "2026-02-01"], ["janeiro-local", 10, "2026-01-31"],
    ]);
    expect((await readStatement("?from=2026-02-01")).map(row => row.id)).toEqual(["fevereiro-bahia"]);
    expect((await exportGet(request("export?type=transactions&format=csv&startDate=2026-02-01"))).status).toBe(200);
  } finally {
    mock.module("@/lib/db", () => ({ db }));
  }
});

test.skipIf(!bahia)("AC-REC-LOCAL-LAST-DAY: Dashboard e Timeline incluem a noite do último dia civil na Bahia", async () => {
  setSystemTime(new Date("2026-11-26T02:00Z"));
  await seedPosting("noite-local", "EXPENSE", 37, "2026-11-26T01:30Z");
  const dashboard = await (await import("./dashboard/route")).GET(request("dashboard?from=2026-11-01&to=2026-11-25"));
  expect(dashboard.status).toBe(200);
  expect(await dashboard.json()).toMatchObject({ expenseTransactions: 37, recentTransactions: [{ id: "noite-local", civilDay: "2026-11-25" }] });
  const timeline = await (await import("./timeline/route")).GET(request("timeline?days=7"));
  expect(timeline.status).toBe(200);
  const readback = await timeline.json();
  expect(readback).toHaveLength(7);
  expect(readback[0]).toMatchObject({ dateKey: "2026-11-25", expense: 37, items: [{ id: "noite-local" }] });
});

test("AC-REC-LOCAL-INVALID-FILTER: vínculo válido não muda os erros de sintaxe dos limites", async () => {
  await seedPair();
  const dashboard = (await import("./dashboard/route")).GET;
  const exportGet = (await import("./export/route")).GET;
  for (const [handler, path, key] of [
    [transactions.GET, "transactions?from=2026-02-30", "errors.invalidStartDate"],
    [transactions.GET, "transactions?to=abc", "errors.invalidEndDate"],
    [dashboard, "dashboard?from=2026-02-30", "errors.invalidDateFormat"],
    [dashboard, "dashboard?to=abc", "errors.invalidDateFormat"],
    [exportGet, "export?type=transactions&format=csv&startDate=2026-02-30", "export.invalidStartDate"],
    [exportGet, "export?type=transactions&format=csv&endDate=abc", "export.invalidEndDate"],
  ] as const) {
    const response = await handler(request(path));
    expect(response.status).toBe(400);
    expect(response.headers.get("Content-Disposition")).toBeNull();
    expect(await response.json()).toMatchObject({ error: translateApiMessage("pt", key) });
  }
});

test.skipIf(!manaus)("AC-REC-FINANCIAL-RANGE: Resumo filtra antes dos dez recentes e Timeline acumula por dia da origem", async () => {
  await seedPair();
  const { db } = fixture;
  await db.transaction.createMany({ data: Array.from({ length: 12 }, (_, index) => ({
    id: `controle-${index}`, type: "EXPENSE", amount: 1, description: "Controle", date: new Date(`2026-02-04T${String(index + 5).padStart(2, "0")}:00Z`),
  })) });
  await db.transaction.create({ data: { id: "fora", type: "EXPENSE", amount: 200, description: "Fora", date: new Date("2026-02-04T21:00Z") } });
  await db.recurringOccurrence.create({ data: { id: "outra", recurringId: "outra", civilDay: "2026-02-04", financialDay: "2026-02-05", transactionId: "fora", liveTransactionId: "fora", commandId: "outra" } });
  const dashboard = await import("./dashboard/route");
  const result = await dashboard.GET(request("dashboard?from=2026-02-04&to=2026-02-04"));
  expect(result.status).toBe(200);
  const data = await result.json() as { expenseTransactions: number; expensePurchases: number; recentTransactions: { id: string; civilDay: string }[] };
  expect(data.expenseTransactions).toBe(32);
  expect(data.expensePurchases).toBe(0);
  expect(data.recentTransactions.map(row => row.id)).toEqual(Array.from({ length: 10 }, (_, index) => `controle-${11 - index}`));

  const unfiltered = await dashboard.GET(request("dashboard"));
  expect((await unfiltered.json()).recentTransactions[0]).toMatchObject({ id: "fora", civilDay: "2026-02-05" });

  await db.transaction.deleteMany({ where: { id: { startsWith: "controle-" } } });
  const focused = await dashboard.GET(request("dashboard?from=2026-02-04&to=2026-02-04"));
  expect(await focused.json()).toMatchObject({ expenseTransactions: 20, recentTransactions: [{ id: "vinculada", civilDay: "2026-02-04" }] });
  setSystemTime(new Date("2026-02-04T18:00Z"));
  await db.transaction.create({ data: { id: "transfer", type: "TRANSFER", amount: 200, description: "Transferência", date: instant } });
  const timeline = await import("./timeline/route");
  const readback = await timeline.GET(request("timeline?days=2"));
  expect(readback.status).toBe(200);
  expect(await readback.json()).toMatchObject([
    { dateKey: "2026-02-04", expense: 20, runningBalance: -105, items: [{ description: "Vinculada" }] },
    { dateKey: "2026-02-03", expense: 85, runningBalance: -85, items: [{ description: "Comum" }, { description: "Compra sentinela" }] },
  ]);
});

test("AC-REC-FINANCIAL-RANGE: tendência longa poda pela primeira chave efetiva, sem perder a outra borda", async () => {
  await seedPair(new Date("2026-02-04T12:00:00Z"));
  const { db } = fixture;
  await db.recurringOccurrence.update({ where: { id: "ocorrencia" }, data: { financialDay: "2026-01-31" } });
  const { GET } = await import("./dashboard/route");
  const result = await GET(request("dashboard?from=2020-01-01&to=2026-02-04"));
  expect(result.status).toBe(200);
  const data = await result.json();
  expect(data.expenseTransactions).toBe(30);
  expect(data.monthlyTrend.map((row: { monthKey: string; expense: number }) => [row.monthKey, row.expense])).toEqual([["2026-01", 20], ["2026-02", 85]]);
});

test("AC-REC-FINANCIAL-DAY-CORRUPT: Resumo e Timeline falham mesmo fora de data, ordem e limite", async () => {
  await seedPair(new Date("2026-02-04T12:00:00Z"), "?");
  const { db } = fixture;
  await db.transaction.createMany({ data: Array.from({ length: 11 }, (_, index) => ({
    id: `recente-${index}`, type: "EXPENSE", amount: 1, description: "Controle", date: new Date("2026-02-04T18:00Z"),
  })) });
  const queries = [
    [(await import("./dashboard/route")).GET, "dashboard?from=2026-02-04&to=2026-02-04&locale=en", "analytics.dashboardFetchFailed"],
    [(await import("./timeline/route")).GET, "timeline?days=1&locale=en", "analytics.timelineFetchFailed"],
  ] as const;
  setSystemTime(new Date("2026-02-04T18:00Z"));
  for (const [get, path, error] of queries) {
    const response = await get(request(path));
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ code: "INTERNAL_ERROR", error: translateApiMessage("en", error) });
  }
  await db.transaction.update({ where: { id: "vinculada" }, data: { type: "TRANSFER" } });
  expect((await queries[1][0](request(queries[1][1]))).status).toBe(200);
});

async function seedPosting(id: string, type: "EXPENSE" | "INCOME", amount: number, date: string, financialDay?: string, references: { categoryId?: string; cardId?: string; accountId?: string } = {}) {
  await fixture.db.transaction.create({ data: { id, type, amount, date: new Date(date), description: id, ...references } });
  if (financialDay) await fixture.db.recurringOccurrence.create({ data: {
    id, recurringId: id, civilDay: "2026-01-01", financialDay, transactionId: id, liveTransactionId: id, commandId: id,
  } });
}

test.skipIf(!utc)("AC-REC-BUDGET-PERIOD: mês explícito e omissão mantêm seus próprios orçamentos", async () => {
  setSystemTime(new Date("2027-02-01T01:00Z"));
  const { db } = fixture;
  await db.category.create({ data: { id: "alimentacao", name: "Alimentação", type: "EXPENSE" } });
  const categoryId = "alimentacao";
  await db.monthlyBudget.createMany({ data: [{ categoryId, month: 1, year: 2027, amount: 100 }, { categoryId, month: 2, year: 2027, amount: 200 }] });
  await seedPosting("ligada", "EXPENSE", 40, "2027-02-01T00:30Z", "2027-01-31", { categoryId });
  await seedPosting("jan", "EXPENSE", 10, "2027-01-31T12:00Z", undefined, { categoryId });
  await seedPosting("fev", "EXPENSE", 20, "2027-02-01T00:30Z", undefined, { categoryId });
  await seedPosting("receita", "INCOME", 900, "2027-02-01T00:30Z", undefined, { categoryId });
  await seedPosting("sem-categoria", "EXPENSE", 800, "2027-02-01T00:30Z");
  await db.purchase.create({ data: { merchant: "Compra", totalAmount: 10, date: new Date("2027-02-01T00:40Z"), categoryId } });
  const { GET } = await import("./monthly-budgets/route");
  for (const [query, spent, remaining, percentage] of [
    ["?month=1&year=2027", 50, 50, 50], ["?month=1", 50, 50, 50], ["?month=2&year=2027", 30, 170, 15],
    ["?year=2027", 30, 170, 15], ["", 30, 170, 15],
  ] as const) {
    const response = await GET(request(`monthly-budgets${query}`));
    expect(response.status).toBe(200);
    const { budgets } = await response.json();
    expect(budgets).toHaveLength(1);
    expect(budgets[0]).toMatchObject({ categoryId, spent, remaining, percentage, isOverBudget: false });
  }
});

test("AC-REC-BUDGET-PERIOD: a hora comum muda de mês em Manaus, a ocorrência não", async () => {
  setSystemTime(new Date("2027-02-01T15:00Z"));
  const { db } = fixture;
  const categoryId = "alimentacao";
  await db.category.create({ data: { id: categoryId, name: "Alimentação", type: "EXPENSE" } });
  await db.monthlyBudget.createMany({ data: [1, 2].map(month => ({ categoryId, month, year: 2027, amount: 100 })) });
  await seedPosting("origem", "EXPENSE", 40, "2027-02-01T03:00Z", "2027-02-01", { categoryId });
  await seedPosting("comum", "EXPENSE", 10, "2027-02-01T03:00Z", undefined, { categoryId });
  const { GET } = await import("./monthly-budgets/route");
  const jan = await GET(request("monthly-budgets?month=1&year=2027"));
  const feb = await GET(request("monthly-budgets?month=2"));
  expect(jan.status).toBe(200);
  expect(feb.status).toBe(200);
  expect((await jan.json()).budgets[0].spent).toBe(manaus ? 10 : 0);
  expect((await feb.json()).budgets[0].spent).toBe(manaus ? 40 : 50);
});

test.skipIf(!utc)("AC-REC-MIXED-SERIES: despesas, dívidas, patrimônio e conquistas preservam as outras origens", async () => {
  setSystemTime(new Date("2027-02-01T01:00Z"));
  const { db } = fixture;
  const accountId = "conta";
  const categoryId = "despesa";
  await db.account.create({ data: { id: accountId, name: "Conta", balance: 1000 } });
  await db.card.create({ data: { id: "cartao", name: "Cartão", type: "CREDIT", lastFourDigits: "1234", currentBalance: 90 } });
  await db.category.create({ data: { id: categoryId, name: "Despesa", type: "EXPENSE" } });
  const date = "2027-02-01T00:30Z";
  await seedPosting("renda-vinculada", "INCOME", 200, date, "2027-01-31", { accountId });
  await seedPosting("renda-comum", "INCOME", 100, date, undefined, { accountId });
  await seedPosting("despesa-vinculada", "EXPENSE", 40, date, "2027-01-31", { accountId, categoryId, cardId: "cartao" });
  await seedPosting("despesa-comum", "EXPENSE", 20, date, undefined, { accountId, categoryId });
  await seedPosting("fora", "EXPENSE", 700, date, "2027-02-01", { accountId, categoryId });
  await db.purchase.create({ data: { merchant: "Compra", totalAmount: 10, date: new Date(date), accountId, categoryId } });
  const expense = await (await import("./expense-breakdown/route")).GET(request("expense-breakdown?months=1"));
  expect(expense.status).toBe(200);
  const breakdown = await expense.json();
  expect(breakdown.totalExpense).toBe(70);
  expect(breakdown.monthlyData.map(({ monthKey, total }: { monthKey: string; total: number }) => [monthKey, total])).toEqual([["2027-01", 40], ["2027-02", 30]]);

  const debts = await (await import("./debts/route")).GET(request("debts"));
  expect(debts.status).toBe(200);
  expect(await debts.json()).toMatchObject({ monthlyIncome: 300, cardDebt: 90, totalDebt: 90, debtToIncomeRatio: 30 });

  const networth = await (await import("./networth/route")).GET(request("networth?months=1"));
  expect(networth.status).toBe(200);
  const { monthlyData } = await networth.json();
  expect(monthlyData).toHaveLength(2);
  expect(monthlyData[0]).toMatchObject({ monthKey: "2027-01", netWorth: 840, assets: 930, liabilities: 90 });
  expect(monthlyData[1]).toMatchObject({ monthKey: "2027-02", netWorth: 910, assets: 1000, liabilities: 90, changeAmount: 70 });

  const { GET } = await import("./achievements/route");
  const milestone = "meta-conquistada";
  for (const unlockedAt of [null, new Date("2026-06-06T03:00Z")]) {
    await db.achievementMilestone.upsert({ where: { id: milestone }, create: { id: milestone, unlockedAt }, update: { unlockedAt } });
    const response = await GET(request("achievements"));
    expect(response.status).toBe(200);
    const { achievements } = await response.json();
    expect(achievements).toContainEqual(expect.objectContaining({ id: "primeira-economia", currentValue: 230, targetValue: 300, unlocked: true }));
    expect(achievements).toContainEqual(expect.objectContaining({ id: milestone, unlocked: true, progress: 100, unlockedAt: unlockedAt?.toISOString() ?? null }));
  }
});

test.skipIf(!utc)("AC-REC-FORECAST-ISOLATION e AC-REC-PROGRAM-NORMALIZATION: cronograma e efetivação são entradas independentes", async () => {
  setSystemTime(new Date("2027-02-01T01:00Z"));
  const { db } = fixture;
  await seedPosting("comum", "EXPENSE", 100, "2027-02-01T00:30Z");
  await seedPosting("vinculada", "EXPENSE", 300, "2027-02-01T00:30Z", "2027-02-01");
  const { GET } = await import("./forecast/route");
  const insightsGet = (await import("./insights/route")).GET;
  const recurringMetric = async () => {
    const response = await insightsGet(request("insights"));
    expect(response.status).toBe(200);
    const insights: Array<{ id: string; metric: string | number }> = await response.json();
    return insights.find(insight => insight.id === "recurring-summary")?.metric;
  };
  const future = async (expense: number, income: number) => {
    const response = await GET(request("forecast?months=1"));
    expect(response.status).toBe(200);
    const { forecastMonths } = await response.json();
    expect(forecastMonths).toHaveLength(1);
    expect(forecastMonths[0]).toMatchObject({ monthKey: "2027-03", projectedExpense: expense, projectedIncome: income });
  };
  const movePosting = (financialDay: string) => db.recurringOccurrence.update({ where: { id: "vinculada" }, data: { financialDay } });
  await future(100, 0);
  await movePosting("2027-01-31");
  await future(200, 0);
  await movePosting("2027-02-01");
  await db.recurringTransaction.createMany({ data: [
    { description: "Semanal", amount: 100, type: "INCOME", frequency: "WEEKLY", nextDate: new Date("2026-12-31T03:00Z") },
    { description: "Anual", amount: 1200, type: "EXPENSE", frequency: "YEARLY", nextDate: new Date("2027-08-01T03:00Z") },
  ] });
  await future(100, 173.33);
  const normalized = await recurringMetric();
  expect(normalized).toMatch(/533,33/);
  await db.recurringTransaction.updateMany({ data: { nextDate: new Date("2028-03-01T03:00Z") } });
  await future(100, 173.33);
  expect(await recurringMetric()).toBe(normalized);
  await movePosting("2027-01-31");
  await future(160, 173.33);
  expect(await recurringMetric()).toBe(normalized);
});

test.skipIf(!utc)("AC-REC-CLOSED-THREE: projeção mantém divisor e Insights usa cada ponto médio", async () => {
  setSystemTime(new Date("2027-02-01T01:00Z"));
  const { db } = fixture;
  const accountId = "conta";
  const categoryId = "gastos";
  await db.account.create({ data: { id: accountId, name: "Conta", balance: 500 } });
  await db.category.create({ data: { id: categoryId, name: "Gastos", type: "EXPENSE" } });
  const refs = { accountId, categoryId };
  await seedPosting("véspera-Bahia", "EXPENSE", 10, "2026-12-15T12:00Z", "2026-11-14", refs);
  await seedPosting("corte-Bahia", "EXPENSE", 60, "2026-11-14T12:00Z", "2026-11-15", refs);
  await seedPosting("véspera-local", "EXPENSE", 30, "2026-12-14T12:00Z", undefined, refs);
  await seedPosting("janeiro-local", "EXPENSE", 20, "2027-01-15T12:00Z", undefined, refs);
  await seedPosting("dezembro-Bahia", "EXPENSE", 20, "2027-02-01T00:30Z", "2026-12-15", refs);
  await seedPosting("janeiro-Bahia", "EXPENSE", 25, "2026-12-15T12:00Z", "2027-01-31", refs);
  await seedPosting("fevereiro-local", "EXPENSE", 75, "2027-02-01T00:30Z", undefined, refs);
  await seedPosting("receita", "INCOME", 300, "2026-12-05T12:00Z", undefined, { accountId });
  await db.purchase.create({ data: { merchant: "Compra", totalAmount: 10, date: new Date("2026-12-15T12:00Z"), ...refs } });
  const response = await (await import("./balance-projection/route")).GET(request("balance-projection?months=1"));
  expect(response.status).toBe(200);
  const projection = await response.json();
  expect(projection.monthKeys).toEqual(["2027-02", "2027-03"]);
  expect(projection.accounts[0]).toMatchObject({ accountId, avgMonthlyIncome: 100, avgMonthlyExpense: 50, monthlyNet: 50, projectedBalances: [500, 550] });
  const insights = await (await import("./insights/route")).GET(request("insights"));
  expect(insights.status).toBe(200);
  expect(await insights.json()).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: "category-trend", metric: "+175%" }),
    expect.objectContaining({ id: "mom-expense", metric: "+150%" }),
  ]));
});

test.each([
  ["reports?months=1", () => import("./reports/route"), "analytics.reportsFetchFailed"],
  ["transaction-analytics?months=1", () => import("./transaction-analytics/route"), "analytics.transactionAnalyticsFailed"],
  ["forecast?months=1", () => import("./forecast/route"), "forecast.fetchFailed"],
  ["insights?", () => import("./insights/route"), "insights.fetchFailed"],
  ["quick-stats?", () => import("./quick-stats/route"), "analytics.quickStatsFetchFailed"],
  ["expense-breakdown?months=1", () => import("./expense-breakdown/route"), "analytics.expenseBreakdownFailed"],
  ["monthly-budgets?month=2&year=2027", () => import("./monthly-budgets/route"), "errors.internalServer"],
  ["balance-projection?", () => import("./balance-projection/route"), "analytics.balanceProjectionFailed"],
  ["networth?months=1", () => import("./networth/route"), "analytics.networthFetchFailed"],
  ["debts?", () => import("./debts/route"), "analytics.debtsFetchFailed"],
  ["achievements?", () => import("./achievements/route"), "achievements.fetchFailed"],
  ["savings-challenge?", () => import("./savings-challenge/route"), "savingsChallenge.fetchFailed"],
] as const)("AC-REC-FINANCIAL-DAY-CORRUPT: %s não devolve indicador parcial", async (path, load, key) => {
  setSystemTime(new Date("2027-02-01T16:00Z"));
  const type = path.startsWith("debts") ? "INCOME" : "EXPENSE";
  await fixture.db.account.create({ data: { id: "conta-sentinela", name: "Sentinela" } });
  await fixture.db.category.create({ data: { id: "categoria", name: "Categoria", type } });
  await fixture.db.monthlyBudget.create({ data: { categoryId: "categoria", month: 2, year: 2027, amount: 100 } });
  await seedPosting("anterior", type, 20, "2025-01-04T03:00Z", "?", { categoryId: "categoria", accountId: "conta-sentinela" });
  await seedPosting("comum", type, 10, "2027-02-01T12:00Z", undefined, { categoryId: "categoria", accountId: "conta-sentinela" });
  const { GET } = await load();
  const response = await GET(request(path, { headers: { "Accept-Language": "es" } }));
  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({ code: "INTERNAL_ERROR", error: translateApiMessage("es", key) });
});

test.skipIf(!utc)("AC-REC-REPORT-AVERAGE e AC-REC-MIXED-SERIES: Reports preserva as bordas e separa médias", async () => {
  setSystemTime(new Date("2027-02-01T01:00Z"));
  await seedPosting("janeiro", "EXPENSE", 310, "2027-02-01T00:30Z", "2027-01-31");
  await seedPosting("fevereiro", "EXPENSE", 20, "2027-02-01T00:30Z");
  await seedPosting("só-local-janeiro", "EXPENSE", 70, "2027-01-31T00:30Z");
  await seedPosting("só-Bahia-dezembro", "EXPENSE", 50, "2027-02-01T00:30Z", "2026-12-31");
  const { GET } = await import("./reports/route");
  const result = await GET(request("reports?months=1"));
  expect(result.status).toBe(200);
  expect(await result.json()).toMatchObject({
    avgDailySpend: null,
    dailySpend: [
      { monthKey: "2027-01", origin: "recurring", daysElapsed: 31, avgDailySpend: 10 },
      { monthKey: "2027-02", origin: "local", daysElapsed: 1, avgDailySpend: 20 },
    ],
    monthlyData: [{ monthKey: "2027-01", expense: 310 }, { monthKey: "2027-02", expense: 20 }],
    highestExpense: { id: "janeiro", civilDay: "2027-01-31", amount: 310 },
    ticketMedio: 165,
  });
  const longer = await (await GET(request("reports?months=2"))).json();
  expect(longer.monthlyData.map((row: { monthKey: string; expense: number }) => [row.monthKey, row.expense])).toEqual([
    ["2026-12", 50], ["2027-01", 380], ["2027-02", 20],
  ]);
  expect(longer.ticketMedio).toBe(112.5);
});

test.skipIf(!utc)("AC-REC-REPORT-AVERAGE: mesmo mês diverge pelo dia e converge com divisor comum", async () => {
  await seedPosting("recorrente", "EXPENSE", 100, "2027-01-11T01:00Z", "2027-01-10");
  await seedPosting("local", "EXPENSE", 110, "2027-01-10T12:00Z");
  const { GET } = await import("./reports/route");
  setSystemTime(new Date("2027-01-11T01:00Z"));
  const separated = await (await GET(request("reports?months=1"))).json();
  expect(separated.monthlyData).toMatchObject([{ monthKey: "2027-01", expense: 210, avgDailySpend: null, dailySpend: [
    { monthKey: "2027-01", origin: "recurring", daysElapsed: 10, avgDailySpend: 10 },
    { monthKey: "2027-01", origin: "local", daysElapsed: 11, avgDailySpend: 10 },
  ] }]);
  setSystemTime(new Date("2027-01-10T12:00Z"));
  const combined = await (await GET(request("reports?months=1"))).json();
  expect(combined.avgDailySpend).toBe(21);
  expect(combined.dailySpend).toEqual([{ monthKey: "2027-01", origin: "combined", daysElapsed: 10, avgDailySpend: 21 }]);
});

test.skipIf(!manaus)("Analytics usa dia financeiro para extremo e semana, e hora técnica para distribuição", async () => {
  await seedPair();
  setSystemTime(new Date("2026-02-04T18:00Z"));
  const { GET } = await import("./transaction-analytics/route");
  const result = await GET(request("transaction-analytics?months=1&type=EXPENSE"));
  expect(result.status).toBe(200);
  const data = await result.json();
  expect(data.overview.highestTransaction).toMatchObject({ civilDay: "2026-02-04", date: instant.toISOString(), amount: 20 });
  expect(data.overview.lowestTransaction).toMatchObject({ civilDay: null, date: instant.toISOString(), amount: 10 });
  expect(data.overview.weekdayBreakdown[2]).toMatchObject({ expense: 10, count: 1 });
  expect(data.overview.weekdayBreakdown[3]).toMatchObject({ expense: 20, count: 1 });
  expect(data.dailyPattern.filter(({ count }: {count: number}) => count > 0)).toEqual([{ hour: "22:00", count: 2 }]);
  const { TransactionAnalyticsContent } = await import("@/components/finance/transaction-analytics");
  const content = createElement(TransactionAnalyticsContent, { data, loading: false, typeFilter: "EXPENSE",
    onTypeFilterChange() {}, activeTab: "overview", onTabChange() {},
  });
  for (const [locale, recurringDate, legacyDate] of [
    ["pt", "04/02/2026", "03/02/2026"], ["es", "04/02/2026", "03/02/2026"], ["en", "02/04/2026", "02/03/2026"],
  ] as const) {
    const html = renderWithIntl(content, locale);
    expect(html).toContain(recurringDate);
    expect(html).toContain(legacyDate);
    expect(html).not.toContain("T03:00");
  }
});

test.skipIf(!utc)("AC-REC-MIXED-SERIES: Analytics preserva as duas bordas por origem e consolida o mês coincidente", async () => {
  const instant = "2027-02-01T00:30:00Z";
  await seedPosting("despesa-bahia-janeiro", "EXPENSE", 20, instant, "2027-01-31");
  await seedPosting("renda-bahia-janeiro", "INCOME", 40, instant, "2027-01-31");
  await seedPosting("despesa-local-fevereiro", "EXPENSE", 30, instant);
  await seedPosting("renda-local-fevereiro", "INCOME", 50, instant);
  await seedPosting("fora-da-janela-bahia", "EXPENSE", 700, instant, "2027-02-01");
  await seedPosting("fora-da-janela-local", "EXPENSE", 900, "2027-01-31T12:00:00Z");

  const { GET } = await import("./transaction-analytics/route");
  async function monthlyComparison(now: string) {
    setSystemTime(new Date(now));
    const response = await GET(request("transaction-analytics?months=1"));
    expect(response.status).toBe(200);
    const data = await response.json() as { monthlyComparison: Array<{
      monthKey: string; income: number; expense: number; net: number; count: number; avgPerTx: number;
    }> };
    return data.monthlyComparison.map(({ monthKey, income, expense, net, count, avgPerTx }) =>
      ({ monthKey, income, expense, net, count, avgPerTx }));
  }

  expect(await monthlyComparison("2027-02-01T01:00:00Z")).toEqual([
    { monthKey: "2027-01", income: 40, expense: 20, net: 20, count: 2, avgPerTx: 30 },
    { monthKey: "2027-02", income: 50, expense: 30, net: 20, count: 2, avgPerTx: 40 },
  ]);
  expect(await monthlyComparison("2027-02-01T12:00:00Z")).toEqual([
    { monthKey: "2027-02", income: 50, expense: 730, net: -680, count: 3, avgPerTx: 260 },
  ]);
});

test.skipIf(!utc)("AC-REC-SAVINGS-PERIOD: só fevereiro tem metas; janeiro é resumo", async () => {
  setSystemTime(new Date("2027-02-01T01:00Z"));
  await seedPosting("jan-receita", "INCOME", 600, "2027-02-01T00:30Z", "2027-01-01");
  await seedPosting("jan-despesa", "EXPENSE", 300, "2027-02-01T00:30Z", "2027-01-20");
  await seedPosting("jan-dia-31", "EXPENSE", 10, "2027-02-01T00:30Z", "2027-01-31");
  await seedPosting("fev-receita", "INCOME", 200, "2027-02-01T00:30Z");
  await seedPosting("fev-despesa", "EXPENSE", 20, "2027-02-01T00:30Z");
  const { GET } = await import("./savings-challenge/route");
  const response = await GET(request("savings-challenge"));
  expect(response.status).toBe(200);
  const data = await response.json();
  expect(data).toMatchObject({ activeMonthKey: "2027-02", localCutoffDay: "2027-02-01", recurringCutoffDay: "2027-01-31",
    income: 200, totalExpenses: 20, todaySpending: 20, daysInMonth: 28, daysElapsed: 1, daysRemaining: 27,
    currentMonthSavings: 180, dailyAverageExpense: 20, projectedMonthExpense: 560, projectedSavings: -360, dailyTarget: 16,
  });
  expect(data.otherMonth).toEqual({ monthKey: "2027-01", income: 600, expense: 310, savings: 290 });
  expect(data.challengeTargets).toMatchObject([{ current: 20, target: 16, progress: 100 }, { current: 180, target: 500, progress: 36 }, { target: 20 }]);
});

test.skipIf(!utc)("AC-REC-SAVINGS-PERIOD: no mesmo mês consolida numeradores e usa divisor local", async () => {
  const { GET } = await import("./savings-challenge/route");
  await seedPosting("receita", "INCOME", 600, "2027-01-06T12:00Z");
  await seedPosting("gasto-local", "EXPENSE", 104, "2027-01-06T12:00Z");
  await seedPosting("gasto-recorrente", "EXPENSE", 96, "2027-01-06T12:00Z", "2027-01-06");
  await seedPosting("hoje-local", "EXPENSE", 6, "2027-01-11T00:30Z");
  await seedPosting("hoje-recorrente", "EXPENSE", 4, "2027-01-09T00:30Z", "2027-01-10");
  setSystemTime(new Date("2027-01-11T01:00Z"));
  const response = await GET(request("savings-challenge"));
  expect(response.status).toBe(200);
  const data = await response.json();
  expect(data).toMatchObject({ activeMonthKey: "2027-01", localCutoffDay: "2027-01-11", recurringCutoffDay: "2027-01-10", otherMonth: null,
    income: 600, totalExpenses: 210, todaySpending: 10, daysInMonth: 31, daysElapsed: 11, daysRemaining: 20,
    currentMonthSavings: 390, savingsRate: 65, dailyTarget: 15.27,
  });
  expect(data.dailyAverageExpense).toBeCloseTo(210 / 11, 12);
  expect(data.projectedMonthExpense).toBeCloseTo(591.8181818181819, 10);
  expect(data.projectedSavings).toBeCloseTo(8.181818181818, 10);
  expect(data.challengeTargets[0].progress).toBeCloseTo(65.49, 2);
  expect(data.challengeTargets[1].progress).toBe(78);

  await fixture.db.transaction.update({ where: { id: "hoje-local" }, data: { amount: 8, date: new Date("2027-01-10T10:00Z") } });
  await fixture.db.transaction.update({ where: { id: "gasto-local" }, data: { amount: 192 } });
  setSystemTime(new Date("2027-01-10T12:00Z"));
  const sameDay = await (await GET(request("savings-challenge"))).json();
  expect(sameDay).toMatchObject({ localCutoffDay: "2027-01-10", recurringCutoffDay: "2027-01-10", otherMonth: null, daysElapsed: 10, daysRemaining: 21,
    income: 600, totalExpenses: 300, todaySpending: 12, currentMonthSavings: 300, savingsRate: 50, dailyTarget: 24,
    dailyAverageExpense: 30, projectedMonthExpense: 930, projectedSavings: -330,
    challengeTargets: [{ target: 24, progress: 50 }, { target: 500, progress: 60 }, { target: 20, progress: 100 }],
  });
});

test.skipIf(!utc)("AC-REC-QUICK-SERIES e AC-REC-CARD-HISTORY: dívida ignora referência recorrente, fluxo conserva as duas bordas", async () => {
  setSystemTime(new Date("2027-02-01T01:00Z"));
  await fixture.db.account.create({ data: { id: "conta", name: "Conta", balance: 1000 } });
  await fixture.db.card.create({ data: { id: "cartao", name: "Cartão", lastFourDigits: "1234", currentBalance: 90 } });
  await seedPosting("recorrente", "EXPENSE", 20, "2027-02-01T00:30Z", "2027-01-31", { cardId: "cartao" });
  await seedPosting("comum", "EXPENSE", 20, "2027-02-01T00:30Z", undefined, { cardId: "cartao" });
  await seedPosting("recorrente-ago", "INCOME", 8, "2027-02-01T00:30Z", "2026-08-31");
  await fixture.db.purchase.create({ data: { id: "compra-cartao", merchant: "Compra", totalAmount: 5, cardId: "cartao", date: new Date("2027-02-01T00:30Z") } });
  await fixture.db.transaction.create({ data: { type: "TRANSFER", amount: 100, description: "Transferência", date: new Date("2027-02-01T00:30Z") } });
  const { GET } = await import("./quick-stats/route");
  const result = await GET(request("quick-stats"));
  expect(result.status).toBe(200);
  const data = await result.json();
  expect(data.flowPeriod).toEqual({ monthKeys: ["2026-08", "2026-09", "2026-10", "2026-11", "2026-12", "2027-01", "2027-02"], localMonth: "2027-02", recurringMonth: "2027-01" });
  expect(data.current).toMatchObject({ cardDebt: 90, netWorth: 910, monthlyExpense: 45 });
  expect(data.sparklines).toEqual({ balance: [955, 955, 955, 955, 955, 935, 910], income: [8, 0, 0, 0, 0, 0, 0], expense: [0, 0, 0, 0, 0, 20, 25] });
  expect(data.cardDebtHistory).toEqual([65, 65, 65, 65, 65, 90]);
  expect(data.investmentsHistory).toEqual([0, 0, 0, 0, 0, 0]);

  await seedPosting("último-local", "EXPENSE", 10, "2027-01-15T00:30Z");
  await seedPosting("último-recorrente", "EXPENSE", 5, "2027-01-15T00:30Z", "2026-12-15");
  const compared = await (await GET(request("quick-stats"))).json();
  expect(compared.current.monthlyExpense).toBe(45);
  expect(compared.changes).toMatchObject({ expenseVsLastMonth: 200, savingsVsLastMonth: -200 });
});

test.skipIf(!utc)("Advisor identifica o intervalo e a data da origem, e não chama o stub na corrupção", async () => {
  let providerCalls = 0;
  let context = "";
  mock.module("z-ai-web-dev-sdk", () => ({ default: { async create() {
    providerCalls++;
    return { chat: { completions: { async create(input: { messages: Array<{ role: string; content: string }> }) {
      context = input.messages[0].content;
      return { choices: [{ message: { content: "Resposta sintética" } }] };
    } } } };
  } } }));
  setSystemTime(new Date("2027-02-01T01:00Z"));
  await seedPosting("referência válida", "EXPENSE", 20, "2027-02-01T00:30Z", "2027-01-31");
  await seedPosting("fora-por-chave", "EXPENSE", 700, "2027-02-01T00:45Z", "2026-11-01");
  await seedPosting("receita comum", "INCOME", 10, "2027-02-01T00:30Z");
  await fixture.db.purchase.create({ data: { merchant: "Compra comum", totalAmount: 5, date: new Date("2027-02-01T00:30Z") } });
  await fixture.db.transaction.createMany({ data: Array.from({ length: 31 }, (_, index) => ({
    type: "TRANSFER", amount: 800, description: `sentinela-recente-${String(index).padStart(2, "0")}`,
    date: new Date(Date.UTC(2027, 0, 20 + Math.floor(index / 24), index % 24)),
  })) });
  let recent: { take?: number; count: number } | undefined;
  const observed = fixture.db.$extends({ query: { transaction: { async findMany({ args, query }) {
    const rows = await query(args);
    if (args.take === 30) recent = { take: args.take, count: rows.length };
    return rows;
  } } } });
  mock.module("@/lib/db", () => ({ db: observed }));
  const { POST } = await import("./advisor/route");
  const ask = () => POST(request("advisor", { method: "POST", body: JSON.stringify({ message: "Qual o meu gasto?", context: "contexto <local> sintético" }) }));
  const response = await ask();
  expect(response.status).toBe(200);
  expect(providerCalls).toBe(1);
  expect(context).toContain("janeiro de 2027 – fevereiro de 2027");
  expect(context).toMatch(/referência válida: R\$\s20,00 \(31\/01\/2027\)/);
  expect(recent).toEqual({ take: 30, count: 30 });
  expect(context.match(/sentinela-recente-\d\d/g)).toHaveLength(8);
  expect(context).toContain("sentinela-recente-23");
  expect(context).not.toContain("sentinela-recente-22");
  expect(context).toMatch(/Receitas: R\$\s10,00/);
  expect(context).toMatch(/Despesas \(transações\): R\$\s20,00/);
  expect(context).toMatch(/Despesas \(compras\): R\$\s5,00/);
  expect(context).not.toContain("fora-por-chave");
  expect(context).toContain("contexto local sintético");
  await fixture.db.recurringOccurrence.update({ where: { id: "fora-por-chave" }, data: { financialDay: "?" } });
  const invalid = await ask();
  expect(invalid.status).toBe(500);
  expect(await invalid.json()).toEqual({ code: "INTERNAL_ERROR", error: translateApiMessage("pt", "advisor.processFailed") });
  expect(providerCalls).toBe(1);
});
