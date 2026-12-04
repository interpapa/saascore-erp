import fs from 'node:fs';
import path from 'node:path';
import { test, expect, attachPageGuards } from './fixtures/observability';
import { QA_TENANT_ID, QA_TENANT_NAME } from './helpers/seed_qa_tenant';

test.describe('Aislamiento de Sesiones Multi-Pestaña y Modo Soporte', () => {
  test('Dos pestañas del mismo navegador mantienen sessionStorage completamente independiente', async ({ page, context }) => {
    await page.goto('/dashboard');
    await page.waitForLoadState('networkidle');
    await expect(page.getByText(QA_TENANT_NAME).first()).toBeVisible({ timeout: 15000 });

    // Pestaña 2 en el mismo BrowserContext: modifica una bandera efímera en sessionStorage
    const tab2 = await context.newPage();
    const tab2Guards = attachPageGuards(tab2, 'tab2-isolation');
    try {
      await tab2.goto('/contabilidad');
      await tab2.waitForLoadState('networkidle');

      await tab2.evaluate(() => {
        window.sessionStorage.setItem('qa_tab_isolation_marker', 'TAB_2_ONLY');
      });

      const tab1Marker = await page.evaluate(() => window.sessionStorage.getItem('qa_tab_isolation_marker'));
      const tab1Store = await page.evaluate(() => window.sessionStorage.getItem('Rendo-erp-storage'));
      const tab2Store = await tab2.evaluate(() => window.sessionStorage.getItem('Rendo-erp-storage'));

      expect(tab1Marker).toBeNull();
      expect(tab1Store).toContain(QA_TENANT_ID);
      expect(tab2Store).toContain(QA_TENANT_ID);
      tab2Guards.assertZeroErrors();
    } finally {
      await tab2.close();
    }
  });

  test('Superadmin en Modo Soporte (Pestaña 2) no contamina rendo corp (Pestaña 1)', async ({ browser }) => {
    const superAuthPath = path.resolve(process.cwd(), 'playwright/.auth/superadmin.json');
    test.skip(!fs.existsSync(superAuthPath), 'Requiere E2E_SUPERADMIN_EMAIL y E2E_SUPERADMIN_PASSWORD en entorno.');

    const ctx = await browser.newContext({ storageState: superAuthPath });
    const tab1 = await ctx.newPage();
    const tab2 = await ctx.newPage();
    const g1 = attachPageGuards(tab1, 'superadmin-tab1');
    const g2 = attachPageGuards(tab2, 'superadmin-tab2');

    try {
      await tab1.goto('/dashboard');
      await tab1.waitForLoadState('networkidle');
      await expect(tab1.getByText(/rendo corp/i).first()).toBeVisible({ timeout: 15000 });

      await tab2.goto('/admin');
      await tab2.waitForLoadState('networkidle');

      const searchInput = tab2.getByPlaceholder(/Buscar/i).first();
      if (await searchInput.isVisible().catch(() => false)) {
        await searchInput.fill(QA_TENANT_NAME);
      }

      const row = tab2.locator('tr, div').filter({ hasText: QA_TENANT_NAME }).first();
      await row.getByRole('button', { name: /Entrar/i }).first().click();

      await tab2.waitForURL(/\/(dashboard|apps)/, { timeout: 20000 });
      await expect(tab2.getByTestId('support-mode-banner')).toBeVisible({ timeout: 15000 });
      await expect(tab2.getByTestId('tenant-switcher-support-badge')).toBeVisible();

      // Verificar que Tab 1 sigue aislada en rendo corp tras recarga
      await tab1.reload({ waitUntil: 'networkidle' });
      await expect(tab1.getByTestId('support-mode-banner')).toHaveCount(0);
      await expect(tab1.getByText(/rendo corp/i).first()).toBeVisible();

      // Salir de Modo Soporte limpiamente en Tab 2
      await tab2.getByTestId('support-mode-exit-btn').click();
      await tab2.waitForURL(/\/admin/, { timeout: 15000 });

      g1.assertZeroErrors();
      g2.assertZeroErrors();
    } finally {
      await ctx.close();
    }
  });
});
