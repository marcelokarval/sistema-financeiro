import type { Prisma, PrismaClient } from "@prisma/client";

export interface WriterRequest {
  url: string;
  method: "POST" | "PUT";
  body: object;
  instant: string;
  retry?: boolean;
  crossMidnight?: string;
  observeAttempts?: boolean;
}

export function requireRecurringWriteObserver() {
  const strace = Bun.which("strace");
  if (!strace) throw new Error("RECURRING_SQLITE_NATIVE_PROOF=1 requer strace no PATH da sandbox.");

  const probe = Bun.spawnSync([strace, "-f", "-yy", "-e", "trace=fcntl", process.execPath, "--version"], {
    stdout: "ignore", stderr: "pipe", timeout: 2000,
  });
  if (probe.exitCode !== 0) {
    throw new Error(`RECURRING_SQLITE_NATIVE_PROOF=1: strace não consegue observar a execução na sandbox: ${probe.stderr.toString().trim()}`);
  }
}

/** The wrapper forwards every DB call; its barrier only delays the real commit. */
export function afterRecurringWrite(db: PrismaClient, table: "transaction" | "recurringTransaction", stop: () => Promise<void>) {
  return new Proxy(db, {
    get(client, property, receiver) {
      if (property !== "$transaction") return Reflect.get(client, property, receiver);
      return (action: (tx: Prisma.TransactionClient) => Promise<unknown>) => client.$transaction(tx => action(new Proxy(tx, {
        get(transaction, key, txReceiver) {
          const delegate = Reflect.get(transaction, key, txReceiver);
          if (key !== table) return delegate;
          const write = table === "transaction" ? "create" : "update";
          return new Proxy(delegate, {
            get(model, operation, modelReceiver) {
              const method = Reflect.get(model, operation, modelReceiver);
              if (operation !== write) return method;
              return async (args: unknown) => {
                const row = await method.call(model, args);
                await stop();
                return row;
              };
            },
          });
        },
      })));
    },
  });
}

export function beforeRecurringTransaction(db: PrismaClient, stop: () => Promise<void>) {
  return new Proxy(db, {
    get(client, property, receiver) {
      if (property !== "$transaction") return Reflect.get(client, property, receiver);
      return async (action: (tx: Prisma.TransactionClient) => Promise<unknown>) => {
        await stop();
        return client.$transaction(action);
      };
    },
  });
}

export function startRecurringWriter(request: WriterRequest, onTrace: (line: string) => void, timeout = 3500) {
  const worker = Bun.spawn([
    "strace", "-f", "-ttt", "-yy", "-e", "trace=fcntl",
    process.execPath, "--no-env-file", "test", "./src/app/api/recurring/process/route.test.ts", "-t", "escritor externo do fixture$",
  ], {
    env: { ...process.env, RECURRING_WRITER_REQUEST: JSON.stringify(request) },
    stdout: "pipe", stderr: "pipe", stdin: "pipe", timeout, killSignal: "SIGKILL",
  });
  const output = new Response(worker.stdout).text();
  const trace = (async () => {
    const lines: string[] = [];
    const decoder = new TextDecoder();
    let pending = "";
    const reader = worker.stderr.getReader();
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
      const complete = (pending + decoder.decode(chunk.value, { stream: true })).split("\n");
      pending = complete.pop() ?? "";
      for (const line of complete) {
        lines.push(line);
        onTrace(line);
      }
    }
    return lines.join("\n");
  })();
  return {
    release: () => worker.stdin.end(),
    result: async () => {
      const [exit, stdout, stderr] = await Promise.all([worker.exited, output, trace]);
      const response = stdout.split("\n").find(line => line.startsWith("RECURRING_RESPONSE "));
      if (exit !== 0 || !response) throw new Error(`Escritor SQLite saiu ${exit}\n${stdout}\n${stderr}`);
      return JSON.parse(response.slice("RECURRING_RESPONSE ".length)) as {
        status: number; code: string | null; body: Record<string, unknown>;
      };
    },
  };
}
