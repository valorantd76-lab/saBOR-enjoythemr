import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { addDays, today } from "../integration/helpers";
import { createUser, deleteUser, fillMoney, loginAndWait, type TestUser } from "./helpers";

/*
 * Fluxo financeiro completo de um cliente, pela interface. Os testes rodam em
 * série e compartilham o mesmo usuário (os dados persistem entre eles).
 * Saldos esperados (R$):
 *   Corrente 1.000 + Salário 2.500 − Mercado 300 = 3.200
 *   Transferência 500 para Poupança → consolidado continua 3.200
 *   Receita futura (+10 dias) não altera o saldo atual
 *   Compra 1.000 em 3x no cartão → não altera saldo; fatura do mês = 333,34
 *   Pagamento da fatura (333,34) → 2.866,66
 *   Conta a pagar Aluguel 1.200 paga → 1.666,66
 */
test.describe.configure({ mode: "serial" });

let user: TestUser;
const brl = (v: string) => new RegExp(`R\\$\\s*${v.replace(/\./g, "\\.")}`);

test.beforeAll(async () => {
  user = await createUser({ name: "Cliente Financeiro" });
});
test.afterAll(async () => {
  await deleteUser(user);
});
test.beforeEach(async ({ page }) => {
  await loginAndWait(page, user);
});

async function consolidated(page: Page) {
  await page.goto("/app/contas");
  return page.getByText("Saldo consolidado").locator("xpath=..");
}

function totalCard(page: Page, label: "Receitas" | "Despesas" | "Resultado") {
  return page.locator("p", { hasText: new RegExp(`^${label}$`) }).first().locator("xpath=..");
}

async function newAccount(page: Page, name: string, initial: string) {
  await page.goto("/app/contas");
  await page.getByRole("button", { name: "Nova conta" }).first().click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel("Nome da conta", { exact: true }).fill(name);
  await fillMoney(page, "Saldo inicial", initial);
  await dlg.getByRole("button", { name: "Criar conta" }).click();
  await expect(page.getByTestId("accounts-grid")).toContainText(name);
}

async function newTransaction(page: Page, t: { type: "Receita" | "Despesa"; description: string; amount: string; date?: string }) {
  await page.goto("/app/lancamentos");
  await page.getByRole("button", { name: "Nova movimentação" }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByRole("tab", { name: t.type }).click();
  await dlg.getByLabel("Descrição", { exact: true }).fill(t.description);
  await fillMoney(page, "Valor", t.amount);
  if (t.date) await dlg.getByLabel("Data", { exact: true }).fill(t.date);
  await dlg.getByLabel("Conta", { exact: true }).selectOption({ label: "Conta Corrente" });
  await dlg.getByRole("button", { name: "Adicionar" }).click();
  await expect(dlg).toBeHidden();
}

test("contas bancárias com saldo inicial", async ({ page }) => {
  await newAccount(page, "Conta Corrente", "1.000,00");
  await newAccount(page, "Poupança", "0");
  await expect(await consolidated(page)).toContainText(brl("1.000,00"));
});

test("receitas e despesas atualizam saldo e totais; dados persistem após recarregar", async ({ page }) => {
  await newTransaction(page, { type: "Receita", description: "Salário", amount: "2500" });
  await newTransaction(page, { type: "Despesa", description: "Mercado", amount: "300,00" });
  await page.reload();
  await expect(page.getByTestId("transactions-table")).toContainText("Salário");
  await expect(page.getByTestId("transactions-table")).toContainText("Mercado");
  await expect(totalCard(page, "Receitas")).toContainText(brl("2.500,00"));
  await expect(totalCard(page, "Despesas")).toContainText(brl("300,00"));
  await expect(totalCard(page, "Resultado")).toContainText(brl("2.200,00"));
  await expect(await consolidated(page)).toContainText(brl("3.200,00"));

  // busca
  await page.goto("/app/lancamentos?q=Merc");
  await expect(page.getByTestId("transactions-table")).toContainText("Mercado");
  await expect(page.getByTestId("transactions-table")).not.toContainText("Salário");
});

test("transferência entre contas não conta como receita nem despesa", async ({ page }) => {
  await page.goto("/app/contas");
  await page.getByRole("button", { name: "Transferir" }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel("De", { exact: true }).selectOption({ label: "Conta Corrente" });
  await dlg.getByLabel("Para", { exact: true }).selectOption({ label: "Poupança" });
  await fillMoney(page, "Valor", "500");
  await dlg.getByRole("button", { name: "Transferir" }).click();
  await expect(dlg).toBeHidden();
  await expect(await consolidated(page)).toContainText(brl("3.200,00"));
  const poupanca = page.getByTestId("accounts-grid").locator("> div").filter({ hasText: "Poupança" });
  await expect(poupanca).toContainText(brl("500,00"));
  await page.goto("/app/lancamentos");
  await expect(totalCard(page, "Receitas")).toContainText(brl("2.500,00"));
  await expect(totalCard(page, "Despesas")).toContainText(brl("300,00"));
});

test("lançamento com data futura não altera o saldo atual", async ({ page }) => {
  await newTransaction(page, { type: "Receita", description: "Freela futuro", amount: "100", date: addDays(today(), 10) });
  await expect(await consolidated(page)).toContainText(brl("3.200,00"));
});

test("cartão: compra parcelada, fatura e pagamento sem duplicar despesa", async ({ page }) => {
  await page.goto("/app/cartoes");
  await page.getByRole("button", { name: "Novo cartão" }).first().click();
  let dlg = page.getByRole("dialog");
  await dlg.getByLabel("Nome do cartão", { exact: true }).fill("Cartão E2E");
  await fillMoney(page, "Limite", "5.000,00");
  await dlg.getByRole("button", { name: "Cadastrar cartão" }).click();
  await expect(dlg).toBeHidden();
  await page.getByTestId("credit-card").first().click();
  await page.waitForURL(/\/app\/cartoes\/[0-9a-f-]+/);

  await page.getByRole("button", { name: "Nova compra" }).click();
  dlg = page.getByRole("dialog");
  await dlg.getByLabel("Descrição", { exact: true }).fill("Notebook");
  await fillMoney(page, "Valor total", "1.000,00");
  await dlg.getByLabel("Parcelas", { exact: true }).selectOption("3");
  const preview = dlg.getByTestId("installment-preview");
  await expect(preview).toContainText(brl("333,34"));
  await expect(preview).toContainText(brl("333,33"));
  await dlg.getByRole("button", { name: "Registrar compra" }).click();
  await expect(dlg).toBeHidden();

  const summary = page.getByTestId("invoice-summary");
  await expect(summary).toContainText(brl("333,34"));
  await expect(page.getByText("1/3")).toBeVisible();

  // saldo bancário não muda com a compra; a despesa é a parcela
  await expect(await consolidated(page)).toContainText(brl("3.200,00"));
  await page.goto("/app/lancamentos");
  await expect(totalCard(page, "Despesas")).toContainText(brl("633,34"));

  // pagamento da fatura
  await page.goto("/app/cartoes");
  await page.getByTestId("credit-card").first().click();
  await page.getByRole("button", { name: "Pagar fatura" }).click();
  dlg = page.getByRole("dialog");
  await dlg.getByLabel("Pagar com a conta", { exact: true }).selectOption({ label: "Conta Corrente" });
  await fillMoney(page, "Valor", "333,34");
  await dlg.getByRole("button", { name: "Registrar pagamento" }).click();
  await expect(dlg).toBeHidden();
  await expect(page.getByTestId("invoice-summary")).toContainText("Paga");

  await expect(await consolidated(page)).toContainText(brl("2.866,66"));
  await page.goto("/app/lancamentos");
  await expect(totalCard(page, "Despesas")).toContainText(brl("633,34")); // sem duplicar
});

test("conta a pagar: cadastro, pagamento e histórico", async ({ page }) => {
  await page.goto("/app/contas-a-pagar");
  await page.getByRole("button", { name: "Nova conta" }).first().click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel("Descrição", { exact: true }).fill("Aluguel");
  await fillMoney(page, "Valor", "1.200,00");
  await dlg.getByLabel("Vencimento", { exact: true }).fill(addDays(today(), 5));
  await dlg.getByRole("button", { name: "Cadastrar" }).click();
  await expect(dlg).toBeHidden();
  const row = page.getByTestId("bills-table").getByRole("row", { name: /Aluguel/ });
  await expect(row).toContainText("Pendente");
  await row.getByRole("button", { name: "Pagar" }).click();
  const pay = page.getByRole("dialog");
  await pay.getByLabel("Conta", { exact: true }).selectOption({ label: "Conta Corrente" });
  await pay.getByRole("button", { name: "Confirmar pagamento" }).click();
  await expect(pay).toBeHidden();
  await page.goto("/app/contas-a-pagar?status=paid");
  await expect(page.getByTestId("bills-table")).toContainText("Aluguel");
  await expect(await consolidated(page)).toContainText(brl("1.666,66"));
  await page.goto("/app/lancamentos");
  await expect(totalCard(page, "Despesas")).toContainText(brl("1.833,34"));
});

test("relatórios e exportação CSV, Excel e PDF respeitando filtros", async ({ page }) => {
  await page.goto("/app/relatorios?r=categories&tipo=expense");
  await expect(page.getByTestId("report-table")).toBeVisible();

  await page.goto("/app/lancamentos?tipo=expense");
  await page.getByRole("button", { name: "Exportar" }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: "CSV" }).click()]);
  const csv = await readFile((await download.path())!, "utf8");
  expect(csv).toContain("Mercado");
  expect(csv).toContain("Aluguel");
  expect(csv).not.toContain("Salário"); // filtro tipo=despesa respeitado

  const xlsx = await page.request.get("/api/export?report=summary&format=xlsx&period=month");
  expect(xlsx.status()).toBe(200);
  expect(xlsx.headers()["content-type"]).toContain("spreadsheetml");
  expect((await xlsx.body()).subarray(0, 2).toString()).toBe("PK");

  const pdf = await page.request.get("/api/export?report=transactions&format=pdf&period=month");
  expect(pdf.status()).toBe(200);
  expect((await pdf.body()).subarray(0, 4).toString()).toBe("%PDF");
});

test("outro cliente não vê nenhum dado deste cliente", async ({ browser }) => {
  const other = await createUser({ name: "Outro Cliente" });
  try {
    const ctx = await browser.newContext();
    const p = await ctx.newPage();
    await loginAndWait(p, other);
    await p.goto("/app/lancamentos");
    // ("Salário" também é nome de categoria padrão: verificamos a tabela de lançamentos)
    await expect(p.getByText("Nenhuma movimentação encontrada")).toBeVisible();
    await expect(p.getByTestId("transactions-table")).toHaveCount(0);
    await p.goto("/app/contas");
    await expect(p.getByTestId("accounts-grid")).toHaveCount(0);
    const csv = await p.request.get("/api/export?report=transactions&format=csv&period=year");
    expect(await csv.text()).not.toContain("Mercado");
    await ctx.close();
  } finally {
    await deleteUser(other);
  }
});
