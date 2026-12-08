import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import type { ReportTable } from "./types";
import { formatCents } from "../money";
import { formatDate } from "../dates";

function fmt(v: unknown, type: string): string {
  if (v === null || v === undefined || v === "") return "";
  if (type === "money") return formatCents(Number(v));
  if (type === "date") return formatDate(String(v));
  if (type === "percent") return `${Number(v).toFixed(1).replace(".", ",")}%`;
  return String(v);
}

export function toPDF(report: ReportTable, platformName: string, generatedAt: string): Buffer {
  const wide = report.columns.length > 5;
  const doc = new jsPDF({ orientation: wide ? "landscape" : "portrait", unit: "pt", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text(report.title, 40, 48);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(113, 113, 122);
  doc.text(`${platformName} · ${report.subtitle}`, 40, 64);
  let y = 84;
  if (report.summary?.length) {
    doc.setTextColor(10, 10, 11);
    const colW = (pageW - 80) / Math.min(4, report.summary.length);
    report.summary.forEach((s, i) => {
      const x = 40 + (i % 4) * colW;
      const yy = y + Math.floor(i / 4) * 34;
      doc.setFontSize(8);
      doc.setTextColor(113, 113, 122);
      doc.text(s.label, x, yy);
      doc.setFontSize(12);
      doc.setTextColor(10, 10, 11);
      doc.text(fmt(s.value, s.type), x, yy + 15);
    });
    y += Math.ceil(report.summary.length / 4) * 34 + 6;
  }
  autoTable(doc, {
    startY: y,
    head: [report.columns.map((c) => c.label)],
    body: report.rows.map((r) => report.columns.map((c) => fmt(r[c.key], c.type))),
    foot: report.totals ? [report.columns.map((c) => fmt(report.totals![c.key], c.type))] : undefined,
    styles: { fontSize: 8, cellPadding: 4 },
    headStyles: { fillColor: [79, 70, 229], textColor: 255 },
    footStyles: { fillColor: [244, 244, 245], textColor: 10, fontStyle: "bold" },
    columnStyles: Object.fromEntries(
      report.columns.map((c, i) => [i, { halign: c.type === "text" ? "left" : "right" }]),
    ),
    margin: { left: 40, right: 40 },
    didDrawPage: () => {
      const h = doc.internal.pageSize.getHeight();
      doc.setFontSize(7);
      doc.setTextColor(150);
      doc.text(`Gerado em ${generatedAt}`, 40, h - 20);
      doc.text(`Página ${doc.getNumberOfPages()}`, pageW - 80, h - 20);
    },
  });
  return Buffer.from(doc.output("arraybuffer"));
}
