import { resolvePeriod, type Period } from "../periods";

export interface TransactionFilters {
  period: Period;
  type: "income" | "expense" | null;
  status: "paid" | "pending" | null;
  categoryId: string | null;
  accountId: string | null;
  cardId: string | null;
  q: string | null;
  sort: "date" | "amount" | "description";
  dir: "asc" | "desc";
  page: number;
  pageSize: number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const pick = <T extends string>(v: string | undefined, allowed: readonly T[]): T | null =>
  v && (allowed as readonly string[]).includes(v) ? (v as T) : null;

/** Interpreta (com validação) os filtros vindos da URL. Valores inválidos são ignorados. */
export function parseTransactionFilters(sp: Record<string, string | undefined>, today: string): TransactionFilters {
  const page = Math.max(1, Math.min(10_000, Number.parseInt(sp.page ?? "1", 10) || 1));
  return {
    period: resolvePeriod(sp, today),
    type: pick(sp.tipo, ["income", "expense"] as const),
    status: pick(sp.status, ["paid", "pending"] as const),
    categoryId: sp.categoria && UUID.test(sp.categoria) ? sp.categoria : null,
    accountId: sp.conta && UUID.test(sp.conta) ? sp.conta : null,
    cardId: sp.cartao && UUID.test(sp.cartao) ? sp.cartao : null,
    q: sp.q ? sp.q.trim().slice(0, 100) || null : null,
    sort: pick(sp.ordem, ["date", "amount", "description"] as const) ?? "date",
    dir: pick(sp.dir, ["asc", "desc"] as const) ?? "desc",
    page,
    pageSize: 25,
  };
}
