import { expect, test, type Page } from "@playwright/test";
import { adminClient, createUser, deleteUser, expectToast, lastEmailLink, login, loginAndWait, uniqueEmail, type TestUser } from "./helpers";

let admin: TestUser;
const created: string[] = [];

test.beforeAll(async () => {
  admin = await createUser({ role: "super_admin", name: "Admin Painel" });
});
test.afterAll(async () => {
  const sb = adminClient();
  for (const email of created) {
    const { data } = await sb.from("profiles").select("id").eq("email", email).maybeSingle();
    if (data) await sb.auth.admin.deleteUser(data.id);
  }
  await deleteUser(admin);
});

async function openCreateDialog(page: Page) {
  await page.goto("/admin/clientes");
  await page.getByRole("button", { name: "Novo cliente" }).first().click();
  await expect(page.getByRole("dialog", { name: "Novo cliente" })).toBeVisible();
}

test("admin cria cliente com senha temporária; cliente é obrigado a trocar no 1º acesso", async ({ page, browser }) => {
  const email = uniqueEmail("temp");
  created.push(email);
  await loginAndWait(page, admin, "admin");
  await openCreateDialog(page);
  const dialog = page.getByRole("dialog", { name: "Novo cliente" });
  await dialog.getByLabel("Nome completo").fill("Cliente Temporário");
  await dialog.getByLabel("E-mail").fill(email);
  await dialog.getByLabel("Plano").selectOption({ label: "Básico" });
  await dialog.getByRole("tab", { name: "Senha temporária" }).click();
  await dialog.getByRole("button", { name: "Criar cliente" }).click();
  const tempInput = page.getByTestId("temp-password");
  await expect(tempInput).toBeVisible();
  const temp = await tempInput.inputValue();
  expect(temp).toMatch(/^.{16}$/);
  await page.getByRole("button", { name: "Concluir" }).click();
  await expect(page.getByTestId("clients-table")).toContainText(email);
  await expect(page.getByTestId("clients-table").getByRole("row", { name: new RegExp(email) })).toContainText("Básico");

  // senha temporária nunca é persistida pela aplicação
  const { data: prof } = await adminClient().from("profiles").select("*").eq("email", email).single();
  expect(JSON.stringify(prof)).not.toContain(temp);
  expect(prof.must_change_password).toBe(true);

  const ctx = await browser.newContext();
  const p2 = await ctx.newPage();
  await login(p2, email, temp);
  await p2.waitForURL(/\/trocar-senha/);
  await p2.goto("/app/lancamentos");
  await expect(p2).toHaveURL(/\/trocar-senha/);
  await p2.getByLabel("Nova senha", { exact: true }).fill("Definitiva-2026x");
  await p2.getByLabel("Confirmar senha").fill("Definitiva-2026x");
  await p2.getByRole("button", { name: "Salvar senha" }).click();
  await p2.waitForURL(/\/app$/);
  await ctx.close();

  // auditoria registrou a criação
  await page.goto("/admin/auditoria");
  await expect(page.getByTestId("audit-table")).toContainText("Cliente criado");
  await expect(page.getByTestId("audit-table")).toContainText(email);
});

test("admin convida cliente por e-mail; cliente define a senha pelo link", async ({ page, browser }) => {
  const email = uniqueEmail("convite");
  created.push(email);
  await loginAndWait(page, admin, "admin");
  await openCreateDialog(page);
  await page.getByLabel("Nome completo").fill("Cliente Convidado");
  await page.getByLabel("E-mail").fill(email);
  await page.getByRole("button", { name: "Enviar convite" }).click();
  await expectToast(page, "Convite enviado por e-mail");
  const link = await lastEmailLink(email);
  const ctx = await browser.newContext();
  const p2 = await ctx.newPage();
  await p2.goto(link.replace(/^https?:\/\/[^/]+/, ""));
  await expect(p2).toHaveURL(/\/definir-senha/);
  await p2.getByLabel("Nova senha", { exact: true }).fill("Convidado-2026x");
  await p2.getByLabel("Confirmar senha").fill("Convidado-2026x");
  await p2.getByRole("button", { name: "Salvar senha" }).click();
  await p2.waitForURL(/\/app$/);
  await ctx.close();
});

test("busca, suspensão, reativação, redefinição e exclusão de cliente", async ({ page, browser }) => {
  const c = await createUser({ name: "Cliente Gerenciado" });
  created.push(c.email);
  await loginAndWait(page, admin, "admin");
  await page.goto(`/admin/clientes?q=${encodeURIComponent(c.email)}`);
  const row = page.getByTestId("clients-table").getByRole("row", { name: new RegExp(c.email) });
  await expect(row).toBeVisible();
  await expect(page.getByTestId("clients-table").getByRole("row")).toHaveCount(2); // cabeçalho + 1

  // suspender
  await row.getByRole("button", { name: `Ações para ${c.email}` }).click();
  await page.getByRole("menuitem", { name: "Suspender" }).click();
  await page.getByLabel(/Motivo/).fill("Teste automatizado");
  await page.getByRole("button", { name: "Suspender", exact: true }).click();
  await expectToast(page, "Cliente suspenso");
  await expect(row).toContainText("Suspenso");

  const ctx = await browser.newContext();
  const p2 = await ctx.newPage();
  await login(p2, c.email, c.password);
  await expect(p2.getByText(/conta está suspensa/i)).toBeVisible();
  // a sessão já emitida também perde acesso aos dados (RLS)
  const { data: accounts } = await c.client.from("bank_accounts").select("id");
  expect(accounts ?? []).toHaveLength(0);
  const { error: insertErr } = await c.client.from("bank_accounts").insert({ name: "x", type: "checking", initial_balance_cents: 0, color: "#000000" });
  expect(insertErr).not.toBeNull();

  // reativar
  await row.getByRole("button", { name: `Ações para ${c.email}` }).click();
  await page.getByRole("menuitem", { name: "Reativar" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Reativar" }).click();
  await expectToast(page, "Cliente reativado");
  await login(p2, c.email, c.password);
  await p2.waitForURL(/\/app/);
  await ctx.close();

  // redefinir por e-mail
  await row.getByRole("button", { name: `Ações para ${c.email}` }).click();
  await page.getByRole("menuitem", { name: "Redefinir senha" }).click();
  await page.getByRole("button", { name: /Enviar link por e-mail/ }).click();
  await expectToast(page, `Link de redefinição enviado para ${c.email}`);
  expect(await lastEmailLink(c.email)).toContain("type=recovery");

  // excluir exige digitar o e-mail
  await row.getByRole("button", { name: `Ações para ${c.email}` }).click();
  await page.getByRole("menuitem", { name: "Excluir" }).click();
  const confirmBtn = page.getByRole("button", { name: "Excluir definitivamente" });
  await expect(confirmBtn).toBeDisabled();
  await page.getByLabel("Confirmação").fill(c.email);
  await confirmBtn.click();
  await expectToast(page, "Cliente excluído definitivamente");
  const { data: gone } = await adminClient().auth.admin.getUserById(c.id);
  expect(gone.user).toBeNull();

  await page.goto("/admin/auditoria");
  for (const label of ["Cliente suspenso", "Cliente reativado", "E-mail de redefinição enviado", "Cliente excluído"]) {
    await expect(page.getByTestId("audit-table")).toContainText(label);
  }
});

test("admin não vê dados financeiros sem autorização; com autorização, leitura é auditada", async ({ page, browser }) => {
  const c = await createUser({ name: "Cliente Privado" });
  created.push(c.email);
  const { error } = await c.client.from("bank_accounts").insert({ name: "Conta Secreta", type: "checking", initial_balance_cents: 123456, color: "#123456" });
  expect(error).toBeNull();

  await loginAndWait(page, admin, "admin");
  await page.goto(`/admin/suporte/${c.id}`);
  await expect(page.getByText("Sem autorização de suporte")).toBeVisible();
  await expect(page.getByText("Conta Secreta")).toHaveCount(0);
  // nem diretamente pela API com a sessão do admin
  const { data: direct } = await admin.client.from("bank_accounts").select("id").eq("owner_id", c.id);
  expect(direct ?? []).toHaveLength(0);

  // cliente autoriza pela tela de perfil
  const ctx = await browser.newContext();
  const p2 = await ctx.newPage();
  await loginAndWait(p2, c);
  await p2.goto("/app/perfil");
  await p2.getByRole("button", { name: "Autorizar acesso temporário" }).click();
  await p2.getByLabel("Motivo do atendimento").fill("Conferir saldo da conta");
  await p2.getByLabel("Duração").selectOption("1");
  await p2.getByRole("button", { name: "Autorizar acesso" }).click();
  await expect(p2.getByText(/Acesso de suporte ativo até/)).toBeVisible();

  await page.goto(`/admin/suporte/${c.id}`);
  await expect(page.getByText("Conta Secreta")).toBeVisible();
  await page.goto("/admin/auditoria?acao=support.viewed");
  await expect(page.getByTestId("audit-table")).toContainText(c.email);

  // cliente revoga: acesso termina imediatamente
  await p2.getByRole("button", { name: "Revogar agora" }).click();
  await p2.getByRole("dialog").getByRole("button", { name: "Revogar" }).click();
  await expect(p2.getByText("Autorizar acesso temporário")).toBeVisible();
  await ctx.close();
  await page.goto(`/admin/suporte/${c.id}`);
  await expect(page.getByText("Sem autorização de suporte")).toBeVisible();
});

test("planos e configurações da plataforma", async ({ page }) => {
  await loginAndWait(page, admin, "admin");
  await page.goto("/admin/planos");
  await page.getByRole("button", { name: "Novo plano" }).click();
  const slug = `teste-${Date.now().toString(36)}`;
  await page.getByLabel("Nome", { exact: true }).fill("Plano E2E");
  await page.getByLabel("Identificador").fill(slug);
  await page.getByLabel("Preço").fill("29,90");
  await page.getByLabel("Contas bancárias").fill("3");
  await page.getByRole("button", { name: "Criar plano" }).click();
  await expectToast(page, "Plano salvo");
  const card = page.getByTestId("plans-grid").locator("div").filter({ hasText: "Plano E2E" }).first();
  await expect(card).toContainText("R$ 29,90");
  await page.getByRole("button", { name: "Ações para Plano E2E" }).click();
  await page.getByRole("menuitem", { name: "Excluir" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Excluir" }).click();
  await expectToast(page, "Plano excluído");

  await page.goto("/admin/configuracoes");
  const support = page.getByLabel("E-mail de suporte");
  const previous = await support.inputValue();
  await support.fill("suporte@example.test");
  await page.getByRole("button", { name: "Salvar configurações" }).click();
  await expectToast(page, "Configurações salvas");
  await page.reload();
  await expect(page.getByLabel("E-mail de suporte")).toHaveValue("suporte@example.test");
  await page.getByLabel("E-mail de suporte").fill(previous);
  await page.getByRole("button", { name: "Salvar configurações" }).click();
  await expectToast(page, "Configurações salvas");
});
