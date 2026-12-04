import { test, expect, assertNoMobileHorizontalOverflow } from './fixtures/observability';
import { QA_TENANT_ID, getQASupabaseAdmin } from './helpers/seed_qa_tenant';

test.describe('Contabilidad NIIF (6 Columnas, Balance General, Libro Mayor y Toggle por Empresa)', () => {
  test('Desktop: Balance 6 columnas, Balance General cuadrado, Libro Mayor Analítico y botón Quitar/Poner Balances', async ({ page }, testInfo) => {
    const isMobile = Boolean(testInfo.project.use.isMobile);

    await page.goto('/contabilidad');
    await page.waitForLoadState('networkidle');

    if (isMobile) {
      // En móvil (< md) la vista optimizada muestra cuentas líquidas MobileBankingFeed sin overflow
      await expect(page.getByText(/Caja|Bancos|Tesorería|Saldo/i).first()).toBeVisible({ timeout: 15000 });
      await assertNoMobileHorizontalOverflow(page, '/contabilidad (móvil)');
      return;
    }

    // 1. Pestaña Balance de Comprobación 6 Columnas
    await page.getByRole('button', { name: /Balance de Comprobación/i }).click();
    await expect(page.getByText('1.1.01.01').first()).toBeVisible({ timeout: 15000 });

    // 2. Clic en cuenta 1.1.01.01 abre AccountLedgerDrawer (Libro Mayor Analítico)
    await page.getByText('1.1.01.01').first().click();
    await expect(page.getByText(/Libro Mayor Analítico/i).first()).toBeVisible({ timeout: 10000 });
    await page.keyboard.press('Escape');
    const closeBtn = page.locator('button[aria-label*="Cerrar"], button:has-text("Cerrar")').first();
    if (await closeBtn.isVisible().catch(() => false)) {
      await closeBtn.click();
    }

    // 3. Pestaña Balance General (Estado de Situación Financiera)
    await page.getByRole('button', { name: /Balance General/i }).click();
    await expect(page.getByText(/Ecuación Cuadrada/i).first()).toBeVisible({ timeout: 10000 });

    // 4. Botón adaptable "Quitar / Poner Balances" con verificación real de persistencia en Supabase
    const visibleBtn = page.getByRole('button', { name: /Balances: Visibles/i });
    await expect(visibleBtn).toBeVisible();
    await visibleBtn.click();

    await expect(page.getByRole('button', { name: /Balances: Ocultos/i })).toBeVisible({ timeout: 10000 });

    const admin = getQASupabaseAdmin();
    await expect
      .poll(
        async () => {
          const { data } = await admin.from('tenants').select('metadata').eq('id', QA_TENANT_ID).single();
          return data?.metadata?.accounting_settings?.balances_visible;
        },
        { timeout: 10000 }
      )
      .toBe(false);

    // Confirmar persistencia tras recarga completa
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.getByRole('button', { name: /Balances: Ocultos/i })).toBeVisible({ timeout: 15000 });

    // Restaurar a Visibles para dejar el estado limpio
    await page.getByRole('button', { name: /Balances: Ocultos/i }).click();
    await expect(page.getByRole('button', { name: /Balances: Visibles/i })).toBeVisible({ timeout: 10000 });

    await expect
      .poll(
        async () => {
          const { data } = await admin.from('tenants').select('metadata').eq('id', QA_TENANT_ID).single();
          return data?.metadata?.accounting_settings?.balances_visible;
        },
        { timeout: 10000 }
      )
      .toBe(true);
  });

  test('Caja POS carga bimoneda sin errores y conserva integridad móvil', async ({ page }, testInfo) => {
    const isMobile = Boolean(testInfo.project.use.isMobile);
    await page.goto('/caja');
    await page.waitForLoadState('networkidle');

    await expect(page.getByText(/Punto de Venta \(Caja\)/i).first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/Bs\./i).first()).toBeVisible();

    if (isMobile) {
      await expect(page.getByTestId('mobile-dock')).toBeVisible();
      await assertNoMobileHorizontalOverflow(page, '/caja (móvil)');
    } else {
      await page.getByTestId('pos-bank-accounts-btn').click();
      await expect(page.getByTestId('pos-bank-accounts-modal')).toBeVisible();
    }
  });
});
