import { describe, expect, it } from "vitest";
import { sanitizeCell, toCSV } from "@/lib/export/csv";
import { toXLSX } from "@/lib/export/xlsx";
import { toPDF } from "@/lib/export/pdf";
import type { ReportTable } from "@/lib/export/types";
import { parseTransactionFilters } from "@/lib/validation/filters";
import { changePasswordSchema, profileSchema } from "@/lib/validation/auth";
import { createClientSchema, planSchema, settingsSchema } from "@/lib/validation/admin";
import { password } from "@/lib/validation/common";

const report: ReportTable = {
  title: "Lançamentos",
  subtitle: "Período: 01/12/2026 a 31/12/2026",
  columns: [
    { key: "date", label: "Data", type: "date" },
    { key: "description", label: "Descrição", type: "text" },
    { key: "amount", label: "Valor", type: "money" },
  ],
  rows: [
    { date: "2026-12-05", description: "Mercado; feira", amount: -12345 },
    { date: "2026-12-06", description: '=HYPERLINK("http://x")', amount: 250000 },
  ],
  totals: { date: null, description: "Total", amount: 237655 },
};

describe("exportação CSV", () => {
  it("usa BOM, ponto e vírgula, vírgula decimal e aspas quando necessário", () => {
    const csv = toCSV(report);
    expect(csv.startsWith("﻿")).toBe(true);
    const lines = csv.slice(1).trim().split("\r\n");
    expect(lines[0]).toBe("Data;Descrição;Valor");
    expect(lines[1]).toBe('05/12/2026;"Mercado; feira";-123,45');
    expect(lines[3]).toBe(";Total;2376,55");
  });
  it("neutraliza injeção de fórmulas", () => {
    expect(toCSV(report)).toContain(`"'=HYPERLINK(""http://x"")"`);
    expect(sanitizeCell("+1")).toBe("'+1");
    expect(sanitizeCell("@cmd")).toBe("'@cmd");
    expect(sanitizeCell("normal")).toBe("normal");
  });
});

describe("exportação Excel e PDF", () => {
  it("gera um XLSX válido (zip)", async () => {
    const buf = await toXLSX(report, "Teste");
    expect(buf.subarray(0, 2).toString()).toBe("PK");
  });
  it("gera um PDF válido", () => {
    const buf = toPDF(report, "Teste", "08/12/2026 10:00");
    expect(buf.subarray(0, 4).toString()).toBe("%PDF");
  });
});

describe("validação", () => {
  it("senha forte", () => {
    expect(password.safeParse("Abcdef12").success).toBe(true);
    expect(password.safeParse("abcdefgh").success).toBe(false);
    expect(password.safeParse("ABCDEFG1").success).toBe(false);
    expect(password.safeParse("Ab1").success).toBe(false);
  });
  it("troca de senha exige confirmação e senha diferente da atual", () => {
    expect(changePasswordSchema.safeParse({ current: "Velha-123", password: "Nova-12345", confirm: "Nova-12345" }).success).toBe(true);
    expect(changePasswordSchema.safeParse({ current: "Velha-123", password: "Nova-12345", confirm: "Outra-1234" }).success).toBe(false);
    expect(changePasswordSchema.safeParse({ current: "Igual-1234", password: "Igual-1234", confirm: "Igual-1234" }).success).toBe(false);
  });
  it("perfil aceita apenas fusos horários válidos", () => {
    expect(profileSchema.safeParse({ full_name: "Ana", timezone: "America/Manaus" }).success).toBe(true);
    expect(profileSchema.safeParse({ full_name: "Ana", timezone: "Lua/Base" }).success).toBe(false);
  });
  it("criação de cliente e plano", () => {
    expect(createClientSchema.safeParse({ full_name: "Ana", email: "ana@example.com", method: "invite" }).success).toBe(true);
    expect(createClientSchema.safeParse({ full_name: "Ana", email: "não-é-email", method: "invite" }).success).toBe(false);
    const plan = planSchema.parse({ slug: "pro", name: "Pro", price: "49,90", billing_interval: "monthly", max_bank_accounts: "", max_goals: "3", features: "A\n\nB " });
    expect(plan).toMatchObject({ price: 4990, max_bank_accounts: null, max_goals: 3, features: ["A", "B"] });
    expect(planSchema.safeParse({ slug: "Com Espaço", name: "X", price: "1", billing_interval: "monthly" }).success).toBe(false);
  });
  it("configurações rejeitam URLs perigosas", () => {
    const base = { platform_name: "X", primary_color: "#112233", max_support_access_hours: 24 };
    expect(settingsSchema.safeParse({ ...base, logo_url: "javascript:alert(1)" }).success).toBe(false);
    expect(settingsSchema.safeParse({ ...base, logo_url: "https://cdn.example.com/logo.png" }).success).toBe(true);
    expect(settingsSchema.safeParse({ ...base, max_support_access_hours: 500 }).success).toBe(false);
  });
  it("filtros da URL ignoram valores inválidos", () => {
    const f = parseTransactionFilters({ tipo: "hack", conta: "1; drop table", ordem: "x", page: "-5", q: "  mercado " }, "2026-12-08");
    expect(f.type).toBeNull();
    expect(f.accountId).toBeNull();
    expect(f.sort).toBe("date");
    expect(f.page).toBe(1);
  });
});
