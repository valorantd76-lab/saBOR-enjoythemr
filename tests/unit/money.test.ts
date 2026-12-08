import { describe, expect, it } from "vitest";
import { formatCents, formatCentsPlain, parseMoneyToCents, percentChange, splitInstallments, sumCents } from "@/lib/money";

const nb = (s: string) => s.replace(/ /g, " ");

describe("parseMoneyToCents", () => {
  it.each([
    ["1.234,56", 123456],
    ["1234,5", 123450],
    ["1234.56", 123456],
    ["R$ 10", 1000],
    ["R$10,00", 1000],
    ["0,01", 1],
    ["1.234", 123400],
    ["1.234.567,89", 123456789],
    ["-3,00", -300],
    [" 2500 ", 250000],
    [12.34, 1234],
  ])("%s → %i centavos", (input, cents) => {
    expect(parseMoneyToCents(input as string)).toBe(cents);
  });

  it.each(["", "abc", "1,234,5", "12,345", "1.2.3,4,5", "--1", null, undefined, Number.NaN])("rejeita %s", (input) => {
    expect(parseMoneyToCents(input as string)).toBeNull();
  });

  it("não sofre erro de ponto flutuante (0,1 + 0,2)", () => {
    expect(parseMoneyToCents("0,1")! + parseMoneyToCents("0,2")!).toBe(30);
  });
});

describe("formatação", () => {
  it("formata em reais", () => {
    expect(nb(formatCents(123456))).toBe("R$ 1.234,56");
    expect(nb(formatCents(-5))).toBe("-R$ 0,05");
    expect(nb(formatCents("100"))).toBe("R$ 1,00");
  });
  it("formata sem símbolo, ida e volta com o parser", () => {
    for (const c of [0, 1, 99, 100, 123456, -98765, 100000000]) {
      expect(parseMoneyToCents(formatCentsPlain(c))).toBe(c);
    }
    expect(formatCentsPlain(123456)).toBe("1.234,56");
  });
});

describe("splitInstallments", () => {
  it("distribui o resto de 1 centavo nas primeiras parcelas", () => {
    expect(splitInstallments(100000, 3)).toEqual([33334, 33333, 33333]);
    expect(splitInstallments(1000, 4)).toEqual([250, 250, 250, 250]);
    expect(splitInstallments(5, 3)).toEqual([2, 2, 1]);
  });
  it("a soma das parcelas é sempre o total", () => {
    for (let total = 1; total < 5000; total += 37) {
      for (let n = 1; n <= 24; n++) expect(sumCents(splitInstallments(total, n))).toBe(total);
    }
  });
  it("valida parâmetros", () => {
    expect(() => splitInstallments(100, 0)).toThrow();
    expect(() => splitInstallments(10.5, 2)).toThrow();
  });
});

describe("percentChange", () => {
  it("calcula variação e trata base zero", () => {
    expect(percentChange(150, 100)).toBeCloseTo(50);
    expect(percentChange(50, 100)).toBeCloseTo(-50);
    expect(percentChange(100, 0)).toBeNull();
    expect(percentChange(0, 0)).toBe(0);
    expect(percentChange(-50, -100)).toBeCloseTo(50);
  });
});
