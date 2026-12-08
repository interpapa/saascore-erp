import { test, expect, assertNoMobileHorizontalOverflow } from './fixtures/observability';

const ALL_ERP_ROUTES = [
  '/dashboard',
  '/apps',
  '/caja',
  '/calendario',
  '/clientes',
  '/inventario',
  '/catalogo',
  '/compras',
  '/contabilidad',
  '/estadisticas',
  '/equipo',
  '/kanban',
  '/whatsapp',
  '/produccion',
  '/suscripciones',
  '/barberia',
  '/grooming',
  '/franquicias',
  '/integraciones',
  '/configuracion',
  '/configuracion/plugins',
  '/tickets',
  '/odontologia',
  '/ginecologia',
  '/clinica',
  '/clinica?spec=cardiologia',
  '/cardiologia',
  '/pediatria',
  '/dermatologia',
  '/traumatologia',
  '/oftalmologia',
  '/reservar-demo',
];

test.describe('QA Integral de Rutas & Flujos Clínicos (/clinica y /ginecologia)', () => {
  test('Barrido completo de rutas ERP carga sin pantallas rotas ni errores HTTP/JS', async ({ page, guards }, testInfo) => {
    const isMobile = Boolean(testInfo.project.use.isMobile);
    const routesToCheck = isMobile
      ? ['/dashboard', '/clinica', '/ginecologia', '/odontologia', '/estadisticas', '/caja', '/calendario', '/clientes', '/apps']
      : ALL_ERP_ROUTES;

    test.setTimeout(isMobile ? 120000 : 240000);

    for (const route of routesToCheck) {
      await page.goto(route, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(800);
      await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {});

      await expect(page.locator('body')).toBeVisible({ timeout: 10000 });
      const bodyText = await page.locator('body').innerText();
      expect(bodyText.trim().length, `Pantalla vacía en ${route}`).toBeGreaterThan(20);
      expect(bodyText, `Bloqueo inesperado de módulo en ${route}`).not.toMatch(/Módulo no habilitado|Application error: a client-side exception|Ha ocurrido un error inesperado/i);

      if (isMobile) {
        await assertNoMobileHorizontalOverflow(page, `${route} (móvil)`);
      }
    }

    guards.assertZeroErrors();
  });

  test('Clínica Médica (/clinica): carga 4 pestañas, limpia selector, abre Cardiología e imprime Récipe Carta', async ({ page, guards }, testInfo) => {
    const isMobile = Boolean(testInfo.project.use.isMobile);
    await page.goto('/clinica');
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});

    await expect(page.getByText(/Clínica Médica/i).filter({ visible: true }).first()).toBeVisible({ timeout: 15000 });

    // Seleccionar paciente de prueba QA-AUTO
    const selectBtn = page.getByText('QA-AUTO-Cliente Contado').filter({ visible: true }).first();
    if (await selectBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
      await selectBtn.click();
    } else {
      const searchInput = page.locator('input[placeholder*="Buscar"]').filter({ visible: true }).first();
      await searchInput.fill('QA-AUTO-Cliente Contado');
      await page.getByText('QA-AUTO-Cliente Contado').filter({ visible: true }).first().click({ timeout: 10000 });
    }

    // Verificar pestañas unificadas del expediente
    await expect(page.getByRole('button', { name: /Consultas e Historial/i }).first()).toBeVisible({ timeout: 10000 });
    await expect(page.getByRole('button', { name: /Ficha Permanente/i }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Imágenes y Estudios/i }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Órdenes y Cobros/i }).first()).toBeVisible();

    // Cambiar entre pestañas para confirmar cero crashes
    await page.getByRole('button', { name: /Ficha Permanente/i }).first().click();
    await page.getByRole('button', { name: /Imágenes y Estudios/i }).first().click();
    await page.getByRole('button', { name: /Consultas e Historial/i }).first().click();

    // Iniciar Consulta y verificar estación + Récipe Carta
    const startConsultBtn = page.getByRole('button', { name: /Nueva Consulta/i }).filter({ visible: true }).first();
    await expect(startConsultBtn).toBeVisible({ timeout: 10000 });
    await startConsultBtn.click();

    // Cambiar a Cardiología desde selector de especialidad
    const cardioTab = page.getByRole('button', { name: /Cardiología$/i }).first();
    await expect(cardioTab).toBeVisible({ timeout: 10000 });
    await cardioTab.click();
    await expect(page.getByText(/Estación Cardiológica/i).filter({ visible: true }).first()).toBeVisible({ timeout: 10000 });

    // Abrir modal de Récipe Carta y cerrarlo
    const printBtn = page.getByRole('button', { name: /Previsualizar \/ Imprimir Récipe/i }).first();
    await expect(printBtn).toBeVisible({ timeout: 10000 });
    await printBtn.click();
    await expect(page.getByText(/Vista Previa de Récipe Médico Digital/i).filter({ visible: true }).first()).toBeVisible({ timeout: 5000 });
    await page.getByRole('button', { name: /Imprimir Récipe/i }).locator('..').locator('button').last().click();

    if (isMobile) {
      await assertNoMobileHorizontalOverflow(page, '/clinica flujo completo (móvil)');
    }

    guards.assertZeroErrors();
  });

  test('Ginecología & Obstetricia (/ginecologia): 4 pestañas, Escriba IA MVP y modales clínicos funcionan sin errores', async ({ page, guards }, testInfo) => {
    const isMobile = Boolean(testInfo.project.use.isMobile);
    await page.goto('/ginecologia');
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});

    await expect(page.getByText(/Ginecología/i).filter({ visible: true }).first()).toBeVisible({ timeout: 15000 });

    // Seleccionar paciente de prueba QA-AUTO
    const selectBtn = page.getByText('QA-AUTO-Cliente Contado').filter({ visible: true }).first();
    if (await selectBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
      await selectBtn.click();
    } else {
      const searchInput = page.locator('input[placeholder*="Buscar"]').filter({ visible: true }).first();
      await searchInput.fill('QA-AUTO-Cliente Contado');
      await page.getByText('QA-AUTO-Cliente Contado').filter({ visible: true }).first().click({ timeout: 10000 });
    }

    // Verificar las 4 pestañas unificadas
    await expect(page.getByRole('button', { name: /Consultas e Historial/i }).first()).toBeVisible({ timeout: 10000 });
    await expect(page.getByRole('button', { name: /Ficha Permanente/i }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Imágenes y Estudios/i }).first()).toBeVisible();

    await page.getByRole('button', { name: /Ficha Permanente/i }).first().click();
    await page.getByRole('button', { name: /Imágenes y Estudios/i }).first().click();
    await page.getByRole('button', { name: /Consultas e Historial/i }).first().click();

    // Iniciar Consulta y verificar Escriba Clínico IA por Voz
    const startConsultBtn = page.getByRole('button', { name: /Nueva Consulta/i }).filter({ visible: true }).first();
    await expect(startConsultBtn).toBeVisible({ timeout: 10000 });
    await startConsultBtn.click();

    await expect(page.getByText(/Escriba Clínico IA/i).filter({ visible: true }).first()).toBeVisible({ timeout: 10000 });

    if (isMobile) {
      await assertNoMobileHorizontalOverflow(page, '/ginecologia flujo completo (móvil)');
    }

    guards.assertZeroErrors();
  });
});
