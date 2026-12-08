import type { ReportTable } from "./types";

/** Neutraliza injeção de fórmulas em planilhas (=, +, -, @ no início). */
export function sanitizeCell(v: string): string {
  return /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
}

function cell(value: unknown, type: string): string {
  if (value === null || value === undefined) return "";
  if (type === "money") {
    const n = Number(value);
    const sign = n < 0 ? "-" : "";
    const abs = Math.abs(n);
    return `${sign}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, "0")}`;
  }
  if (type === "date" && typeof value === "string") {
    const [y, m, d] = value.slice(0, 10).split("-");
    return `${d}/${m}/${y}`;
  }
  if (type === "percent") return `${Number(value).toFixed(1).replace(".", ",")}%`;
  return sanitizeCell(String(value));
}

const quote = (s: string) => (/[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/** CSV no padrão brasileiro (separador ;, decimal com vírgula, BOM UTF-8 para o Excel). */
export function toCSV(report: ReportTable): string {
  const lines = [report.columns.map((c) => quote(c.label)).join(";")];
  for (const row of report.rows) {
    lines.push(report.columns.map((c) => quote(cell(row[c.key], c.type))).join(";"));
  }
  if (report.totals) {
    lines.push(report.columns.map((c) => quote(cell(report.totals![c.key], c.type))).join(";"));
  }
  return `﻿${lines.join("\r\n")}\r\n`;
}
