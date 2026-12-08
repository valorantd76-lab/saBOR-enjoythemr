import { z } from "zod";
import { color, email, money, optionalIsoDate, optionalText, optionalUuid, text, uuid } from "./common";

export const createClientSchema = z.object({
  full_name: text(120, "Nome"),
  email,
  plan_id: optionalUuid,
  method: z.enum(["invite", "temp_password"]),
});
export type CreateClientInput = z.input<typeof createClientSchema>;

export const updateClientSchema = z.object({
  id: uuid,
  full_name: text(120, "Nome"),
  phone: z
    .union([z.string().trim().max(30), z.null(), z.undefined()])
    .transform((v) => (v ? v : null)),
});
export type UpdateClientInput = z.input<typeof updateClientSchema>;

const limit = z
  .union([z.string(), z.number(), z.null(), z.undefined()])
  .transform((v, ctx) => {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0 || n > 1_000_000) {
      ctx.addIssue({ code: "custom", message: "Número inteiro ≥ 0 (vazio = ilimitado)" });
      return z.NEVER;
    }
    return n;
  });

export const planSchema = z.object({
  id: optionalUuid,
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]{2,40}$/, { message: "Use letras minúsculas, números e hífen (2 a 40)" }),
  name: text(60, "Nome"),
  description: optionalText(500),
  price: money({ allowZero: true, label: "o preço" }),
  billing_interval: z.enum(["monthly", "yearly"]),
  max_bank_accounts: limit,
  max_credit_cards: limit,
  max_transactions_per_month: limit,
  max_goals: limit,
  features: z
    .union([z.string(), z.null(), z.undefined()])
    .transform((v) =>
      (v ?? "")
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 30),
    ),
  is_active: z.boolean().default(true),
  sort_order: z.coerce.number().int().min(0).max(1000).default(0),
});
export type PlanInput = z.input<typeof planSchema>;

export const subscriptionSchema = z.object({
  user_id: uuid,
  plan_id: uuid,
  status: z.enum(["active", "past_due", "cancelled", "suspended"]),
  current_period_end: optionalIsoDate,
  notes: optionalText(500),
});
export type SubscriptionInput = z.input<typeof subscriptionSchema>;

export const settingsSchema = z.object({
  platform_name: text(60, "Nome da plataforma"),
  logo_url: z
    .union([z.string().trim(), z.null(), z.undefined()])
    .transform((v) => (v ? v : null))
    .refine((v) => v === null || /^https:\/\/[^\s"'<>]+$/.test(v) || /^\/[\w./-]+$/.test(v), {
      message: "Use uma URL https:// válida",
    }),
  primary_color: color,
  support_email: z
    .union([z.email({ message: "E-mail inválido" }), z.literal(""), z.null(), z.undefined()])
    .transform((v) => (v ? v : null)),
  support_phone: optionalText(30),
  website_url: z
    .union([z.string().trim(), z.null(), z.undefined()])
    .transform((v) => (v ? v : null))
    .refine((v) => v === null || /^https?:\/\/[^\s"'<>]+$/.test(v), { message: "URL inválida" }),
  address: optionalText(300),
  default_plan_id: optionalUuid,
  max_support_access_hours: z.coerce.number().int().min(1).max(168),
});
export type SettingsInput = z.input<typeof settingsSchema>;
