export const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  checking: "Conta corrente",
  savings: "Poupança",
  investment: "Investimento",
  wallet: "Carteira",
  other: "Outra",
};

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  cash: "Dinheiro",
  pix: "Pix",
  debit_card: "Cartão de débito",
  credit_card: "Cartão de crédito",
  bank_transfer: "Transferência",
  boleto: "Boleto",
  other: "Outro",
};

export const TX_TYPE_LABELS: Record<string, string> = { income: "Receita", expense: "Despesa" };
export const TX_STATUS_LABELS: Record<string, string> = { paid: "Efetivado", pending: "Pendente" };

export const BILL_STATUS_LABELS: Record<string, string> = {
  pending: "Pendente",
  paid: "Pago",
  overdue: "Vencido",
  cancelled: "Cancelado",
};

export const RECURRENCE_LABELS: Record<string, string> = {
  none: "Não se repete",
  weekly: "Semanal",
  monthly: "Mensal",
  yearly: "Anual",
};

export const INVOICE_STATUS_LABELS: Record<string, string> = {
  open: "Aberta",
  closed: "Fechada",
  paid: "Paga",
  overdue: "Vencida",
};

export const SUBSCRIPTION_STATUS_LABELS: Record<string, string> = {
  active: "Ativa",
  past_due: "Em atraso",
  cancelled: "Cancelada",
  suspended: "Suspensa",
};

export const USER_STATUS_LABELS: Record<string, string> = { active: "Ativo", suspended: "Suspenso" };

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  "client.created": "Cliente criado",
  "client.invited": "Convite enviado",
  "client.updated": "Cadastro alterado",
  "client.suspended": "Cliente suspenso",
  "client.reactivated": "Cliente reativado",
  "client.deleted": "Cliente excluído",
  "client.password_reset_email": "E-mail de redefinição enviado",
  "client.password_temp": "Senha temporária gerada",
  "subscription.changed": "Plano/assinatura alterado",
  "subscription.cancelled": "Assinatura cancelada",
  "subscription.suspended": "Acesso suspenso (assinatura)",
  "subscription.reactivated": "Assinatura reativada",
  "plan.created": "Plano criado",
  "plan.updated": "Plano alterado",
  "plan.deleted": "Plano excluído",
  "settings.updated": "Configurações alteradas",
  "support.viewed": "Acesso de suporte (leitura)",
  "admin.promoted": "Super admin configurado",
  "admin.login": "Login administrativo",
};
