import { NextResponse, type NextRequest } from "next/server";
import { actionClient } from "@/server/auth/session";
import { createSupabaseServerClient } from "@/server/supabase/server";
import { buildReport, isReportKey } from "@/server/reports/build";
import { parseBillFilters } from "@/server/queries/bills";
import { getPlatformSettings } from "@/server/queries/platform";
import { parseTransactionFilters } from "@/lib/validation/filters";
import { formatDateTime, todayISO } from "@/lib/dates";
import { toCSV } from "@/lib/export/csv";
import { toXLSX } from "@/lib/export/xlsx";
import { toPDF } from "@/lib/export/pdf";

/** Exporta relatórios (PDF, Excel, CSV) aplicando exatamente os filtros recebidos. */
export async function GET(req: NextRequest) {
  const session = await actionClient();
  if (!session) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });

  const sp = Object.fromEntries(req.nextUrl.searchParams.entries());
  const report = sp.report;
  const format = sp.format;
  if (!isReportKey(report) || !["csv", "xlsx", "pdf"].includes(format ?? "")) {
    return NextResponse.json({ error: "Parâmetros inválidos" }, { status: 400 });
  }
  const today = todayISO(session.profile.timezone);
  const filters = parseTransactionFilters(sp, today);
  const supabase = await createSupabaseServerClient();
  let accountName: string | null = null;
  if (filters.accountId) {
    const { data } = await supabase.from("bank_accounts").select("name").eq("id", filters.accountId).maybeSingle();
    accountName = data?.name ?? null;
  }
  const billFilters = report === "bills" ? parseBillFilters({ ...sp, status: sp.status ?? "all" }, today) : undefined;
  const table = await buildReport(supabase, report, filters, { billFilters, today, accountName });
  const settings = await getPlatformSettings();
  const base = `${report}-${filters.period.from}_${filters.period.to}`;

  if (format === "csv") {
    return new NextResponse(toCSV(table), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${base}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }
  if (format === "xlsx") {
    const buf = await toXLSX(table, settings.platform_name);
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${base}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  }
  const pdf = toPDF(table, settings.platform_name, formatDateTime(new Date().toISOString(), session.profile.timezone));
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${base}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
