/** Datas de calendário como strings ISO (YYYY-MM-DD), sem fuso horário. */

export const DEFAULT_TZ = "America/Sao_Paulo";

export function todayISO(timeZone: string = DEFAULT_TZ): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date());
}

export function parseISO(iso: string): { y: number; m: number; d: number } {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return { y, m, d };
}

export function toISO(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Soma meses ajustando ao último dia do mês (31/01 + 1 mês = 28/02 ou 29/02). */
export function addMonths(iso: string, months: number): string {
  const { y, m, d } = parseISO(iso);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return toISO(ny, nm, Math.min(d, daysInMonth(ny, nm)));
}

export function startOfMonth(iso: string): string {
  const { y, m } = parseISO(iso);
  return toISO(y, m, 1);
}

export function endOfMonth(iso: string): string {
  const { y, m } = parseISO(iso);
  return toISO(y, m, daysInMonth(y, m));
}

export function diffDays(a: string, b: string): number {
  return Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86400000);
}

export function isValidISODate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const { y, m, d } = parseISO(s);
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
}

const fmtDate = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" });
const fmtMonth = new Intl.DateTimeFormat("pt-BR", { month: "short", year: "2-digit", timeZone: "UTC" });
const fmtMonthLong = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
const fmtDay = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" });

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  return fmtDate.format(new Date(`${iso.slice(0, 10)}T00:00:00Z`));
}

export function formatMonth(iso: string, long = false): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  const out = (long ? fmtMonthLong : fmtMonth).format(d).replace(".", "");
  return out.charAt(0).toUpperCase() + out.slice(1);
}

export function formatDayMonth(iso: string): string {
  return fmtDay.format(new Date(`${iso.slice(0, 10)}T00:00:00Z`));
}

export function formatDateTime(ts: string | null | undefined, timeZone: string = DEFAULT_TZ): string {
  if (!ts) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone,
  }).format(new Date(ts));
}
