import { afterEach, beforeAll, beforeEach, describe, expect, mock, setSystemTime, test } from "bun:test";
import { Database } from "bun:sqlite";
import { NextRequest } from "next/server";
import { PrismaClient, type Prisma } from "@prisma/client";
import { recurringMonthlyCases } from "@/test-utils/recurring-calendar-cases";
import { createRecurringSqlite } from "@/test-utils/recurring-sqlite";
import { afterRecurringWrite, beforeRecurringTransaction, requireRecurringWriteObserver, startRecurringWriter } from "@/test-utils/recurring-write-race";
import type { WriterRequest } from "@/test-utils/recurring-write-race";

const processUrl = "http://fixture.invalid/api/recurring/process";
const writerRequest = process.env.RECURRING_WRITER_REQUEST;
const nativeProof = process.env.RECURRING_SQLITE_NATIVE_PROOF === "1";
const nativeTest = test.skipIf(!nativeProof);

function postRequest(body: object, retry = false) {
  return new NextRequest(processUrl, { method: "POST", body: JSON.stringify(body),
    headers: retry ? { "X-Recurring-Recovery": "retry" } : undefined,
  });
}

function key(n: number) {
  return `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
}

function target(recurringId: string, expectedDay: string | null, revision = 0) {
  return { recurringId, revision, expectedDay };
}

function command(n: number, cutoffDay: string, ...selection: ReturnType<typeof target>[]) {
  return { commandId: key(n), cutoffDay, selection };
}

async function bodyOf(response: Response, status: number, code?: string) {
  expect(response.status).toBe(status);
  if (code) expect(response.headers.get("X-Error-Code")).toBe(code);
  return response.json();
}

if (writerRequest) test("escritor externo do fixture", async () => {
  const request = JSON.parse(writerRequest!) as WriterRequest;
  const db = new PrismaClient({ datasources: { db: { url: request.url } } });
  const RealDate = Date;
  try {
    await db.$connect();
    setSystemTime(new Date(request.instant));
    const bound = beforeRecurringTransaction(db, async () => {
      if (request.observeAttempts) process.stderr.write("RECURRING_WRITER_ATTEMPT\n");
      if (request.crossMidnight) {
        process.stderr.write("RECURRING_BEFORE_TRANSACTION\n");
        await Bun.stdin.text();
        setSystemTime(new Date(request.crossMidnight));
        process.stderr.write(`RECURRING_CLOCK ${new RealDate().toISOString()}\n`);
      }
    });
    mock.module("@/lib/db", () => ({ db: bound }));
    const { POST } = await import("./route");
    const { PUT } = await import("../route");
    process.stderr.write(`RECURRING_REQUEST ${request.method} ${new Date().toISOString()}\n`);
    if (request.crossMidnight) {
      globalThis.Date = new Proxy(RealDate, {
        construct(constructor, args, newTarget) {
          const value = Reflect.construct(constructor, args, newTarget) as Date;
          if (args.length === 0 && new Error().stack?.includes("/lib/recurring-processing.ts:")) {
            process.stderr.write(`RECURRING_DECISION_CLOCK ${value.toISOString()}\n`);
          }
          return value;
        },
      });
    }
    const response = request.method === "POST" ? await POST(postRequest(request.body, request.retry)) :
      await PUT(new NextRequest("http://fixture.invalid/api/recurring", { method: "PUT", body: JSON.stringify(request.body) }));
    console.log("RECURRING_RESPONSE", JSON.stringify({
      status: response.status, code: response.headers.get("X-Error-Code"), body: await response.json(),
    }));
  } finally {
    globalThis.Date = RealDate;
    setSystemTime();
    await db.$disconnect();
  }
}, 22_000);

describe("POST /api/recurring/process - atomicidade e idempotência concorrente", () => {
  let dbPath: string;
  let localDb: PrismaClient;
  let fixture: Awaited<ReturnType<typeof createRecurringSqlite>>;
  let POST: typeof import("./route").POST;
  let GET: typeof import("./route").GET;
  let edit: typeof import("../route").PUT;
  let removeSeries: typeof import("../route").DELETE;
  let removeTransaction: typeof import("../../transactions/route").DELETE;

  beforeAll(async () => {
    if (nativeProof && !writerRequest) requireRecurringWriteObserver();
    mock.module("@/lib/db", () => ({ get db() { return localDb; } }));
    ({ POST, GET } = await import("./route"));
    ({ PUT: edit, DELETE: removeSeries } = await import("../route"));
    ({ DELETE: removeTransaction } = await import("../../transactions/route"));
  });

  beforeEach(async () => {
    setSystemTime(new Date("2026-11-15T12:00:00Z"));
    fixture = await createRecurringSqlite({ schema: "current" });
    ({ db: localDb } = fixture);
    dbPath = fixture.url.slice("file:".length);
    mock.module("@/lib/db", () => ({ db: fixture.db }));
    await localDb.account.create({
      data: { id: "acc-1", name: "Conta", balance: 1000 },
    });
  });

  afterEach(async () => {
    setSystemTime();
    await fixture?.close();
  });

  function seed(id: string, day: string, overrides: Partial<Prisma.RecurringTransactionUncheckedCreateInput> = {}) {
    return localDb.recurringTransaction.create({ data: {
      id, description: "Despesa sintética", type: "EXPENSE", amount: 100, accountId: "acc-1",
      frequency: "WEEKLY", nextDate: new Date(`${day}T00:00:00Z`), ...overrides,
    } });
  }

  function read(commandId?: string) {
    return GET(new NextRequest(commandId === undefined ? processUrl : `${processUrl}?commandId=${commandId}`));
  }

  function put(id: string, data: object) {
    return edit(new NextRequest("http://fixture.invalid/api/recurring", { method: "PUT", body: JSON.stringify({ id, ...data }) }));
  }

  function snapshot() {
    return localDb.$transaction([
      localDb.account.findMany({ orderBy: { id: "asc" } }),
      localDb.recurringTransaction.findMany({ orderBy: { id: "asc" } }),
      localDb.transaction.findMany({ orderBy: { id: "asc" } }),
      localDb.recurringOccurrence.findMany({ orderBy: { id: "asc" } }),
      localDb.recurringPause.findMany({ orderBy: { id: "asc" } }),
      localDb.recurringOpenPause.findMany({ orderBy: { recurringId: "asc" } }),
    ]);
  }

  async function expectCursor(id: string, day: string) {
    const row = await localDb.recurringTransaction.findUniqueOrThrow({ where: { id } });
    expect(row.nextDate.toISOString()).toBe(`${day}T03:00:00.000Z`);
    return row;
  }

  async function race({
    writer, request, compete, beforeCompetitor,
  }: {
    writer: "transaction" | "recurringTransaction";
    request: () => Promise<Response>;
    compete: Omit<WriterRequest, "url">;
    beforeCompetitor?: () => Promise<void>;
  }) {
    const written = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const bound = afterRecurringWrite(localDb, writer, async () => {
      written.resolve();
      await release.promise;
    });
    mock.module("@/lib/db", () => ({ db: bound }));
    const original = request();
    try {
      await Promise.race([written.promise, original.then(() => { throw new Error("A saiu antes da barreira de escrita"); })]);
      await beforeCompetitor?.();
      let attempted = false;
      let busy = "";
      const competing = startRecurringWriter({ url: fixture.url, ...compete }, line => {
        if (line.startsWith(`RECURRING_REQUEST ${compete.method}`)) attempted = true;
        if (attempted && !busy && line.includes(`<${dbPath}>`) && /F_SETLK.*F_WRLCK.*EAGAIN/.test(line)) {
          busy = line;
          console.log(`A: escrita ${writer} não comitada; B: ${busy}; liberar A`);
          release.resolve();
        }
      });
      const result = await competing.result();
      expect(busy).not.toBe("");
      return { original: await original, competing: result };
    } finally {
      release.resolve();
      await original;
      mock.module("@/lib/db", () => ({ db: fixture.db }));
    }
  }

  async function balance() {
    return (await localDb.account.findUniqueOrThrow({ where: { id: "acc-1" } })).balance;
  }

  test("a mesma intenção em 04/11 não consome o atraso seguinte", async () => {
    setSystemTime(new Date("2026-11-11T12:00:00Z"));
    await localDb.recurringTransaction.create({ data: {
      id: "weekly", description: "Despesa sintética", type: "EXPENSE", amount: 100,
      accountId: "acc-1", frequency: "WEEKLY", nextDate: new Date("2026-11-04T00:00:00Z"),
    } });
    const command = {
      commandId: "00000000-0000-4000-8000-000000000001", cutoffDay: "2026-11-11",
      selection: [{ recurringId: "weekly", revision: 0, expectedDay: "2026-11-04" }],
    };
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = await POST(new NextRequest("http://fixture.invalid/api/recurring/process", {
        method: "POST", body: JSON.stringify(command),
      }));
      expect(response.status).toBe(200);
      expect((await response.json()).processed).toBe(1);
    }
    const account = await localDb.account.findUniqueOrThrow({ where: { id: "acc-1" } });
    const dates = await localDb.transaction.findMany({ orderBy: { date: "asc" }, select: { date: true } });
    expect({ balance: account.balance, days: dates.map(({ date }) => date.toISOString().slice(0, 10)) })
      .toEqual({ balance: 900, days: ["2026-11-04"] });
    expect(await localDb.recurringOccurrence.count()).toBe(1);
    const row = await localDb.recurringTransaction.findUniqueOrThrow({ where: { id: "weekly" } });
    expect(row.nextDate.toISOString()).toBe("2026-11-11T03:00:00.000Z");
  });

  const canonicalId = "a5cad147-b93a-4ed0-871e-6efe35a3c04d";
  const upperId = canonicalId.toUpperCase();

  test("UUID v4 em duas grafias recupera o mesmo recibo de lançamento", async () => {
    setSystemTime(new Date("2027-01-11T12:00:00Z"));
    await seed("weekly", "2027-01-04");
    const intent = { ...command(1, "2027-01-11", target("weekly", "2027-01-04")), commandId: upperId };
    const before = await snapshot();
    for (const id of [canonicalId, upperId]) await bodyOf(await read(id), 404);
    expect(await snapshot()).toEqual(before);
    expect(await localDb.recurringProcessReceipt.count()).toBe(0);

    const first = await bodyOf(await POST(postRequest(intent)), 200);
    const replay = await bodyOf(await POST(postRequest({ ...intent, commandId: canonicalId }, true)), 200);
    expect(await localDb.recurringProcessReceipt.count()).toBe(1);
    expect(replay).toEqual(first);
    expect(first).toMatchObject({ commandId: canonicalId, processed: 1, remaining: true });
    for (const id of [canonicalId, upperId]) expect(await bodyOf(await read(id), 200)).toEqual(first);
    const stored = await localDb.recurringProcessReceipt.findUniqueOrThrow({ where: { commandId: canonicalId } });
    expect(JSON.parse(stored.intentJson).commandId).toBe(canonicalId);
    expect((await localDb.recurringOccurrence.findFirstOrThrow()).commandId).toBe(canonicalId);
    expect(await localDb.transaction.count()).toBe(1);
    expect(await localDb.recurringOccurrence.count()).toBe(1);
    expect(await balance()).toBe(900);
    await expectCursor("weekly", "2027-01-11");
  });

  test("UUID v4 com grafia diferente e seleção divergente não lança a segunda vencida", async () => {
    setSystemTime(new Date("2027-01-11T12:00:00Z"));
    await seed("weekly", "2027-01-04");
    const intent = { ...command(1, "2027-01-11", target("weekly", "2027-01-04")), commandId: canonicalId };
    const original = await bodyOf(await POST(postRequest(intent)), 200);
    const after = await snapshot();
    const divergent = { ...intent, commandId: upperId, selection: [target("weekly", "2027-01-11")] };
    const conflict = await POST(postRequest(divergent));
    expect({ status: conflict.status, balance: await balance(), receipts: await localDb.recurringProcessReceipt.count() })
      .toEqual({ status: 409, balance: 900, receipts: 1 });
    expect(conflict.headers.get("X-Error-Code")).toBe("RECURRING_COMMAND_CONFLICT");
    expect(await snapshot()).toEqual(after);
    for (const id of [canonicalId, upperId]) expect(await bodyOf(await read(id), 200)).toEqual(original);
  });

  test("UUID v4 encerrado na virada é recuperável pela outra grafia", async () => {
    await seed("weekly", "2027-01-04");
    setSystemTime(new Date("2027-01-12T03:00:00Z"));
    const intent = { ...command(1, "2027-01-11", target("weekly", "2027-01-04")), commandId: upperId };
    const before = await snapshot();
    await bodyOf(await read(canonicalId), 404);
    expect(await localDb.recurringProcessReceipt.count()).toBe(0);
    const closed = await bodyOf(await POST(postRequest(intent, true)), 409, "RECURRING_INTENT_CLOSED");
    const lookup = await read(canonicalId);
    expect(lookup.headers.get("Cache-Control")).toBe("no-store");
    expect(await bodyOf(lookup, 409, "RECURRING_INTENT_CLOSED")).toEqual(closed);
    expect(closed).toMatchObject({ ...intent, commandId: canonicalId });
    expect(closed).not.toHaveProperty("processed");
    expect(await bodyOf(await read(upperId), 409, "RECURRING_INTENT_CLOSED")).toEqual(closed);
    // O original não pode lançar, nem se o relógio voltar ao corte válido.
    setSystemTime(new Date("2027-01-12T02:59:59.999Z"));
    expect(await bodyOf(await POST(postRequest({ ...intent, commandId: canonicalId })), 409, "RECURRING_INTENT_CLOSED")).toEqual(closed);
    await bodyOf(await POST(postRequest({ ...intent, selection: [target("weekly", "2027-01-11")] }, true)), 409, "RECURRING_COMMAND_CONFLICT");
    expect(await snapshot()).toEqual(before);
    expect(await localDb.recurringProcessReceipt.count()).toBe(1);
  });

  test.each(recurringMonthlyCases.map(({ anchor, nextDays }) => [anchor, nextDays] as const))("duas confirmações preservam a âncora %s", async (anchor, nextDays) => {
    await seed("monthly", anchor, { frequency: "MONTHLY" });
    let day: string = anchor;
    for (const [index, next] of nextDays.entries()) {
      setSystemTime(new Date(`${day}T12:00:00Z`));
      const preview = await bodyOf(await read(), 200);
      expect(preview).toEqual({ cutoffDay: day, selection: [target("monthly", day)], remaining: false });
      const receipt = await bodyOf(await POST(postRequest(command(index, day, target("monthly", day)))), 200);
      expect(receipt.results).toEqual([{ recurringId: "monthly", expectedDay: day,
        status: "POSTED", transactionId: expect.any(String) }]);
      expect((await localDb.transaction.findUniqueOrThrow({ where: { id: receipt.results[0].transactionId } })).date.toISOString())
        .toBe(`${day}T03:00:00.000Z`);
      await expectCursor("monthly", next);
      day = next;
    }
    expect(await localDb.transaction.count()).toBe(2);
  });

  test("primeiro dia amanhã é STALE apesar do cursor e revisão corretos", async () => {
    setSystemTime(new Date("2027-01-12T02:59:59.999Z"));
    await seed("future", "2027-01-12", { revision: 3 });
    const before = await snapshot();
    const old = command(1, "2027-01-11", target("future", "2027-01-12", 3));
    const receipt = await bodyOf(await POST(postRequest(old)), 200);
    expect(receipt).toMatchObject({ processed: 0, remaining: false, selection: old.selection });
    expect(receipt.results).toEqual([{ recurringId: "future", expectedDay: "2027-01-12", status: "STALE", reason: "STALE_SELECTION" }]);
    expect(await snapshot()).toEqual(before);
    expect(await localDb.recurringProcessReceipt.count()).toBe(1);
    expect(await bodyOf(await read(old.commandId), 200)).toEqual(receipt);
    setSystemTime(new Date("2027-01-12T03:00:00Z"));
    expect(await bodyOf(await read(), 200)).toMatchObject({ cutoffDay: "2027-01-12", selection: old.selection });
    const current = command(2, "2027-01-12", target("future", "2027-01-12", 3));
    const posted = await bodyOf(await POST(postRequest(current)), 200);
    expect(posted.processed).toBe(1);
    await expectCursor("future", "2027-01-19");
    expect(await bodyOf(await POST(postRequest(old, true)), 200)).toEqual(receipt);
    expect(await bodyOf(await POST(postRequest(current)), 200)).toEqual(posted);
    expect(await localDb.recurringOccurrence.count()).toBe(1);
    expect(await localDb.transaction.count()).toBe(1);
    expect((await localDb.account.findUniqueOrThrow({ where: { id: "acc-1" } })).balance).toBe(900);
  });

  test("limite de hoje exclui 31 à meia-noite UTC e usa o primeiro instante histórico", async () => {
    setSystemTime(new Date("2026-01-31T01:00:00Z"));
    await seed("today", "2026-01-30");
    await seed("tomorrow", "2026-01-31");
    expect(await bodyOf(await read(), 200)).toEqual({ cutoffDay: "2026-01-30", selection: [target("today", "2026-01-30")], remaining: false });
    await bodyOf(await POST(postRequest(command(1, "2026-01-30", target("today", "2026-01-30")))), 200);
    setSystemTime(new Date("2026-01-31T03:00:00Z"));
    expect(await bodyOf(await read(), 200)).toMatchObject({ selection: [target("tomorrow", "2026-01-31")] });
    const next = await bodyOf(await POST(postRequest(command(2, "2026-01-31", target("tomorrow", "2026-01-31")))), 200);
    expect(next.processed).toBe(1);
    await seed("historical", "2011-10-16", { accountId: null });
    setSystemTime(new Date("2011-10-16T03:00:00Z"));
    const historical = await bodyOf(await POST(postRequest(command(3, "2011-10-16", target("historical", "2011-10-16")))), 200);
    expect((await localDb.transaction.findUniqueOrThrow({ where: { id: historical.results[0].transactionId } })).date.toISOString())
      .toBe("2011-10-16T03:00:00.000Z");
  });

  test("histórico, dia financeiro vigente e recibo sobrevivem ao replay e ao estorno real", async () => {
    setSystemTime(new Date("2026-02-04T12:00:00Z"));
    await seed("original", "2026-02-04", { expectedAccountId: "acc-1" });
    const intent = command(1, "2026-02-04", target("original", "2026-02-04"));
    const receipt = await bodyOf(await POST(postRequest(intent)), 200);
    const id = receipt.results[0].transactionId;
    const row = await localDb.recurringOccurrence.findUniqueOrThrow({ where: { recurringId_civilDay: { recurringId: "original", civilDay: "2026-02-04" } } });
    expect(row).toMatchObject({ civilDay: "2026-02-04", financialDay: "2026-02-04", transactionId: id, liveTransactionId: id });
    expect((await localDb.transaction.findUniqueOrThrow({ where: { id } })).date.toISOString()).toBe("2026-02-04T03:00:00.000Z");
    // A edição do consumidor é 2.3; aqui alteramos somente a fixture para provar que o motor não a reescreve.
    const editedInstant = new Date("2026-02-06T03:00:00Z");
    await localDb.$transaction([
      localDb.transaction.update({ where: { id }, data: { date: editedInstant } }),
      localDb.recurringOccurrence.update({ where: { id: row.id }, data: { financialDay: "2026-02-06" } }),
    ]);
    setSystemTime(new Date("2026-02-11T12:00:00Z"));
    expect(await bodyOf(await POST(postRequest(intent, true)), 200)).toEqual(receipt);
    expect(await localDb.recurringOccurrence.findUnique({ where: { id: row.id } })).toEqual({ ...row, financialDay: "2026-02-06" });
    expect((await localDb.transaction.findUniqueOrThrow({ where: { id } })).date).toEqual(editedInstant);
    expect(await balance()).toBe(900);
    await expectCursor("original", "2026-02-11");
    await bodyOf(await removeTransaction(new NextRequest(`http://fixture.invalid/api/transactions?id=${id}`, { method: "DELETE" })), 200);
    expect(await localDb.transaction.count()).toBe(0);
    expect((await localDb.account.findUniqueOrThrow({ where: { id: "acc-1" } })).balance).toBe(1000);
    expect(await localDb.recurringOccurrence.findUnique({ where: { id: row.id } })).toEqual({ ...row, financialDay: "2026-02-06", liveTransactionId: null });
    await bodyOf(await put("original", { nextDate: "2026-02-04" }), 409, "RECURRING_DATE_CONFLICT");
    await seed("unposted", "2026-02-04");
    for (const id of ["original", "unposted"]) {
      const deleted = new NextRequest("http://fixture.invalid/api/recurring", { method: "DELETE", body: JSON.stringify({ id }) });
      await bodyOf(await removeSeries(deleted), 200);
    }
    const deletedBeforePost = command(2, "2026-02-11", target("unposted", "2026-02-04"), target("original", "2026-02-04"));
    expect((await bodyOf(await POST(postRequest(deletedBeforePost)), 200)).results).toEqual([
      { recurringId: "original", expectedDay: "2026-02-04", status: "ALREADY_POSTED" },
      { recurringId: "unposted", expectedDay: "2026-02-04", status: "STALE", reason: "STALE_SELECTION" },
    ]);
    expect(await bodyOf(await read(intent.commandId), 200)).toEqual(receipt);
    await seed("equivalent", "2026-02-04");
    expect((await bodyOf(await POST(postRequest(command(3, "2026-02-11", target("equivalent", "2026-02-04")))), 200)).processed).toBe(1);
    expect(await localDb.transaction.count()).toBe(1);
  });

  test("uma chave nova sobre o alvo consumido não lança o atraso seguinte", async () => {
    setSystemTime(new Date("2026-11-11T12:00:00Z"));
    await seed("weekly", "2026-11-04");
    const previewResponse = await read();
    expect(previewResponse.headers.get("Cache-Control")).toBe("no-store");
    const preview = await bodyOf(previewResponse, 200);
    expect(preview).toEqual({ cutoffDay: "2026-11-11", selection: [target("weekly", "2026-11-04")], remaining: true });
    const intent = command(1, preview.cutoffDay, ...preview.selection);
    const receipt = await bodyOf(await POST(postRequest(intent)), 200);
    await bodyOf(await POST(postRequest(command(1, "2026-11-11", target("weekly", "2026-11-11")))), 409, "RECURRING_COMMAND_CONFLICT");
    const oldSelection = await bodyOf(await POST(postRequest({ ...intent, commandId: key(2) })), 200);
    expect(oldSelection).toMatchObject({ processed: 0, remaining: true, results: [{ recurringId: "weekly", expectedDay: "2026-11-04", status: "ALREADY_POSTED" }] });
    expect(await localDb.transaction.count()).toBe(1);
    await expectCursor("weekly", "2026-11-11");
    const current = await bodyOf(await read(), 200);
    expect(current).toMatchObject({ cutoffDay: "2026-11-11", selection: [target("weekly", "2026-11-11")] });
    expect((await bodyOf(await POST(postRequest(command(3, current.cutoffDay, ...current.selection))), 200)).processed).toBe(1);
    setSystemTime(new Date("2026-11-12T03:02:00Z"));
    expect(await bodyOf(await POST(postRequest(intent, true)), 200)).toEqual(receipt);
    expect(await bodyOf(await read(intent.commandId), 200)).toEqual(receipt);
    expect((await localDb.account.findUniqueOrThrow({ where: { id: "acc-1" } })).balance).toBe(800);
  });

  test("GET ausente, corpo inválido e comando normal vencido não reivindicam a chave; retry vigente pode lançar", async () => {
    setSystemTime(new Date("2027-01-11T12:00:00Z"));
    await seed("weekly", "2027-01-04");
    const intent = command(1, "2027-01-11", target("weekly", "2027-01-04"));
    const before = await snapshot();
    for (let check = 0; check < 2; check += 1) {
      const missing = await read(intent.commandId);
      expect(missing.headers.get("Cache-Control")).toBe("no-store");
      await bodyOf(missing, 404);
    }
    await bodyOf(await read("not-a-uuid"), 400);
    await bodyOf(await POST(postRequest(command(1, "2027-01-10", target("weekly", "2027-01-04")))), 409, "RECURRING_CUTOFF_MISMATCH");
    await bodyOf(await POST(postRequest(command(1, "2027-01-12", target("weekly", "2027-01-04")))), 409, "RECURRING_CUTOFF_MISMATCH");
    for (const invalid of [
      { ...intent, selection: [] },
      { ...intent, selection: [...intent.selection, ...intent.selection] },
      { ...intent, selection: [{ ...intent.selection[0], revision: -1 }] },
      { ...intent, selection: [{ ...intent.selection[0], amount: 99 }] },
      { ...intent, cutoffDay: "2027-02-29" },
      { ...intent, commandId: "00000000-0000-1000-8000-000000000001" },
    ]) await bodyOf(await POST(postRequest(invalid, true)), 400);
    await bodyOf(await POST(new NextRequest(processUrl, {
      method: "POST", headers: { "X-Recurring-Recovery": "automatic" }, body: JSON.stringify(intent),
    })), 400, "VALIDATION_ERROR");
    expect(await localDb.recurringProcessReceipt.count()).toBe(0);
    expect(await snapshot()).toEqual(before);
    const receipt = await bodyOf(await POST(postRequest(intent, true)), 200);
    expect(receipt).toMatchObject({ processed: 1, remaining: true, selection: intent.selection });
    await expectCursor("weekly", "2027-01-11");
    expect(await bodyOf(await read(intent.commandId), 200)).toEqual(receipt);
    expect((await localDb.account.findUniqueOrThrow({ where: { id: "acc-1" } })).balance).toBe(900);
  });

  nativeTest("contenção nativa mantida esgota retentativas e responde 503 sem fechar a intenção", async () => {
    const instant = "2027-01-11T12:00:00Z";
    setSystemTime(new Date(instant));
    await seed("weekly", "2027-01-04");
    const intent = command(1, "2027-01-11", target("weekly", "2027-01-04"));
    const before = await snapshot();
    using owner = new Database(dbPath, { strict: true });
    const journal = owner.query("PRAGMA journal_mode").get();
    owner.exec('BEGIN IMMEDIATE; UPDATE "Account" SET "balance" = 999 WHERE "id" = \'acc-1\'');
    let attempts = 0;
    let nativeRefusals = 0;
    try {
      const child = startRecurringWriter({ url: fixture.url, method: "POST", body: intent, instant, retry: true, observeAttempts: true }, line => {
        if (line === "RECURRING_WRITER_ATTEMPT") attempts += 1;
        if (attempts && line.includes(`<${dbPath}>`) && /F_SETLK.*F_WRLCK.*EAGAIN/.test(line)) nativeRefusals += 1;
      }, 20_000);
      expect(await child.result()).toMatchObject({ status: 503, code: "RECURRING_BUSY" });
      expect(attempts).toBe(3);
      expect(nativeRefusals).toBeGreaterThanOrEqual(attempts);
      console.log(`Guarda mantida em ${JSON.stringify(journal)}: ${attempts} tentativas, ${nativeRefusals} recusas nativas, HTTP 503`);
    } finally {
      owner.exec("ROLLBACK");
    }
    expect(await snapshot()).toEqual(before);
    await bodyOf(await read(intent.commandId), 404);
    expect(await localDb.recurringProcessReceipt.count()).toBe(0);
    expect((await bodyOf(await POST(postRequest(intent, true)), 200)).processed).toBe(1);
  }, 22_000);

  test.each([
    ["2027-01-27", "2027-01-04", ["2027-01-04", "2027-02-01", "2027-02-15", "2027-03-01"]],
    ["2027-01-27", "2026-12-28", ["2026-12-28", "2027-01-04", "2027-02-01", "2027-02-15", "2027-03-01"]],
    ["2027-01-25", "2027-01-04", ["2027-01-04", "2027-01-25", "2027-02-08"]],
  ] as const)("D7: retoma em %s, preserva o piso %s e avança pela agenda retida", async (resumeDay, floor, days) => {
    await seed("weekly", floor, { accountId: null });
    setSystemTime(new Date("2027-01-11T12:00:00Z"));
    await bodyOf(await put("weekly", { isActive: false }), 200);
    setSystemTime(new Date(`${resumeDay}T12:00:00Z`));
    await bodyOf(await put("weekly", { isActive: true, frequency: "BIWEEKLY" }), 200);
    let first: { intent: object; receipt: unknown } | undefined;
    for (const [index, day] of days.slice(0, -1).entries()) {
      const cutoff = day < resumeDay ? resumeDay : day;
      setSystemTime(new Date(`${cutoff}T12:00:00Z`));
      const preview = await bodyOf(await read(), 200);
      expect(preview.selection).toEqual([target("weekly", day, 2)]);
      expect(preview.remaining).toBe(days[index + 1] <= cutoff);
      const intent = command(index + 1, cutoff, ...preview.selection);
      const receipt = await bodyOf(await POST(postRequest(intent)), 200);
      first ??= { intent, receipt };
      expect(receipt.results).toEqual([{ recurringId: "weekly", expectedDay: day, status: "POSTED", transactionId: expect.any(String) }]);
      await localDb.$disconnect();
      expect((await expectCursor("weekly", days[index + 1])).legacyFloorDay).toBe(floor);
      const after = await snapshot();
      expect(await bodyOf(await POST(postRequest(first.intent, true)), 200)).toEqual(first.receipt);
      expect(await snapshot()).toEqual(after);
    }
    const actual = await localDb.recurringOccurrence.findMany({ orderBy: { civilDay: "asc" }, select: { civilDay: true } });
    expect(actual.map(row => row.civilDay)).toEqual(days.slice(0, -1));
  });

  test("duas pausas retêm atraso anterior e uma pausa no mesmo dia não exclui a ocorrência", async () => {
    await seed("weekly", "2027-01-04");
    for (const [day, isActive] of [["11", false], ["25", true], ["25", false], ["25", true], ["28", false], ["31", true]] as const) {
      setSystemTime(new Date(`2027-01-${day}T12:00:00Z`));
      await bodyOf(await put("weekly", { isActive }), 200);
      expect(await localDb.transaction.count()).toBe(0);
    }
    const first = await bodyOf(await read(), 200);
    expect(first).toMatchObject({ selection: [target("weekly", "2027-01-04", 6)], remaining: true });
    expect((await bodyOf(await POST(postRequest(command(1, first.cutoffDay, ...first.selection))), 200)).remaining).toBe(true);
    await expectCursor("weekly", "2027-01-25");
    const second = await bodyOf(await read(), 200);
    expect(second).toMatchObject({ selection: [target("weekly", "2027-01-25", 6)], remaining: false });
    await bodyOf(await POST(postRequest(command(2, second.cutoffDay, ...second.selection))), 200);
    expect(await bodyOf(await read(), 200)).toMatchObject({ selection: [], remaining: false });
    expect((await localDb.recurringOccurrence.findMany({ orderBy: { civilDay: "asc" } })).map(row => row.civilDay)).toEqual(["2027-01-04", "2027-01-25"]);
  });

  test("sem sucessor persistível, o alvo fica bloqueado e o irmão avança", async () => {
    setSystemTime(new Date("9999-12-31T12:00:00Z"));
    await seed("last", "9999-12-31");
    await seed("valid", "9999-12-24");
    const intent = command(1, "9999-12-31", target("last", "9999-12-31"), target("valid", "9999-12-24"));
    const before = await localDb.recurringTransaction.findUniqueOrThrow({ where: { id: "last" } });
    const receipt = await bodyOf(await POST(postRequest(intent)), 200);
    expect(receipt).toMatchObject({ processed: 1, remaining: true });
    expect(receipt.results).toEqual([
      { recurringId: "valid", expectedDay: "9999-12-24", status: "POSTED", transactionId: expect.any(String) },
      { recurringId: "last", expectedDay: "9999-12-31", status: "BLOCKED", reason: "INVALID_SCHEDULE" },
    ]);
    expect(await localDb.recurringTransaction.findUnique({ where: { id: "last" } })).toEqual(before);
    await expectCursor("valid", "9999-12-31");
    expect(await bodyOf(await read(intent.commandId), 200)).toEqual(receipt);
    expect(await bodyOf(await POST(postRequest(intent)), 200)).toEqual(receipt);
    expect(await localDb.recurringOccurrence.count()).toBe(1);
    expect((await localDb.account.findUniqueOrThrow({ where: { id: "acc-1" } })).balance).toBe(900);
  });

  test("vínculo perdido bloqueia sem avançar; edição obsoleta e null explícito têm efeitos distintos", async () => {
    setSystemTime(new Date("2027-01-18T12:00:00Z"));
    await localDb.account.create({ data: { id: "lost", name: "Vínculo sintético", balance: 150 } });
    await seed("weekly", "2027-01-04", { accountId: "lost", expectedAccountId: "lost" });
    const initial = await bodyOf(await read(), 200);
    expect(initial).toMatchObject({ selection: [target("weekly", "2027-01-04")], remaining: true });
    await localDb.account.delete({ where: { id: "lost" } });
    const intent = command(1, initial.cutoffDay, ...initial.selection);
    const blocked = await bodyOf(await POST(postRequest(intent)), 200);
    expect(blocked).toMatchObject({ processed: 0, remaining: true });
    expect(blocked.results).toEqual([{ recurringId: "weekly", expectedDay: "2027-01-04", status: "BLOCKED", reason: "INVALID_ACCOUNT" }]);
    expect(await localDb.transaction.count()).toBe(0);
    expect((await localDb.recurringTransaction.findUniqueOrThrow({ where: { id: "weekly" } })).nextDate.toISOString()).toBe("2027-01-04T00:00:00.000Z");
    expect(await bodyOf(await put("weekly", { description: "Editada" }), 200)).toMatchObject({ missingLinks: ["account"] });
    expect((await localDb.recurringTransaction.findUniqueOrThrow({ where: { id: "weekly" } })).revision).toBe(1);
    const stale = await bodyOf(await POST(postRequest({ ...intent, commandId: key(2) })), 200);
    expect(stale).toMatchObject({ processed: 0, remaining: true, results: [{ status: "STALE", reason: "STALE_SELECTION" }] });
    expect(await bodyOf(await put("weekly", { accountId: null }), 200)).toMatchObject({ missingLinks: [] });
    expect(await bodyOf(await POST(postRequest(intent)), 200)).toEqual(blocked);
    const current = await bodyOf(await read(), 200);
    expect(current.selection).toEqual([target("weekly", "2027-01-04", 2)]);
    expect((await bodyOf(await POST(postRequest(command(3, current.cutoffDay, ...current.selection))), 200)).processed).toBe(1);
    expect((await localDb.account.findUniqueOrThrow({ where: { id: "acc-1" } })).balance).toBe(1000);
    expect((await bodyOf(await POST(postRequest({ ...intent, commandId: key(4) })), 200)).results[0].status).toBe("ALREADY_POSTED");
  });

  test("remaining exclui consumidas e pausadas, sem confundir o único bloqueio com lista vazia", async () => {
    setSystemTime(new Date("2027-01-18T12:00:00Z"));
    await seed("blocked", "2027-01-04", { amount: -100 });
    await localDb.recurringPause.create({ data: { recurringId: "blocked", fromDay: "2027-01-11", untilDay: "2027-01-18" } });
    await localDb.recurringOccurrence.create({ data: { recurringId: "blocked", civilDay: "2027-01-18", financialDay: "2027-01-18",
      commandId: key(9), transactionId: "historical" } });
    const preview = await bodyOf(await read(), 200);
    expect(preview).toMatchObject({ selection: [target("blocked", "2027-01-04")], remaining: false });
    const receipt = await bodyOf(await POST(postRequest(command(1, preview.cutoffDay, ...preview.selection.map(({ recurringId, expectedDay, revision }: ReturnType<typeof target>) => target(recurringId, expectedDay, revision))))), 200);
    expect(receipt).toMatchObject({ processed: 0, remaining: false, results: [{ status: "BLOCKED", reason: "INVALID_AMOUNT" }] });
    expect(await localDb.transaction.count()).toBe(0);
  });

  nativeTest.each([[true], [false]] as const)("mesma prévia com contenção real: mesma chave=%s", async sameKey => {
    const instant = "2027-01-11T12:00:00Z";
    setSystemTime(new Date(instant));
    await seed("weekly", "2027-01-04");
    const intent = command(1, "2027-01-11", target("weekly", "2027-01-04"));
    const other = sameKey ? intent : { ...intent, commandId: key(2) };
    const { original, competing } = await race({ writer: "transaction", request: () => POST(postRequest(intent)),
      compete: { method: "POST", body: other, instant } });
    const receipt = await bodyOf(original, 200);
    expect(competing.status).toBe(200);
    if (sameKey) expect(competing.body).toEqual(receipt);
    else expect(competing.body).toMatchObject({ processed: 0, remaining: true, results: [{ status: "ALREADY_POSTED" }] });
    await expectCursor("weekly", "2027-01-11");
    expect(await balance()).toBe(900);
    expect(await localDb.transaction.count()).toBe(1);
    expect(await localDb.recurringOccurrence.count()).toBe(1);
    expect(await localDb.recurringProcessReceipt.count()).toBe(sameKey ? 1 : 2);
  });

  nativeTest("POST vence PUT da mesma data; PUT de texto posterior conserva 11", async () => {
    const instant = "2027-01-04T12:00:00Z";
    setSystemTime(new Date(instant));
    await seed("weekly", "2027-01-04");
    const intent = command(1, "2027-01-04", target("weekly", "2027-01-04"));
    const { original, competing } = await race({ writer: "transaction", request: () => POST(postRequest(intent)),
      compete: { method: "PUT", body: { id: "weekly", nextDate: "2027-01-04" }, instant } });
    expect((await bodyOf(original, 200)).processed).toBe(1);
    expect(competing).toMatchObject({ status: 409, code: "RECURRING_DATE_CONFLICT" });
    expect((await expectCursor("weekly", "2027-01-11")).revision).toBe(0);
    await bodyOf(await put("weekly", { description: "Texto posterior" }), 200);
    expect((await expectCursor("weekly", "2027-01-11")).revision).toBe(1);
    expect(await balance()).toBe(900);
    expect(await localDb.transaction.count()).toBe(1);
    expect(await localDb.recurringOccurrence.count()).toBe(1);
  });

  test("efeitos separados: receita 1230, despesa 420, referência ao cartão preserva fatura 90 e não cria compra", async () => {
    setSystemTime(new Date("2027-01-04T12:00:00Z"));
    await localDb.account.create({ data: { id: "out", name: "Outra conta", balance: 500 } });
    await localDb.account.create({ data: { id: "negative", name: "Conta abaixo da despesa", balance: 50 } });
    await localDb.card.create({ data: { id: "card", name: "Cartão", lastFourDigits: "0000", currentBalance: 90 } });
    await seed("income", "2027-01-04", { type: "INCOME", amount: 230 });
    await seed("expense", "2027-01-04", { accountId: "out", amount: 80, cardId: "card" });
    await seed("card-only", "2027-01-04", { accountId: null, amount: 20, cardId: "card" });
    await seed("overdrawn", "2027-01-04", { accountId: "negative", amount: 60 });
    const intent = command(1, "2027-01-04", ...["income", "expense", "card-only", "overdrawn"].map(id => target(id, "2027-01-04")));
    expect((await bodyOf(await POST(postRequest(intent)), 200)).processed).toBe(4);
    expect((await localDb.account.findMany({ orderBy: { id: "asc" } })).map(row => [row.id, row.balance]))
      .toEqual([["acc-1", 1230], ["negative", -10], ["out", 420]]);
    expect((await localDb.card.findUniqueOrThrow({ where: { id: "card" } })).currentBalance).toBe(90);
    expect(await localDb.purchase.count()).toBe(0);
    expect(await localDb.transaction.count({ where: { cardId: "card" } })).toBe(2);
  });

  test("impedimentos isolam agenda, tipo, valor e vínculos inválidos; controle válido é efetivado", async () => {
    setSystemTime(new Date("2027-01-04T12:00:00Z"));
    const day = "2027-01-04";
    await localDb.account.create({ data: { id: "inactive", name: "Inativa", isActive: false } });
    await localDb.category.create({ data: { id: "income", name: "Incompatível", type: "INCOME" } });
    await localDb.category.create({ data: { id: "disabled", name: "Inativa", type: "EXPENSE", isActive: false } });
    await localDb.card.create({ data: { id: "inactive-card", name: "Inativo", lastFourDigits: "0000", isActive: false } });
    await localDb.account.create({ data: { id: "huge", name: "Saldo sintético grande", balance: 1e308 } });
    const blocked = [
      ["inactive", { accountId: "inactive" }, "INVALID_ACCOUNT"],
      ["card", { cardId: "inactive-card" }, "INVALID_CARD"],
      ["category", { categoryId: "income" }, "INVALID_CATEGORY"],
      ["category-off", { categoryId: "disabled" }, "INVALID_CATEGORY"],
      ["overflow", { type: "INCOME", amount: 1e308, accountId: "huge" }, "INVALID_ACCOUNT"],
      ["amount", { amount: -1 }, "INVALID_AMOUNT"],
      ["type", { type: "TRANSFER" }, "INVALID_TYPE"],
      ["frequency", { frequency: "UNKNOWN" }, "INVALID_SCHEDULE"],
    ] as const;
    for (const [id, data] of blocked) await seed(id, day, { accountId: null, ...data });
    await seed("valid", day);
    const receipt = await bodyOf(await POST(postRequest(command(1, day, target("valid", day),
      ...blocked.map(([id]) => target(id, id === "frequency" ? null : day))))), 200);
    expect(receipt.processed).toBe(1);
    for (const [id, , reason] of blocked) {
      expect(receipt.results.find((result: { recurringId: string }) => result.recurringId === id)).toMatchObject({ status: "BLOCKED", reason });
      expect((await localDb.recurringTransaction.findUniqueOrThrow({ where: { id } })).nextDate.toISOString()).toBe(`${day}T00:00:00.000Z`);
    }
    expect(await balance()).toBe(900);
    expect(await localDb.transaction.count()).toBe(1);
    expect((await localDb.account.findUniqueOrThrow({ where: { id: "huge" } })).balance).toBe(1e308);
  });

  test("SQLite com saldos e valores legados não finitos preserva os impedimentos por alvo", async () => {
    const day = "2027-01-04";
    setSystemTime(new Date(`${day}T12:00:00Z`));
    await localDb.account.create({ data: { id: "nonfinite", name: "Saldo legado sintético" } });
    await seed("invalid-amount", day);
    await seed("invalid-account", day, { accountId: "nonfinite" });
    await seed("valid", day);
    await localDb.$executeRaw`UPDATE "RecurringTransaction" SET "amount" = 1e999 WHERE "id" = 'invalid-amount'`;
    await localDb.$executeRaw`UPDATE "Account" SET "balance" = -1e999 WHERE "id" = 'nonfinite'`;
    const intent = command(1, day, ...["valid", "invalid-amount", "invalid-account"].map(id => target(id, day)));
    const receipt = await bodyOf(await POST(postRequest(intent)), 200);
    expect(receipt.processed).toBe(1);
    expect(receipt.results).toMatchObject([
      { recurringId: "invalid-account", status: "BLOCKED", reason: "INVALID_ACCOUNT" },
      { recurringId: "invalid-amount", status: "BLOCKED", reason: "INVALID_AMOUNT" },
      { recurringId: "valid", status: "POSTED" },
    ]);
    expect(await localDb.recurringOccurrence.count()).toBe(1);
    expect(await balance()).toBe(900);
    const untouched = await localDb.$queryRaw<{ value: string; balance: string }[]>`
      SELECT CAST(r."amount" AS TEXT) AS "value", CAST(a."balance" AS TEXT) AS "balance"
      FROM "RecurringTransaction" r CROSS JOIN "Account" a WHERE r."id" = 'invalid-amount' AND a."id" = 'nonfinite'`;
    expect(untouched).toEqual([{ value: "Inf", balance: "-Inf" }]);
  });

  test("ordem por dia/ID valida cada saldo resultante; reorder da mesma intenção devolve o mesmo recibo", async () => {
    setSystemTime(new Date("2027-01-11T12:00:00Z"));
    await localDb.account.update({ where: { id: "acc-1" }, data: { balance: 1e308 } });
    for (const id of ["Z", "a"]) await seed(id, "2027-01-11", { type: "INCOME", amount: 6e307 });
    await seed("z-earlier", "2027-01-04", { accountId: null });
    await seed("A-invalid", "2027-01-01", { frequency: "UNKNOWN" });
    const intent = command(1, "2027-01-11", target("a", "2027-01-11"), target("Z", "2027-01-11"),
      target("A-invalid", null), target("z-earlier", "2027-01-04"));
    const receipt = await bodyOf(await POST(postRequest(intent)), 200);
    expect(receipt.processed).toBe(2);
    expect(receipt.results).toMatchObject([
      { recurringId: "z-earlier", status: "POSTED" }, { recurringId: "Z", status: "POSTED" },
      { recurringId: "a", status: "BLOCKED", reason: "INVALID_ACCOUNT" },
      { recurringId: "A-invalid", status: "BLOCKED", reason: "INVALID_SCHEDULE" },
    ]);
    expect(receipt.selection.map((item: ReturnType<typeof target>) => item.recurringId)).toEqual(["A-invalid", "Z", "a", "z-earlier"]);
    expect(await balance()).toBe(1.6e308);
    expect((await localDb.recurringTransaction.findUniqueOrThrow({ where: { id: "a" } })).nextDate.toISOString()).toBe("2027-01-11T00:00:00.000Z");
    await expectCursor("Z", "2027-01-18");
    expect(await bodyOf(await POST(postRequest({ ...intent, selection: [...intent.selection].reverse() })), 200)).toEqual(receipt);
  });

  test.each([
    [`BEFORE UPDATE ON "Account" WHEN NEW."id" = 'second'`, "segundo saldo", "ABORT"],
    [`BEFORE UPDATE ON "RecurringProcessReceipt"`, "recibo após o avanço de segmento", "ABORT"],
    [`BEFORE UPDATE ON "RecurringTransaction" WHEN NEW."id" = 'b' AND NEW."nextDate" <> OLD."nextDate"`, "segundo cursor", "IGNORE"],
  ] as const)("falha técnica em %s reverte %s e permite o mesmo retry", async (fault, _, action) => {
    await seed("a", "2027-01-04");
    await localDb.account.create({ data: { id: "second", name: "Segunda", balance: 1000 } });
    await seed("b", "2027-01-04", { accountId: "second" });
    setSystemTime(new Date("2027-01-11T12:00:00Z"));
    await bodyOf(await put("a", { isActive: false }), 200);
    setSystemTime(new Date("2027-01-27T12:00:00Z"));
    await bodyOf(await put("a", { isActive: true, frequency: "BIWEEKLY" }), 200);
    const intent = command(1, "2027-01-27", target("a", "2027-01-04", 2), target("b", "2027-01-04"));
    const before = await snapshot();
    const failure = action === "IGNORE" ? "RAISE(IGNORE)" : "RAISE(ABORT, 'synthetic fault')";
    await localDb.$executeRawUnsafe(`CREATE TRIGGER failure ${fault} BEGIN SELECT ${failure}; END`);
    try {
      await bodyOf(await POST(postRequest(intent)), 500, "INTERNAL_ERROR");
      await bodyOf(await read(intent.commandId), 404);
      expect(await snapshot()).toEqual(before);
      expect(await localDb.recurringProcessReceipt.count()).toBe(0);
    } finally {
      await localDb.$executeRaw`DROP TRIGGER failure`;
    }
    const recovered = await bodyOf(await POST(postRequest(intent, true)), 200);
    expect(recovered.processed).toBe(2);
    expect(await bodyOf(await POST(postRequest(intent)), 200)).toEqual(recovered);
    expect(await localDb.recurringOccurrence.count()).toBe(2);
    expect(await balance()).toBe(900);
    expect((await localDb.account.findUniqueOrThrow({ where: { id: "second" } })).balance).toBe(900);
    expect((await expectCursor("a", "2027-02-01")).legacyFloorDay).toBe("2027-01-04");
    await expectCursor("b", "2027-01-11");
  });

  nativeTest.each([
    ["edição", "2027-01-04", { description: "Alteração", nextDate: "2027-01-04" }],
    ["pausa", "2027-01-11", { isActive: false }],
    ["retomada", "2027-01-25", { isActive: true }],
    ["pausa mantida", "2027-01-25", { description: "Alteração sem retomar" }],
  ] as const)("PUT de %s vence POST da revisão anterior", async (kind, cutoff, data) => {
    const instant = `${cutoff}T12:00:00Z`;
    await seed("weekly", "2027-01-04");
    const wasPaused = kind === "retomada" || kind === "pausa mantida";
    const staysPaused = kind === "pausa" || kind === "pausa mantida";
    const remaining = kind === "retomada";
    if (wasPaused) {
      setSystemTime(new Date("2027-01-11T12:00:00Z"));
      await bodyOf(await put("weekly", { isActive: false }), 200);
    }
    setSystemTime(new Date(instant));
    const where = { id: "weekly" };
    const before = await localDb.recurringTransaction.findUniqueOrThrow({ where });
    const intent = command(1, cutoff, target("weekly", "2027-01-04"));
    const { original, competing } = await race({ writer: "recurringTransaction", request: () => put("weekly", data),
      compete: { method: "POST", body: intent, instant } });
    await bodyOf(original, 200);
    const row = await localDb.recurringTransaction.findUniqueOrThrow({ where });
    expect(row).toMatchObject({ revision: wasPaused ? 2 : 1, isActive: !staysPaused,
      nextDate: kind === "edição" ? new Date("2027-01-04T03:00:00Z") : before.nextDate,
    });
    expect(competing).toMatchObject({ status: 200, body: { ...intent, processed: 0, remaining } });
    expect(competing.body.results).toEqual([{ recurringId: "weekly", expectedDay: "2027-01-04", status: "STALE", reason: "STALE_SELECTION" }]);
    expect(await balance()).toBe(1000);
    expect(await localDb.transaction.count()).toBe(0);
    expect(await localDb.recurringOccurrence.count()).toBe(0);
    expect(await localDb.recurringProcessReceipt.count()).toBe(1);
    if (wasPaused) {
      const open = await localDb.recurringOpenPause.findUnique({ where: { recurringId: "weekly" } });
      const closed = await localDb.recurringPause.findMany({ where: { recurringId: "weekly" }, select: { fromDay: true, untilDay: true } });
      expect(open?.fromDay ?? null).toBe(staysPaused ? "2027-01-11" : null);
      expect(closed).toEqual(staysPaused ? [] : [{ fromDay: "2027-01-11", untilDay: "2027-01-25" }]);
      console.log(`PUT primeiro: ${kind}; corte=${cutoff}; revisão selecionada=${intent.selection[0].revision}; remaining=${competing.body.remaining}`);
    }
    const stateAfterRace = await snapshot();
    expect(await bodyOf(await read(intent.commandId), 200)).toEqual(competing.body);
    expect(await bodyOf(await POST(postRequest(intent, true)), 200)).toEqual(competing.body);
    expect(await snapshot()).toEqual(stateAfterRace);
    if (staysPaused) {
      expect((await bodyOf(await read(), 200)).selection).toEqual([]);
      setSystemTime(new Date("2027-01-25T12:00:00Z"));
      await bodyOf(await put("weekly", { isActive: true }), 200);
    }
    const currentRevision = row.revision + Number(staysPaused);
    expect((await bodyOf(await read(), 200)).selection).toEqual([target("weekly", "2027-01-04", currentRevision)]);
    if (wasPaused) {
      if (!staysPaused) await bodyOf(await put("weekly", { isActive: false }), 200);
      // A agenda agora tem a atividade oposta à do commit original.
      expect((await bodyOf(await read(), 200)).remaining).toBe(!remaining);
      const changedSchedule = await snapshot();
      expect(await bodyOf(await read(intent.commandId), 200)).toEqual(competing.body);
      expect(await bodyOf(await POST(postRequest(intent)), 200)).toEqual(competing.body);
      expect(await snapshot()).toEqual(changedSchedule);
    }
  });

  nativeTest("original escreveu antes da virada: GET 404 e retry de outro escritor convergem ao recibo", async () => {
    setSystemTime(new Date("2027-01-12T02:59:59.999Z"));
    await seed("weekly", "2027-01-04");
    const intent = command(1, "2027-01-11", target("weekly", "2027-01-04"));
    const observer = new PrismaClient({ datasources: { db: { url: fixture.url } } });
    try {
      const { original, competing } = await race({ writer: "transaction", request: () => POST(postRequest(intent)),
        compete: { method: "POST", body: intent, instant: "2027-01-12T03:00:00Z", retry: true },
        beforeCompetitor: async () => {
          mock.module("@/lib/db", () => ({ db: observer }));
          await bodyOf(await read(intent.commandId), 404);
          expect(await observer.transaction.count()).toBe(0);
          expect(await bodyOf(await read(), 200)).toMatchObject({ selection: intent.selection, remaining: true });
        } });
      const receipt = await bodyOf(original, 200);
      expect(competing.status).toBe(200);
      expect(competing.body).toEqual(receipt);
      await expectCursor("weekly", "2027-01-11");
      expect(await balance()).toBe(900);
      expect(await localDb.recurringOccurrence.count()).toBe(1);
      expect(await localDb.recurringProcessReceipt.count()).toBe(1);
    } finally {
      await observer.$disconnect();
    }
  });

  nativeTest("retry sela primeiro enquanto o original ainda não chamou a transação, mesmo se o relógio voltar", async () => {
    setSystemTime(new Date("2027-01-12T02:59:59.999Z"));
    await seed("weekly", "2027-01-04");
    const before = await snapshot();
    const intent = command(1, "2027-01-11", target("weekly", "2027-01-04"));
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    mock.module("@/lib/db", () => ({ db: beforeRecurringTransaction(localDb, async () => {
      entered.resolve();
      await release.promise;
    }) }));
    const original = POST(postRequest(intent));
    try {
      await Promise.race([entered.promise, original.then(() => { throw new Error("original não esperou antes de $transaction"); })]);
      let acquisition = "";
      const retry = startRecurringWriter({ url: fixture.url, method: "POST", body: intent, instant: "2027-01-12T03:00:00Z", retry: true }, line => {
        if (!acquisition && line.includes(`<${dbPath}>`) && /F_SETLK.*F_WRLCK.*= 0$/.test(line)) acquisition = line;
      });
      const closed = await retry.result();
      expect(acquisition).not.toBe("");
      expect(closed).toMatchObject({ status: 409, code: "RECURRING_INTENT_CLOSED", body: intent });
      expect(closed.body).not.toHaveProperty("success");
      expect(closed.body).not.toHaveProperty("processed");
      const recovered = await bodyOf(await read(intent.commandId), 409, "RECURRING_INTENT_CLOSED");
      expect(recovered).toEqual(closed.body);
      console.log(`Original antes de $transaction; retry após a virada: ${acquisition}; HTTP 409 comitado; liberar original`);
      release.resolve();
      expect(await bodyOf(await original, 409, "RECURRING_INTENT_CLOSED")).toEqual(closed.body);
      expect(await snapshot()).toEqual(before);
      expect(await localDb.recurringProcessReceipt.count()).toBe(1);
    } finally {
      release.resolve();
      await original;
      mock.module("@/lib/db", () => ({ db: fixture.db }));
    }
  });

  nativeTest.each([["2027-01-12T03:00:00.000Z"], ["2027-01-12T02:59:59.999Z"]] as const)("virada sem competidor: adquire guarda depois de fixar %s", async releaseAt => {
    await seed("weekly", "2027-01-04");
    const intent = command(1, "2027-01-11", target("weekly", "2027-01-04"));
    const before = await snapshot();
    const order: string[] = [];
    let released = false;
    const child = startRecurringWriter({ url: fixture.url, method: "POST", body: intent,
      instant: "2027-01-12T02:59:59.999Z", crossMidnight: releaseAt }, line => {
      if (line.startsWith("RECURRING_REQUEST POST")) order.push(line);
      if (line === "RECURRING_BEFORE_TRANSACTION") {
        order.push(line);
        released = true;
        child.release();
      }
      if (line.startsWith("RECURRING_CLOCK") || line.startsWith("RECURRING_DECISION_CLOCK")) order.push(line);
      if (line.includes(`<${dbPath}>`) && /F_SETLK.*F_WRLCK.*= 0$/.test(line) && !order.some(event => event.includes("F_WRLCK"))) order.push(line);
    });
    const reply = await child.result();
    expect(released).toBe(true);
    expect(order).toEqual([
      "RECURRING_REQUEST POST 2027-01-12T02:59:59.999Z", "RECURRING_BEFORE_TRANSACTION", `RECURRING_CLOCK ${releaseAt}`,
      expect.stringMatching(/F_SETLK.*F_WRLCK.*= 0$/), `RECURRING_DECISION_CLOCK ${releaseAt}`,
    ]);
    console.log(`Ordem da guarda sem competidor: ${order.join(" → ")} → HTTP ${reply.status}`);
    if (releaseAt.endsWith(".999Z")) {
      expect(reply).toMatchObject({ status: 200, body: { processed: 1 } });
      expect(await balance()).toBe(900);
    } else {
      expect(reply).toMatchObject({ status: 409, code: "RECURRING_CUTOFF_MISMATCH" });
      expect(await snapshot()).toEqual(before);
      expect(await localDb.recurringProcessReceipt.count()).toBe(0);
      await bodyOf(await read(intent.commandId), 404);
      setSystemTime(new Date(releaseAt));
      expect(await bodyOf(await POST(postRequest(intent, true)), 409, "RECURRING_INTENT_CLOSED")).toMatchObject(intent);
      expect(await snapshot()).toEqual(before);
    }
  });

  nativeTest("MVP: o segundo POST tenta escrita nativa enquanto o primeiro lançamento aguarda commit", async () => {
    const instant = "2026-11-04T12:00:00Z";
    setSystemTime(new Date(instant));
    await localDb.recurringTransaction.create({ data: {
      id: "weekly", description: "Despesa sintética", type: "EXPENSE", amount: 100,
      accountId: "acc-1", frequency: "WEEKLY", nextDate: new Date("2026-11-04T00:00:00Z"),
    } });
    const command = { commandId: "00000000-0000-4000-8000-000000000001", cutoffDay: "2026-11-04",
      selection: [{ recurringId: "weekly", revision: 0, expectedDay: "2026-11-04" }] };
    const written = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const bound = afterRecurringWrite(localDb, "transaction", async () => {
      written.resolve();
      await release.promise;
    });
    mock.module("@/lib/db", () => ({ db: bound }));
    const original = POST(postRequest(command));
    try {
      await Promise.race([written.promise, original.then(() => { throw new Error("POST saiu antes da barreira de escrita"); })]);
      let attempted = false;
      let busy = "";
      const competing = startRecurringWriter({ url: `file:${dbPath}`, method: "POST", body: command, instant }, line => {
        if (line.startsWith("RECURRING_REQUEST POST")) attempted = true;
        if (attempted && !busy && line.includes(`<${dbPath}>`) && /F_SETLK.*F_WRLCK.*EAGAIN/.test(line)) {
          busy = line;
          console.log(`A: lançamento não comitado; B: ${busy}; liberar A`);
          release.resolve();
        }
      });
      const result = await competing.result();
      expect(busy).not.toBe("");
      expect(result.status).toBe(200);
    } finally {
      release.resolve();
      expect((await original).status).toBe(200);
      mock.module("@/lib/db", () => ({ db: localDb }));
    }
    const observer = new PrismaClient({ datasources: { db: { url: `file:${dbPath}` } } });
    try {
      expect(await observer.transaction.count()).toBe(1);
      expect((await observer.account.findUniqueOrThrow({ where: { id: "acc-1" } })).balance).toBe(900);
    } finally {
      await observer.$disconnect();
    }
  }, 5000);

  test("processa recorrências vencidas INCOME e EXPENSE e avança nextDate", async () => {
    const dueDate = new Date("2026-11-10T12:00:00Z");
    await localDb.recurringTransaction.createMany({
      data: [
        {
          id: "rec-in",
          description: "Salário",
          amount: 2000,
          type: "INCOME",
          frequency: "MONTHLY",
          nextDate: dueDate,
          accountId: "acc-1",
          isActive: true,
        },
        {
          id: "rec-out",
          description: "Internet",
          amount: 150,
          type: "EXPENSE",
          frequency: "WEEKLY",
          nextDate: dueDate,
          accountId: "acc-1",
          isActive: true,
        },
      ],
    });

    const res = await POST(postRequest(command(1, "2026-11-15", target("rec-in", "2026-11-10"), target("rec-out", "2026-11-10"))));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.processed).toBe(2);

    const acc = await localDb.account.findUniqueOrThrow({ where: { id: "acc-1" } });
    expect(acc.balance).toBe(2850); // 1000 + 2000 - 150

    const recIn = await localDb.recurringTransaction.findUniqueOrThrow({ where: { id: "rec-in" } });
    const recOut = await localDb.recurringTransaction.findUniqueOrThrow({ where: { id: "rec-out" } });
    expect(recIn.nextDate.toISOString()).toBe("2026-12-10T03:00:00.000Z");
    expect(recOut.nextDate.toISOString()).toBe("2026-11-17T03:00:00.000Z");
  });

  test("faz rollback completo quando atualização de conta falha durante processamento", async () => {
    const dueDate = new Date("2026-11-10T12:00:00Z");
    await localDb.recurringTransaction.create({
      data: {
        id: "rec-fail",
        description: "Assinatura",
        amount: 100,
        type: "EXPENSE",
        frequency: "MONTHLY",
        nextDate: dueDate,
        accountId: "acc-1",
        isActive: true,
      },
    });

    await localDb.$executeRawUnsafe(
      `CREATE TRIGGER fail_rec_acc_update BEFORE UPDATE ON "Account" WHEN NEW.id = 'acc-1' BEGIN SELECT RAISE(ABORT, 'simulated failure'); END;`
    );
    try {
      const res = await POST(postRequest(command(1, "2026-11-15", target("rec-fail", "2026-11-10"))));
      expect(res.status).toBe(500);

      expect(await localDb.transaction.count()).toBe(0);
      const rec = await localDb.recurringTransaction.findUniqueOrThrow({ where: { id: "rec-fail" } });
      expect(rec.nextDate.getTime()).toBe(dueDate.getTime());
      const acc = await localDb.account.findUniqueOrThrow({ where: { id: "acc-1" } });
      expect(acc.balance).toBe(1000);
    } finally {
      await localDb.$executeRawUnsafe(`DROP TRIGGER IF EXISTS fail_rec_acc_update;`);
    }
  });

  nativeTest("uma competência mensal disputada lança e debita 400 uma vez", async () => {
    const dueDate = new Date("2026-11-10T12:00:00Z");
    await localDb.recurringTransaction.create({
      data: {
        id: "rec-conc",
        description: "Aluguel",
        amount: 400,
        type: "EXPENSE",
        frequency: "MONTHLY",
        nextDate: dueDate,
        accountId: "acc-1",
        isActive: true,
      },
    });

    const first = command(1, "2026-11-15", target("rec-conc", "2026-11-10"));
    const second = { ...first, commandId: key(2) };
    const { original, competing } = await race({ writer: "transaction", request: () => POST(postRequest(first)),
      compete: { method: "POST", body: second, instant: "2026-11-15T12:00:00Z" } });
    expect((await bodyOf(original, 200)).processed).toBe(1);
    expect(competing).toMatchObject({ status: 200, body: { processed: 0 } });

    expect(await localDb.transaction.count()).toBe(1);
    const acc = await localDb.account.findUniqueOrThrow({ where: { id: "acc-1" } });
    expect(acc.balance).toBe(600);
  });
});
