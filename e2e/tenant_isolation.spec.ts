import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from './fixtures/observability';
import {
  QA_TENANT_ID,
  QA_TENANT_NAME,
  QA_OWNER_EMAIL,
  CREDS_FILE,
  getQASupabaseAdmin,
} from './helpers/seed_qa_tenant';

test.describe('Aislamiento Multi-Tenant & RBAC Zero-Trust', () => {
  test('Cliente propietario opera en Sandbox QA-AUTO y queda bloqueado de /admin y de otros tenants', async ({ page }) => {
    await page.goto('/dashboard');
    await page.waitForURL(/\/(dashboard|apps)/, { timeout: 20000 });

    await expect(page.getByText(QA_TENANT_NAME).first()).toBeVisible({ timeout: 15000 });

    // Verificar store migrado a sessionStorage y libre de localStorage heredado
    const storageInfo = await page.evaluate(() => ({
      session: window.sessionStorage.getItem('Rendo-erp-storage'),
      local: window.localStorage.getItem('Rendo-erp-storage'),
    }));
    expect(storageInfo.session).toContain(QA_TENANT_ID);
    expect(storageInfo.local).toBeNull();

    // No debe ver el enlace Rendo Hub (/admin) ni nombres de clientes protegidos
    await expect(page.locator('a[href="/admin"]')).toHaveCount(0);
    await expect(page.getByText(/Consultorio 25|Djumbo/i)).toHaveCount(0);

    // Intento forzado de entrar a /admin debe redirigir fuera de Rendo Hub
    await page.goto('/admin');
    await page.waitForURL(/\/dashboard/, { timeout: 15000 });

    // Verificar que /ginecologia carga sin ReferenceError (fix setDoctorServices)
    await page.goto('/ginecologia');
    await page.waitForLoadState('networkidle');
  });

  test('Endpoints REST sensibles bloquean acceso anónimo o suplantado (HTTP Zero-Trust)', async ({ request, playwright }, testInfo) => {
    const anonReq = await playwright.request.newContext({
      baseURL: testInfo.project.use.baseURL,
      storageState: { cookies: [], origins: [] },
    });

    try {
      const createRes = await anonReq.post('/api/tenant/create', {
        data: { businessName: 'Intruder Corp', userEmail: 'attacker@evil.com' },
      });
      expect([401, 403]).toContain(createRes.status());

      const empSpoofRes = await anonReq.get(
        '/api/employees?tenantId=af6f32b9-2313-42e1-bdc5-e16e643a0cda&actorEmail=interpapadavid2811@gmail.com'
      );
      expect([401, 403]).toContain(empSpoofRes.status());

      const healthPublicRes = await anonReq.get('/api/telemetry/health?pingOnly=true');
      expect(healthPublicRes.status()).toBe(200);
      const healthPublicJson = await healthPublicRes.json();
      expect(healthPublicJson.status).toBe('ok');

      const healthFullRes = await anonReq.get('/api/telemetry/health');
      const healthFullJson = await healthFullRes.json();
      expect(healthFullJson.memory).toBeUndefined();
      expect(healthFullJson.telemetry).toBeUndefined();
      expect(healthFullJson.apm).toBeUndefined();
      expect(healthFullJson.dbError).toBeUndefined();
    } finally {
      await anonReq.dispose();
    }

    // Aun autenticado como qa-owner, intentar suplantar otro userEmail debe ser rechazado con 403
    const spoofCreateRes = await request.post('/api/tenant/create', {
      data: { businessName: 'Intruder Corp', userEmail: 'attacker@evil.com' },
    });
    expect(spoofCreateRes.status()).toBe(403);
  });

  test('Usuario intruso autenticado sin membresía en QA-AUTO tampoco puede operar como dueño en BD', async () => {
    const creds = JSON.parse(fs.readFileSync(CREDS_FILE, 'utf8'));
    const admin = getQASupabaseAdmin();
    const { data: utRows } = await admin
      .from('user_tenants')
      .select('*')
      .eq('tenant_id', QA_TENANT_ID);

    expect(utRows?.some((r: any) => r.user_email === QA_OWNER_EMAIL)).toBe(true);
    expect(utRows?.some((r: any) => r.user_email === creds.intruderEmail)).toBe(false);
  });

  test('Superadmin en browser inicia solo en rendo corp sin empresas de clientes en el menú', async ({ browser }) => {
    const superAuthPath = path.resolve(process.cwd(), 'playwright/.auth/superadmin.json');
    test.skip(!fs.existsSync(superAuthPath), 'Requiere E2E_SUPERADMIN_EMAIL y E2E_SUPERADMIN_PASSWORD en entorno.');

    const ctx = await browser.newContext({ storageState: superAuthPath });
    const page = await ctx.newPage();
    try {
      await page.goto('/dashboard');
      await page.waitForLoadState('networkidle');
      await expect(page.getByText(/rendo corp/i).first()).toBeVisible({ timeout: 15000 });
      await expect(page.getByTestId('support-mode-banner')).toHaveCount(0);

      const switcherTrigger = page.getByTestId('tenant-switcher-trigger');
      if (await switcherTrigger.isVisible().catch(() => false)) {
        await switcherTrigger.click();
        const menu = page.getByTestId('tenant-switcher-menu');
        await expect(menu).toBeVisible();
        await expect(menu).not.toContainText(/Consultorio 25|Djumbo|QA-AUTO/i);
      }
    } finally {
      await ctx.close();
    }
  });
});
