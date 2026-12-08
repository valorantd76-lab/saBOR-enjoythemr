import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminClient, anonClient, createUser, deleteUser, ok, today, type TestUser } from "./helpers";

describe("Isolamento de dados e permissões (RLS)", () => {
  let a: TestUser;
  let b: TestUser;
  let admin: TestUser;
  let accountA: string;

  beforeAll(async () => {
    [a, b, admin] = await Promise.all([createUser(), createUser(), createUser({ role: "super_admin" })]);
    // re-login do admin para garantir que o token reflita o perfil promovido
    const acc = ok(
      await a.client
        .from("bank_accounts")
        .insert({ name: "Conta A", initial_balance_cents: 100000 })
        .select()
        .single(),
    );
    accountA = acc.id;
    ok(
      await a.client.from("transactions").insert({
        type: "income",
        description: "Salário A",
        amount_cents: 500000,
        date: today(),
        account_id: accountA,
      }),
    );
  });

  afterAll(async () => {
    await Promise.all([deleteUser(a), deleteUser(b), deleteUser(admin)]);
  });

  it("cliente B não enxerga contas nem lançamentos do cliente A", async () => {
    const accs = ok(await b.client.from("bank_accounts").select("*"));
    expect(accs).toHaveLength(0);
    const txs = ok(await b.client.from("transactions").select("*"));
    expect(txs).toHaveLength(0);
    const byId = ok(await b.client.from("v_account_balances").select("*").eq("id", accountA));
    expect(byId).toHaveLength(0);
  });

  it("cliente B não consegue alterar nem excluir dados do cliente A", async () => {
    const upd = await b.client.from("bank_accounts").update({ name: "hack" }).eq("id", accountA).select();
    expect(upd.data ?? []).toHaveLength(0);
    const del = await b.client.from("bank_accounts").delete().eq("id", accountA).select();
    expect(del.data ?? []).toHaveLength(0);
    const still = ok(await a.client.from("bank_accounts").select("name").eq("id", accountA).single());
    expect(still.name).toBe("Conta A");
  });

  it("cliente B não consegue inserir registros em nome de A nem referenciar a conta de A", async () => {
    const asA = await b.client.from("bank_accounts").insert({ name: "x", owner_id: a.id });
    expect(asA.error).toBeTruthy();
    const refA = await b.client.from("transactions").insert({
      type: "expense",
      description: "usa conta de A",
      amount_cents: 100,
      date: today(),
      account_id: accountA,
    });
    expect(refA.error).toBeTruthy();
  });

  it("funções de relatório não vazam dados de outro dono", async () => {
    const r = ok(
      await b.client.rpc("fin_summary", { p_from: "2000-01-01", p_to: "2100-01-01", p_owner: a.id }),
    ) as Array<{ income_cents: number }>;
    expect(Number(r[0].income_cents)).toBe(0);
  });

  it("cliente não pode alterar o próprio papel ou status", async () => {
    const role = await a.client.from("profiles").update({ role: "super_admin" }).eq("id", a.id);
    expect(role.error).toBeTruthy();
    const status = await a.client.from("profiles").update({ status: "suspended" }).eq("id", a.id);
    expect(status.error).toBeTruthy();
    const name = await a.client.from("profiles").update({ full_name: "Novo Nome" }).eq("id", a.id).select();
    expect(name.error).toBeNull();
    expect(name.data?.[0].full_name).toBe("Novo Nome");
  });

  it("cliente não acessa dados administrativos", async () => {
    const profiles = ok(await a.client.from("profiles").select("id"));
    expect(profiles.map((p) => p.id)).toEqual([a.id]);
    expect(ok(await a.client.from("audit_logs").select("*"))).toHaveLength(0);
    const attempts = await a.client.from("login_attempts").select("*");
    expect(attempts.error).toBeTruthy();
    const plan = await a.client.from("plans").insert({ slug: "hack", name: "Hack" });
    expect(plan.error).toBeTruthy();
    const subs = await a.client.from("subscriptions").update({ status: "active" }).eq("user_id", a.id).select();
    expect(subs.data ?? []).toHaveLength(0);
    const promote = await a.client.rpc("promote_to_super_admin", { p_email: a.email, p_force: true });
    expect(promote.error).toBeTruthy();
    const audit = await a.client.from("audit_logs").insert({ action: "fake", actor_id: a.id });
    expect(audit.error).toBeTruthy();
  });

  it("anônimo não lê nada além das configurações públicas da plataforma", async () => {
    const anon = anonClient();
    expect((await anon.from("transactions").select("*")).data ?? []).toHaveLength(0);
    expect((await anon.from("profiles").select("*")).data ?? []).toHaveLength(0);
    const settings = ok(await anon.from("platform_settings").select("platform_name"));
    expect(settings).toHaveLength(1);
  });

  it("super admin vê perfis, mas NÃO os dados financeiros dos clientes", async () => {
    const profiles = ok(await admin.client.from("profiles").select("id").in("id", [a.id, b.id]));
    expect(profiles).toHaveLength(2);
    expect(ok(await admin.client.from("bank_accounts").select("*").eq("owner_id", a.id))).toHaveLength(0);
    expect(ok(await admin.client.from("transactions").select("*").eq("owner_id", a.id))).toHaveLength(0);
  });

  it("acesso de suporte: autorizado pelo cliente, temporário, somente leitura e revogável", async () => {
    const tooLong = await a.client
      .from("support_access_grants")
      .insert({ reason: "teste", expires_at: new Date(Date.now() + 1000 * 3600 * 1000).toISOString() });
    expect(tooLong.error).toBeTruthy();

    const grant = ok(
      await a.client
        .from("support_access_grants")
        .insert({ reason: "Ajuda com relatório", expires_at: new Date(Date.now() + 3600 * 1000).toISOString() })
        .select()
        .single(),
    );
    const visible = ok(await admin.client.from("bank_accounts").select("*").eq("owner_id", a.id));
    expect(visible).toHaveLength(1);
    // B continua sem acesso
    expect(ok(await b.client.from("bank_accounts").select("*"))).toHaveLength(0);
    // somente leitura
    const write = await admin.client.from("bank_accounts").update({ name: "admin" }).eq("id", accountA).select();
    expect(write.data ?? []).toHaveLength(0);
    // revogação
    ok(
      await a.client
        .from("support_access_grants")
        .update({ revoked_at: new Date().toISOString() })
        .eq("id", grant.id),
    );
    expect(ok(await admin.client.from("bank_accounts").select("*").eq("owner_id", a.id))).toHaveLength(0);
  });

  it("super admin suspende cliente e o acesso aos dados é bloqueado no banco", async () => {
    ok(await admin.client.from("profiles").update({ status: "suspended" }).eq("id", b.id));
    const ins = await b.client.from("bank_accounts").insert({ name: "bloqueada" });
    expect(ins.error).toBeTruthy();
    ok(await admin.client.from("profiles").update({ status: "active" }).eq("id", b.id));
    const ins2 = await b.client.from("bank_accounts").insert({ name: "liberada" }).select();
    expect(ins2.error).toBeNull();
  });

  it("super admin não pode suspender a si mesmo nem alterar papéis", async () => {
    const self = await admin.client.from("profiles").update({ status: "suspended" }).eq("id", admin.id);
    expect(self.error).toBeTruthy();
    const role = await admin.client.from("profiles").update({ role: "super_admin" }).eq("id", a.id);
    expect(role.error).toBeTruthy();
  });

  it("lançamentos de cartão e pagamentos de fatura não podem ser inseridos diretamente", async () => {
    const card = ok(
      await a.client
        .from("credit_cards")
        .insert({ name: "Cartão", limit_cents: 100000, closing_day: 5, due_day: 15 })
        .select()
        .single(),
    );
    const direct = await a.client.from("card_invoices").insert({
      card_id: card.id,
      reference_month: "2026-01-01",
      closing_date: "2026-01-05",
      due_date: "2026-01-15",
    });
    expect(direct.error).toBeTruthy();
  });

  it("storage: cliente só acessa arquivos da própria pasta", async () => {
    const file = new Blob(["comprovante"], { type: "text/plain" });
    const own = await a.client.storage.from("attachments").upload(`${a.id}/teste/comprovante.txt`, file);
    expect(own.error).toBeNull();
    const other = await b.client.storage.from("attachments").upload(`${a.id}/teste/invasao.txt`, file);
    expect(other.error).toBeTruthy();
    const read = await b.client.storage.from("attachments").download(`${a.id}/teste/comprovante.txt`);
    expect(read.error).toBeTruthy();
    const mine = await a.client.storage.from("attachments").download(`${a.id}/teste/comprovante.txt`);
    expect(mine.error).toBeNull();
    await adminClient().storage.from("attachments").remove([`${a.id}/teste/comprovante.txt`]);
  });
});

describe("Criação de cliente pela API administrativa de autenticação", () => {
  it("aplica troca de senha obrigatória e plano escolhido (app_metadata gravado após a inserção)", async () => {
    const sb = adminClient();
    const plan = ok(await sb.from("plans").select("id").eq("slug", "basico").single());
    const { data, error } = await sb.auth.admin.createUser({
      email: `meta-${Date.now()}@example.test`,
      password: `Pw-${Date.now()}-Xy`,
      email_confirm: true,
      app_metadata: { must_change_password: true, plan_id: plan.id },
    });
    expect(error).toBeNull();
    const id = data.user!.id;
    try {
      const profile = ok(await sb.from("profiles").select("must_change_password").eq("id", id).single());
      expect(profile.must_change_password).toBe(true);
      const sub = ok(await sb.from("subscriptions").select("plan_id").eq("user_id", id).single());
      expect(sub.plan_id).toBe(plan.id);
    } finally {
      await sb.auth.admin.deleteUser(id);
    }
  });
});
