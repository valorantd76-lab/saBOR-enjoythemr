import { defineConfig, devices } from "@playwright/test";
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });
config({ path: ".env.test", quiet: true });

const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

/**
 * Testes ponta a ponta contra a stack local (Supabase em Docker + Next).
 * Pré-requisitos: `npm run local:up`, `npm run db:migrate` e `.env.local` gerado por `npm run local:init`.
 * O servidor de desenvolvimento é iniciado automaticamente se não estiver rodando.
 */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  use: { baseURL, locale: "pt-BR", timezoneId: "America/Sao_Paulo", actionTimeout: 15_000 },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] }, testIgnore: /responsive\.spec/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /responsive\.spec/ },
  ],
  webServer: {
    command: "npm run dev",
    url: `${baseURL}/login`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
