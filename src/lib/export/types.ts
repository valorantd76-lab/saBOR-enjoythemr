export type ColumnType = "text" | "money" | "date" | "number" | "percent";

export interface ReportColumn {
  key: string;
  label: string;
  type: ColumnType;
}

export interface ReportTable {
  title: string;
  subtitle: string;
  columns: ReportColumn[];
  rows: Record<string, string | number | null>[];
  totals?: Record<string, string | number | null>;
  summary?: { label: string; value: number; type: ColumnType }[];
}
