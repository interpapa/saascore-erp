/**
 * Rendo - Aging Engine (Cuentas por Cobrar AR & Cuentas por Pagar AP)
 * 
 * Calcula la antigüedad de saldos vencidos organizados en rangos temporales:
 * - Al día (0 a 30 días)
 * - 31 a 60 días
 * - 61 a 90 días
 * - Más de 90 días (Mora Crítica)
 */

import { supabaseAdmin } from '@/lib/supabaseAdmin';
import Decimal from 'decimal.js';

export interface AgingBucket {
  entityId: string;
  entityName: string;
  entityType: 'customer' | 'supplier';
  current: number;       // 0 - 30 días
  days31to60: number;    // 31 - 60 días
  days61to90: number;    // 61 - 90 días
  over90: number;        // > 90 días
  totalDebt: number;
}

const EXCLUDED_ACTUAL_TYPES = new Set([
  'journal_entry',
  'whatsapp_log',
  'payroll_slip',
  'quote',
  'quotation',
  'work_order',
  'petty_cash_expense',
  'inventory_restock',
]);

export async function calculateAgingReport(
  tenantId: string,
  type: 'customer' | 'supplier' = 'customer'
): Promise<{ success: boolean; data: AgingBucket[]; summary: { total: number; overdue: number }; error?: string }> {
  try {
    const docType = type === 'customer' ? 'invoice' : 'purchase_order';

    // Obtener documentos pendientes reales (excluyendo pagados, completados, anulados y borradores)
    let { data: docs, error } = await supabaseAdmin
      .from('documents')
      .select('id, document_number, entity_id, total_amount, metadata, created_at, due_date, status, entities(name)')
      .eq('tenant_id', tenantId)
      .eq('type', docType)
      .not('status', 'in', '("paid","completed","annulled","voided","draft")')
      .is('deleted_at', null);

    if (error && (error.message.includes('deleted_at') || error.message.includes('column'))) {
      const retry = await supabaseAdmin
        .from('documents')
        .select('id, document_number, entity_id, total_amount, metadata, created_at, status, entities(name)')
        .eq('tenant_id', tenantId)
        .eq('type', docType)
        .not('status', 'in', '("paid","completed","annulled","voided","draft")');
      docs = retry.data as any;
      error = retry.error;
    }

    if (error) throw error;

    const bucketsMap = new Map<string, AgingBucket>();
    const now = Date.now();
    let grandTotal = new Decimal(0);
    let grandOverdue = new Decimal(0);

    for (const doc of docs || []) {
      if (!doc.entity_id) continue;
      const meta = (doc.metadata as any) || {};
      const actualType = String(meta.actual_type || '').toLowerCase();
      if (EXCLUDED_ACTUAL_TYPES.has(actualType)) continue;
      if (doc.document_number?.startsWith('JE-') || doc.document_number?.startsWith('GAS-') || doc.document_number?.startsWith('COM-')) {
        continue;
      }

      let pendingUsd = new Decimal(0);

      if (type === 'customer') {
        if (meta.payment_status === 'paid' || meta.is_debt_payment) continue;

        if (doc.status === 'partial') {
          pendingUsd = new Decimal(Number(meta.remaining_balance ?? doc.total_amount ?? 0));
        } else {
          const pm = String(meta.payment_method || '').toLowerCase().trim();
          if (pm === 'credit' || pm === 'credito') {
            pendingUsd = new Decimal(Number(meta.remaining_balance ?? doc.total_amount ?? 0));
          } else if (pm === 'mixed' && Array.isArray(meta.payments)) {
            const creditPortion = meta.payments
              .filter((p: any) => String(p.method || '').toLowerCase() === 'credit')
              .reduce((acc: Decimal, p: any) => acc.plus(Number(p.amount || 0)), new Decimal(0));
            const paidTowardCredit = Number(meta.paid_amount || 0);
            pendingUsd = Decimal.max(0, creditPortion.minus(paidTowardCredit));
          } else {
            // Ventas POS de contado (cash_usd, pago_movil, card, zelle, etc.) NO son cartera por cobrar
            continue;
          }
        }
      } else {
        // Proveedores (CxP): excluir ya pagadas; considerar solo recibidas o comprometidas sin pagar
        if (meta.payment_status === 'paid') continue;
        if (doc.status === 'partial') {
          pendingUsd = new Decimal(Number(meta.remaining_balance ?? meta.net_payable_usd ?? doc.total_amount ?? 0));
        } else {
          pendingUsd = new Decimal(Number(meta.net_payable_usd ?? doc.total_amount ?? 0));
        }
      }

      const amount = pendingUsd.toDecimalPlaces(2).toNumber();
      if (amount <= 0) continue;

      const entityName = (doc.entities as { name?: string } | undefined)?.name ?? 'Desconocido';
      const refDateStr = (doc as any).due_date || meta.due_date || doc.created_at;
      const docDate = new Date(refDateStr).getTime();
      const ageDays = Math.max(0, Math.floor((now - docDate) / (1000 * 60 * 60 * 24)));

      let bucket = bucketsMap.get(doc.entity_id);
      if (!bucket) {
        bucket = {
          entityId: doc.entity_id,
          entityName,
          entityType: type,
          current: 0,
          days31to60: 0,
          days61to90: 0,
          over90: 0,
          totalDebt: 0,
        };
        bucketsMap.set(doc.entity_id, bucket);
      }

      bucket.totalDebt = new Decimal(bucket.totalDebt).plus(amount).toDecimalPlaces(2).toNumber();
      grandTotal = grandTotal.plus(amount);

      if (ageDays <= 30) {
        bucket.current = new Decimal(bucket.current).plus(amount).toDecimalPlaces(2).toNumber();
      } else if (ageDays <= 60) {
        bucket.days31to60 = new Decimal(bucket.days31to60).plus(amount).toDecimalPlaces(2).toNumber();
        grandOverdue = grandOverdue.plus(amount);
      } else if (ageDays <= 90) {
        bucket.days61to90 = new Decimal(bucket.days61to90).plus(amount).toDecimalPlaces(2).toNumber();
        grandOverdue = grandOverdue.plus(amount);
      } else {
        bucket.over90 = new Decimal(bucket.over90).plus(amount).toDecimalPlaces(2).toNumber();
        grandOverdue = grandOverdue.plus(amount);
      }
    }

    return {
      success: true,
      data: Array.from(bucketsMap.values()),
      summary: {
        total: grandTotal.toDecimalPlaces(2).toNumber(),
        overdue: grandOverdue.toDecimalPlaces(2).toNumber(),
      },
    };
  } catch (err: unknown) {
    console.error('[AgingEngine Error]:', (err as Error).message);
    return { success: false, data: [], summary: { total: 0, overdue: 0 }, error: (err as Error).message };
  }
}
