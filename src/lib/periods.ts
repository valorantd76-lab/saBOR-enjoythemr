import { addDays, addMonths, diffDays, endOfMonth, isValidISODate, parseISO, startOfMonth, todayISO, toISO } from "./dates";

export const PERIOD_OPTIONS = [
  { value: "today", label: "Hoje" },
  { value: "7d", label: "Últimos 7 dias" },
  { value: "month", label: "Este mês" },
  { value: "last-month", label: "Mês anterior" },
  { value: "year", label: "Este ano" },
  { value: "custom", label: "Personalizado" },
] as const;

export type PeriodKey = (typeof PERIOD_OPTIONS)[number]["value"];

export interface Period {
  key: PeriodKey;
  from: string;
  to: string;
  label: string;
  /** granularidade sugerida para gráficos */
  bucket: "day" | "month";
}

export function resolvePeriod(
  params: { period?: string | null; from?: string | null; to?: string | null },
  today: string = todayISO(),
): Period {
  const key = (PERIOD_OPTIONS.find((p) => p.value === params.period)?.value ?? "month") as PeriodKey;
  const label = PERIOD_OPTIONS.find((p) => p.value === key)!.label;
  const { y } = parseISO(today);
  switch (key) {
    case "today":
      return { key, from: today, to: today, label, bucket: "day" };
    case "7d":
      return { key, from: addDays(today, -6), to: today, label, bucket: "day" };
    case "last-month": {
      const s = addMonths(startOfMonth(today), -1);
      return { key, from: s, to: endOfMonth(s), label, bucket: "day" };
    }
    case "year":
      return { key, from: toISO(y, 1, 1), to: toISO(y, 12, 31), label, bucket: "month" };
    case "custom": {
      let from = params.from && isValidISODate(params.from) ? params.from : startOfMonth(today);
      let to = params.to && isValidISODate(params.to) ? params.to : endOfMonth(today);
      if (from > to) [from, to] = [to, from];
      // limita a 10 anos para proteger o banco
      if (diffDays(to, from) > 3660) from = addDays(to, -3660);
      return { key, from, to, label, bucket: diffDays(to, from) > 62 ? "month" : "day" };
    }
    default:
      return { key: "month", from: startOfMonth(today), to: endOfMonth(today), label: "Este mês", bucket: "day" };
  }
}

/** Período anterior de mesma duração (para comparação). */
export function previousPeriod(p: Period): { from: string; to: string } {
  if (p.key === "month" || p.key === "last-month") {
    const s = addMonths(p.from, -1);
    return { from: s, to: endOfMonth(s) };
  }
  if (p.key === "year") {
    return { from: addMonths(p.from, -12), to: addMonths(p.to, -12) };
  }
  const len = diffDays(p.to, p.from) + 1;
  return { from: addDays(p.from, -len), to: addDays(p.from, -1) };
}
