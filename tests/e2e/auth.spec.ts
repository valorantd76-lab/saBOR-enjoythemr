import { expect, test } from "@playwright/test";
import { createUser, deleteUser, lastEmailLink, login, loginAndWait, type TestUser } from "./helpers";

let client: TestUser;
let admin: TestUser;

test.beforeAll(async () => {
  client = await createUser({ name: "Cliente E2E" });
  admin = await createUser({ role: "super_admin", name: "Admin E2E" });
});
test.afterAll(async () => {
  await deleteUser(client);
  await deleteUser(admin);
});

test("rotas protegidas exigem login", async ({ page, request }) => {
  await page.goto("/app/lancamentos");
  await expect(page).toHaveURL(/\/login\?next=%2Fapp%2Flancamentos/);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/login/);
  const api = await request.get("/api/export?report=transactions&format=csv");
  expect(api.status()).toBe(401);
});

test("login com senha errada mostra erro genérico", async ({ page }) => {
  await login(page, client.email, "SenhaErrada123");
  await expect(page.getByText("E-mail ou senha inválidos.")).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

test("cliente entra, vê o dashboard, não acessa o painel admin e sai", async ({ page }) => {
  await loginAndWait(page, client);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.goto("/admin/clientes");
  await expect(page).toHaveURL(/\/app$/);
  await page.getByRole("button", { name: "Menu do usuário" }).click();
  await page.getByRole("menuitem", { name: "Sair" }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/app");
  await expect(page).toHaveURL(/\/login/);
});

test("super admin é direcionado ao painel e não ao ambiente financeiro", async ({ page }) => {
  await loginAndWait(page, admin, "admin");
  await page.goto("/app");
  await expect(page).toHaveURL(/\/admin$/);
});

test("recuperação de senha por e-mail", async ({ page }) => {
  const user = await createUser({ name: "Recupera Senha" });
  try {
    await page.goto("/esqueci-senha");
    await page.getByLabel("E-mail").fill(user.email);
    await page.getByRole("button", { name: "Enviar link de redefinição" }).click();
    await expect(page.getByText(/Se o e-mail estiver cadastrado/)).toBeVisible();
    const link = await lastEmailLink(user.email);
    await page.goto(link.replace(/^https?:\/\/[^/]+/, ""));
    await expect(page).toHaveURL(/\/definir-senha/);
    const newPassword = "NovaSenha-2026x";
    await page.getByLabel("Nova senha", { exact: true }).fill(newPassword);
    await page.getByLabel("Confirmar senha").fill(newPassword);
    await page.getByRole("button", { name: "Salvar senha" }).click();
    await page.waitForURL(/\/app/);
    await page.context().clearCookies();
    await login(page, user.email, newPassword);
    await page.waitForURL(/\/app/);
  } finally {
    await deleteUser(user);
  }
});

test("troca de senha no perfil exige a senha atual", async ({ page }) => {
  const user = await createUser({ name: "Troca Senha" });
  try {
    await loginAndWait(page, user);
    await page.goto("/app/perfil");
    await page.getByLabel("Senha atual").fill("errada-123A");
    await page.getByLabel("Nova senha", { exact: true }).fill("Outra-Senha-2026");
    await page.getByLabel("Confirmar nova senha").fill("Outra-Senha-2026");
    await page.getByRole("button", { name: "Alterar senha" }).click();
    await expect(page.getByText("Senha atual incorreta").first()).toBeVisible();
    await page.getByLabel("Senha atual").fill(user.password);
    await page.getByRole("button", { name: "Alterar senha" }).click();
    await expect(page.getByText("Senha alterada com sucesso.")).toBeVisible();
    await page.context().clearCookies();
    await login(page, user.email, "Outra-Senha-2026");
    await page.waitForURL(/\/app/);
  } finally {
    await deleteUser(user);
  }
});
