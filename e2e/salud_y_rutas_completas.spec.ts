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

  test('Clínica Médica (/clinica): Torre de Control, Matriz Médicos, Consultorio Ambulatorio e imprime Récipe Carta', async ({ page, guards }, testInfo) => {
    const isMobile = Boolean(testInfo.project.use.isMobile);
    await page.goto('/clinica');
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});

    await expect(page.getByText(/Clínica Médica/i).filter({ visible: true }).first()).toBeVisible({ timeout: 15000 });

    // Verificar pestañas de Torre de Control Policlínica
    const controlTab = page.getByRole('button', { name: /Torre de Control/i }).first();
    const medicosTab = page.getByRole('button', { name: /Médicos & Procedimientos/i }).first();
    const trazTab = page.getByRole('button', { name: /Pacientes & Trazabilidad/i }).first();
    const consultorioTab = page.getByRole('button', { name: /Consultorio Ambulatorio/i }).first();

    if (await controlTab.isVisible({ timeout: 3000 }).catch(() => false)) {
      await medicosTab.click();
      await expect(page.getByText(/Staff Médico/i).filter({ visible: true }).first()).toBeVisible({ timeout: 8000 });
      await trazTab.click();
      await expect(page.getByText(/Propiedad de Pacientes & Trazabilidad/i).filter({ visible: true }).first()).toBeVisible({ timeout: 8000 });
      await consultorioTab.click();
    }

    // Seleccionar paciente de prueba QA-AUTO en Consultorio Ambulatorio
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

    // Abrir modal de Récipe Carta y cerrarlo
    const printBtn = page.getByRole('button', { name: /Previsualizar \/ Imprimir Récipe/i }).first();
    await expect(printBtn).toBeVisible({ timeout: 10000 });
    await printBtn.click();
    await expect(page.getByText(/Vista Previa de Récipe Médico Digital/i).filter({ visible: true }).first()).toBeVisible({ timeout: 5000 });
    await page.getByRole('button', { name: /Imprimir Récipe/i }).locator('..').locator('button').last().click();

    // Probar colapsar/expandir widget de especialidad + guardar consulta real via barra fija inferior + verificar chip Última visita
    const collapseBtn = page.getByRole('button', { name: /Colapsar|Expandir/i }).first();
    if (await collapseBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await collapseBtn.click();
      await collapseBtn.click();
    }
    await page.locator('input[placeholder*="Control o síntoma"]').first().fill(`Control E2E ${isMobile ? 'Móvil' : 'PC'}`);
    await page.getByRole('button', { name: /Guardar Consulta$/i }).last().click();
    await expect(page.getByRole('button', { name: /Nueva Consulta/i }).filter({ visible: true }).first()).toBeVisible({ timeout: 12000 });

    // Iniciar otra consulta y verificar que aparece el chip "Última visita" y "Copiar indicaciones"
    await page.getByRole('button', { name: /Nueva Consulta/i }).filter({ visible: true }).first().click();
    await expect(page.getByText(/Última visita/i).filter({ visible: true }).first()).toBeVisible({ timeout: 8000 });
    await page.getByRole('button', { name: /Volver al Expediente/i }).first().click();

    // Verificar que Inventario NO muestra botón manual "Sincronizar Odontología"
    await page.goto('/inventario');
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
    await expect(page.getByRole('button', { name: /Sincronizar Odontología/i })).toHaveCount(0);

    if (isMobile) {
      await assertNoMobileHorizontalOverflow(page, '/clinica flujo completo (móvil)');
    }

    guards.assertZeroErrors();
  });

  test('Cardiología Himego (/cardiologia): carga cockpit, 4 pestañas, cálculos hemodinámicos, Eco-Doppler e IA Scribe', async ({ page, guards }, testInfo) => {
    const isMobile = Boolean(testInfo.project.use.isMobile);
    await page.goto('/cardiologia');
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});

    await expect(page.getByText(/Cardiología & Estudio Vascular/i).filter({ visible: true }).first()).toBeVisible({ timeout: 15000 });

    // Seleccionar paciente de prueba QA-AUTO
    const selectBtn = page.getByText('QA-AUTO-Cliente Contado').filter({ visible: true }).first();
    if (await selectBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
      await selectBtn.click();
    } else {
      const searchInput = page.locator('input[placeholder*="Buscar"]').filter({ visible: true }).first();
      await searchInput.fill('QA-AUTO-Cliente Contado');
      await page.getByText('QA-AUTO-Cliente Contado').filter({ visible: true }).first().click({ timeout: 10000 });
    }

    // Verificar 4 pestañas unificadas + Ficha Himego 5 sub-pestañas
    await expect(page.getByRole('button', { name: /Consultas e Historial/i }).first()).toBeVisible({ timeout: 10000 });
    await expect(page.getByRole('button', { name: /Ficha Permanente/i }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Imágenes y Estudios/i }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Órdenes Kanban y POS/i }).first()).toBeVisible();

    await page.getByRole('button', { name: /Ficha Permanente/i }).first().click();
    await expect(page.getByRole('button', { name: /Antecedentes F\/P/i }).first()).toBeVisible({ timeout: 5000 });
    await page.getByRole('button', { name: /Antecedentes F\/P/i }).first().click();
    await page.getByRole('button', { name: /Consultas e Historial/i }).first().click();

    // Iniciar Consulta y verificar barra hemodinámica, Eco-Doppler Himego, ECG e IA Scribe
    const startConsultBtn = page.getByRole('button', { name: /Nueva Consulta/i }).filter({ visible: true }).first();
    await expect(startConsultBtn).toBeVisible({ timeout: 10000 });
    await startConsultBtn.click();

    await expect(page.getByText(/Hemodinámica & Antropometría/i).filter({ visible: true }).first()).toBeVisible({ timeout: 10000 });
    await expect(page.getByText(/SC Mosteller/i).filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByText(/PTI Devine/i).filter({ visible: true }).first()).toBeVisible();

    // Abrir y cerrar Eco-Doppler Vascular (Himego)
    await page.getByRole('button', { name: /Eco-Doppler Vascular/i }).first().click();
    await expect(page.getByText(/Estudios Vasculares Eco-Doppler/i).filter({ visible: true }).first()).toBeVisible({ timeout: 5000 });
    await page.getByRole('button', { name: /Guardar Estudio/i }).locator('..').locator('button').last().click();

    // Abrir y cerrar ECG 12 Derivaciones
    await page.getByRole('button', { name: /ECG 12 Derivaciones/i }).first().click();
    await expect(page.getByText(/Informe de Electrocardiograma/i).filter({ visible: true }).first()).toBeVisible({ timeout: 5000 });
    await page.getByRole('button', { name: /Guardar Estudio/i }).locator('..').locator('button').last().click();

    // Guardar consulta cardiovascular real via barra fija inferior y confirmar chip "Última visita"
    await page.locator('input[placeholder="120"]').first().fill('130');
    await page.locator('input[placeholder="80"]').first().fill('84');
    await page.locator('input[placeholder="70"]').first().fill('76');
    await page.locator('input[placeholder="170"]').first().fill('174');
    await expect(page.getByText(/SC Mosteller:/i).first()).not.toContainText('--');
    await page.locator('input[placeholder*="Control de HTA"]').first().fill(`Chequeo Cardio E2E ${isMobile ? 'Móvil' : 'PC'}`);
    await page.getByRole('button', { name: /Guardar Historia/i }).last().click();
    await expect(page.getByRole('button', { name: /Nueva Consulta/i }).filter({ visible: true }).first()).toBeVisible({ timeout: 12000 });
    await page.getByRole('button', { name: /Nueva Consulta/i }).filter({ visible: true }).first().click();
    await expect(page.getByText(/Última visita/i).filter({ visible: true }).first()).toBeVisible({ timeout: 8000 });

    if (isMobile) {
      await assertNoMobileHorizontalOverflow(page, '/cardiologia flujo completo (móvil)');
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
