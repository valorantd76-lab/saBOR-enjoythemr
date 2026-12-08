import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addDays, createUser, deleteUser, ok, sql, today, type TestUser } from "./helpers";

const n = (v: unknown) => Number(v);

describe("Regras de cálculo financeiro", () => {
  let u: TestUser;
  let acc1: string;
  let acc2: string;
  let catFood: string;
  let catSalary: string;

  beforeAll(async () => {
    u = await createUser();
    // plano ilimitado para testar sem limites
    await sql(
      `update public.subscriptions set plan_id = (select id from public.plans where slug='empresarial') where user_id = $1`,
      [u.id],
    );
    const cats = ok(await u.client.from("categories").select("id,name,type"));
    catFood = cats.find((c) => c.name === "Alimentação")!.id;
    catSalary = cats.find((c) => c.name === "Salário")!.id;
    acc1 = ok(
      await u.client.from("bank_accounts").insert({ name: "Corrente", initial_balance_cents: 100000 }).select().single(),
    ).id;
    acc2 = ok(
      await u.client.from("bank_accounts").insert({ name: "Poupança", initial_balance_cents: 0, type: "savings" }).select().single(),
    ).id;
  });

  afterAll(async () => deleteUser(u));

  const balance = async (id: string) =>
    ok(await u.client.from("v_account_balances").select("*").eq("id", id).single());

  it("cria categorias padrão para novos clientes", async () => {
    const cats = ok(await u.client.from("categories").select("name,type"));
    const expense = cats.filter((c) => c.type === "expense").map((c) => c.name);
    const income = cats.filter((c) => c.type === "income").map((c) => c.name);
    expect(expense).toEqual(
      expect.arrayContaining(["Alimentação", "Moradia", "Transporte", "Internet", "Saúde", "Educação", "Lazer", "Assinaturas", "Outros"]),
    );
    expect(income).toEqual(expect.arrayContaining(["Salário", "Vendas", "Serviços", "Investimentos", "Outros"]));
  });

  it("saldo atual considera apenas lançamentos pagos até hoje; previsto inclui futuros e pendentes", async () => {
    ok(
      await u.client.from("transactions").insert([
        { type: "income", description: "Salário", amount_cents: 500000, date: today(), account_id: acc1, category_id: catSalary },
        { type: "expense", description: "Mercado", amount_cents: 20055, date: today(), account_id: acc1, category_id: catFood },
        { type: "expense", description: "Futuro", amount_cents: 10000, date: addDays(today(), 10), account_id: acc1 },
        { type: "income", description: "Pendente", amount_cents: 7000, date: today(), account_id: acc1, status: "pending" },
      ], { defaultToNull: false }),
    );
    const b = await balance(acc1);
    expect(n(b.current_balance_cents)).toBe(100000 + 500000 - 20055);
    expect(n(b.projected_balance_cents)).toBe(100000 + 500000 - 20055 - 10000 + 7000);
  });

  it("valores em centavos não sofrem erro de arredondamento (0,10 + 0,20 = 0,30)", async () => {
    const acc = ok(await u.client.from("bank_accounts").insert({ name: "Precisão" }).select().single()).id;
    ok(
      await u.client.from("transactions").insert([
        { type: "income", description: "a", amount_cents: 10, date: today(), account_id: acc },
        { type: "income", description: "b", amount_cents: 20, date: today(), account_id: acc },
      ]),
    );
    expect(n((await balance(acc)).current_balance_cents)).toBe(30);
    await u.client.from("transactions").delete().eq("account_id", acc);
    ok(await u.client.from("bank_accounts").delete().eq("id", acc));
  });

  it("transferência movimenta saldos mas não altera receitas, despesas nem saldo total", async () => {
    const before = ok(await u.client.rpc("fin_summary", { p_from: today(), p_to: today() }))[0];
    const totalBefore = n((await balance(acc1)).current_balance_cents) + n((await balance(acc2)).current_balance_cents);
    ok(await u.client.from("transfers").insert({ from_account_id: acc1, to_account_id: acc2, amount_cents: 30000, date: today() }));
    const after = ok(await u.client.rpc("fin_summary", { p_from: today(), p_to: today() }))[0];
    expect(n(after.income_cents)).toBe(n(before.income_cents));
    expect(n(after.expense_cents)).toBe(n(before.expense_cents));
    expect(n((await balance(acc2)).current_balance_cents)).toBe(30000);
    const totalAfter = n((await balance(acc1)).current_balance_cents) + n((await balance(acc2)).current_balance_cents);
    expect(totalAfter).toBe(totalBefore);
  });

  it("transferência para a mesma conta é rejeitada", async () => {
    const r = await u.client.from("transfers").insert({ from_account_id: acc1, to_account_id: acc1, amount_cents: 1, date: today() });
    expect(r.error).toBeTruthy();
  });

  it("não permite excluir conta com movimentações", async () => {
    const r = await u.client.from("bank_accounts").delete().eq("id", acc1);
    expect(r.error).toBeTruthy();
  });

  it("categoria incompatível com o tipo é rejeitada", async () => {
    const r = await u.client
      .from("transactions")
      .insert({ type: "expense", description: "x", amount_cents: 100, date: today(), account_id: acc1, category_id: catSalary });
    expect(r.error).toBeTruthy();
  });

  it("datas de fatura: fechamento, vencimento e ajuste de fim de mês", async () => {
    const rows = await sql<{ a: string; b: string; c: string; d: string; e: string; f: string }>(`select
      public.invoice_reference_month(10, '2026-03-09')::text as a,
      public.invoice_reference_month(10, '2026-03-10')::text as b,
      public.invoice_closing_date(31, '2026-02-01')::text as c,
      public.invoice_due_date(25, 5, '2026-12-01')::text as d,
      public.invoice_due_date(5, 15, '2026-02-01')::text as e,
      public.invoice_reference_month(31, '2026-02-28')::text as f`);
    expect(rows[0]).toEqual({
      a: "2026-03-01", // antes do fechamento → fatura de março
      b: "2026-04-01", // no dia do fechamento → próxima fatura
      c: "2026-02-28", // dia 31 ajustado para fevereiro
      d: "2027-01-05", // vencimento no mês seguinte ao fechamento
      e: "2026-02-15", // vencimento no mesmo mês
      f: "2026-03-01", // 28/02 é o último dia (fechamento ajustado) → próxima
    });
  });

  describe("cartão de crédito", () => {
    let card: string;
    let purchase: string;

    beforeAll(async () => {
      card = ok(
        await u.client
          .from("credit_cards")
          .insert({ name: "Visa", limit_cents: 500000, closing_day: 10, due_day: 20, default_account_id: acc1 })
          .select()
          .single(),
      ).id;
    });

    it("compra parcelada gera parcelas com valores exatos e meses consecutivos", async () => {
      purchase = ok(
        await u.client.rpc("create_card_purchase", {
          p_card_id: card,
          p_description: "Notebook",
          p_total_cents: 100000,
          p_installments: 3,
          p_purchase_date: "2026-03-09",
          p_category_id: catFood,
        }),
      ) as string;
      const tx = ok(
        await u.client
          .from("transactions")
          .select("amount_cents,installment_number,date,invoice_id,card_invoices(reference_month,due_date)")
          .eq("purchase_id", purchase)
          .order("installment_number"),
      ) as unknown as Array<{ amount_cents: number; installment_number: number; date: string; card_invoices: { reference_month: string; due_date: string } }>;
      expect(tx.map((t) => n(t.amount_cents))).toEqual([33334, 33333, 33333]);
      expect(tx.reduce((s, t) => s + n(t.amount_cents), 0)).toBe(100000);
      expect(tx.map((t) => t.card_invoices.reference_month)).toEqual(["2026-03-01", "2026-04-01", "2026-05-01"]);
      expect(tx.map((t) => t.card_invoices.due_date)).toEqual(["2026-03-20", "2026-04-20", "2026-05-20"]);
      expect(tx.map((t) => t.date)).toEqual(["2026-03-09", "2026-04-09", "2026-05-09"]);
    });

    it("limite utilizado e disponível são calculados", async () => {
      const c = ok(await u.client.from("v_credit_cards").select("*").eq("id", card).single());
      expect(n(c.used_cents)).toBe(100000);
      expect(n(c.available_cents)).toBe(400000);
    });

    it("parcelas são despesas pelo regime de competência e não afetam o caixa até o pagamento", async () => {
      const s = ok(await u.client.rpc("fin_summary", { p_from: "2026-03-01", p_to: "2026-03-31" }))[0];
      expect(n(s.expense_cents)).toBe(33334);
      const cf = ok(await u.client.rpc("fin_cashflow", { p_from: "2026-03-01", p_to: "2026-03-31" })) as Array<{ outflow_cents: number }>;
      expect(n(cf[0].outflow_cents)).toBe(0);
      // saldo bancário inalterado pela compra
      const b = await balance(acc1);
      expect(n(b.current_balance_cents)).toBe(100000 + 500000 - 20055 - 30000);
    });

    it("pagamento de fatura reduz o saldo da conta sem duplicar a despesa", async () => {
      const inv = ok(
        await u.client.from("v_card_invoices").select("*").eq("card_id", card).eq("reference_month", "2026-03-01").single(),
      );
      expect(n(inv.total_cents)).toBe(33334);
      const over = await u.client.rpc("pay_invoice", {
        p_invoice_id: inv.id, p_account_id: acc1, p_amount_cents: 33335, p_payment_date: "2026-03-20",
      });
      expect(over.error).toBeTruthy();
      ok(
        await u.client.rpc("pay_invoice", {
          p_invoice_id: inv.id, p_account_id: acc1, p_amount_cents: 33334, p_payment_date: "2026-03-20",
        }),
      );
      const s = ok(await u.client.rpc("fin_summary", { p_from: "2026-03-01", p_to: "2026-03-31" }))[0];
      expect(n(s.expense_cents)).toBe(33334); // não duplicou
      const paid = ok(await u.client.from("v_card_invoices").select("*").eq("id", inv.id).single());
      expect(paid.status).toBe("paid");
      expect(n(paid.remaining_cents)).toBe(0);
      const b = await balance(acc1);
      expect(n(b.current_balance_cents)).toBe(100000 + 500000 - 20055 - 30000 - 33334);
      const c = ok(await u.client.from("v_credit_cards").select("*").eq("id", card).single());
      expect(n(c.used_cents)).toBe(66666);
      const cf = ok(await u.client.rpc("fin_cashflow", { p_from: "2026-03-01", p_to: "2026-03-31" })) as Array<{ outflow_cents: number }>;
      expect(n(cf[0].outflow_cents)).toBe(33334);
    });

    it("compra em fatura com pagamento não pode ser alterada/excluída; parcelas não são editáveis diretamente", async () => {
      const del = await u.client.rpc("delete_card_purchase", { p_purchase_id: purchase });
      expect(del.error).toBeTruthy();
      const tx = ok(await u.client.from("transactions").select("id").eq("purchase_id", purchase).limit(1).single());
      const upd = await u.client.from("transactions").update({ amount_cents: 1 }).eq("id", tx.id);
      expect(upd.error).toBeTruthy();
      const rm = await u.client.from("transactions").delete().eq("id", tx.id);
      expect(rm.error).toBeTruthy();
    });

    it("alterar e excluir compra sem pagamento recalcula faturas e remove faturas vazias", async () => {
      const p2 = ok(
        await u.client.rpc("create_card_purchase", {
          p_card_id: card, p_description: "Fone", p_total_cents: 10001, p_installments: 2, p_purchase_date: "2026-08-15",
        }),
      ) as string;
      ok(
        await u.client.rpc("update_card_purchase", {
          p_purchase_id: p2, p_card_id: card, p_description: "Fone BT", p_total_cents: 20000, p_installments: 4,
          p_purchase_date: "2026-08-15",
        }),
      );
      const tx = ok(await u.client.from("transactions").select("amount_cents").eq("purchase_id", p2));
      expect(tx.map((t) => n(t.amount_cents))).toEqual([5000, 5000, 5000, 5000]);
      ok(await u.client.rpc("delete_card_purchase", { p_purchase_id: p2 }));
      const invs = ok(await u.client.from("card_invoices").select("reference_month").eq("card_id", card).gte("reference_month", "2026-09-01"));
      expect(invs).toHaveLength(0);
    });

    it("compra acima de 48 parcelas ou valor inválido é rejeitada", async () => {
      const r = await u.client.rpc("create_card_purchase", {
        p_card_id: card, p_description: "x", p_total_cents: 1000, p_installments: 49, p_purchase_date: "2026-03-01",
      });
      expect(r.error).toBeTruthy();
      const r2 = await u.client.rpc("create_card_purchase", {
        p_card_id: card, p_description: "x", p_total_cents: 0, p_installments: 1, p_purchase_date: "2026-03-01",
      });
      expect(r2.error).toBeTruthy();
    });
  });

  describe("contas a pagar e receber", () => {
    it("pagar conta gera lançamento, atualiza saldo e cria a próxima recorrência; estorno desfaz", async () => {
      const due = today();
      const bill = ok(
        await u.client
          .from("bills")
          .insert({ kind: "payable", description: "Aluguel", amount_cents: 150000, due_date: due, recurrence: "monthly" })
          .select()
          .single(),
      );
      const before = n((await balance(acc1)).current_balance_cents);
      const txId = ok(await u.client.rpc("pay_bill", { p_bill_id: bill.id, p_account_id: acc1, p_paid_date: due })) as string;
      const tx = ok(await u.client.from("transactions").select("*").eq("id", txId).single());
      expect(tx.type).toBe("expense");
      expect(n(tx.amount_cents)).toBe(150000);
      expect(n((await balance(acc1)).current_balance_cents)).toBe(before - 150000);

      const series = ok(await u.client.from("bills").select("*").eq("series_id", bill.series_id).order("series_index"));
      expect(series.length).toBeGreaterThanOrEqual(2);
      expect(series[1].status).toBe("pending");
      const [y, m] = due.split("-").map(Number);
      const nextMonth = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
      expect(series[1].due_date.slice(0, 7)).toBe(nextMonth);

      const again = await u.client.rpc("pay_bill", { p_bill_id: bill.id, p_account_id: acc1 });
      expect(again.error).toBeTruthy(); // não paga duas vezes

      ok(await u.client.rpc("reopen_bill", { p_bill_id: bill.id }));
      expect(ok(await u.client.from("transactions").select("id").eq("id", txId))).toHaveLength(0);
      expect(n((await balance(acc1)).current_balance_cents)).toBe(before);
    });

    it("conta a receber gera receita; contas vencidas são identificadas", async () => {
      const bill = ok(
        await u.client
          .from("bills")
          .insert({ kind: "receivable", description: "Cliente X", amount_cents: 80000, due_date: addDays(today(), -3) })
          .select()
          .single(),
      );
      const v = ok(await u.client.from("v_bills").select("*").eq("id", bill.id).single());
      expect(v.effective_status).toBe("overdue");
      expect(v.days_until_due).toBe(-3);
      const txId = ok(await u.client.rpc("pay_bill", { p_bill_id: bill.id, p_account_id: acc2 })) as string;
      const tx = ok(await u.client.from("transactions").select("type").eq("id", txId).single());
      expect(tx.type).toBe("income");
    });

    it("conta paga não pode ser excluída nem ter o valor alterado diretamente", async () => {
      const bill = ok(
        await u.client.from("bills").insert({ kind: "payable", description: "Luz", amount_cents: 1000, due_date: today() }).select().single(),
      );
      ok(await u.client.rpc("pay_bill", { p_bill_id: bill.id, p_account_id: acc1 }));
      expect((await u.client.from("bills").delete().eq("id", bill.id)).error).toBeTruthy();
      expect((await u.client.from("bills").update({ amount_cents: 5 }).eq("id", bill.id)).error).toBeTruthy();
      expect((await u.client.from("bills").update({ status: "pending" }).eq("id", bill.id)).error).toBeTruthy();
    });
  });

  it("orçamento acompanha os gastos da categoria no mês", async () => {
    const month = `${today().slice(0, 7)}-01`;
    ok(await u.client.from("budgets").insert({ category_id: catFood, month, amount_cents: 40000 }));
    const p = ok(await u.client.rpc("fin_budget_progress", { p_month: month })) as Array<{ category_id: string; spent_cents: number; percent: number }>;
    const food = p.find((r) => r.category_id === catFood)!;
    expect(n(food.spent_cents)).toBe(20055);
    expect(Number(food.percent)).toBeCloseTo(50.1, 1);
  });

  it("metas acumulam aportes", async () => {
    const g = ok(await u.client.from("goals").insert({ name: "Reserva", target_cents: 1000000 }).select().single());
    ok(await u.client.from("goal_contributions").insert([
      { goal_id: g.id, amount_cents: 150000, date: today() },
      { goal_id: g.id, amount_cents: -50000, date: today() },
    ]));
    const v = ok(await u.client.from("v_goals").select("*").eq("id", g.id).single());
    expect(n(v.saved_cents)).toBe(100000);
  });

  it("séries temporais e despesas por categoria respeitam o período", async () => {
    const ts = ok(await u.client.rpc("fin_timeseries", { p_from: "2026-03-01", p_to: "2026-05-31", p_bucket: "month" })) as Array<{ bucket: string; expense_cents: number }>;
    expect(ts.map((r) => r.bucket)).toEqual(["2026-03-01", "2026-04-01", "2026-05-01"]);
    expect(ts.map((r) => n(r.expense_cents))).toEqual([33334, 33333, 33333]);
    const cat = ok(await u.client.rpc("fin_by_category", { p_from: "2026-03-01", p_to: "2026-03-31", p_type: "expense" })) as Array<{ category_name: string; total_cents: number }>;
    expect(cat).toEqual([expect.objectContaining({ category_name: "Alimentação", total_cents: 33334 })]);
  });

  it("histórico registra operações importantes", async () => {
    const logs = ok(await u.client.from("activity_logs").select("entity,action"));
    const entities = new Set(logs.map((l) => l.entity));
    expect(entities.has("transactions")).toBe(true);
    expect(entities.has("transfers")).toBe(true);
    expect(entities.has("card_purchases")).toBe(true);
    expect(entities.has("invoice_payments")).toBe(true);
  });
});

describe("Limites do plano", () => {
  let u: TestUser;
  beforeAll(async () => {
    u = await createUser();
  });
  afterAll(async () => deleteUser(u));

  it("plano gratuito limita a 2 contas bancárias (aplicado no banco)", async () => {
    ok(await u.client.from("bank_accounts").insert({ name: "1" }));
    ok(await u.client.from("bank_accounts").insert({ name: "2" }));
    const third = await u.client.from("bank_accounts").insert({ name: "3" });
    expect(third.error?.message).toMatch(/Limite do plano/);
  });
});
