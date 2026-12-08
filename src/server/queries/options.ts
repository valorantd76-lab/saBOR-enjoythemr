import "server-only";
import { getAccounts, getCards, getCategories } from "./finance";
import type { CardOption, CategoryOption, Option } from "@/features/shared/options";

/** Dados de apoio para formulários (contas, cartões e categorias do usuário). */
export async function getFormOptions() {
  const [accounts, cards, categories] = await Promise.all([getAccounts(), getCards(), getCategories()]);
  return {
    accounts: accounts.filter((a) => !a.is_archived).map<Option>((a) => ({ id: a.id, name: a.name, color: a.color })),
    allAccounts: accounts.map<Option>((a) => ({ id: a.id, name: a.is_archived ? `${a.name} (arquivada)` : a.name, color: a.color })),
    cards: cards.map<CardOption>((c) => ({
      id: c.id, name: c.name, color: c.color, closing_day: c.closing_day, due_day: c.due_day,
      default_account_id: c.default_account_id, is_archived: c.is_archived,
    })),
    categories: categories.map<CategoryOption>((c) => ({ id: c.id, name: c.name, color: c.color, type: c.type, is_active: c.is_active })),
    rawAccounts: accounts,
    rawCards: cards,
  };
}
