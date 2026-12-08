import type { HTMLAttributes, ThHTMLAttributes, TdHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/** Tabela que vira lista de cartões no celular: use <Td label="..."> para o rótulo móvel. */
export function Table({ className, ...props }: HTMLAttributes<HTMLTableElement>) {
  return (
    <div className="w-full overflow-x-auto">
      <table className={cn("w-full text-sm", className)} {...props} />
    </div>
  );
}

export function THead({ className, ...props }: HTMLAttributes<HTMLTableSectionElement>) {
  return <thead className={cn("hidden md:table-header-group", className)} {...props} />;
}

export function Th({ className, ...props }: ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      className={cn("border-b border-border px-4 py-2.5 text-left text-xs font-medium tracking-wide text-muted uppercase", className)}
      {...props}
    />
  );
}

export function Tr({ className, ...props }: HTMLAttributes<HTMLTableRowElement>) {
  return (
    <tr
      className={cn(
        "flex flex-col gap-1 border-b border-border px-4 py-3 last:border-0 md:table-row md:p-0 hover:bg-surface-2/50 transition-colors",
        className,
      )}
      {...props}
    />
  );
}

export function Td({ className, label, ...props }: TdHTMLAttributes<HTMLTableCellElement> & { label?: string }) {
  return (
    <td
      data-label={label}
      className={cn(
        "flex items-center justify-between gap-3 md:table-cell md:px-4 md:py-3 align-middle",
        label && "before:text-xs before:text-muted before:content-[attr(data-label)] md:before:content-none",
        className,
      )}
      {...props}
    />
  );
}
