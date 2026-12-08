import { z } from "zod";
import { isValidISODate } from "../dates";
import { parseMoneyToCents } from "../money";

export const uuid = z.uuid({ message: "Identificador inválido" });
export const optionalUuid = z
  .union([z.uuid(), z.literal(""), z.null(), z.undefined()])
  .transform((v) => (v ? v : null));

export const isoDate = z
  .string({ message: "Informe a data" })
  .refine(isValidISODate, { message: "Data inválida" });

export const optionalIsoDate = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || isValidISODate(v), { message: "Data inválida" });

export const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, { message: "Cor inválida" });

export const text = (max: number, label = "Campo") =>
  z
    .string({ message: `${label} é obrigatório` })
    .trim()
    .min(1, { message: `${label} é obrigatório` })
    .max(max, { message: `${label} deve ter no máximo ${max} caracteres` });

export const optionalText = (max: number) =>
  z
    .union([z.string(), z.null(), z.undefined()])
    .transform((v) => (v ? v.trim() : ""))
    .refine((v) => v.length <= max, { message: `Máximo de ${max} caracteres` })
    .transform((v) => (v ? v : null));

/** Valor monetário digitado como texto ("1.234,56"). Valida e converte para centavos. */
export const money = (opts: { allowZero?: boolean; allowNegative?: boolean; label?: string } = {}) =>
  z
    .union([z.string(), z.number()], { message: `Informe ${opts.label ?? "o valor"}` })
    .transform((v, ctx) => {
      const cents = parseMoneyToCents(typeof v === "number" ? String(v).replace(".", ",") : v);
      if (cents === null) {
        ctx.addIssue({ code: "custom", message: "Valor inválido" });
        return z.NEVER;
      }
      if (!opts.allowNegative && cents < 0) {
        ctx.addIssue({ code: "custom", message: "O valor não pode ser negativo" });
        return z.NEVER;
      }
      if (!opts.allowZero && cents === 0) {
        ctx.addIssue({ code: "custom", message: "O valor deve ser maior que zero" });
        return z.NEVER;
      }
      if (Math.abs(cents) > 99_999_999_999_99) {
        ctx.addIssue({ code: "custom", message: "Valor muito alto" });
        return z.NEVER;
      }
      return cents;
    });

export const email = z
  .string({ message: "Informe o e-mail" })
  .trim()
  .toLowerCase()
  .pipe(z.email({ message: "E-mail inválido" }).max(254));

export const password = z
  .string({ message: "Informe a senha" })
  .min(8, { message: "A senha deve ter pelo menos 8 caracteres" })
  .max(72, { message: "A senha deve ter no máximo 72 caracteres" })
  .refine((v) => /[a-z]/.test(v) && /[A-Z]/.test(v) && /\d/.test(v), {
    message: "Use letras maiúsculas, minúsculas e números",
  });
