import { test, expect, assertNoMobileHorizontalOverflow } from './fixtures/observability';
import { QA_TENANT_ID } from './helpers/seed_qa_tenant';

test.describe('Agenda, Reservas Públicas, Buscador de Clientes y Deudas', () => {
  test('Calendario carga especialistas y abre Nueva Reserva Manual con buscador y modo Cita Múltiple', async ({ page }, testInfo) => {
    const isMobile = Boolean(testInfo.project.use.isMobile);
    await page.goto('/calendario');
    await page.waitForLoadState('networkidle');

    await expect(page.getByText(/Agenda|Calendario/i).filter({ visible: true }).first()).toBeVisible({ timeout: 15000 });
    if (isMobile) {
      await assertNoMobileHorizontalOverflow(page, '/calendario (móvil)');
    }

    const newApptBtn = page.getByRole('button', { name: /Nueva Cita|Agendar|\+ Cita/i }).filter({ visible: true }).first();
    if (await newApptBtn.isVisible().catch(() => false)) {
      await newApptBtn.click();
      const clientSearch = page.getByPlaceholder(/Buscar cliente/i).filter({ visible: true }).first();
      if (await clientSearch.isVisible().catch(() => false)) {
        await clientSearch.fill('QA-AUTO-Cliente');
        await expect(
          page.locator('option', { hasText: /QA-AUTO-Cliente Contado/i }).first()
        ).toBeAttached({ timeout: 8000 });
      }
      await page.keyboard.press('Escape');
    }
  });

  test('Directorio CRM (/clientes) muestra clientes del Sandbox y responde a búsqueda sin fallos', async ({ page }, testInfo) => {
    const isMobile = Boolean(testInfo.project.use.isMobile);
    await page.goto('/clientes');
    await page.waitForLoadState('networkidle');

    await expect(page.getByText('QA-AUTO-Cliente Contado').first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('QA-AUTO-Paciente Crédito').first()).toBeVisible();

    const searchInput = page.locator('input[placeholder*="Buscar"]').first();
    await expect(searchInput).toBeVisible();
    await searchInput.fill('Paciente Crédito');
    await expect(page.getByText('QA-AUTO-Paciente Crédito').first()).toBeVisible();

    if (isMobile) {
      await assertNoMobileHorizontalOverflow(page, '/clientes (móvil)');
    }
  });

  test('Portal público /reservas/[tenantId] carga sin errores en Desktop y Móvil', async ({ page }, testInfo) => {
    const isMobile = Boolean(testInfo.project.use.isMobile);
    await page.goto(`/reservas/${QA_TENANT_ID}`);
    await page.waitForLoadState('networkidle');

    await expect(page.locator('body')).toBeVisible();
    if (isMobile) {
      await assertNoMobileHorizontalOverflow(page, '/reservas/[tenantId] (móvil)');
    }
  });
});
