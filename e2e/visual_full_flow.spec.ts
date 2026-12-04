import { test, expect, assertNoMobileHorizontalOverflow } from './fixtures/observability';
import { QA_TENANT_NAME } from './helpers/seed_qa_tenant';

test.describe('1. Launcher, App Store & Navegación Principal (Zero-Trust Real)', () => {
  test('Dashboard carga con Rendo OS y el nombre del tenant QA-AUTO', async ({ page }, testInfo) => {
    const isMobile = Boolean(testInfo.project.use.isMobile);
    await page.goto('/dashboard');
    await page.waitForLoadState('networkidle');

    await expect(page.getByText('Rendo OS').first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('dashboard-tenant-name')).toContainText(QA_TENANT_NAME);

    if (isMobile) {
      await expect(page.getByTestId('mobile-dock')).toBeVisible();
      await assertNoMobileHorizontalOverflow(page, '/dashboard (móvil)');
    }
  });

  test('App Store (/apps) muestra Mercado de Aplicaciones y enlaces Abrir Módulo', async ({ page }, testInfo) => {
    const isMobile = Boolean(testInfo.project.use.isMobile);
    await page.goto('/apps');
    await page.waitForLoadState('networkidle');

    await expect(page.getByText(/Mercado de Aplicaciones/i).filter({ visible: true }).first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/Caja POS/i).filter({ visible: true }).first()).toBeVisible();
    await expect(page.locator('a[href="/caja"]').filter({ visible: true }).first()).toBeVisible();

    if (isMobile) {
      await assertNoMobileHorizontalOverflow(page, '/apps (móvil)');
    }
  });

  test('Inventario adapta vista Desktop vs InventarioExpress Móvil', async ({ page }, testInfo) => {
    const isMobile = Boolean(testInfo.project.use.isMobile);
    await page.goto('/inventario');
    await page.waitForLoadState('networkidle');

    if (isMobile) {
      await expect(page.getByTestId('inventory-mobile-view')).toBeVisible({ timeout: 15000 });
      await assertNoMobileHorizontalOverflow(page, '/inventario (móvil)');
    } else {
      await expect(page.getByRole('heading', { name: /Inventario de Mercancías/i })).toBeVisible({ timeout: 15000 });
    }
  });
});
