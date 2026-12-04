import fs from 'node:fs';
import path from 'node:path';
import { test as setup, expect } from '@playwright/test';
import { CREDS_FILE, QA_TENANT_NAME, loadLocalEnvFallback } from './helpers/seed_qa_tenant';

const AUTH_DIR = path.resolve(process.cwd(), 'playwright/.auth');
const CLIENT_AUTH_FILE = path.join(AUTH_DIR, 'client.json');
const SUPERADMIN_AUTH_FILE = path.join(AUTH_DIR, 'superadmin.json');

setup('autenticar usuario propietario en Sandbox QA-AUTO', async ({ page, context }) => {
  loadLocalEnvFallback();
  fs.mkdirSync(AUTH_DIR, { recursive: true });
  const creds = JSON.parse(fs.readFileSync(CREDS_FILE, 'utf8'));

  await page.goto('/login');
  await page.getByTestId('login-email-input').fill(creds.ownerEmail);
  await page.getByTestId('login-password-input').fill(creds.ownerPassword);
  await page.getByTestId('login-submit-btn').click();

  await page.waitForURL(/\/(dashboard|apps)/, { timeout: 25000 });
  await expect(page.getByText(QA_TENANT_NAME).first()).toBeVisible({ timeout: 15000 });

  const cookies = await context.cookies();
  expect(cookies.some((c) => /-auth-token(?:\.\d+)?$/.test(c.name))).toBe(true);

  await context.storageState({ path: CLIENT_AUTH_FILE });
});

setup('autenticar SuperAdmin si hay credenciales dedicadas en entorno', async ({ browser }) => {
  loadLocalEnvFallback();
  const superEmail = process.env.E2E_SUPERADMIN_EMAIL;
  const superPass = process.env.E2E_SUPERADMIN_PASSWORD;
  if (!superEmail || !superPass) {
    setup.skip(true, 'E2E_SUPERADMIN_EMAIL / E2E_SUPERADMIN_PASSWORD no configurados; se omite auth superadmin browser.');
    return;
  }

  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto('/login');
  await page.getByTestId('login-email-input').fill(superEmail);
  await page.getByTestId('login-password-input').fill(superPass);
  await page.getByTestId('login-submit-btn').click();

  await page.waitForURL(/\/(dashboard|admin|apps)/, { timeout: 25000 });
  await ctx.storageState({ path: SUPERADMIN_AUTH_FILE });
  await ctx.close();
});
