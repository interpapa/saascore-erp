import { test, expect } from './fixtures/observability';

test.describe('Chaos Monkey & Stress Testing UI (Sesión Real)', () => {
  test('Ráfaga de apertura/cierre repetido de modal bancario en /caja sin congelar la app', async ({ page }) => {
    await page.goto('/caja');
    await page.waitForLoadState('networkidle');

    const bankBtn = page.getByTestId('pos-bank-accounts-btn');
    await expect(bankBtn).toBeVisible({ timeout: 15000 });

    for (let i = 0; i < 4; i++) {
      await bankBtn.click();
      await expect(page.getByTestId('pos-bank-accounts-modal')).toBeVisible();
      const closeBtn = page.getByTestId('pos-bank-accounts-modal').locator('button').first();
      await closeBtn.click();
      await expect(page.getByTestId('pos-bank-accounts-modal')).toHaveCount(0);
    }

    await expect(page.getByText(/Punto de Venta \(Caja\)/i).first()).toBeVisible();
  });

  test('Simulación de red inestable (latencia real de 300ms) en /inventario sin crash', async ({ page }) => {
    await page.route('**/api/**', async (route) => {
      await new Promise((r) => setTimeout(r, 300));
      await route.continue();
    });

    await page.goto('/inventario');
    await page.waitForLoadState('networkidle');
    await expect(page).toHaveURL(/.*inventario/);
    await expect(page.getByText(/QA-AUTO-Resina Dental Kit/i).filter({ visible: true }).first()).toBeVisible({ timeout: 15000 });
  });

  test('Fuzzing hostil y anti-XSS en buscador de /clientes', async ({ page }) => {
    await page.goto('/clientes');
    await page.waitForLoadState('networkidle');

    const searchInput = page.locator('input[placeholder*="Buscar"]').first();
    await expect(searchInput).toBeVisible({ timeout: 15000 });

    const hostileQueries = [
      '<script>alert(1)</script>',
      "'; DROP TABLE clients; --",
      '🔥🚀💈✨🎉',
      'V-99999999999999999999999999999999',
    ];

    for (const q of hostileQueries) {
      await searchInput.fill(q);
      await page.waitForTimeout(100);
    }

    await searchInput.fill('');
    await expect(page.getByText('QA-AUTO-Cliente Contado').first()).toBeVisible();
  });
});
