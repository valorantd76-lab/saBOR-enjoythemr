import { expect, type Page } from "@playwright/test";
import { adminClient, createUser, deleteUser, type TestUser } from "../integration/helpers";

export { adminClient, createUser, deleteUser, type TestUser };

export async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
}

export async function loginAndWait(page: Page, user: { email: string; password: string }, area: "app" | "admin" = "app") {
  await login(page, user.email, user.password);
  await page.waitForURL(new RegExp(`/${area}(/|$)`));
}

export async function logout(page: Page) {
  await page.context().clearCookies();
}

/** Busca o último e-mail enviado para o endereço no Mailpit (SMTP local) e retorna o link de ação. */
export async function lastEmailLink(to: string, pattern = /\/auth\/confirm\?[^"'\s<]+/): Promise<string> {
  const base = process.env.MAILPIT_URL ?? "http://localhost:54324";
  for (let i = 0; i < 30; i++) {
    const res = await fetch(`${base}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}&limit=1`);
    const body = (await res.json()) as { messages?: { ID: string }[] };
    const id = body.messages?.[0]?.ID;
    if (id) {
      const msg = (await (await fetch(`${base}/api/v1/message/${id}`)).json()) as { HTML: string; Text: string };
      const match = (msg.HTML || msg.Text).match(pattern);
      if (match) return match[0].replace(/&amp;/g, "&");
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Nenhum e-mail com link encontrado para ${to}`);
}

/** Preenche um campo monetário (formata ao sair do campo). */
export async function fillMoney(page: Page, label: string, value: string) {
  const input = page.getByLabel(label, { exact: true });
  await input.fill(value);
  await input.blur();
}

export async function expectToast(page: Page, text: string | RegExp) {
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: text }).first()).toBeVisible();
}

export function uniqueEmail(prefix = "e2e") {
  return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}@example.test`;
}
