"use client";

import { forwardRef } from "react";
import { Input } from "./input";
import { formatCentsPlain, parseMoneyToCents } from "@/lib/money";

/** Campo monetário (texto pt-BR). Reformata ao sair do campo: "1234,5" → "1.234,50". */
export const MoneyInput = forwardRef<
  HTMLInputElement,
  { value: string; onChange: (v: string) => void; onBlur?: () => void; id?: string; allowNegative?: boolean; invalid?: boolean; name?: string }
>(function MoneyInput({ value, onChange, onBlur, id, allowNegative, invalid, name }, ref) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted">R$</span>
      <Input
        ref={ref}
        id={id}
        name={name}
        inputMode="decimal"
        autoComplete="off"
        placeholder="0,00"
        className="pl-9 tabular"
        aria-invalid={invalid || undefined}
        value={value}
        onChange={(e) => {
          const v = e.target.value.replace(allowNegative ? /[^\d.,-]/g : /[^\d.,]/g, "");
          onChange(v);
        }}
        onBlur={() => {
          const cents = parseMoneyToCents(value);
          if (cents !== null) onChange(formatCentsPlain(cents));
          onBlur?.();
        }}
      />
    </div>
  );
});
