/**
 * Dinheiro é sempre manipulado em CENTAVOS inteiros. Nunca use ponto flutuante
 * para somar valores; converta para centavos na entrada e formate só na saída.
 */

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function formatCents(cents: number | bigint | string | null | undefined): string {
  const n = Number(cents ?? 0);
  // divisão só para exibição (inteiro / 100 é representado sem perda para valores < 2^53)
  return brl.format(n / 100).replace(/ /g, " ");
}

/** Formata sem o símbolo de moeda (ex.: 1.234,56). */
export function formatCentsPlain(cents: number | null | undefined): string {
  const n = Number(cents ?? 0);
  const sign = n < 0 ? "-" : "";
  const abs = Math.abs(n);
  const int = Math.floor(abs / 100).toLocaleString("pt-BR");
  const dec = String(abs % 100).padStart(2, "0");
  return `${sign}${int},${dec}`;
}

/**
 * Converte texto digitado (pt-BR ou en) em centavos, sem ponto flutuante.
 * Aceita "1.234,56", "1234,5", "1234.56", "R$ 10", "-3,00". Retorna null se inválido.
 */
export function parseMoneyToCents(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  if (typeof input === "number") {
    if (!Number.isFinite(input)) return null;
    return Math.round(input * 100);
  }
  let s = input.trim().replace(/R\$\s?/i, "").replace(/\s/g, "");
  if (!s) return null;
  let negative = false;
  if (s.startsWith("-")) {
    negative = true;
    s = s.slice(1);
  }
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  let intPart: string;
  let decPart = "";
  if (lastComma > -1 && lastComma > lastDot) {
    // vírgula decimal (pt-BR); pontos são milhares
    intPart = s.slice(0, lastComma).replace(/\./g, "");
    decPart = s.slice(lastComma + 1);
  } else if (lastDot > -1) {
    const after = s.slice(lastDot + 1);
    const dots = (s.match(/\./g) ?? []).length;
    if (lastComma === -1 && (dots > 1 || after.length === 3)) {
      // "1.234" ou "1.234.567" → milhares
      intPart = s.replace(/\./g, "");
    } else {
      intPart = s.slice(0, lastDot).replace(/,/g, "");
      decPart = after;
    }
  } else {
    intPart = s;
  }
  if (!/^\d+$/.test(intPart || "0") || !/^\d*$/.test(decPart) || decPart.length > 2) return null;
  const cents = Number(intPart || "0") * 100 + Number((decPart + "00").slice(0, 2));
  if (!Number.isSafeInteger(cents)) return null;
  return negative ? -cents : cents;
}

/** Divide um total em N parcelas inteiras; o resto vai 1 centavo para as primeiras. */
export function splitInstallments(totalCents: number, count: number): number[] {
  if (!Number.isInteger(totalCents) || !Number.isInteger(count) || count < 1) {
    throw new Error("Parâmetros de parcelamento inválidos");
  }
  const base = Math.floor(totalCents / count);
  const rem = totalCents - base * count;
  return Array.from({ length: count }, (_, i) => base + (i < rem ? 1 : 0));
}

export function sumCents(values: Array<number | string | null | undefined>): number {
  return values.reduce<number>((acc, v) => acc + Number(v ?? 0), 0);
}

/** Variação percentual entre dois valores (null quando a base é zero). */
export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return ((current - previous) / Math.abs(previous)) * 100;
}
