/**
 * Espelho em TypeScript das regras de fatura do banco (usado em pré-visualizações).
 * A fonte da verdade é o banco: public.invoice_reference_month / invoice_due_date.
 */
import { addMonths, daysInMonth, parseISO, toISO } from "./dates";
import { splitInstallments } from "./money";

export function clampDay(monthISO: string, day: number): string {
  const { y, m } = parseISO(monthISO);
  return toISO(y, m, Math.min(day, daysInMonth(y, m)));
}

export function invoiceReferenceMonth(closingDay: number, dateISO: string): string {
  const { y, m } = parseISO(dateISO);
  const month = toISO(y, m, 1);
  const closing = clampDay(month, closingDay);
  return dateISO >= closing ? addMonths(month, 1) : month;
}

export function invoiceClosingDate(closingDay: number, referenceMonth: string): string {
  return clampDay(referenceMonth, closingDay);
}

export function invoiceDueDate(closingDay: number, dueDay: number, referenceMonth: string): string {
  return dueDay > closingDay ? clampDay(referenceMonth, dueDay) : clampDay(addMonths(referenceMonth, 1), dueDay);
}

export interface InstallmentPreview {
  number: number;
  amountCents: number;
  date: string;
  referenceMonth: string;
  dueDate: string;
}

export function previewInstallments(opts: {
  totalCents: number;
  installments: number;
  purchaseDate: string;
  closingDay: number;
  dueDay: number;
}): InstallmentPreview[] {
  const amounts = splitInstallments(opts.totalCents, opts.installments);
  const firstRef = invoiceReferenceMonth(opts.closingDay, opts.purchaseDate);
  return amounts.map((amountCents, i) => {
    const referenceMonth = addMonths(firstRef, i);
    return {
      number: i + 1,
      amountCents,
      date: addMonths(opts.purchaseDate, i),
      referenceMonth,
      dueDate: invoiceDueDate(opts.closingDay, opts.dueDay, referenceMonth),
    };
  });
}
