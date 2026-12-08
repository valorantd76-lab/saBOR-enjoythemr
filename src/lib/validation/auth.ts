import { z } from "zod";
import { email, password, text } from "./common";

export const loginSchema = z.object({
  email,
  password: z.string().min(1, { message: "Informe a senha" }).max(200),
});
export type LoginInput = z.input<typeof loginSchema>;

export const forgotPasswordSchema = z.object({ email });

export const setPasswordSchema = z
  .object({ password, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { message: "As senhas não conferem", path: ["confirm"] });
export type SetPasswordInput = z.input<typeof setPasswordSchema>;

export const changePasswordSchema = z
  .object({ current: z.string().min(1, { message: "Informe a senha atual" }), password, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { message: "As senhas não conferem", path: ["confirm"] })
  .refine((v) => v.password !== v.current, { message: "A nova senha deve ser diferente da atual", path: ["password"] });
export type ChangePasswordInput = z.input<typeof changePasswordSchema>;

export const profileSchema = z.object({
  full_name: text(120, "Nome"),
  phone: z
    .union([z.string().trim().max(30), z.null(), z.undefined()])
    .transform((v) => (v ? v : null)),
  timezone: z
    .string()
    .min(1)
    .max(64)
    .refine((tz) => {
      try {
        new Intl.DateTimeFormat("pt-BR", { timeZone: tz });
        return true;
      } catch {
        return false;
      }
    }, { message: "Fuso horário inválido" }),
});

export const TIMEZONES = [
  { value: "America/Sao_Paulo", label: "Brasília (SP, RJ, MG, Sul, GO, DF…)" },
  { value: "America/Bahia", label: "Bahia" },
  { value: "America/Fortaleza", label: "Fortaleza (CE, RN, PB, PI, MA)" },
  { value: "America/Recife", label: "Recife (PE)" },
  { value: "America/Maceio", label: "Maceió (AL, SE)" },
  { value: "America/Belem", label: "Belém (PA, AP)" },
  { value: "America/Araguaina", label: "Tocantins" },
  { value: "America/Cuiaba", label: "Cuiabá (MT)" },
  { value: "America/Campo_Grande", label: "Campo Grande (MS)" },
  { value: "America/Manaus", label: "Manaus (AM)" },
  { value: "America/Porto_Velho", label: "Porto Velho (RO)" },
  { value: "America/Boa_Vista", label: "Boa Vista (RR)" },
  { value: "America/Rio_Branco", label: "Rio Branco (AC)" },
  { value: "America/Noronha", label: "Fernando de Noronha" },
  { value: "Europe/Lisbon", label: "Lisboa" },
  { value: "UTC", label: "UTC" },
] as const;
export type ProfileInput = z.input<typeof profileSchema>;

export const supportGrantSchema = z.object({
  // o limite efetivo é o configurado pelo administrador (validado também no banco)
  reason: text(500, "Motivo"),
  hours: z.coerce.number().int().min(1).max(168),
});
export type SupportGrantInput = z.input<typeof supportGrantSchema>;
