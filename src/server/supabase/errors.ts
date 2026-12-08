import "server-only";

interface PgLikeError {
  code?: string;
  message?: string;
  details?: string | null;
  hint?: string | null;
}

/** Converte erros do Postgres/PostgREST em mensagens claras em português. */
export function friendlyError(err: unknown, fallback = "Não foi possível concluir a operação."): string {
  const e = (err ?? {}) as PgLikeError;
  const msg = e.message ?? "";
  switch (e.code) {
    case "23505":
      return "Já existe um registro com esses dados.";
    case "23503":
      return msg.includes("delete") || msg.includes("update or delete")
        ? "Este registro está em uso por outras movimentações e não pode ser excluído."
        : "Referência inválida: verifique os dados selecionados.";
    case "23514":
    case "22P02":
      return "Dados inválidos. Verifique os campos informados.";
    case "42501":
    case "P0001":
    case "P0002":
    case "22023":
      // mensagens definidas pelas regras do banco (já em português)
      return msg && !/row-level security/i.test(msg) ? msg : "Permissão negada.";
    case "PGRST116":
      return "Registro não encontrado.";
  }
  if (/row-level security/i.test(msg)) return "Permissão negada.";
  if (process.env.NODE_ENV !== "production") console.error("[supabase]", err);
  return fallback;
}
