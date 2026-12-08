import { describe, expect, it } from "vitest";
import { addDays, addMonths, diffDays, endOfMonth, formatDate, isValidISODate, startOfMonth } from "@/lib/dates";
import { clampDay, invoiceClosingDate, invoiceDueDate, invoiceReferenceMonth, previewInstallments } from "@/lib/invoice";
import { previousPeriod, resolvePeriod } from "@/lib/periods";

describe("datas", () => {
  it("soma dias atravessando meses e anos", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDays("2024-03-01", -1)).toBe("2024-02-29");
  });
  it("soma meses ajustando o último dia", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2024-01-31", 1)).toBe("2024-02-29");
    expect(addMonths("2026-11-15", 3)).toBe("2027-02-15");
    expect(addMonths("2026-01-15", -1)).toBe("2025-12-15");
  });
  it("início/fim de mês, diferença e validação", () => {
    expect(startOfMonth("2026-02-17")).toBe("2026-02-01");
    expect(endOfMonth("2026-02-17")).toBe("2026-02-28");
    expect(diffDays("2026-03-01", "2026-02-01")).toBe(28);
    expect(isValidISODate("2026-02-29")).toBe(false);
    expect(isValidISODate("2024-02-29")).toBe(true);
    expect(isValidISODate("2026-13-01")).toBe(false);
    expect(isValidISODate("01/02/2026")).toBe(false);
    expect(formatDate("2026-12-08")).toBe("08/12/2026");
  });
});

describe("regras de fatura do cartão", () => {
  it("compras antes do fechamento ficam na fatura do mês; no dia ou depois, na próxima", () => {
    expect(invoiceReferenceMonth(10, "2026-12-09")).toBe("2026-12-01");
    expect(invoiceReferenceMonth(10, "2026-12-10")).toBe("2027-01-01");
    expect(invoiceReferenceMonth(10, "2026-12-31")).toBe("2027-01-01");
  });
  it("fechamento no dia 31 se ajusta a meses curtos", () => {
    expect(clampDay("2026-02-01", 31)).toBe("2026-02-28");
    expect(invoiceClosingDate(31, "2026-02-01")).toBe("2026-02-28");
    expect(invoiceReferenceMonth(31, "2026-02-27")).toBe("2026-02-01");
    expect(invoiceReferenceMonth(31, "2026-02-28")).toBe("2026-03-01");
  });
  it("vencimento depois do fechamento no mesmo mês; antes, no mês seguinte", () => {
    expect(invoiceDueDate(5, 15, "2026-12-01")).toBe("2026-12-15");
    expect(invoiceDueDate(25, 5, "2026-12-01")).toBe("2027-01-05");
  });
  it("prévia de parcelas: valores, meses de referência e vencimentos", () => {
    const p = previewInstallments({ totalCents: 100000, installments: 3, purchaseDate: "2026-12-20", closingDay: 10, dueDay: 20 });
    expect(p.map((i) => i.amountCents)).toEqual([33334, 33333, 33333]);
    expect(p.map((i) => i.referenceMonth)).toEqual(["2027-01-01", "2027-02-01", "2027-03-01"]);
    expect(p.map((i) => i.dueDate)).toEqual(["2027-01-20", "2027-02-20", "2027-03-20"]);
    expect(p.map((i) => i.date)).toEqual(["2026-12-20", "2027-01-20", "2027-02-20"]);
  });
});

describe("períodos dos filtros", () => {
  const today = "2026-12-08";
  it.each([
    ["today", "2026-12-08", "2026-12-08"],
    ["7d", "2026-12-02", "2026-12-08"],
    ["month", "2026-12-01", "2026-12-31"],
    ["last-month", "2026-11-01", "2026-11-30"],
    ["year", "2026-01-01", "2026-12-31"],
  ])("%s", (period, from, to) => {
    const p = resolvePeriod({ period }, today);
    expect([p.from, p.to]).toEqual([from, to]);
  });
  it("personalizado: valida, inverte datas trocadas e limita a 10 anos", () => {
    expect(resolvePeriod({ period: "custom", from: "2026-12-31", to: "2026-01-01" }, today)).toMatchObject({ from: "2026-01-01", to: "2026-12-31", bucket: "month" });
    expect(resolvePeriod({ period: "custom", from: "lixo", to: "2026-12-10" }, today)).toMatchObject({ from: "2026-12-01", to: "2026-12-10" });
    const long = resolvePeriod({ period: "custom", from: "1990-01-01", to: "2026-12-31" }, today);
    expect(diffDays(long.to, long.from)).toBeLessThanOrEqual(3660);
  });
  it("valor desconhecido cai em 'Este mês'", () => {
    expect(resolvePeriod({ period: "xyz" }, today).key).toBe("month");
  });
  it("período anterior para comparação", () => {
    expect(previousPeriod(resolvePeriod({ period: "month" }, today))).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(previousPeriod(resolvePeriod({ period: "7d" }, today))).toEqual({ from: "2026-11-25", to: "2026-12-01" });
    expect(previousPeriod(resolvePeriod({ period: "year" }, today))).toEqual({ from: "2025-01-01", to: "2025-12-31" });
  });
});
