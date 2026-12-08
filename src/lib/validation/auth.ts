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
  timezone: z.string().min(1).max(64),
});
export type ProfileInput = z.input<typeof profileSchema>;

export const supportGrantSchema = z.object({
  reason: text(500, "Motivo"),
  hours: z.coerce.number().int().min(1).max(168),
});
export type SupportGrantInput = z.input<typeof supportGrantSchema>;
