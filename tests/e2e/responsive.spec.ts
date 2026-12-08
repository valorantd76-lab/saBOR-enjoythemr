import { expect, test, type Page } from "@playwright/test";
import { createUser, deleteUser, loginAndWait, type TestUser } from "./helpers";

/* Executado no projeto "mobile" (Pixel 7): nenhuma página pode ter rolagem horizontal. */
let client: TestUser;
let admin: TestUser;

test.beforeAll(async () => {
  client = await createUser({ name: "Cliente Celular" });
  admin = await createUser({ role: "super_admin", name: "Admin Celular" });
  // alguns dados para as listas não ficarem vazias
  const { data: acc } = await client.client.from("bank_accounts").insert({ name: "Conta com nome bastante longo para testar quebra", type: "checking", initial_balance_cents: 123456789, color: "#2563eb" }).select("id").single();
  await client.client.from("transactions").insert({ type: "expense", description: "Uma descrição de lançamento realmente muito longa para o layout móvel", amount_cents: 98765, date: new Date().toISOString().slice(0, 10), status: "paid", account_id: acc!.id });
});
test.afterAll(async () => {
  await deleteUser(client);
  await deleteUser(admin);
});

async function expectNoHorizontalScroll(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, `${path} tem rolagem horizontal de ${overflow}px`).toBeLessThanOrEqual(0);
}

test("área do cliente sem rolagem horizontal e com menu em gaveta", async ({ page }) => {
  await loginAndWait(page, client);
  for (const path of ["/app", "/app/lancamentos", "/app/contas", "/app/cartoes", "/app/contas-a-pagar", "/app/orcamentos", "/app/metas", "/app/relatorios", "/app/relatorios?r=transactions", "/app/categorias", "/app/perfil"]) {
    await expectNoHorizontalScroll(page, path);
  }
  await page.getByRole("button", { name: "Abrir menu" }).click();
  const drawer = page.getByRole("dialog", { name: "Menu" });
  await expect(drawer).toBeVisible();
  await drawer.getByRole("link", { name: "Contas bancárias" }).click();
  await expect(page).toHaveURL(/\/app\/contas$/);
  await expect(drawer).toBeHidden();
});

test("formulários abrem como painel inferior utilizável no celular", async ({ page }) => {
  await loginAndWait(page, client);
  await page.goto("/app/lancamentos");
  await page.getByRole("button", { name: "Nova movimentação" }).click();
  const dlg = page.getByRole("dialog");
  await expect(dlg).toBeVisible();
  const box = await dlg.boundingBox();
  const vw = page.viewportSize()!.width;
  expect(box!.width).toBeLessThanOrEqual(vw);
  expect(box!.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  // a folha rola internamente; o botão de envio é alcançável
  const submit = dlg.getByRole("button", { name: "Adicionar" });
  await submit.scrollIntoViewIfNeeded();
  await expect(submit).toBeInViewport();
});

test("painel admin sem rolagem horizontal", async ({ page }) => {
  await loginAndWait(page, admin, "admin");
  for (const path of ["/admin", "/admin/clientes", "/admin/planos", "/admin/configuracoes", "/admin/auditoria", "/admin/perfil"]) {
    await expectNoHorizontalScroll(page, path);
  }
});

test("páginas públicas sem rolagem horizontal", async ({ page }) => {
  for (const path of ["/login", "/esqueci-senha"]) await expectNoHorizontalScroll(page, path);
});
