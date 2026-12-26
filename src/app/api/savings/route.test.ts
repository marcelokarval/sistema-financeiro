import { afterAll, beforeAll, describe, expect, mock, setSystemTime, spyOn, test } from "bun:test";
import { Database } from "bun:sqlite";
import { existsSync, lstatSync, realpathSync, statfsSync } from "node:fs";
import { PrismaClient, type Prisma, type SavingsGoal } from "@prisma/client";
import { addMonths } from "date-fns";
import { NextRequest } from "next/server";
import { toMonthKey } from "@/lib/server-i18n";
import esApi from "@/messages/es/api.json";
import enApi from "@/messages/en/api.json";

const fixturePath = "/scratch/savings-route.sqlite";
const fixtureUrl = `file:${fixturePath}`;
const upgradeSql = "prisma/upgrade-savings-achievement.sql";
const orderRequest = process.env.SAVINGS_ORDER_REQUEST;
const milestoneRed = process.env.SAVINGS_MILESTONE_RED === "1";
const account = { id: "conta-fixture", name: "Conta sintética", color: "#6366f1", icon: "wallet" };
const goalFields = {
  name: "Reserva de viagem", type: "PIGGY_BANK", description: "Descrição anterior",
  targetAmount: 50, currentAmount: 10, monthlyContribution: 5, yieldRate: 1,
  targetDate: "2027-03-05", accountId: account.id, color: "#22c55e",
};
const orders: Array<{
  A: "PUT" | "POST"; current: number; target: number; amount: number;
  edit: number; add: number; final: [number, number, boolean];
}> = [
  { A: "PUT", current: 100, target: 200, amount: 1, edit: 200, add: 200, final: [101, 200, false] },
  { A: "POST", current: 100, target: 200, amount: 1, edit: 200, add: 400, final: [100, 200, false] },
  { A: "PUT", current: 80, target: 200, amount: 10, edit: 200, add: 200, final: [90, 200, false] },
  { A: "POST", current: 80, target: 200, amount: 10, edit: 200, add: 200, final: [90, 200, false] },
  { A: "PUT", current: 80, target: 90, amount: 15, edit: 200, add: 200, final: [95, 90, true] },
  { A: "POST", current: 80, target: 90, amount: 15, edit: 400, add: 200, final: [95, 100, false] },
];

let db: typeof import("@/lib/db").db;
let handlers: typeof import("./route");
let deposit: typeof import("./deposit/route").POST;

function request(method: "POST" | "PUT" | "DELETE", body: object, depositPath = "") {
  return new NextRequest(`http://fixture.test/api/savings${depositPath}`, {
    method, body: JSON.stringify(body), headers: { "content-type": "application/json" },
  });
}

function readGoal(id: string) {
  return db.savingsGoal.findUniqueOrThrow({ where: { id } });
}

async function getSavingsGoal(id: string) {
  const response = await handlers.GET(new NextRequest("http://fixture.test/api/savings"));
  expect(response.status).toBe(200);
  return (await response.json() as { id: string }[]).find((goal) => goal.id === id);
}

function stableFields<T extends { updatedAt: unknown }>({ updatedAt: _updatedAt, ...goal }: T) {
  return goal;
}

async function createGoal(payload: object = goalFields) {
  const response = await handlers.POST(request("POST", payload));
  expect(response.status).toBe(201);
  return await response.json() as { id: string; description: string };
}

const lockedMilestone = { id: "meta-conquistada", unlocked: false, currentValue: 0, targetValue: 1, progress: 0, unlockedAt: null };

async function readMilestone() {
  const { GET } = await import("../achievements/route");
  const response = await GET(new NextRequest("http://fixture.test/api/achievements"));
  expect(response.status).toBe(200);
  const { achievements } = await response.json() as {
    achievements: Array<Omit<typeof lockedMilestone, "unlockedAt"> & { unlockedAt: string | null }>;
  };
  return achievements.find(({ id }) => id === "meta-conquistada");
}

function expectUnlockedMilestone(actual: Awaited<ReturnType<typeof readMilestone>>, unlockedAt: string | null) {
  expect(actual).toMatchObject({ ...lockedMilestone, unlocked: true, currentValue: 1, progress: 100, unlockedAt });
}

function readMilestoneRows(client: Prisma.TransactionClient = db) {
  return client.$queryRaw<Array<{ id: string; unlockedAt: Date | null }>>`SELECT id, unlockedAt FROM AchievementMilestone`;
}

async function resetMilestoneFixture() {
  await db.savingsGoal.deleteMany();
  if (!milestoneRed) await db.$executeRaw`DELETE FROM AchievementMilestone`;
}

async function expectNativeMilestone(start: number, end: number) {
  const actual = await readMilestone();
  expect(actual).toMatchObject({ id: "meta-conquistada", unlocked: true, currentValue: 1, targetValue: 1, progress: 100 });
  const iso = actual?.unlockedAt;
  expect(typeof iso).toBe("string");
  const date = new Date(iso!);
  expect(date.getTime()).toBeGreaterThanOrEqual(start);
  expect(date.getTime()).toBeLessThanOrEqual(end);
  expect(await readMilestoneRows()).toEqual([{ id: "meta-conquistada", unlockedAt: date }]);
  return date.toISOString();
}

async function expectMilestoneAtDifferentReadTimes(date: string | null) {
  try {
    for (const readTime of ["2028-01-02T12:00:00Z", "2028-02-03T12:00:00Z"]) {
      setSystemTime(new Date(readTime));
      expectUnlockedMilestone(await readMilestone(), date);
    }
  } finally {
    setSystemTime();
  }
}

function financialRows() {
  return Promise.all([
    db.account.findMany({ orderBy: { id: "asc" } }),
    db.transaction.findMany({ orderBy: { id: "asc" } }),
  ]);
}

function applyUpgrade(path: string) {
  const result = Bun.spawnSync(["sqlite3", "-batch", "-bail", path, `.read ${upgradeSql}`]);
  expect({ exit: result.exitCode, stderr: result.stderr.toString() }).toEqual({ exit: 0, stderr: "" });
}

function readLegacyRows(sqlite: Database) {
  const data = ["Account", "SavingsGoal", "Transaction"].map((table) => sqlite.query(`SELECT * FROM "${table}" ORDER BY id`).all());
  const schema = sqlite.query(`SELECT * FROM sqlite_schema WHERE tbl_name <> 'AchievementMilestone' ORDER BY name`).all();
  return { data, schema };
}

function prepareLegacyFixture(label: string, recognized: boolean) {
  const path = `/scratch/savings-legacy-${label}.sqlite`;
  const schema = new Database(fixturePath, { readonly: true });
  const legacy = new Database(path, { create: true });
  try {
    expect(legacy.query("SELECT name FROM sqlite_schema").all()).toEqual([]);
    for (const { sql } of schema.query<{ sql: string }, []>(
      "SELECT sql FROM sqlite_schema WHERE sql IS NOT NULL AND tbl_name <> 'AchievementMilestone' ORDER BY rowid",
    ).all()) legacy.exec(sql);
    legacy.exec(`
      PRAGMA foreign_keys = ON;
      INSERT INTO Account (id, name, balance, updatedAt) VALUES ('legacy-account', 'Conta legada', 720.5, 1000);
      INSERT INTO "Transaction" (id, description, amount, type, date, accountId, updatedAt)
        VALUES ('legacy-transaction', 'Lançamento legado', 31, 'INCOME', 1000, 'legacy-account', 1000);
      INSERT INTO SavingsGoal (id, name, currentAmount, targetAmount, accountId, updatedAt)
        VALUES ('legacy-reached-false', 'Saldo suficiente sem flag', 100, 100, 'legacy-account', 1000),
               ('legacy-open', 'Meta legada aberta', 80, 100, 'legacy-account', 1000);
    `);
    if (recognized) legacy.exec("UPDATE SavingsGoal SET isCompleted = true WHERE id = 'legacy-open'");
    expect(legacy.query("SELECT name FROM sqlite_schema WHERE name = 'AchievementMilestone'").get()).toBeNull();
    return { path, previous: readLegacyRows(legacy) };
  } finally {
    legacy.close();
    schema.close();
  }
}

async function withLegacyClient(path: string, check: (legacy: PrismaClient) => Promise<void>) {
  const legacy = new PrismaClient({ datasources: { db: { url: `file:${path}` } } });
  mock.module("@/lib/db", () => ({ db: legacy }));
  try {
    await check(legacy);
  } finally {
    mock.module("@/lib/db", () => ({ db }));
    await legacy.$disconnect();
  }
}

function startCompetingRequest(method: "PUT" | "POST", body: object, eventTime?: string) {
  return Bun.spawn(["strace", "-f", "-yy", "-e", "trace=fcntl", process.execPath, "--no-env-file", "test",
    "./src/app/api/savings/route.test.ts", "-t", "^.*ORDER conexão B$"], {
    env: { ...process.env, SAVINGS_ORDER_REQUEST: JSON.stringify({ method, body, eventTime }) },
    stdout: "pipe", stderr: "pipe", timeout: 3500, killSignal: "SIGKILL",
  });
}

async function observeCompetingRequest(worker: ReturnType<typeof startCompetingRequest>, method: "PUT" | "POST", release: () => void) {
  const response = new Response(worker.stdout as ReadableStream<Uint8Array>).text();
  const trace = (worker.stderr as ReadableStream<Uint8Array>).getReader();
  const decoder = new TextDecoder();
  let pending = "";
  let requestStarted = false;
  let lockLine: string | undefined;
  const drain = (async () => {
    for (let chunk = await trace.read(); !chunk.done; chunk = await trace.read()) {
      const lines = (pending + decoder.decode(chunk.value, { stream: true })).split("\n");
      pending = lines.pop() ?? "";
      for (const line of lines) {
        if (line === `ORDER_REQUEST ${method}`) requestStarted = true;
        if (requestStarted && !lockLine && line.includes(`<${fixturePath}>`) && /F_SETLK.*F_WRLCK.*EAGAIN/.test(line)) {
          lockLine = line;
          console.log(`ORDER A UPDATE retido; B espera: ${line}; liberar A`);
          release();
        }
      }
    }
  })();
  const status = await worker.exited;
  await drain;
  const output = await response;
  expect(lockLine).toBeDefined();
  expect(status).toBe(0);
  const result = output.split("\n").find((line) => line.startsWith("ORDER_RESPONSE "));
  return JSON.parse(result?.slice("ORDER_RESPONSE ".length) ?? "null");
}

// Opt-in: em bwrap com /scratch em tmpfs privado, gere o SQLite vazio a partir de
// prisma/schema.prisma (migrate diff --from-empty --to-schema-datamodel ... --script | sqlite3 -bail).
// DATABASE_URL=file:/scratch/savings-route.sqlite bun --no-env-file test ./src/app/api/savings/route.test.ts
describe.skipIf(process.env.DATABASE_URL !== fixtureUrl)("Caixinhas com SQLite isolado", () => {
  beforeAll(async () => {
    expect(existsSync(".env")).toBe(false);
    expect(existsSync("prisma/.env")).toBe(false);
    expect(realpathSync(fixturePath)).toBe(fixturePath);
    expect(statfsSync("/scratch").type).toBe(0x01021994); // TMPFS_MAGIC
    const fixture = lstatSync(fixturePath);
    expect(fixture.isFile()).toBe(true);
    expect(fixture.nlink).toBe(1);
    ({ db } = await import("@/lib/db"));
    const databases = await db.$queryRaw<{ seq: bigint; name: string; file: string }[]>`PRAGMA database_list`;
    expect(databases).toEqual([{ seq: BigInt(0), name: "main", file: fixturePath }]);
    const foreignKeys = await db.$queryRaw<{ foreign_keys: bigint }[]>`PRAGMA foreign_keys`;
    expect(foreignKeys).toEqual([{ foreign_keys: BigInt(1) }]);
    if (!orderRequest) {
      expect(await Promise.all([db.account.count(), db.savingsGoal.count(), db.transaction.count()])).toEqual([0, 0, 0]);
      await db.account.create({ data: { ...account, balance: 720.50 } });
    }
    handlers = await import("./route");
    ({ POST: deposit } = await import("./deposit/route"));
  });

  afterAll(async () => { await db?.$disconnect(); });

  test("Central projeta a única Caixinha recém-reaberta somente com contribuição positiva", async () => {
    expect(await db.savingsGoal.count()).toBe(0);
    const { id } = await createGoal({ ...goalFields, currentAmount: 0, targetAmount: 100, monthlyContribution: 25 });
    const added = await deposit(request("POST", { savingsGoalId: id, amount: 100 }, "/deposit"));
    expect(added.status).toBe(200);
    const update = (patch: object) => handlers.PUT(request("PUT", { id, ...patch }));
    const getDashboard = async () => {
      const response = await (await import("../goals-dashboard/route")).GET();
      expect(response.status).toBe(200);
      return response.json();
    };
    const closed = { totalGoals: 1, completedGoals: 1, inProgressGoals: 0, totalTargetAmount: 100,
      totalCurrentAmount: 100, overallProgress: 100, estimatedCompletionKey: null };
    expect((await getDashboard()).summary).toMatchObject(closed);
    expect((await update({ targetAmount: 200 })).status).toBe(200);
    const open = await getDashboard();
    expect(open.savingsGoals).toEqual([expect.objectContaining({ id, currentAmount: 100, targetAmount: 200,
      monthlyContribution: 25, progress: 50, isCompleted: false })]);
    expect(open.budgetGoals).toEqual([]);
    expect(open.investments).toEqual([]);
    const openSummary = { totalGoals: 1, completedGoals: 0, inProgressGoals: 1, totalTargetAmount: 200,
      totalCurrentAmount: 100, overallProgress: 50 };
    expect(open.summary).toMatchObject({ ...openSummary, estimatedCompletionKey: toMonthKey(addMonths(new Date(), 4)) });
    expect((await update({ monthlyContribution: 0 })).status).toBe(200);
    expect((await getDashboard()).summary).toMatchObject({ ...openSummary, estimatedCompletionKey: null });
    expect((await update({ targetAmount: 100, monthlyContribution: 25 })).status).toBe(200);
    expect((await getDashboard()).summary).toMatchObject(closed);
  });

  test.skipIf(!orderRequest)("ORDER conexão B", async () => {
    const { method, body, eventTime } = JSON.parse(orderRequest!) as { method: "PUT" | "POST"; body: object; eventTime?: string };
    console.error(`ORDER_REQUEST ${method}`);
    if (eventTime) setSystemTime(new Date(eventTime));
    try {
      const response = method === "PUT"
        ? await handlers.PUT(request(method, body))
        : await deposit(request(method, body, "/deposit"));
      console.log(`ORDER_RESPONSE ${JSON.stringify({ status: response.status, body: await response.json() })}`);
    } finally {
      if (eventTime) setSystemTime();
    }
  });

  test.each(orders)("ORDER serial $A primeiro: $current/100, alvo $target, aporte $amount", async ({ A, current, target, amount, edit, add, final }) => {
    const { id } = await createGoal({ ...goalFields, currentAmount: current, targetAmount: 100 });
    const put = () => handlers.PUT(request("PUT", { id, targetAmount: target, ...(target === 90 && { isCompleted: false }) }));
    const contribute = () => deposit(request("POST", { savingsGoalId: id, amount }, "/deposit"));
    const [first, second] = A === "PUT" ? [await put(), await contribute()] : [await contribute(), await put()];
    expect([first.status, second.status]).toEqual(A === "PUT" ? [edit, add] : [add, edit]);
    const [currentAmount, targetAmount, isCompleted] = final;
    expect(await getSavingsGoal(id)).toMatchObject({ id, currentAmount, targetAmount, isCompleted });
    expect(await readGoal(id)).toMatchObject({ currentAmount, targetAmount, isCompleted: false });
  });

  test.each(orders)("ORDER sobreposto $A primeiro: $current/100, alvo $target, aporte $amount", async (scenario) => {
    const { A, current, target, amount, edit, add, final } = scenario;
    const { id } = await createGoal({ ...goalFields, currentAmount: current, targetAmount: 100 });
    const accountBefore = await db.account.findUniqueOrThrow({ where: { id: account.id } });
    const before = await readGoal(id);
    const bodies = { POST: { savingsGoalId: id, amount }, PUT: { id, targetAmount: target, ...(target === 90 && { isCompleted: false }) } };
    const B = A === "PUT" ? "POST" : "PUT";
    const held = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    let afterA: SavingsGoal | undefined;
    const original = db.$transaction.bind(db);
    const interceptTransaction = (callback: (tx: Prisma.TransactionClient) => Promise<unknown>) => original(async (tx) => {
      const pause = async (observed: string) => {
        afterA = await tx.savingsGoal.findUniqueOrThrow({ where: { id } });
        console.log(`ORDER ${A} A retida: ${observed}; ${afterA.currentAmount}/${afterA.targetAmount}`);
        held.resolve();
        await release.promise;
      };
      let refused = false;
      const goal = new Proxy(tx.savingsGoal, {
        get(delegate, property, receiver) {
          if (property === "update") return async (args: Prisma.SavingsGoalUpdateArgs) => {
            const result = await delegate.update(args);
            await pause("UPDATE 1 linha");
            return result;
          };
          if (property === "updateMany") return async (args: Prisma.SavingsGoalUpdateManyArgs) => {
            const result = await delegate.updateMany(args);
            refused = result.count === 0;
            expect(result.count).toBe(add === 400 ? 0 : 1);
            if (!refused) await pause("UPDATE de aporte 1 linha");
            return result;
          };
          if (property === "findUnique") return async (args: Prisma.SavingsGoalFindUniqueArgs) => {
            const result = await delegate.findUnique(args);
            if (refused) {
              expect(result?.id).toBe(id);
              await pause("UPDATE de aporte 0 linhas + ID confirmado");
              expect(afterA).toEqual(before);
            }
            return result;
          };
          return Reflect.get(delegate, property, receiver);
        },
      });
      return callback(new Proxy(tx, {
        get(client, property, receiver) {
          return property === "savingsGoal" ? goal : Reflect.get(client, property, receiver);
        },
      }));
    });
    mock.module("@/lib/db", () => ({ db: { $transaction: interceptTransaction } }));
    const a = A === "PUT" ? handlers.PUT(request(A, bodies[A])) : deposit(request(A, bodies[A], "/deposit"));
    let b: ReturnType<typeof startCompetingRequest> | undefined;
    try {
      await Promise.race([held.promise, a.then(async (response) => {
        throw new Error(`A terminou antes de reter UPDATE: ${response.status} ${await response.clone().text()}`);
      })]);
      b = startCompetingRequest(B, bodies[B]);
      const secondResult = await observeCompetingRequest(b, B, release.resolve);
      const first = await a;
      const firstResult = { status: first.status, body: await first.json() };
      const [put, contribution] = A === "PUT" ? [firstResult, secondResult] : [secondResult, firstResult];
      expect(put).toMatchObject(edit === 400
        ? { status: 400, body: { code: "VALIDATION_ERROR" } }
        : { status: 200, body: { id, currentAmount: A === "PUT" || add === 400 ? current : current + amount, targetAmount: target, isCompleted: false } });
      expect(contribution).toMatchObject(add === 400
        ? { status: 400, body: { code: "GOAL_COMPLETED" } }
        : { status: 200, body: { id, currentAmount: current + amount, targetAmount: A === "PUT" ? target : 100, goalCompleted: A === "PUT" && final[2] } });
      const [currentAmount, targetAmount, isCompleted] = final;
      const persisted = await readGoal(id);
      expect(stableFields(persisted)).toEqual({ ...stableFields(before), currentAmount, targetAmount });
      if (edit === 400) expect(persisted).toEqual(afterA!);
      expect(await db.account.findUniqueOrThrow({ where: { id: account.id } })).toEqual(accountBefore);
      expect(await db.transaction.count()).toBe(0);
      mock.module("@/lib/db", () => ({ db }));
      expect(await getSavingsGoal(id)).toMatchObject({ id, currentAmount, targetAmount, isCompleted });
      console.log(`ORDER respostas A=${first.status}, B=${secondResult.status}; releitura ${currentAmount}/${targetAmount}, alcançada=${isCompleted}`);
    } finally {
      release.resolve();
      if (b) await b.exited;
      await a;
      mock.module("@/lib/db", () => ({ db }));
    }
  }, 8000);

  test.each([account.id, null])("reabre sem regravar o acumulado (conta %s)", async (accountId) => {
    const { id } = await createGoal({ ...goalFields, targetAmount: 100, currentAmount: 0, accountId });
    const sentinel = await createGoal({ ...goalFields, currentAmount: 31 });
    const sentinelBefore = await readGoal(sentinel.id);
    const accountBefore = await db.account.findUniqueOrThrow({ where: { id: account.id } });
    const contribute = (amount: number) => deposit(request("POST", { savingsGoalId: id, amount }, "/deposit"));

    const first = await contribute(100);
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ id, currentAmount: 100, isCompleted: true, goalCompleted: true });
    const beforeEdit = await readGoal(id);

    const edit = await handlers.PUT(request("PUT", { id, targetAmount: 200 }));
    expect(edit.status).toBe(200);
    const expected = { id, currentAmount: 100, targetAmount: 200, accountId, isCompleted: false };
    expect([await edit.json(), await getSavingsGoal(id)]).toEqual([
      expect.objectContaining(expected), expect.objectContaining(expected),
    ]);
    expect(stableFields(await readGoal(id))).toEqual({ ...stableFields(beforeEdit), targetAmount: 200 });

    const dashboard = await (await import("../goals-dashboard/route")).GET();
    expect(dashboard.status).toBe(200);
    expect((await dashboard.json()).savingsGoals).toContainEqual(expect.objectContaining({
      id, currentAmount: 100, targetAmount: 200, isCompleted: false,
    }));

    const next = await contribute(40);
    expect(next.status).toBe(200);
    expect(await next.json()).toMatchObject({ id, currentAmount: 140, isCompleted: false, goalCompleted: false });
    const last = await contribute(61);
    expect(last.status).toBe(200);
    expect(await last.json()).toMatchObject({ id, currentAmount: 201, isCompleted: true, goalCompleted: true });
    const completed = await readGoal(id);
    const refused = await contribute(1);
    expect(refused.status).toBe(400);
    expect(await refused.json()).toMatchObject({ code: "GOAL_COMPLETED" });
    expect(await readGoal(id)).toEqual(completed);
    expect(await readGoal(sentinel.id)).toEqual(sentinelBefore);
    expect(await db.account.findUniqueOrThrow({ where: { id: account.id } })).toEqual(accountBefore);
    expect(await db.transaction.count()).toBe(0);
  });

  test("valida a asserção contra o saldo que o aporte anterior confirmou", async () => {
    const { id } = await createGoal({ ...goalFields, currentAmount: 80, targetAmount: 100 });
    const added = await deposit(request("POST", { savingsGoalId: id, amount: 15 }, "/deposit"));
    expect(added.status).toBe(200);
    expect(await added.json()).toMatchObject({ id, currentAmount: 95, targetAmount: 100, isCompleted: false });
    const before = await readGoal(id);

    const response = await handlers.PUT(request("PUT", { id, targetAmount: 90, isCompleted: false }));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "VALIDATION_ERROR" });
    expect(await readGoal(id)).toEqual(before);
    expect(await getSavingsGoal(id)).toMatchObject({ id, currentAmount: 95, targetAmount: 100, isCompleted: false });
  });

  test.each([
    { targetAmount: 120, isCompleted: true },
    { targetAmount: 150, isCompleted: true },
    { targetAmount: 150.01, isCompleted: false },
  ])("limiar de 150 guardados com alvo $targetAmount", async ({ targetAmount, isCompleted }) => {
    const { id } = await createGoal({ ...goalFields, currentAmount: 150, targetAmount: 200 });
    const edited = await handlers.PUT(request("PUT", { id, targetAmount }));
    expect(edited.status).toBe(200);
    expect(await edited.json()).toMatchObject({ id, currentAmount: 150, targetAmount, isCompleted });
    expect(await getSavingsGoal(id)).toMatchObject({ isCompleted });
    const added = await deposit(request("POST", { savingsGoalId: id, amount: 1 }, "/deposit"));
    expect(added.status).toBe(isCompleted ? 400 : 200);
    expect(await readGoal(id)).toMatchObject({ currentAmount: isCompleted ? 150 : 151, isCompleted: false });
  });

  test("criação já alcançada e marcas legadas divergentes não decidem aporte", async () => {
    const closed = await handlers.POST(request("POST", { ...goalFields, currentAmount: 150, targetAmount: 150 }));
    expect(closed.status).toBe(201);
    const created = await closed.json();
    expect(created).toMatchObject({ isCompleted: true, currentAmount: 150, targetAmount: 150 });
    const { id } = created;
    expect(await getSavingsGoal(id)).toMatchObject({ isCompleted: true });
    expect(await readGoal(id)).toMatchObject({ isCompleted: false });
    const denied = await deposit(request("POST", { savingsGoalId: id, amount: 1 }, "/deposit"));
    expect(denied.status).toBe(400);
    expect(await denied.json()).toMatchObject({ code: "GOAL_COMPLETED" });

    const open = await createGoal({ ...goalFields, currentAmount: 150, targetAmount: 200 });
    await db.savingsGoal.update({ where: { id: open.id }, data: { isCompleted: true } });
    expect(await getSavingsGoal(open.id)).toMatchObject({ isCompleted: false });
    const accepted = await deposit(request("POST", { savingsGoalId: open.id, amount: 1 }, "/deposit"));
    expect(accepted.status).toBe(200);
    expect(await accepted.json()).toMatchObject({ currentAmount: 151, isCompleted: false });
    expect(await readGoal(open.id)).toMatchObject({ isCompleted: true });
  });

  test("asserção de estado não escreve a flag, e recusa o delta inteiro", async () => {
    const { id } = await createGoal({ ...goalFields, currentAmount: 100, targetAmount: 100 });
    await db.savingsGoal.update({ where: { id }, data: { isCompleted: true } });
    const before = await readGoal(id);
    const patch = { id, name: "Outro nome", targetAmount: 200 };
    const denied = await handlers.PUT(request("PUT", { ...patch, isCompleted: true }));
    expect(denied.status).toBe(400);
    expect(await denied.json()).toMatchObject({ code: "VALIDATION_ERROR" });
    for (const [locale, catalog] of [["es", esApi], ["en", enApi]] as const) {
      const localized = request("PUT", { ...patch, isCompleted: true });
      localized.headers.set("accept-language", locale);
      const response = await handlers.PUT(localized);
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ code: "VALIDATION_ERROR", error: catalog.crud.savings.completedAssertionMismatch });
    }
    expect(await readGoal(id)).toEqual(before);
    const accepted = await handlers.PUT(request("PUT", { ...patch, isCompleted: false }));
    expect(accepted.status).toBe(200);
    expect(await accepted.json()).toMatchObject({ ...patch, currentAmount: 100, isCompleted: false });
    expect(stableFields(await readGoal(id))).toEqual({ ...stableFields(before), ...patch });
    const missing = await handlers.PUT(request("PUT", { ...patch, id: "ausente", isCompleted: true }));
    expect(missing.status).toBe(404);
  });

  test("Central muda só a contribuição da Caixinha nos agregados mistos", async () => {
    const { id } = await createGoal({ ...goalFields, currentAmount: 100, targetAmount: 100, monthlyContribution: 0 });
    const budget = await db.budgetGoal.create({ data: { name: "Orçamento sentinela", targetAmount: 75, currentAmount: 15 } });
    const investment = await db.investment.create({ data: { name: "Investimento sentinela", investedAmount: 180, currentBalance: 220 } });
    const { GET } = await import("../goals-dashboard/route");
    const before = await (await GET()).json();
    expect(before.budgetGoals[0]).toMatchObject({ id: budget.id, currentAmount: 15, targetAmount: 75, progress: 20 });
    expect(before.investments[0]).toMatchObject({ id: investment.id, currentAmount: 220, totalInvested: 180, returnRate: 22.22 });
    const edit = await handlers.PUT(request("PUT", { id, targetAmount: 200 }));
    expect(edit.status).toBe(200);
    const after = await (await GET()).json();
    expect(after.budgetGoals).toEqual(before.budgetGoals);
    expect(after.investments).toEqual(before.investments);
    expect(after.summary).toMatchObject({ totalGoals: before.summary.totalGoals,
      totalCurrentAmount: before.summary.totalCurrentAmount, totalTargetAmount: before.summary.totalTargetAmount + 100,
      completedGoals: before.summary.completedGoals - 1, inProgressGoals: before.summary.inProgressGoals + 1 });
  });

  test("POST aceita os campos opcionais nulos e persiste seus valores padrão", async () => {
    const created = await createGoal({ ...goalFields, description: null, monthlyContribution: null, yieldRate: null });
    expect(created.description).toBe("");
    expect(await readGoal(created.id)).toMatchObject({ description: "", monthlyContribution: 0, yieldRate: 0 });
  });

  test.each([
    { label: "nula", patch: { ...goalFields, description: null }, expected: "" },
    { label: "e campos numéricos vazios (formulário A061)", patch: {
      type: "SAVINGS", description: null, targetAmount: 50, currentAmount: 10,
      monthlyContribution: null, yieldRate: null, targetDate: null, accountId: account.id, color: "#22c55e",
    }, expected: "", persisted: { type: "SAVINGS", monthlyContribution: 0, yieldRate: 0, targetDate: null } },
    { label: "omitida com mensalidade nula", patch: { monthlyContribution: null }, expected: "Descrição anterior",
      persisted: { monthlyContribution: 0 } },
    { label: "omitida com rendimento nulo", patch: { yieldRate: null }, expected: "Descrição anterior",
      persisted: { yieldRate: 0 } },
    { label: "omitida", patch: {}, expected: "Descrição anterior" },
    { label: "omitida com valores numéricos informados", patch: { monthlyContribution: 8.25, yieldRate: 3.5 },
      expected: "Descrição anterior", persisted: { monthlyContribution: 8.25, yieldRate: 3.5 } },
    { label: "só espaços", patch: { description: " 	  " }, expected: "" },
    { label: "texto com espaços nas pontas", patch: { description: "  Nova  descrição 	" }, expected: "Nova  descrição" },
  ])("PUT com descrição $label preserva os outros campos e a sentinela", async ({ patch, expected, persisted }) => {
    const { id } = await createGoal();
    const sentinel = await createGoal({ ...goalFields, name: "Caixinha sentinela", currentAmount: 31 });
    const previous = await readGoal(id);
    const sentinelBefore = await readGoal(sentinel.id);
    const accountBefore = await db.account.findUniqueOrThrow({ where: { id: account.id } });

    const response = await handlers.PUT(request("PUT", { ...patch, id, name: "Viagem atualizada" }));
    expect(response.status).toBe(200);
    const actual = await response.json();
    const readback = await readGoal(id);
    expect(stableFields(readback)).toEqual({ ...stableFields(previous), name: "Viagem atualizada", description: expected, ...persisted });
    expect(actual).toEqual({ ...JSON.parse(JSON.stringify(readback)), account });
    expect(await readGoal(sentinel.id)).toEqual(sentinelBefore);
    expect(await db.account.findUniqueOrThrow({ where: { id: account.id } })).toEqual(accountBefore);
    expect(await db.transaction.count()).toBe(0);
  });

  test("editar a descrição preserva o saldo de depósitos e seu contrato de conclusão", async () => {
    const { id } = await createGoal();
    const accountBefore = await db.account.findUniqueOrThrow({ where: { id: account.id } });
    const first = await deposit(request("POST", { savingsGoalId: id, amount: 12.25, description: "Primeiro depósito" }, "/deposit"));
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ currentAmount: 22.25, depositAmount: 12.25, depositDescription: "Primeiro depósito", goalCompleted: false, account });

    const edit = await handlers.PUT(request("PUT", { id, description: null }));
    expect(edit.status).toBe(200);
    expect(await readGoal(id)).toMatchObject({ currentAmount: 22.25, description: "", isCompleted: false });

    const last = await deposit(request("POST", { savingsGoalId: id, amount: 27.75 }, "/deposit"));
    expect(last.status).toBe(200);
    expect(await last.json()).toMatchObject({ currentAmount: 50, depositAmount: 27.75, depositDescription: "Depósito", goalCompleted: true, account });
    const completed = await readGoal(id);
    expect(completed).toMatchObject({ currentAmount: 50, isCompleted: false, description: "" });
    expect(await getSavingsGoal(id)).toMatchObject({ currentAmount: 50, isCompleted: true });
    const rejected = await deposit(request("POST", { savingsGoalId: id, amount: 1 }, "/deposit"));
    expect(rejected.status).toBe(400);
    expect(await readGoal(id)).toEqual(completed);
    expect(await db.account.findUniqueOrThrow({ where: { id: account.id } })).toEqual(accountBefore);
    expect(await db.transaction.count()).toBe(0);
  });

  test("AC-SAV-MILESTONE preserva a primeira data após reabrir, excluir, reconectar e alcançar outra meta", async () => {
    await resetMilestoneFixture();
    const { id } = await createGoal({ ...goalFields, currentAmount: 80, targetAmount: 100 });
    expect(await readMilestone()).toMatchObject(lockedMilestone);
    const balances = await financialRows();
    const start = Date.now();
    const result = await deposit(request("POST", { savingsGoalId: id, amount: 20 }, "/deposit"));
    const end = Date.now();
    expect(result.status).toBe(200);
    expect(await result.json()).toMatchObject({ id, currentAmount: 100, targetAmount: 100, goalCompleted: true });
    const date = await expectNativeMilestone(start, end);
    expect((await handlers.PUT(request("PUT", { id, targetAmount: 200 }))).status).toBe(200);
    expect(await getSavingsGoal(id)).toMatchObject({ id, currentAmount: 100, targetAmount: 200, isCompleted: false });
    await expectMilestoneAtDifferentReadTimes(date);

    expect((await handlers.DELETE(request("DELETE", { id }))).status).toBe(200);
    expect(await db.savingsGoal.count()).toBe(0);
    await db.$disconnect();
    try {
      await db.$connect();
      await expectMilestoneAtDifferentReadTimes(date);
      // Um relógio distinto torna uma sobrescrita perceptível mesmo em uma execução rápida.
      setSystemTime(new Date("2028-03-04T12:00:00Z"));
      const other = await createGoal({ ...goalFields, currentAmount: 80, targetAmount: 100 });
      expect(other.id).not.toBe(id);
      const next = await deposit(request("POST", { savingsGoalId: other.id, amount: 20 }, "/deposit"));
      expect(next.status).toBe(200);
      expect(await next.json()).toMatchObject({ id: other.id, goalCompleted: true });
      expectUnlockedMilestone(await readMilestone(), date);
      expect(await readMilestoneRows()).toEqual([{ id: "meta-conquistada", unlockedAt: new Date(date) }]);
      expect(await financialRows()).toEqual(balances);
    } finally {
      setSystemTime();
    }
  });

  test.each([
    { label: "POST já alcançado", operation: "create", targetAmount: 100, status: 201 },
    { label: "PUT só alvo", operation: "target", targetAmount: 80, status: 200 },
    { label: "PUT só saldo", operation: "current", targetAmount: 100, status: 200 },
  ])("AC-SAV-MILESTONE primeiro alcance por $label", async ({ operation, targetAmount, status }) => {
    await resetMilestoneFixture();
    const goal = operation === "create" ? undefined : await createGoal({ ...goalFields, currentAmount: 80, targetAmount: 100 });
    expect(await readMilestone()).toMatchObject(lockedMilestone);
    const balances = await financialRows();
    const delta = operation === "current" ? { currentAmount: 100 } : { targetAmount: 80 };
    const start = Date.now();
    const response = goal
      ? await handlers.PUT(request("PUT", { id: goal.id, ...delta }))
      : await handlers.POST(request("POST", { ...goalFields, currentAmount: 100, targetAmount: 100 }));
    const end = Date.now();
    expect(response.status).toBe(status);
    const body = await response.json();
    const { id } = body;
    expect(id).toEqual(expect.any(String));
    if (goal) expect(id).toBe(goal.id);
    const amounts = { id, currentAmount: targetAmount, targetAmount };
    expect(body).toMatchObject(amounts);
    expect(await readGoal(id)).toMatchObject(amounts);
    expect(await financialRows()).toEqual(balances);
    if (operation === "current") {
      console.log(`AC-SAV-MILESTONE PUT só saldo: HTTP ${response.status}, mesmo ID e ${targetAmount}/${targetAmount} no retorno e SQLite, conta/extrato intactos; consultar Conquistas`);
    }
    const date = await expectNativeMilestone(start, end);
    expect(body.isCompleted).toBe(true);
    expect(await getSavingsGoal(id)).toMatchObject({ ...amounts, isCompleted: true });
    if (goal) expect((await handlers.PUT(request("PUT", { id, ...delta }))).status).toBe(200);
    await db.$disconnect();
    await db.$connect();
    await expectMilestoneAtDifferentReadTimes(date);
    expect(await readMilestoneRows()).toEqual([{ id: "meta-conquistada", unlockedAt: new Date(date) }]);
    expect(await financialRows()).toEqual(balances);
  });

  test("AC-SAV-MILESTONE PUT só saldo em 99/100 e metadados ou delta sem transição não concedem marco", async () => {
    await resetMilestoneFixture();
    const { id } = await createGoal({ ...goalFields, currentAmount: 80, targetAmount: 100 });
    const below = await handlers.PUT(request("PUT", { id, currentAmount: 99 }));
    expect(below.status).toBe(200);
    expect(await below.json()).toMatchObject({ id, currentAmount: 99, targetAmount: 100, isCompleted: false });
    expect(await readMilestone()).toMatchObject(lockedMilestone);

    await db.savingsGoal.update({ where: { id }, data: { currentAmount: 100 } });
    expect((await handlers.PUT(request("PUT", { id, name: "Somente metadados" }))).status).toBe(200);
    expect((await handlers.PUT(request("PUT", { id, currentAmount: 100 }))).status).toBe(200);
    expect(await getSavingsGoal(id)).toMatchObject({ isCompleted: true });
    expect(await readMilestone()).toMatchObject(lockedMilestone);
    if (!milestoneRed) expect(await readMilestoneRows()).toEqual([]);
  });

  test("AC-SAV-LEGACY conserva flag verdadeira abaixo do alvo, sem data, mesmo após novo alcance", async () => {
    const { path, previous } = prepareLegacyFixture("recognized", true);
    if (!milestoneRed) {
      applyUpgrade(path);
      applyUpgrade(path);
    }
    await withLegacyClient(path, async (legacy) => {
      await expectMilestoneAtDifferentReadTimes(null);
      expect(await readMilestoneRows(legacy)).toEqual([{ id: "meta-conquistada", unlockedAt: null }]);
      const sqlite = new Database(path, { readonly: true });
      try {
        expect(readLegacyRows(sqlite)).toEqual(previous);
      } finally {
        sqlite.close();
      }
      await legacy.$disconnect();
      await legacy.$connect();
      const contributed = await deposit(request("POST", { savingsGoalId: "legacy-open", amount: 20 }, "/deposit"));
      expect(contributed.status).toBe(200);
      expect(await contributed.json()).toMatchObject({ id: "legacy-open", currentAmount: 100, goalCompleted: true });
      expectUnlockedMilestone(await readMilestone(), null);
      expect(await readMilestoneRows(legacy)).toEqual([{ id: "meta-conquistada", unlockedAt: null }]);
    });
  });

  test("AC-SAV-LEGACY flags falsas com saldo suficiente não concedem marco no upgrade", async () => {
    const { path, previous } = prepareLegacyFixture("unrecognized", false);
    applyUpgrade(path);
    applyUpgrade(path);
    const sqlite = new Database(path, { readonly: true });
    try {
      expect(readLegacyRows(sqlite)).toEqual(previous);
    } finally {
      sqlite.close();
    }
    await withLegacyClient(path, async (legacy) => {
      expect(await readMilestone()).toMatchObject(lockedMilestone);
      expect(await readMilestoneRows(legacy)).toEqual([]);
    });
  });

  test("AC-SAV-LEGACY reaplicar SQL com flag verdadeira conserva data nativa", async () => {
    const { path } = prepareLegacyFixture("native", false);
    applyUpgrade(path);
    await withLegacyClient(path, async (legacy) => {
      const next = await deposit(request("POST", { savingsGoalId: "legacy-open", amount: 20 }, "/deposit"));
      expect(next.status).toBe(200);
      expect(await next.json()).toMatchObject({ goalCompleted: true });
      const native = await readMilestone();
      expect(native?.unlockedAt).toEqual(expect.any(String));
      await legacy.$executeRaw`UPDATE SavingsGoal SET isCompleted = true WHERE id = 'legacy-open'`;
      await legacy.$disconnect();
      const sqlite = new Database(path, { readonly: true });
      try {
        const previous = readLegacyRows(sqlite);
        applyUpgrade(path);
        applyUpgrade(path);
        expect(readLegacyRows(sqlite)).toEqual(previous);
      } finally {
        sqlite.close();
      }
      expect(await readMilestone()).toEqual(native);
      expect(await readMilestoneRows(legacy)).toEqual([{ id: "meta-conquistada", unlockedAt: new Date(native!.unlockedAt!) }]);
    });
  });

  test("AC-SAV-LEGACY o SQL real aborta após DDL, não publica tabela e permite reaplicação", async () => {
    const { path, previous } = prepareLegacyFixture("abort", true);
    const python = String.raw`
from contextlib import closing
import hashlib
import pathlib
import sqlite3
import sys

path, artifact = sys.argv[1:]
raw = pathlib.Path(artifact).read_bytes()
sql = raw.decode('utf-8')

def has_table(connection):
    return connection.execute("SELECT count(*) FROM sqlite_schema WHERE name = 'AchievementMilestone'").fetchone() == (1,)

events = []
def deny_insert(action, arg1, arg2, database, trigger):
    if action == sqlite3.SQLITE_CREATE_TABLE and arg1 == 'AchievementMilestone':
        events.append('CREATE TABLE')
    if action == sqlite3.SQLITE_INSERT and arg1 == 'AchievementMilestone':
        events.append('INSERT negado')
        return sqlite3.SQLITE_DENY
    return sqlite3.SQLITE_OK

with closing(sqlite3.connect(path)) as connection:
    assert not has_table(connection)
    connection.set_authorizer(deny_insert)
    try:
        connection.executescript(sql)
        raise AssertionError('INSERT não foi negado')
    except sqlite3.DatabaseError as error:
        assert error.sqlite_errorcode == sqlite3.SQLITE_AUTH
    finally:
        connection.set_authorizer(None)
    assert events == ['CREATE TABLE', 'INSERT negado'], events
    assert connection.in_transaction and has_table(connection)
    with closing(sqlite3.connect(path)) as observer:
        assert not has_table(observer)
    connection.rollback()
    assert not connection.in_transaction and not has_table(connection)

with closing(sqlite3.connect(path)) as observer:
    assert not has_table(observer)
    print('CREATE TABLE → INSERT negado → tabela não publicada → ROLLBACK')
print('SQL sha256:', hashlib.sha256(raw).hexdigest())
`;
    const aborted = Bun.spawnSync(["python3", "-B", "-c", python, path, upgradeSql]);
    expect({ exit: aborted.exitCode, stderr: aborted.stderr.toString() }).toEqual({ exit: 0, stderr: "" });
    console.log(aborted.stdout.toString().trim());
    const sqlite = new Database(path, { readonly: true });
    try {
      expect(sqlite.query("SELECT name FROM sqlite_schema WHERE name = 'AchievementMilestone'").get()).toBeNull();
      expect(readLegacyRows(sqlite)).toEqual(previous);
      applyUpgrade(path);
      expect(sqlite.query("SELECT id, unlockedAt FROM AchievementMilestone").all()).toEqual([
        { id: "meta-conquistada", unlockedAt: null },
      ]);
      expect(readLegacyRows(sqlite)).toEqual(previous);
    } finally {
      sqlite.close();
    }
    await withLegacyClient(path, async () => expectUnlockedMilestone(await readMilestone(), null));
  });

  test.each([
    { label: "POST já alcançado", operation: "create", status: 201, currentAmount: 100, targetAmount: 100 },
    { label: "PUT só alvo", operation: "target", status: 200, currentAmount: 80, targetAmount: 80 },
    { label: "PUT só saldo", operation: "current", status: 200, currentAmount: 100, targetAmount: 100 },
    { label: "POST aporte", operation: "deposit", status: 200, currentAmount: 100, targetAmount: 100 },
  ])("AC-SAV-MILESTONE-ATOMIC $label reverte o writer se INSERT falha", async ({ operation, status, currentAmount, targetAmount }) => {
    await resetMilestoneFixture();
    if (milestoneRed) {
      // A base RED ainda não tem o modelo: o trigger já é real, o writer é que não o alcança.
      await db.$executeRaw`CREATE TABLE IF NOT EXISTS AchievementMilestone (id TEXT NOT NULL PRIMARY KEY, unlockedAt DATETIME)`;
    }
    const { id } = await createGoal({ ...goalFields, currentAmount: 80, targetAmount: 100 });
    await createGoal({ ...goalFields, name: "Sentinela para rollback", currentAmount: 5 });
    const before = await db.savingsGoal.findMany({ orderBy: { id: "asc" } });
    const financialBefore = await financialRows();
    expect(await readMilestoneRows()).toEqual([]);
    const operate = () => {
      if (operation === "create") return handlers.POST(request("POST", { ...goalFields, currentAmount, targetAmount }));
      if (operation === "deposit") return deposit(request("POST", { savingsGoalId: id, amount: 20 }, "/deposit"));
      const delta = operation === "target" ? { targetAmount } : { currentAmount };
      return handlers.PUT(request("PUT", { id, ...delta }));
    };

    await db.$executeRaw`CREATE TRIGGER fixture_milestone_insert_abort BEFORE INSERT ON AchievementMilestone
      BEGIN SELECT RAISE(ABORT, 'fixture_milestone_insert_abort'); END`;
    const errors = spyOn(console, "error").mockImplementation(() => {});
    try {
      const failure = await operate();
      expect(failure.status).toBe(500);
      expect(await failure.json()).toMatchObject({ code: "INTERNAL_ERROR" });
      expect(errors.mock.calls.some((call) => call.some((value) => String(value).includes("fixture_milestone_insert_abort")))).toBe(true);
      console.log(`AC-SAV-MILESTONE-ATOMIC ${operation}: INSERT rejeitado pelo trigger SQLite, HTTP ${failure.status}`);
    } finally {
      errors.mockRestore();
      await db.$executeRaw`DROP TRIGGER fixture_milestone_insert_abort`;
    }
    expect(await db.savingsGoal.findMany({ orderBy: { id: "asc" } })).toEqual(before);
    expect(await financialRows()).toEqual(financialBefore);
    expect(await readMilestoneRows()).toEqual([]);
    expect(await readMilestone()).toMatchObject(lockedMilestone);

    const start = Date.now();
    const success = await operate();
    expect(success.status).toBe(status);
    const body = await success.json();
    expect(body).toMatchObject({ currentAmount, targetAmount, isCompleted: true });
    if (operation !== "create") expect(body.id).toBe(id);
    expect(await readGoal(body.id)).toMatchObject({ currentAmount, targetAmount });
    expect(await financialRows()).toEqual(financialBefore);
    await expectNativeMilestone(start, Date.now());
  });

  test("AC-SAV-MILESTONE-ATOMIC duas Caixinhas cruzam em conexões sobrepostas e a primeira data permanece", async () => {
    await resetMilestoneFixture();
    const aGoal = await createGoal({ ...goalFields, name: "Meta A", currentAmount: 80, targetAmount: 100 });
    const bGoal = await createGoal({ ...goalFields, name: "Meta B", currentAmount: 80, targetAmount: 100 });
    expect(aGoal.id).not.toBe(bGoal.id);
    const financialBefore = await financialRows();
    const held = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const aTime = "2027-01-02T12:00:00.000Z";
    const bTime = "2027-01-03T12:00:00.000Z";
    const original = db.$transaction.bind(db);
    const interceptTransaction = (callback: (tx: Prisma.TransactionClient) => Promise<unknown>) => original(async (tx) => {
      const result = await callback(tx);
      const row = await tx.savingsGoal.findUniqueOrThrow({ where: { id: aGoal.id } });
      expect(row.currentAmount).toBe(100);
      if (!milestoneRed) {
        expect(await readMilestoneRows(tx)).toEqual([{ id: "meta-conquistada", unlockedAt: new Date(aTime) }]);
      }
      console.log(`AC-SAV-MILESTONE-ATOMIC A retida em ${aTime}, após cruzamento e antes do commit; B=${bTime}`);
      held.resolve();
      await release.promise;
      return result;
    });
    mock.module("@/lib/db", () => ({ db: { $transaction: interceptTransaction } }));
    setSystemTime(new Date(aTime));
    const a = deposit(request("POST", { savingsGoalId: aGoal.id, amount: 20 }, "/deposit"));
    let b: ReturnType<typeof startCompetingRequest> | undefined;
    try {
      await Promise.race([held.promise, a.then((response) => {
        throw new Error(`A terminou antes do ponto de retenção: ${response.status}`);
      })]);
      b = startCompetingRequest("POST", { savingsGoalId: bGoal.id, amount: 20 }, bTime);
      const second = await observeCompetingRequest(b, "POST", release.resolve);
      const first = await a;
      expect(first.status).toBe(200);
      expect(await first.json()).toMatchObject({ id: aGoal.id, currentAmount: 100, goalCompleted: true });
      expect(second).toMatchObject({ status: 200, body: { id: bGoal.id, currentAmount: 100, goalCompleted: true } });
      mock.module("@/lib/db", () => ({ db }));
      expect(await getSavingsGoal(aGoal.id)).toMatchObject({ currentAmount: 100, isCompleted: true });
      expect(await getSavingsGoal(bGoal.id)).toMatchObject({ currentAmount: 100, isCompleted: true });
      expect(await financialRows()).toEqual(financialBefore);
      expectUnlockedMilestone(await readMilestone(), aTime);
      expect(await readMilestoneRows()).toEqual([{ id: "meta-conquistada", unlockedAt: new Date(aTime) }]);
    } finally {
      release.resolve();
      if (b) await b.exited;
      await a;
      mock.module("@/lib/db", () => ({ db }));
      setSystemTime();
    }
  }, 8000);
});
