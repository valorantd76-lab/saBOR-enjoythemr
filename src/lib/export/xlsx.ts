import ExcelJS from "exceljs";
import type { ReportTable } from "./types";
import { sanitizeCell } from "./csv";

export async function toXLSX(report: ReportTable, platformName: string): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = platformName;
  wb.created = new Date();
  const ws = wb.addWorksheet(report.title.slice(0, 31).replace(/[\\/*?:[\]]/g, " "));
  ws.addRow([report.title]).font = { bold: true, size: 14 };
  ws.addRow([report.subtitle]).font = { color: { argb: "FF71717A" } };
  if (report.summary?.length) {
    for (const s of report.summary) {
      const r = ws.addRow([s.label, s.type === "money" ? s.value / 100 : s.value]);
      if (s.type === "money") r.getCell(2).numFmt = '"R$" #,##0.00;[Red]-"R$" #,##0.00';
    }
  }
  ws.addRow([]);
  const header = ws.addRow(report.columns.map((c) => c.label));
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.eachCell((c) => {
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF4F46E5" } };
  });
  const toValue = (v: unknown, type: string) => {
    if (v === null || v === undefined) return null;
    if (type === "money") return Number(v) / 100;
    if (type === "date" && typeof v === "string") return new Date(`${v.slice(0, 10)}T12:00:00Z`);
    if (type === "number" || type === "percent") return Number(v);
    return sanitizeCell(String(v));
  };
  const addData = (row: Record<string, unknown>, bold = false) => {
    const r = ws.addRow(report.columns.map((c) => toValue(row[c.key], c.type)));
    report.columns.forEach((c, i) => {
      const cell = r.getCell(i + 1);
      if (c.type === "money") cell.numFmt = '"R$" #,##0.00;[Red]-"R$" #,##0.00';
      if (c.type === "date") cell.numFmt = "dd/mm/yyyy";
      if (c.type === "percent") cell.numFmt = '0.0"%"';
    });
    if (bold) r.font = { bold: true };
  };
  for (const row of report.rows) addData(row);
  if (report.totals) addData(report.totals, true);
  report.columns.forEach((c, i) => {
    ws.getColumn(i + 1).width = c.type === "text" ? 34 : c.type === "money" ? 16 : 13;
  });
  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}
