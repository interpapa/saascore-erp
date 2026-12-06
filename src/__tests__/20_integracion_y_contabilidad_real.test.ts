import assert from 'node:assert/strict';
import Decimal from 'decimal.js';
import { isSuperAdminEmail, isSuperAdminAuthUser, validateUserTenantAccess } from '../lib/core/tenantSecurity';
import { validateKernelAccess } from '../lib/core/kernel/tenantSecurityKernel';
import {
  DEFAULT_CHART_OF_ACCOUNTS,
  findAccountNode,
  isAccountApplicableForProfile,
  normalizeLegacyAccountCode,
} from '../lib/core/accounting/chartOfAccounts';
import { createKernelJournalEntry } from '../lib/core/kernel/ledgerKernel';
import { buildInvoiceJournalLines } from '../lib/core/accountingEngine';
import { calculateTaxes, buildTenantTaxConfig } from '../lib/core/taxEngine';
import { calculateAVCO } from '../lib/core/inventory/avcoEngine';
import { processFXRevaluation } from '../lib/core/accounting/fxRevaluationEngine';
import {
  getAccountingWorkspaceAction,
  getAccountLedgerAction,
} from '../app/actions/accounting';
import type { Document } from '../lib/api/documents';

const RENDO_CORP_TENANT_ID = '45b6404f-3469-4c42-99c1-85416a411f4f';
const SUPERADMIN_EMAIL = 'interpapadavid2811@gmail.com';

export async function runIntegracionContabilidadRealTests() {
  console.log('\n--- 🛡️📊 Módulo 20: Integración Real Zero-Trust, PUC NIIF y Contabilidad ---');

  // 20.1 Anti-Escalación & Whitelist Zero-Trust
  console.log('20.1 Validación Zero-Trust de Superadmin y Bloqueo de Fallbacks');
  assert.equal(isSuperAdminEmail('admin@rendo.com'), false, 'admin@rendo.com jamás debe estar autorizado');
  assert.equal(isSuperAdminEmail('rodolfo@rendo.com'), false, 'rodolfo@rendo.com no debe estar hardcoded');
  assert.equal(
    isSuperAdminAuthUser({
      email: 'atacante@externo.com',
      user_metadata: { role: 'superadmin', is_superadmin: true },
      app_metadata: {},
    }),
    false,
    'user_metadata editable por el cliente no puede escalar a superadmin'
  );
  console.log('  ✓ Fallbacks eliminados y anti-escalación user_metadata verificada');

  // 20.2 Plan de Cuentas NIIF: Integridad Jerárquica & Cuentas Agrupadoras
  console.log('20.2 Integridad del Plan de Cuentas NIIF (Cuentas Agrupadoras vs Imputables)');
  const codes = DEFAULT_CHART_OF_ACCOUNTS.map((n) => n.code);
  assert.equal(new Set(codes).size, codes.length, 'No pueden existir códigos duplicados en el PUC');
  assert.equal(findAccountNode('3.1')?.isHeader, true, '3.1 Capital Social debe ser cuenta agrupadora (isHeader)');
  assert.equal(findAccountNode('3.2')?.isHeader, true, '3.2 Resultados y Reservas debe ser cuenta agrupadora');
  assert.equal(findAccountNode('5.1')?.isHeader, true, '5.1 Costo de Ventas debe ser cuenta agrupadora');
  assert.equal(findAccountNode('3.1.02')?.isHeader, false, '3.1.02 Aportes para Futuros Aumentos debe ser imputable');
  assert.equal(findAccountNode('3.2.04')?.isHeader, false, '3.2.04 Resultados Acumulados debe ser imputable');
  assert.equal(normalizeLegacyAccountCode('3.1'), '3.1.01', 'Normalización de código legado 3.1 -> 3.1.01');
  assert.equal(normalizeLegacyAccountCode('5.1'), '5.1.01', 'Normalización de código legado 5.1 -> 5.1.01');

  const manufNode = findAccountNode('1.1.03.05');
  assert.ok(manufNode, 'Debe existir cuenta de Producción en Proceso 1.1.03.05');
  assert.equal(
    isAccountApplicableForProfile(manufNode!, 'estetica_belleza', []),
    false,
    'Producción en Proceso (MRP) no debe saturar el plan de Estética/Uñas'
  );
  assert.equal(
    isAccountApplicableForProfile(manufNode!, 'manufactura_industrial', []),
    true,
    'Producción en Proceso debe estar activa para Manufactura'
  );
  console.log('  ✓ PUC NIIF sin colisiones, agrupadores blindados y adaptabilidad por giro verificada');

  // 20.3 Kernel Contable: Bloqueo de desbalance, montos negativos y cuentas padre
  console.log('20.3 Blindaje del Ledger Kernel (Partida Doble Estricta y Anti-Header)');
  const unbalancedRes = await createKernelJournalEntry({
    tenant_id: RENDO_CORP_TENANT_ID,
    description: 'Prueba desbalance',
    lines: [
      { account_code: '1.1.01.01', account_name: 'Caja Principal', debit: 100, credit: 0 },
      { account_code: '4.1.01', account_name: 'Ventas', debit: 0, credit: 90 },
    ],
  });
  assert.equal(unbalancedRes.success, false, 'Kernel debe rechazar asientos descuadrados ($100 vs $90)');

  const headerPostRes = await createKernelJournalEntry({
    tenant_id: RENDO_CORP_TENANT_ID,
    description: 'Prueba cuenta padre',
    lines: [
      { account_code: '1.1', account_name: 'Activo Corriente Padre', debit: 50, credit: 0 },
      { account_code: '4.1.01', account_name: 'Ventas', debit: 0, credit: 50 },
    ],
  });
  assert.equal(headerPostRes.success, false, 'Kernel debe prohibir asientos directos en cuentas agrupadoras isHeader');
  console.log('  ✓ Desbalance e imputación a cuenta padre rechazados correctamente');

  // 20.4 Facturación Mixta con Servicios, IGTF 3% y Costo de Ventas NIC 2
  console.log('20.4 Motor de Asientos POS: IGTF 3% en 2.1.02.03 + NIC 2 Costo de Ventas 5.1.01');
  const complexInvoice: Document = {
    id: 'test-inv-20',
    entity_id: 'ent-1',
    type: 'invoice',
    document_number: 'FAC-TEST-20',
    status: 'invoiced',
    subtotal_amount: 100,
    tax_amount: 16,
    total_amount: 119,
    issue_date: new Date().toISOString(),
    due_date: null,
    notes: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    metadata: {
      payment_method: 'cash_usd',
      igtf_amount: 3,
      cart_lines: [
        { item_id: 'p1', type: 'product', quantity: 2, unit_price: 50, unit_cost: 22.5 },
      ],
    },
  };
  const invoiceLines = buildInvoiceJournalLines(complexInvoice);
  const debitSum = invoiceLines.reduce((acc, l) => acc.plus(l.debit), new Decimal(0)).toDecimalPlaces(2).toNumber();
  const creditSum = invoiceLines.reduce((acc, l) => acc.plus(l.credit), new Decimal(0)).toDecimalPlaces(2).toNumber();
  assert.equal(debitSum, creditSum, 'Asiento complejo (IVA + IGTF + NIC 2 COGS) debe cuadrar al centavo');
  assert.equal(invoiceLines.find((l) => l.account_code === '2.1.02.03')?.credit, 3, 'IGTF 3% debe acreditarse en 2.1.02.03');
  assert.equal(invoiceLines.find((l) => l.account_code === '5.1.01')?.debit, 45, 'COGS NIC 2 debe debitar 2 * $22.50 = $45.00 en 5.1.01');
  assert.equal(invoiceLines.find((l) => l.account_code === '1.1.03.01')?.credit, 45, 'Inventario 1.1.03.01 debe disminuir en $45.00');
  console.log('  ✓ IGTF 2.1.02.03, Inventario 1.1.03.01 y COGS 5.1.01 verificados con Decimal.js');

  // 20.4b IGTF 3% proporcional en Pago Mixto y valoración AVCO
  console.log('20.4b IGTF 3% proporcional en pago mixto y Motor AVCO');
  const taxCfg = buildTenantTaxConfig(
    { fiscal_settings: { taxes_enabled: true, tax_rate: 16, enable_igtf: true, igtf_rate: 3 } },
    'VE'
  );
  // Subtotal $100 -> IVA $16 -> Total con IVA = $116.
  // Caso A: Entrega $51.50 en divisas (cubre $50 de factura + $1.50 IGTF) + $66 Transf => IGTF = $1.50
  const mixedTax = calculateTaxes(100, taxCfg, 'mixed', [
    { method: 'cash', amount: 51.5 },
    { method: 'transfer', amount: 66 },
  ]);
  const mixedIgtf = mixedTax.details.surcharges.reduce((s, x) => s + x.amount, 0);
  assert.equal(mixedIgtf, 1.5, 'IGTF proporcional debe ser exactamente $1.50 sobre $50 base ($51.50 entregado)');
  assert.equal(mixedTax.total, 117.5, 'Total mixto con IVA + IGTF proporcional debe ser $117.50');

  // Caso B: Paga únicamente $50 exactos en billete USD (IGTF incluido) -> $50 / 1.03 * 0.03 = $1.46 (anti-bucle)
  const mixedInclusiveTax = calculateTaxes(100, taxCfg, 'mixed', [
    { method: 'cash', amount: 50 },
    { method: 'transfer', amount: 67.46 },
  ]);
  const inclusiveIgtf = mixedInclusiveTax.details.surcharges.reduce((s, x) => s + x.amount, 0);
  assert.equal(inclusiveIgtf, 1.46, 'IGTF sobre $50 entregados todo-incluido debe desagregar a $1.46');

  const avcoRes = calculateAVCO({
    currentStock: 10,
    currentCost: 10,
    newPurchasedQuantity: 10,
    newPurchasedUnitCost: 20,
  });
  assert.equal(avcoRes.newStock, 20);
  assert.equal(avcoRes.newAverageCost, 15, 'AVCO ponderado de (10*10 + 10*20)/20 debe ser $15.00');
  console.log('  ✓ IGTF proporcional ($1.50) y AVCO ($15.00) verificados al centavo');

  // 20.5 Revaluación NIC 21 (validación sin escritura de tasa inválida)
  console.log('20.5 Motor NIC 21 Diferencial Cambiario VES/USD');
  const invalidFx = await processFXRevaluation(RENDO_CORP_TENANT_ID, 100, 0);
  assert.equal(invalidFx.success, false, 'Debe rechazar tasa histórica <= 0');
  console.log('  ✓ Guardia de tasas inválidas en NIC 21 verificada');

  // 20.6 Consultas Reales Read-Only sobre Rendo Corp en Supabase (Workspace 6-Col + Balance General + Libro Mayor)
  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    console.log('20.6 Verificación Read-Only Live sobre Workspace Contable (Rendo Corp)');
    const actor = { email: SUPERADMIN_EMAIL, role: 'superadmin' as const };
    const accessCheck = await validateUserTenantAccess(actor, RENDO_CORP_TENANT_ID);
    assert.equal(accessCheck.authorized, true, 'Superadmin debe tener acceso verificado en modo CLI');

    const kernelAccess = await validateKernelAccess(actor, RENDO_CORP_TENANT_ID);
    assert.equal(kernelAccess.authorized, true, 'Kernel Security debe autorizar al superadmin');

    const ws = await getAccountingWorkspaceAction(RENDO_CORP_TENANT_ID, { year: new Date().getFullYear() }, actor);
    assert.equal(ws.success, true, `Workspace contable debe responder OK: ${ws.error || ''}`);
    assert.ok(Array.isArray(ws.trialBalance), 'Debe retornar trialBalance');
    assert.ok(ws.initialTotals && ws.periodTotals && ws.finalTotals, 'Debe retornar totales de 6 columnas (Inicial/Periodo/Final)');

    const diffPeriod = Math.abs((ws.periodTotals!.debit || 0) - (ws.periodTotals!.credit || 0));
    assert.ok(diffPeriod <= 0.05, `Totales del periodo en Balance de Comprobación deben cuadrar (diff=${diffPeriod})`);

    const diffFinal = Math.abs((ws.finalTotals!.debit || 0) - (ws.finalTotals!.credit || 0));
    assert.ok(diffFinal <= 0.05, `Saldos finales en Balance de Comprobación deben cuadrar (diff=${diffFinal})`);

    assert.ok(ws.balanceSheet, 'Debe retornar Estado de Situación Financiera (Balance General)');
    assert.equal(ws.balanceSheet!.isBalanced, true, 'Balance General real debe cumplir Activo = Pasivo + Patrimonio');

    const ledgerRes = await getAccountLedgerAction(RENDO_CORP_TENANT_ID, '1.1.01.01', {}, actor);
    assert.equal(ledgerRes.success, true, 'Libro Mayor Analítico por cuenta debe responder sin error');
    console.log(
      `  ✓ Live Rendo Corp OK: ${ws.entries?.length ?? 0} asientos, ${ws.trialBalance!.length} cuentas, Cuadre Bal. Gral = ${ws.balanceSheet!.isBalanced}`
    );
  }
}
