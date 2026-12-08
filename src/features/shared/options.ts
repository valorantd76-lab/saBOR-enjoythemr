/** Formas leves dos dados de apoio passados do servidor para formulários. */
export interface Option {
  id: string;
  name: string;
  color?: string;
}
export interface CategoryOption extends Option {
  type: "income" | "expense";
  is_active: boolean;
}
export interface CardOption extends Option {
  closing_day: number;
  due_day: number;
  default_account_id: string | null;
  is_archived?: boolean;
}
