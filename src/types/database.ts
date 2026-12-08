/** Tipos das linhas do banco (espelham supabase/migrations). Valores monetários em centavos. */

export type Role = "super_admin" | "client";
export type UserStatus = "active" | "suspended";
export type TxType = "income" | "expense";
export type TxStatus = "paid" | "pending";

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  role: Role;
  status: UserStatus;
  must_change_password: boolean;
  timezone: string;
  last_sign_in_at: string | null;
  suspended_at: string | null;
  suspended_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface BankAccount {
  id: string;
  owner_id: string;
  name: string;
  bank: string | null;
  type: "checking" | "savings" | "investment" | "wallet" | "other";
  initial_balance_cents: number;
  color: string;
  is_archived: boolean;
  created_at: string;
}

export interface BankAccountWithBalance extends BankAccount {
  current_balance_cents: number;
  projected_balance_cents: number;
}

export interface Category {
  id: string;
  owner_id: string;
  name: string;
  type: TxType;
  color: string;
  icon: string | null;
  is_active: boolean;
}

export interface Transaction {
  id: string;
  owner_id: string;
  type: TxType;
  description: string;
  amount_cents: number;
  date: string;
  category_id: string | null;
  account_id: string | null;
  card_id: string | null;
  invoice_id: string | null;
  purchase_id: string | null;
  installment_number: number | null;
  installment_total: number | null;
  bill_id: string | null;
  status: TxStatus;
  payment_method: string | null;
  notes: string | null;
  created_at: string;
}

export interface CreditCard {
  id: string;
  owner_id: string;
  name: string;
  brand: string | null;
  last_digits: string | null;
  limit_cents: number;
  closing_day: number;
  due_day: number;
  color: string;
  default_account_id: string | null;
  is_archived: boolean;
}

export interface CreditCardView extends CreditCard {
  used_cents: number;
  available_cents: number;
  current_reference_month: string;
}

export interface CardInvoiceView {
  id: string;
  card_id: string;
  reference_month: string;
  closing_date: string;
  due_date: string;
  total_cents: number;
  paid_cents: number;
  remaining_cents: number;
  status: "open" | "closed" | "paid" | "overdue";
}

export interface CardPurchase {
  id: string;
  card_id: string;
  description: string;
  total_amount_cents: number;
  installments: number;
  purchase_date: string;
  category_id: string | null;
  notes: string | null;
}

export interface InvoicePayment {
  id: string;
  invoice_id: string;
  card_id: string;
  account_id: string;
  amount_cents: number;
  payment_date: string;
  notes: string | null;
}

export interface Transfer {
  id: string;
  from_account_id: string;
  to_account_id: string;
  amount_cents: number;
  date: string;
  description: string | null;
  created_at: string;
}

export interface BillView {
  id: string;
  kind: "payable" | "receivable";
  description: string;
  amount_cents: number;
  due_date: string;
  category_id: string | null;
  account_id: string | null;
  status: "pending" | "paid" | "cancelled";
  effective_status: "pending" | "paid" | "cancelled" | "overdue";
  days_until_due: number;
  paid_at: string | null;
  paid_amount_cents: number | null;
  transaction_id: string | null;
  recurrence: "none" | "weekly" | "monthly" | "yearly";
  recurrence_end_date: string | null;
  series_id: string;
  series_index: number;
  reminder_days_before: number;
  notes: string | null;
}

export interface Budget {
  id: string;
  category_id: string | null;
  month: string;
  amount_cents: number;
  alert_threshold: number;
}

export interface BudgetProgress {
  budget_id: string;
  category_id: string | null;
  category_name: string;
  color: string;
  amount_cents: number;
  spent_cents: number;
  alert_threshold: number;
  percent: number;
}

export interface GoalView {
  id: string;
  name: string;
  target_cents: number;
  saved_cents: number;
  deadline: string | null;
  color: string;
  notes: string | null;
  created_at: string;
}

export interface GoalContribution {
  id: string;
  goal_id: string;
  amount_cents: number;
  date: string;
  notes: string | null;
}

export interface Attachment {
  id: string;
  transaction_id: string;
  storage_path: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
}

export interface Plan {
  id: string;
  slug: string;
  name: string;
  description: string;
  price_cents: number;
  billing_interval: "monthly" | "yearly";
  max_bank_accounts: number | null;
  max_credit_cards: number | null;
  max_transactions_per_month: number | null;
  max_goals: number | null;
  features: string[];
  is_active: boolean;
  is_default: boolean;
  sort_order: number;
}

export interface Subscription {
  id: string;
  user_id: string;
  plan_id: string;
  status: "active" | "past_due" | "cancelled" | "suspended";
  started_at: string;
  current_period_end: string | null;
  cancelled_at: string | null;
  notes: string | null;
}

export interface PlatformSettings {
  platform_name: string;
  logo_url: string | null;
  primary_color: string;
  support_email: string | null;
  support_phone: string | null;
  website_url: string | null;
  address: string | null;
  default_plan_id: string | null;
  max_support_access_hours: number;
}

export interface AuditLog {
  id: number;
  actor_id: string | null;
  actor_email: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  target_label: string | null;
  details: Record<string, unknown>;
  ip: string | null;
  created_at: string;
}

export interface SupportGrant {
  id: string;
  client_id: string;
  reason: string;
  expires_at: string;
  revoked_at: string | null;
  created_at: string;
}
