"use client";

import * as DM from "@radix-ui/react-dropdown-menu";
import { Download, FileSpreadsheet, FileText, Sheet } from "lucide-react";
import { buttonClasses } from "@/components/ui/button";

/** Links de exportação: o servidor gera o arquivo respeitando os mesmos filtros da tela. */
export function ExportMenu({ report, query }: { report: string; query: string }) {
  const href = (format: string) => {
    const sp = new URLSearchParams(query);
    sp.set("report", report);
    sp.set("format", format);
    sp.delete("page");
    return `/api/export?${sp.toString()}`;
  };
  return (
    <DM.Root>
      <DM.Trigger className={buttonClasses("outline")} aria-label="Exportar">
        <Download className="h-4 w-4" /> Exportar
      </DM.Trigger>
      <DM.Portal>
        <DM.Content align="end" sideOffset={6} className="z-50 w-48 rounded-xl border border-border bg-surface p-1.5 shadow-xl animate-fade-in">
          {[
            { f: "pdf", label: "PDF", Icon: FileText },
            { f: "xlsx", label: "Excel (.xlsx)", Icon: FileSpreadsheet },
            { f: "csv", label: "CSV", Icon: Sheet },
          ].map(({ f, label, Icon }) => (
            <DM.Item key={f} asChild>
              <a href={href(f)} download className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm outline-none hover:bg-surface-2 focus:bg-surface-2">
                <Icon className="h-4 w-4 text-muted" /> {label}
              </a>
            </DM.Item>
          ))}
        </DM.Content>
      </DM.Portal>
    </DM.Root>
  );
}
