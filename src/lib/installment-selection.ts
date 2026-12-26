import { z } from "zod";
import { dueDay, localDay } from './quiet-due';
import { useAppStore } from './store';

export interface NextDue {
  id: string;
  dueDate: string;
  amount: number;
  installmentNumber: number;
}

export function todayCivil() {
  return new Date(localDay(new Date()) * 86400000).toISOString().slice(0, 10);
}

export function validDay(value: string) {
  const date = new Date(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function scheduleEnd(first: string, count: number, consortium = false) {
  if (!validDay(first) || !Number.isInteger(count) || count < 1) return '';
  const last = new Date(first);
  // Os endpoints têm regras diferentes: o consórcio usa setMonth local, inclusive o transbordo.
  if (consortium) last.setMonth(last.getMonth() + count - 1);
  else {
    const day = last.getUTCDate();
    last.setUTCMonth(last.getUTCMonth() + count, 0);
    last.setUTCDate(Math.min(day, last.getUTCDate()));
  }
  return Number.isFinite(last.getTime()) ? last.toISOString() : '';
}

export function byNext(a: { nextInstallment?: NextDue | null }, b: { nextInstallment?: NextDue | null }) {
  const day = (n?: NextDue | null) => n ? dueDay(new Date(n.dueDate)) : Number.MAX_SAFE_INTEGER;
  return day(a.nextInstallment) - day(b.nextInstallment);
}

export function firstOpen<T extends { id: string; dueDate: string; number: number; status: string }>(rows: T[], next?: NextDue | null) {
  const pending = rows.filter(r => r.status === 'PENDING' || r.status === 'OVERDUE');
  return pending.find(r => r.id === next?.id) ?? pending.sort((a, b) =>
    dueDay(new Date(a.dueDate)) - dueDay(new Date(b.dueDate)) || Date.parse(a.dueDate) - Date.parse(b.dueDate)
    || a.number - b.number || a.id.localeCompare(b.id))[0];
}

/** Consumir somente a intenção que originou a leitura, inclusive quando outro alvo usa o mesmo pai. */
export function obligationIntent(view: 'installments' | 'consortiums') {
  const state = useAppStore.getState();
  const key = view === 'installments' ? 'selectedInstallmentPlanId' : 'selectedConsortiumId';
  const legacy = state[key];
  const target = state.target;
  if (target ? target.view !== view : !legacy) return null;
  return {
    token: target ?? legacy,
    id: target ? target.id : legacy,
    childId: target?.childId,
    consume() {
      const now = useAppStore.getState();
      // A busca publica o seletor legado logo depois de navigateTo, inclusive na tela já montada.
      if (now.target === target && (now[key] === legacy || (target && now[key] === target.id))) {
        useAppStore.setState({ [key]: null, target: null });
      }
    },
  };
}

const installmentSchema = z.object({
  id: z.string().min(1),
  installmentPlanId: z.string().min(1),
  number: z.number().int().positive(),
  dueDate: z.string(),
  paidDate: z.string().nullable(),
  amount: z.number(),
  isOverdue: z.boolean().optional(),
  status: z.enum(["PAID", "PENDING", "OVERDUE"]),
});

const planSchema = z.object({
  id: z.string().min(1),
  description: z.string(),
  type: z.string(),
  totalAmount: z.number(),
  installmentCount: z.number(),
  monthlyValue: z.number(),
  paidInstallments: z.number(),
  interestRate: z.number(),
  startDate: z.string(),
  status: z.string(),
  isActive: z.boolean().optional(),
  metrics: z.object({ paidAmount: z.number(), remainingAmount: z.number(), overdueCount: z.number() }).optional(),
  cardId: z.string().nullable(),
  categoryId: z.string().nullable(),
  card: z.object({ id: z.string(), name: z.string(), lastFourDigits: z.string().nullable() }).nullable().optional(),
  category: z.object({ id: z.string(), name: z.string(), color: z.string() }).nullable().optional(),
});

const detailSchema = planSchema.extend({ installments: z.array(installmentSchema) });
export type InstallmentPlan = z.infer<typeof planSchema> & { installments?: z.infer<typeof installmentSchema>[]; nextInstallment?: NextDue | null };
type PlanIdentity = Pick<InstallmentPlan, "id" | "description">;
export type InstallmentSelection = null | (PlanIdentity & (
  | { phase: "loading" | "error" }
  | { phase: "ready"; detail: z.infer<typeof detailSchema> }
));

export function createInstallmentSelection(
  publish: (state: InstallmentSelection) => void,
  request: (url: string) => Promise<Response> = (url) => fetch(url),
) {
  let current: InstallmentSelection = null;

  function commit(state: InstallmentSelection) {
    current = state;
    publish(state);
  }

  async function open({ id, description }: PlanIdentity) {
    // A nova referência troca a geração, inclusive em A → B → A.
    const pending = { phase: "loading", id, description } as const;
    commit(pending);

    try {
      const response = await request(`/api/installments?id=${encodeURIComponent(id)}`);
      if (current !== pending) return false;
      if (!response.ok) throw new Error("Falha ao consultar plano");

      const parsed = detailSchema.safeParse(await response.json());
      if (current !== pending) return false;
      if (!parsed.success || parsed.data.id !== id ||
          new Set(parsed.data.installments.map(row => row.id)).size !== parsed.data.installments.length ||
          parsed.data.installments.some((row) => row.installmentPlanId !== id || row.id !== row.id.trim() || !Number.isFinite(Date.parse(row.dueDate)))) {
        throw new Error("Detalhe incompatível com o plano selecionado");
      }

      commit({ phase: "ready", id, description: parsed.data.description, detail: parsed.data });
      return true;
    } catch {
      if (current === pending) commit({ phase: "error", id, description });
      return false;
    }
  }

  return {
    open,
    current: () => current,
    close(expected?: InstallmentSelection) {
      if (expected === undefined || current === expected) commit(null);
    },
    refresh(expected: InstallmentSelection) {
      // O pagamento muda o plano por ID, mesmo se ele foi reaberto durante o envio.
      if (expected?.phase === "ready" && current?.id === expected.id) return open(current);
    },
    paymentTarget(expected: InstallmentSelection, installmentId: string) {
      if (expected?.phase !== "ready" || current !== expected) return null;
      return expected.detail.installments.find((installment) =>
        installment.id === installmentId && installment.installmentPlanId === expected.id && installment.status !== "PAID",
      )?.id ?? null;
    },
  };
}
