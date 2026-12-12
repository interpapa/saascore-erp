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

    // Abrir ficha del cliente y verificar 3 pestañas claras: Ficha del Cliente, Historial de Compras, Historial Médico
    await page.getByText('QA-AUTO-Paciente Crédito').first().click();
    await expect(page.getByRole('button', { name: /Ficha del Cliente/i }).first()).toBeVisible({ timeout: 5000 });
    await expect(page.getByRole('button', { name: /Historial de Compras/i }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Historial Médico|Historial & Notas/i }).first()).toBeVisible();

    await page.getByRole('button', { name: /Historial de Compras/i }).first().click();
    await page.getByRole('button', { name: /Historial Médico|Historial & Notas/i }).first().click();
    await expect(page.getByRole('button', { name: /Historial Unificado/i }).first()).toBeVisible({ timeout: 5000 });

    // Crear una nota real en Bitácora y confirmar que aparece inmediatamente en Historial Unificado
    const noteTitle = `Control Nutrición QA ${isMobile ? 'Móvil' : 'PC'}`;
    await page.getByRole('button', { name: /Notas \/ Bitácora/i }).first().click();
    await page.getByRole('button', { name: /\+ Nueva Nota|Atención Clínica \/ Salud/i }).first().click();
    await page.locator('input[placeholder*="Qué trabajo o procedimiento"]').fill(noteTitle);
    await page.locator('textarea[placeholder*="Describe los detalles"]').fill('Peso 72 kg, talla 170 cm. Seguimiento nutricional.');
    await page.getByRole('button', { name: /Guardar Entrada/i }).click();
    await expect(page.getByText(noteTitle).first()).toBeVisible({ timeout: 10000 });

    await page.getByRole('button', { name: /Historial Unificado/i }).first().click();
    await expect(page.getByText(noteTitle).first()).toBeVisible({ timeout: 10000 });

    // Saltar desde ClientDrawer a Clínica (?client_id=...&from=clientes) y verificar regreso a Clientes
    const attendClinicaBtn = page.getByRole('button', { name: /Atender en Clínica/i }).first();
    if (await attendClinicaBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await attendClinicaBtn.click();
      await page.waitForURL(/\/clinica/, { timeout: 15000 });
      await expect(page.getByRole('button', { name: /Volver a Clientes/i }).first()).toBeVisible({ timeout: 15000 });
      await expect(page.getByText(/QA-AUTO-Paciente Crédito/i).filter({ visible: true }).first()).toBeVisible({ timeout: 10000 });
      await page.getByRole('button', { name: /Volver a Clientes/i }).first().click();
      await page.waitForURL(/\/clientes/, { timeout: 15000 });
      await expect(page.getByText('QA-AUTO-Cliente Contado').first()).toBeVisible({ timeout: 15000 });
    } else {
      await page.getByRole('button', { name: /Ficha del Cliente/i }).first().click();
      await page.getByTitle('Cerrar Ficha').click();
    }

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
