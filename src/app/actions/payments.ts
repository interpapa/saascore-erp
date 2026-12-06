'use server';

import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { checkPermission, UserRole } from '@/lib/rbac';
import { writeAuditLog } from '@/lib/core/auditLogger';
import { eventBus } from '@/lib/core/events/eventBus';
import { ActionActor } from './entities';
import { validateUserTenantAccess } from '@/lib/core/tenantSecurity';
import { assertModuleEnabled } from '@/lib/core/kernel/moduleRegistry';
import { createKernelJournalEntry } from '@/lib/core/kernel/ledgerKernel';
import { isValidUUID, isTemporaryId } from '@/lib/core/uuid';
import Decimal from 'decimal.js';

function resolveFundAccountForMethod(method: string) {
  const m = String(method || '').toLowerCase().trim().replace(/[\s-]+/g, '_');
  if (['binance', 'binance_pay', 'usdt', 'crypto', 'cripto'].includes(m)) {
    return { code: '1.1.01.04', name: 'Billeteras Digitales y Cripto (Binance / USDT)' };
  }
  if (m.includes('zelle')) {
    return { code: '1.1.01.03', name: 'Cuentas Bancarias y Digitales en Divisas (Zelle / USD)' };
  }
  if (m === 'cash_ves') {
    return { code: '1.1.01.06', name: 'Caja Efectivo Moneda Local (Bs)' };
  }
  if (['card', 'tarjeta', 'transfer', 'transferencia', 'pago_movil', 'pagomovil', 'pos', 'bank', 'punto'].some((x) => m.includes(x))) {
    return { code: '1.1.01.02', name: 'Bancos Nacionales (Pago Móvil / Transferencias / POS)' };
  }
  return { code: '1.1.01.01', name: 'Caja Principal (Efectivo USD)' };
}

export async function recordDocumentPayment(
  documentId: string,
  paymentAmount: number,
  paymentMethod: string,
  tenantId: string,
  actor: ActionActor,
  referenceNumber?: string
) {
  try {
    const securityCheck = await validateUserTenantAccess(actor, tenantId);
    if (!securityCheck.authorized) {
      return { success: false, error: securityCheck.error || 'Acceso denegado.' };
    }

    // 1. RBAC Verification
    if (!checkPermission(actor.role, 'finanzas')) {
      await writeAuditLog({
        tenant_id: tenantId,
        actor_email: actor.email,
        actor_role: actor.role,
        action: 'permission.denied',
        target_type: 'payment',
        metadata: { reason: 'Intento de registrar abono sin permisos de finanzas' }
      });
      return { success: false, error: 'Acceso denegado: No tienes permisos para registrar abonos.' };
    }

    if (!documentId || !isValidUUID(documentId) || isTemporaryId(documentId) || !Number.isFinite(paymentAmount) || paymentAmount <= 0 || !tenantId) {
      throw new Error('Monto o datos de pago inválidos (ID de documento inválido o temporal).');
    }

    // 2. Fetch Document
    const { data: document, error: docError } = await supabaseAdmin
      .from('documents')
      .select('*')
      .eq('id', documentId)
      .eq('tenant_id', tenantId)
      .single();

    if (docError || !document) throw new Error('Documento no encontrado');
    if (document.status === 'annulled' || document.status === 'voided') {
      throw new Error('No se pueden registrar abonos sobre un documento anulado.');
    }
    if (document.status === 'paid' || document.status === 'completed') {
      throw new Error('Este documento ya se encuentra completamente saldado.');
    }

    const isPayable = document.type === 'purchase_order';
    const docMeta = (document.metadata as any) || {};

    // Calcular monto realmente financiable (en pagos mixtos solo cuenta la porción a crédito)
    let totalFinanced = new Decimal(document.total_amount || 0);
    if (!isPayable && docMeta.payment_method === 'mixed' && Array.isArray(docMeta.payments) && typeof docMeta.paid_amount !== 'number') {
      const creditSum = docMeta.payments
        .filter((p: any) => String(p.method || '').toLowerCase() === 'credit')
        .reduce((acc: Decimal, p: any) => acc.plus(Number(p.amount || 0)), new Decimal(0));
      if (creditSum.greaterThan(0)) {
        totalFinanced = creditSum;
      }
    }

    const currentPaidDecimal = new Decimal(Number(docMeta.paid_amount || 0)).toDecimalPlaces(2);
    const paymentAmountDecimal = new Decimal(paymentAmount).toDecimalPlaces(2);
    const newTotalPaidDecimal = currentPaidDecimal.plus(paymentAmountDecimal).toDecimalPlaces(2);

    if (newTotalPaidDecimal.minus(totalFinanced).greaterThan(0.01)) {
      throw new Error(`El abono ($${paymentAmountDecimal.toFixed(2)}) excede el saldo pendiente ($${totalFinanced.minus(currentPaidDecimal).toDecimalPlaces(2).toFixed(2)})`);
    }

    const remainingBalanceDecimal = Decimal.max(0, totalFinanced.minus(newTotalPaidDecimal)).toDecimalPlaces(2);
    const isFullyPaid = remainingBalanceDecimal.lessThanOrEqualTo(0.01);
    const effectiveRemaining = isFullyPaid ? 0 : remainingBalanceDecimal.toNumber();
    const newStatus = isPayable
      ? (isFullyPaid ? (document.status === 'received' || docMeta.delivery_status === 'received' ? 'completed' : 'paid') : 'partial')
      : (isFullyPaid ? 'paid' : 'partial');

    const paymentRecord = {
      id: `PAY-${Date.now().toString().slice(-6)}`,
      amount: paymentAmountDecimal.toNumber(),
      method: paymentMethod,
      reference: referenceNumber || 'N/A',
      processed_by: actor.email,
      timestamp: new Date().toISOString()
    };

    const existingPaymentsList = Array.isArray(docMeta.payments) ? docMeta.payments : [];
    const updatedPaymentsList = [...existingPaymentsList, paymentRecord];

    // 3. Update Document con aislamiento Anti-IDOR
    const { data: updatedDoc, error: updateError } = await supabaseAdmin
      .from('documents')
      .update({
        status: newStatus,
        metadata: {
          ...docMeta,
          paid_amount: newTotalPaidDecimal.toNumber(),
          remaining_balance: effectiveRemaining,
          payment_status: isFullyPaid ? 'paid' : 'partial',
          payments: updatedPaymentsList
        }
      })
      .eq('id', documentId)
      .eq('tenant_id', tenantId)
      .select()
      .single();

    if (updateError) throw updateError;

    // Sincronización de Cuentas por Cobrar en el CRM (solo clientes CxC)
    if (!isPayable && document.entity_id && isValidUUID(document.entity_id) && !isTemporaryId(document.entity_id)) {
      try {
        const { data: entityRecord } = await supabaseAdmin
          .from('entities')
          .select('id, metadata')
          .eq('id', document.entity_id)
          .eq('tenant_id', tenantId)
          .maybeSingle();

        if (entityRecord) {
          const currentDebt = new Decimal(Number(entityRecord.metadata?.total_debt || 0));
          const newDebt = Decimal.max(0, currentDebt.minus(paymentAmountDecimal)).toDecimalPlaces(2).toNumber();
          await supabaseAdmin
            .from('entities')
            .update({
              metadata: {
                ...(entityRecord.metadata || {}),
                total_debt: newDebt,
              },
              updated_at: new Date().toISOString(),
            })
            .eq('id', entityRecord.id)
            .eq('tenant_id', tenantId);
        }
      } catch (entityDebtErr) {
        console.warn('[payments.ts] Advertencia al actualizar saldo de deuda del cliente:', entityDebtErr);
      }
    }

    // 4. Accounting Journal Entry for Payment (Partida Doble NIIF)
    try {
      const contCheck = await assertModuleEnabled(tenantId, 'contabilidad');
      if (contCheck.authorized) {
        const fund = resolveFundAccountForMethod(paymentMethod);
        const amtNum = paymentAmountDecimal.toNumber();
        await createKernelJournalEntry({
          tenant_id: tenantId,
          document_id: documentId,
          entry_date: new Date().toISOString(),
          description: isPayable
            ? `Abono/Pago a Proveedor ${document.document_number} [Ref: ${referenceNumber || 'N/A'}]`
            : `Abono/Pago recibido a Factura ${document.document_number} [Ref: ${referenceNumber || 'N/A'}]`,
          lines: isPayable
            ? [
                { account_code: '2.1.01.01', account_name: 'Proveedores Nacionales por Pagar (AP)', debit: amtNum, credit: 0 },
                { account_code: fund.code, account_name: fund.name, debit: 0, credit: amtNum },
              ]
            : [
                { account_code: fund.code, account_name: fund.name, debit: amtNum, credit: 0 },
                { account_code: '1.1.02.01', account_name: 'Clientes Nacionales / Comerciales por Cobrar (AR)', debit: 0, credit: amtNum },
              ],
        });
      }
    } catch (journalErr) {
      console.warn('Abono guardado pero falló el asiento contable en ledgerKernel:', journalErr);
    }

    // 5. Audit Logging
    await writeAuditLog({
      tenant_id: tenantId,
      actor_email: actor.email,
      actor_role: actor.role,
      action: 'payment.recorded',
      target_type: 'document',
      target_id: documentId,
      metadata: {
        amount_paid: paymentAmountDecimal.toNumber(),
        remaining_balance: effectiveRemaining,
        status: newStatus,
        payment_method: paymentMethod
      }
    });

    return {
      success: true,
      document: updatedDoc,
      remainingBalance: effectiveRemaining,
      isFullyPaid
    };

  } catch (error: any) {
    console.error('SERVER ACTION ERROR (recordDocumentPayment):', error.message);
    return { success: false, error: error.message };
  }
}
