import { z } from "zod";
import { color, isoDate, money, optionalIsoDate, optionalText, optionalUuid, text, uuid } from "./common";

export const transactionTypes = ["income", "expense"] as const;
export const paymentMethods = ["cash", "pix", "debit_card", "credit_card", "bank_transfer", "boleto", "other"] as const;

export const transactionSchema = z.object({
  type: z.enum(transactionTypes, { message: "Selecione o tipo" }),
  description: text(140, "Descrição"),
  amount: money(),
  date: isoDate,
  category_id: optionalUuid,
  account_id: uuid,
  status: z.enum(["paid", "pending"]).default("paid"),
  payment_method: z
    .union([z.enum(paymentMethods), z.literal(""), z.null(), z.undefined()])
    .transform((v) => (v ? v : null)),
  notes: optionalText(1000),
});
export type TransactionInput = z.input<typeof transactionSchema>;

export const bankAccountSchema = z.object({
  name: text(80, "Nome"),
  bank: optionalText(80),
  type: z.enum(["checking", "savings", "investment", "wallet", "other"]),
  initial_balance: money({ allowZero: true, allowNegative: true, label: "o saldo inicial" }),
  color,
});
export type BankAccountInput = z.input<typeof bankAccountSchema>;

export const transferSchema = z
  .object({
    from_account_id: uuid,
    to_account_id: uuid,
    amount: money(),
    date: isoDate,
    description: optionalText(140),
  })
  .refine((v) => v.from_account_id !== v.to_account_id, {
    message: "Escolha contas diferentes",
    path: ["to_account_id"],
  });
export type TransferInput = z.input<typeof transferSchema>;

const day = z.coerce
  .number({ message: "Informe o dia" })
  .int()
  .min(1, { message: "Dia entre 1 e 31" })
  .max(31, { message: "Dia entre 1 e 31" });

export const creditCardSchema = z.object({
  name: text(60, "Nome"),
  brand: optionalText(40),
  last_digits: z
    .union([z.string().regex(/^\d{4}$/, { message: "Informe 4 dígitos" }), z.literal(""), z.null(), z.undefined()])
    .transform((v) => (v ? v : null)),
  limit: money({ allowZero: true, label: "o limite" }),
  closing_day: day,
  due_day: day,
  color,
  default_account_id: optionalUuid,
});
export type CreditCardInput = z.input<typeof creditCardSchema>;

export const cardPurchaseSchema = z.object({
  card_id: uuid,
  description: text(140, "Descrição"),
  amount: money(),
  installments: z.coerce.number().int().min(1, { message: "Mínimo 1" }).max(48, { message: "Máximo 48 parcelas" }),
  purchase_date: isoDate,
  category_id: optionalUuid,
  notes: optionalText(1000),
});
export type CardPurchaseInput = z.input<typeof cardPurchaseSchema>;

export const invoicePaymentSchema = z.object({
  invoice_id: uuid,
  account_id: uuid,
  amount: money(),
  payment_date: isoDate,
  notes: optionalText(500),
});
export type InvoicePaymentInput = z.input<typeof invoicePaymentSchema>;

export const billSchema = z
  .object({
    kind: z.enum(["payable", "receivable"]),
    description: text(140, "Descrição"),
    amount: money(),
    due_date: isoDate,
    category_id: optionalUuid,
    account_id: optionalUuid,
    recurrence: z.enum(["none", "weekly", "monthly", "yearly"]).default("none"),
    recurrence_end_date: optionalIsoDate,
    reminder_days_before: z.coerce.number().int().min(0).max(60).default(3),
    notes: optionalText(1000),
  })
  .refine((v) => !v.recurrence_end_date || v.recurrence_end_date >= v.due_date, {
    message: "O fim da recorrência deve ser após o vencimento",
    path: ["recurrence_end_date"],
  });
export type BillInput = z.input<typeof billSchema>;

export const payBillSchema = z.object({
  bill_id: uuid,
  account_id: uuid,
  amount: money(),
  paid_date: isoDate,
  payment_method: z
    .union([z.enum(paymentMethods), z.literal(""), z.null(), z.undefined()])
    .transform((v) => (v ? v : null)),
});
export type PayBillInput = z.input<typeof payBillSchema>;

export const categorySchema = z.object({
  name: text(60, "Nome"),
  type: z.enum(transactionTypes),
  color,
});
export type CategoryInput = z.input<typeof categorySchema>;

export const budgetSchema = z.object({
  category_id: optionalUuid,
  month: isoDate.refine((v) => v.endsWith("-01"), { message: "Use o primeiro dia do mês" }),
  amount: money(),
  alert_threshold: z.coerce.number().int().min(1).max(100).default(80),
});
export type BudgetInput = z.input<typeof budgetSchema>;

export const goalSchema = z.object({
  name: text(80, "Nome"),
  target: money({ label: "o valor desejado" }),
  deadline: optionalIsoDate,
  color,
  notes: optionalText(1000),
});
export type GoalInput = z.input<typeof goalSchema>;

export const goalContributionSchema = z.object({
  goal_id: uuid,
  amount: money({ allowNegative: true }),
  date: isoDate,
  notes: optionalText(300),
});
export type GoalContributionInput = z.input<typeof goalContributionSchema>;
