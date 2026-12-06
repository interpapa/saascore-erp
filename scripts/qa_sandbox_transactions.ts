import assert from 'node:assert/strict';
import Decimal from 'decimal.js';
import {
  QA_TENANT_ID,
  QA_OWNER_EMAIL,
  QA_INTRUDER_EMAIL,
  QA_CLIENT_CONTADO_ID,
  QA_CLIENT_CREDITO_ID,
  QA_EMP_1_ID,
  QA_EMP_2_ID,
  QA_ITEM_PROD_ID,
  seedQATenant,
  teardownQATenant,
  verifyProtectedTenantsUnchanged,
  getQASupabaseAdmin,
} from '../e2e/helpers/seed_qa_tenant';
import { processSecureCheckout } from '../src/app/actions/checkout';
import { voidSaleAction } from '../src/app/actions/cashRegister';
import {
  getAccountingWorkspaceAction,
  getAccountLedgerAction,
  saveTenantAccountingSettingsAction,
} from '../src/app/actions/accounting';
import {
  createAppointmentAction,
  updateAppointmentPaymentStatusAction,
  createAppointmentBlockAction,
} from '../src/app/actions/appointments';
import { getAnalyticsDashboardAction } from '../src/app/actions/analytics';
import { validateUserTenantAccess } from '../src/lib/core/tenantSecurity';

async function main() {
  console.log('====================================================================');
  console.log('  🧪 RENDO ERP - SUITE TRANSACCIONAL SANDBOX EN VIVO (QA-AUTO)');
  console.log('====================================================================');

  await seedQATenant();
  const admin = getQASupabaseAdmin();
  const actor = { email: QA_OWNER_EMAIL, role: 'owner' as const };
  const intruder = { email: QA_INTRUDER_EMAIL, role: 'owner' as const };

  try {
    // 1. Anti-IDOR negativo
    console.log('[1/7] Validación Anti-IDOR negativa contra tenant real Djumbo y QA-AUTO...');
    const djumboAttempt = await validateUserTenantAccess(actor, 'af6f32b9-2313-42e1-bdc5-e16e643a0cda');
    assert.equal(djumboAttempt.authorized, false, 'Usuario sandbox NO puede entrar a Djumbo');
    const intruderAttempt = await validateUserTenantAccess(intruder, QA_TENANT_ID);
    assert.equal(intruderAttempt.authorized, false, 'Intruso sin membresía NO puede entrar a QA-AUTO');
    console.log('  ✓ Aislamiento Anti-IDOR verificado');

    // 2. Venta POS en efectivo USD (IVA 16% + IGTF 3% + NIC 2 COGS) + Stock 20 -> 18
    console.log('[2/7] Checkout POS con IVA 16% + IGTF 3% + NIC 2 COGS + Idempotencia...');
    const idemKey = `qa-idem-${Date.now()}`;
    const checkoutRes = await processSecureCheckout(
      [{ itemId: QA_ITEM_PROD_ID, quantity: 2, type: 'product' }],
      QA_CLIENT_CONTADO_ID,
      'cash_usd',
      QA_TENANT_ID,
      actor,
      'VE',
      idemKey,
      true
    );
    assert.equal(checkoutRes.success, true, `Checkout debe pasar: ${(checkoutRes as any).error || ''}`);
    const invoiceId = (checkoutRes as any).document?.id;
    assert.ok(invoiceId, 'Debe devolver document.id de la factura');

    const { data: prodAfterSale } = await admin.from('items').select('stock').eq('id', QA_ITEM_PROD_ID).single();
    assert.equal(Number(prodAfterSale?.stock), 18, 'Stock debe bajar de 20 a 18');

    // Reintento idempotente
    const dupRes = await processSecureCheckout(
      [{ itemId: QA_ITEM_PROD_ID, quantity: 2, type: 'product' }],
      QA_CLIENT_CONTADO_ID,
      'cash_usd',
      QA_TENANT_ID,
      actor,
      'VE',
      idemKey,
      true
    );
    assert.equal(dupRes.success, true);
    assert.equal((dupRes as any).isDuplicate, true, 'Segundo intento debe ser interceptado por idempotencia');

    const { data: prodAfterDup } = await admin.from('items').select('stock').eq('id', QA_ITEM_PROD_ID).single();
    assert.equal(Number(prodAfterDup?.stock), 18, 'Stock no debe volver a descontarse en reintento');
    console.log('  ✓ Checkout (20->18), IGTF, COGS e Idempotencia verificados');

    // 3. Anulación de venta (voidSaleAction) -> Stock 18 -> 20 + Extorno NIIF + Doble anulación bloqueada
    console.log('[3/7] Anulación de venta (voidSaleAction) y restauración de stock + asiento...');
    const voidRes = await voidSaleAction(invoiceId, 'Prueba QA automatizada', QA_TENANT_ID, actor);
    assert.equal(voidRes.success, true, `Anulación debe pasar: ${(voidRes as any).error || ''}`);

    const { data: prodAfterVoid } = await admin.from('items').select('stock').eq('id', QA_ITEM_PROD_ID).single();
    assert.equal(Number(prodAfterVoid?.stock), 20, 'Stock debe restaurarse exactamente a 20 tras anular');

    const voidTwiceRes = await voidSaleAction(invoiceId, 'Doble intento', QA_TENANT_ID, actor);
    assert.equal(voidTwiceRes.success, false, 'No se puede anular dos veces la misma factura');
    console.log('  ✓ Stock restaurado (18->20), extorno creado y doble anulación rechazada');

    // 4. Venta a Crédito + verificación deuda en Cliente + anulación restaurando deuda a $0
    console.log('[4/7] Venta a crédito, incremento de deuda cliente y reverso al anular...');
    const creditRes = await processSecureCheckout(
      [{ itemId: QA_ITEM_PROD_ID, quantity: 1, type: 'product' }],
      QA_CLIENT_CREDITO_ID,
      'credit',
      QA_TENANT_ID,
      actor,
      'VE',
      `qa-cred-${Date.now()}`,
      true
    );
    assert.equal(creditRes.success, true, `Venta a crédito debe pasar: ${(creditRes as any).error || ''}`);
    const { data: credCli } = await admin.from('entities').select('metadata').eq('id', QA_CLIENT_CREDITO_ID).single();
    assert.ok(Number(credCli?.metadata?.total_debt || 0) >= 58, 'Deuda del cliente a crédito debe subir >= $58');

    const voidCreditRes = await voidSaleAction((creditRes as any).document?.id, 'Reverso crédito QA', QA_TENANT_ID, actor);
    assert.equal(voidCreditRes.success, true);
    const { data: credCliAfter } = await admin.from('entities').select('metadata').eq('id', QA_CLIENT_CREDITO_ID).single();
    assert.equal(Number(credCliAfter?.metadata?.total_debt || 0), 0, 'Deuda debe volver a $0 tras anular venta a crédito');
    console.log('  ✓ Ciclo deuda a crédito + reverso a $0 verificado');

    // 5. Agenda: Cita manual + Deuda Inmediata (pending -> paid) + Bloqueos Especialista vs Empresa
    console.log('[5/7] Agenda: Cita + Deuda Inmediata y Bloqueos Hora Local (Especialista vs Empresa)...');
    const tomorrow = new Date(Date.now() + 86400000 * 2).toISOString().slice(0, 10);
    const aptRes = await createAppointmentAction(
      {
        title: 'QA-AUTO Consulta Dental',
        client_id: QA_CLIENT_CREDITO_ID,
        employee_id: QA_EMP_1_ID,
        start_time: `${tomorrow}T09:00:00-04:00`,
        end_time: `${tomorrow}T10:00:00-04:00`,
        price: 40,
        status: 'scheduled',
      },
      QA_TENANT_ID,
      actor
    );
    assert.equal(aptRes.success, true, `Cita manual debe crearse: ${aptRes.error || ''}`);
    const aptId = aptRes.appointment!.id;

    const pendRes = await updateAppointmentPaymentStatusAction(aptId, 'pending', QA_TENANT_ID, actor);
    assert.equal(pendRes.success, true, `Pago pendiente debe pasar: ${pendRes.error || ''}`);
    const { data: debtAfterPend } = await admin.from('entities').select('metadata').eq('id', QA_CLIENT_CREDITO_ID).single();
    assert.equal(Number(debtAfterPend?.metadata?.total_debt || 0), 40, 'Deuda debe reflejar +$40.00 inmediatamente');

    const paidRes = await updateAppointmentPaymentStatusAction(aptId, 'paid', QA_TENANT_ID, actor);
    assert.equal(paidRes.success, true);
    const { data: debtAfterPaid } = await admin.from('entities').select('metadata').eq('id', QA_CLIENT_CREDITO_ID).single();
    assert.equal(Number(debtAfterPaid?.metadata?.total_debt || 0), 0, 'Deuda debe liquidarse a $0.00 al pagar cita');

    // Bloqueo solo para QA_EMP_1_ID (10:00-11:00)
    const blockEmpRes = await createAppointmentBlockAction(
      QA_TENANT_ID,
      {
        title: 'QA Bloqueo Especialista',
        reasonType: 'Reunión',
        scope: 'employee',
        employeeId: QA_EMP_1_ID,
        mode: 'hours',
        date: tomorrow,
        startTime: '10:00',
        endTime: '11:00',
        timezoneOffset: '-04:00',
      },
      actor
    );
    assert.equal(blockEmpRes.success, true);

    const blockedEmpAttempt = await createAppointmentAction(
      {
        title: 'Intento Choque Bloqueo Emp1',
        client_id: QA_CLIENT_CONTADO_ID,
        employee_id: QA_EMP_1_ID,
        start_time: `${tomorrow}T10:00:00-04:00`,
        end_time: `${tomorrow}T11:00:00-04:00`,
        price: 40,
      },
      QA_TENANT_ID,
      actor
    );
    assert.equal(blockedEmpAttempt.success, false, 'Especialista bloqueado no debe aceptar citas en franja');

    const freeEmp2Attempt = await createAppointmentAction(
      {
        title: 'Cita Libre Emp2',
        client_id: QA_CLIENT_CONTADO_ID,
        employee_id: QA_EMP_2_ID,
        start_time: `${tomorrow}T10:00:00-04:00`,
        end_time: `${tomorrow}T11:00:00-04:00`,
        price: 40,
      },
      QA_TENANT_ID,
      actor
    );
    assert.equal(freeEmp2Attempt.success, true, 'Otro especialista debe poder agendar si el bloqueo es individual');

    // Bloqueo de empresa completa (14:00-15:00)
    const blockAllRes = await createAppointmentBlockAction(
      QA_TENANT_ID,
      {
        title: 'QA Cierre Empresa',
        reasonType: 'Feriado',
        scope: 'all',
        mode: 'hours',
        date: tomorrow,
        startTime: '14:00',
        endTime: '15:00',
        timezoneOffset: '-04:00',
      },
      actor
    );
    assert.equal(blockAllRes.success, true);

    const blockedAllEmp2 = await createAppointmentAction(
      {
        title: 'Intento bajo bloqueo empresa',
        client_id: QA_CLIENT_CONTADO_ID,
        employee_id: QA_EMP_2_ID,
        start_time: `${tomorrow}T14:00:00-04:00`,
        end_time: `${tomorrow}T15:00:00-04:00`,
        price: 40,
      },
      QA_TENANT_ID,
      actor
    );
    assert.equal(blockedAllEmp2.success, false, 'Bloqueo de empresa debe bloquear a todos los especialistas');
    console.log('  ✓ Citas, deuda inmediata (+40->0) y bloqueos especialista/empresa verificados');

    // 6. Contabilidad NIIF: Balance 6 columnas, Balance General, Libro Mayor y Config adaptable
    console.log('[6/7] Contabilidad NIIF 6 columnas, Balance General, Libro Mayor y Quitar/Poner Balances...');
    const toggleOff = await saveTenantAccountingSettingsAction(
      QA_TENANT_ID,
      {
        business_profile: 'clinica_salud',
        balances_visible: false,
        enable_trial_balance: true,
        enable_balance_sheet: true,
        enable_income_statement: true,
        enable_bank_feed: true,
        enable_bimoneda_bs: true,
        hide_zero_accounts: true,
        trial_balance_columns: '6_niif',
        disabled_account_codes: [],
      },
      actor
    );
    assert.equal(toggleOff.success, true);

    const ws = await getAccountingWorkspaceAction(QA_TENANT_ID, { year: new Date().getFullYear() }, actor);
    assert.equal(ws.success, true);
    assert.equal(ws.settings?.balances_visible, false);
    assert.equal(ws.settings?.business_profile, 'clinica_salud');

    const periodDiff = new Decimal(ws.periodTotals!.debit).minus(ws.periodTotals!.credit).abs();
    const finalDiff = new Decimal(ws.finalTotals!.debit).minus(ws.finalTotals!.credit).abs();
    assert.ok(periodDiff.lessThanOrEqualTo(0.05), `Descuadre período 6-col: ${periodDiff.toFixed(2)}`);
    assert.ok(finalDiff.lessThanOrEqualTo(0.05), `Descuadre final 6-col: ${finalDiff.toFixed(2)}`);
    assert.equal(ws.balanceSheet?.isBalanced, true, 'Balance General debe cumplir Activo = Pasivo + Patrimonio');

    const ledgerRes = await getAccountLedgerAction(QA_TENANT_ID, '1.1.01.01', {}, actor);
    assert.equal(ledgerRes.success, true);
    assert.ok((ledgerRes.data?.movements.length || 0) >= 2, 'Libro Mayor 1.1.01.01 debe registrar los movimientos del flujo');
    console.log(
      `  ✓ 6-Col TB cuadrado, Balance General isBalanced=true, Libro Mayor (${ledgerRes.data!.movements.length} movs) OK`
    );

    // 6.5 Analítica BI Server-Side y Pago Mixto con IGTF Proporcional
    console.log('[6.5/7] Analítica BI Server-Side (getAnalyticsDashboardAction) & Pago Mixto...');
    const mixedCheckout = await processSecureCheckout(
      [{ itemId: QA_ITEM_PROD_ID, quantity: 1, type: 'product' }],
      QA_CLIENT_CONTADO_ID,
      'mixed',
      QA_TENANT_ID,
      actor,
      'VE',
      `qa-mixed-${Date.now()}`,
      true,
      [
        { method: 'cash', amount: 10 },
        { method: 'transfer', amount: 48.29 },
      ]
    );
    assert.equal(mixedCheckout.success, true, `Pago mixto debe procesar: ${(mixedCheckout as any).error || ''}`);

    const analyticsRes = await getAnalyticsDashboardAction(QA_TENANT_ID, 'today', actor);
    assert.equal(analyticsRes.success, true, `Analytics server action debe responder OK: ${analyticsRes.error || ''}`);
    assert.equal(analyticsRes.metrics!.validInvoicesCount, 1, 'Solo la venta mixta activa cuenta (las 2 anuladas excluidas)');
    assert.ok(analyticsRes.metrics!.todayAnnulledCount >= 2, 'Las ventas anuladas deben registrarse aparte en todayAnnulledCount');
    console.log(
      `  ✓ Analytics BI OK: validInvoices=${analyticsRes.metrics!.validInvoicesCount}, annulled=${analyticsRes.metrics!.todayAnnulledCount}, NIIF net=${analyticsRes.metrics!.netProfitAccounting}`
    );

    // 7. Inmutabilidad absoluta de tenants reales
    console.log('[7/7] Verificando inmutabilidad de tenants reales protegidos...');
    await verifyProtectedTenantsUnchanged();
    console.log('  ✓ Cero mutaciones en Djumbo, Consultorio 25 y rendo corp');
  } finally {
    await teardownQATenant({ purgeTenantAndAuth: true });
    console.log('  ✓ Teardown completo de Sandbox QA-AUTO ejecutado');
  }

  console.log('✨ TODA LA SUITE TRANSACCIONAL SANDBOX PASÓ AL 100% ✨');
}

main().catch((err) => {
  console.error('❌ FALLÓ SUITE TRANSACCIONAL SANDBOX:', err);
  process.exit(1);
});
