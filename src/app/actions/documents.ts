'use server';

import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { writeAuditLog } from '@/lib/core/auditLogger';
import { validateUserTenantAccess } from '@/lib/core/tenantSecurity';
import { revalidatePath } from 'next/cache';
import { ActionActor } from './entities';
import { createKernelJournalEntry } from '@/lib/core/kernel/ledgerKernel';
import { assertModuleEnabled } from '@/lib/core/kernel/moduleRegistry';
import { calculateAVCO } from '@/lib/core/inventory/avcoEngine';
import Decimal from 'decimal.js';
import { isValidUUID, isTemporaryId, sanitizeUUID } from '@/lib/core/uuid';

export type DocumentType =
  | 'invoice'
  | 'quote'
  | 'work_order'
  | 'purchase_order'
  | 'whatsapp_log'
  | 'journal_entry'
  | 'payroll_slip';

export type DocumentStatus = 'draft' | 'in_progress' | 'invoiced' | 'annulled' | 'paid' | 'partial' | 'received' | 'completed';

export interface DocumentLineInput {
  item_id?: string | null;
  description: string;
  quantity: number;
  unit_price: number;
  tax_amount?: number;
}

export interface CreateDocumentActionInput {
  entity_id?: string | null;
  type: DocumentType;
  status?: DocumentStatus;
  document_number?: string | null;
  issue_date?: string;
  due_date?: string | null;
  notes?: string | null;
  metadata?: Record<string, unknown>;
  lines: DocumentLineInput[];
}

/**
 * Genera el siguiente folio fiscal o número secuencial correlativo para una empresa y tipo de documento.
 * Formato: FAC-000001, PO-000001, ORD-000001
 */
async function generateNextDocumentNumber(tenantId: string, type: DocumentType): Promise<string> {
  const prefixes: Record<string, string> = {
    invoice: 'FAC',
    quote: 'COT',
    work_order: 'ORD',
    purchase_order: 'PO',
    whatsapp_log: 'MSG',
    journal_entry: 'ASI',
    payroll_slip: 'NOM',
  };

  const prefix = prefixes[type] || 'DOC';

  try {
    // 1. Buscar el último documento emitido de este tipo (excluyendo GAS-/COM-/JE- que contaminan el correlativo)
    let seqQuery = supabaseAdmin
      .from('documents')
      .select('document_number')
      .eq('tenant_id', tenantId)
      .eq('type', type)
      .order('created_at', { ascending: false })
      .limit(1);

    if (type === 'purchase_order') {
      seqQuery = seqQuery
        .not('document_number', 'ilike', 'GAS-%')
        .not('document_number', 'ilike', 'COM-%');
    } else if (type === 'invoice') {
      seqQuery = seqQuery.not('document_number', 'ilike', 'JE-%');
    }

    const { data: lastDoc } = await seqQuery.maybeSingle();

    let nextSeq = 1;
    if (lastDoc?.document_number) {
      const match = lastDoc.document_number.match(/(\d+)$/);
      if (match) {
        nextSeq = parseInt(match[1], 10) + 1;
      }
    } else {
      const { count } = await supabaseAdmin
        .from('documents')
        .select('id', { count: 'exact', head: true })
        .eq('tenant_id', tenantId)
        .eq('type', type);
      nextSeq = (count || 0) + 1;
    }

    const formattedSeq = String(nextSeq).padStart(6, '0');
    return `${prefix}-${formattedSeq}`;
  } catch (_err) {
    const fallbackSeq = `${String(Date.now()).slice(-6)}-${Math.random().toString(36).substring(2, 5).toUpperCase()}`;
    return `${prefix}-${fallbackSeq}`;
  }
}

export async function createDocumentAction(
  input: CreateDocumentActionInput,
  tenantId: string,
  actor: ActionActor
) {
  try {
    const securityCheck = await validateUserTenantAccess(actor, tenantId);
    if (!securityCheck.authorized) {
      return { success: false, error: securityCheck.error || 'Acceso denegado.' };
    }
    if (!tenantId) throw new Error('Empresa requerida.');

    const subtotalDecimal = input.lines.reduce(
      (acc, line) => acc.plus(new Decimal(line.unit_price).times(line.quantity)),
      new Decimal(0)
    );

    const taxDecimal = input.lines.reduce(
      (acc, line) => acc.plus(new Decimal(line.tax_amount || 0)),
      new Decimal(0)
    );

    const totalDecimal = subtotalDecimal.plus(taxDecimal);

    const finalDocNumber = input.document_number 
      ? input.document_number 
      : await generateNextDocumentNumber(tenantId, input.type);

    const safeEntityId = (input.entity_id && input.entity_id !== tenantId) ? (sanitizeUUID(input.entity_id) || null) : null;

    const insertData: any = {
      tenant_id: tenantId,
      entity_id: safeEntityId,
      type: input.type,
      status: input.status || 'draft',
      document_number: finalDocNumber,
      subtotal_amount: subtotalDecimal.toNumber(),
      tax_amount: taxDecimal.toNumber(),
      total_amount: totalDecimal.toNumber(),
      issue_date: input.issue_date || new Date().toISOString(),
      due_date: input.due_date || null,
      notes: input.notes || null,
      metadata: {
        ...input.metadata,
        created_by: actor.email,
        lines: input.lines || [],
      },
    };

    let { data: newDoc, error: docError } = await supabaseAdmin
      .from('documents')
      .insert([insertData])
      .select()
      .single();

    if (docError && (docError.message.includes('due_date') || docError.message.includes('notes') || docError.message.includes('column'))) {
      // Fallback: If DB schema doesn't have issue_date / due_date / notes columns, save them in metadata
      delete insertData.issue_date;
      delete insertData.due_date;
      delete insertData.notes;
      insertData.metadata = {
        ...insertData.metadata,
        issue_date: input.issue_date || new Date().toISOString(),
        due_date: input.due_date || null,
        notes: input.notes || null,
        lines: input.lines || [],
      };

      const retry = await supabaseAdmin
        .from('documents')
        .insert([insertData])
        .select()
        .single();
      
      newDoc = retry.data;
      docError = retry.error;
    }

    if (docError && (docError.message.includes('check') || docError.message.includes('constraint') || docError.message.includes('type'))) {
      // Fallback: Si el esquema PostgreSQL restringe documents.type a ('invoice', 'purchase_order', 'quotation')
      const originalType = insertData.type;
      let safeFallbackType = originalType;
      if (originalType === 'work_order' || originalType === 'quote') {
        safeFallbackType = 'quotation';
      } else if (originalType === 'whatsapp_log' || originalType === 'journal_entry' || originalType === 'payroll_slip') {
        safeFallbackType = 'invoice';
      }
      insertData.type = safeFallbackType;
      insertData.metadata = {
        ...insertData.metadata,
        actual_type: originalType,
      };

      const retryType = await supabaseAdmin
        .from('documents')
        .insert([insertData])
        .select()
        .single();
      newDoc = retryType.data;
      docError = retryType.error;
    }

    if (docError) throw new Error('Error al crear documento: ' + docError.message);

    if (input.lines && input.lines.length > 0) {
      const linesToInsert = input.lines.map((line) => ({
        document_id: newDoc.id,
        item_id: sanitizeUUID(line.item_id) || null,
        description: line.description,
        quantity: line.quantity,
        unit_price: line.unit_price,
        tax_amount: line.tax_amount || 0,
      }));

      const { error: linesError } = await supabaseAdmin
        .from('document_lines')
        .insert(linesToInsert);

      if (linesError) {
        // Fallback resiliente: Si document_lines no está disponible, las líneas ya viven en metadata.lines
        console.warn('Nota: Tabla document_lines no disponible; líneas preservadas en documents.metadata.lines');
      }
    }

    await writeAuditLog({
      tenant_id: tenantId,
      actor_email: actor.email,
      actor_role: actor.role,
      action: 'invoice.created',
      target_type: 'document',
      target_id: newDoc.id,
      metadata: { type: input.type, total: totalDecimal.toNumber(), doc_number: finalDocNumber },
    });

    revalidatePath('/compras');
    revalidatePath('/calendario');
    revalidatePath('/contabilidad');

    return { success: true, document: newDoc };
  } catch (err: any) {
    console.error('[createDocumentAction Error]:', (err as Error).message);
    return { success: false, error: (err as Error).message };
  }
}

export async function getDocumentsAction(tenantId: string, type: DocumentType | undefined, limit: number = 50, actor: ActionActor) {
  try {
    const securityCheck = await validateUserTenantAccess(actor, tenantId);
    if (!securityCheck.authorized) {
      return { success: false, error: securityCheck.error || 'Acceso denegado.', documents: [] };
    }

    if (!tenantId) return { success: true, documents: [] };

    let selectFields = `
      id, document_number, type, status, issue_date, due_date, subtotal_amount, tax_amount, total_amount, notes, metadata, created_at,
      entity:entities (id, name, type, tax_id, email, phone)
    `;

    let baseQuery = supabaseAdmin
      .from('documents')
      .select(selectFields)
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false })
      .range(0, limit - 1);

    if (type) {
      if (type === 'work_order') {
        baseQuery = baseQuery.in('type', ['work_order', 'quotation']);
      } else if (type === 'quote') {
        baseQuery = baseQuery.in('type', ['quote', 'quotation']);
      } else {
        baseQuery = baseQuery.eq('type', type);
      }
    }

    let { data: documents, error } = await baseQuery;

    if (error && (error.message.includes('due_date') || error.message.includes('notes') || error.message.includes('column'))) {
      // Fallback: Query without due_date / issue_date / notes columns
      selectFields = `
        id, document_number, type, status, subtotal_amount, tax_amount, total_amount, metadata, created_at,
        entity:entities (id, name, type, tax_id, email, phone)
      `;
      let retryQuery = supabaseAdmin
        .from('documents')
        .select(selectFields)
        .eq('tenant_id', tenantId)
        .order('created_at', { ascending: false })
        .range(0, limit - 1);
      
      if (type) {
        if (type === 'work_order') {
          retryQuery = retryQuery.in('type', ['work_order', 'quotation']);
        } else if (type === 'quote') {
          retryQuery = retryQuery.in('type', ['quote', 'quotation']);
        } else {
          retryQuery = retryQuery.eq('type', type);
        }
      }

      const retry = await retryQuery;
      
      documents = (retry.data || []).map((doc: any) => ({
        ...doc,
        issue_date: doc.metadata?.issue_date || doc.created_at,
        due_date: doc.metadata?.due_date || null,
        notes: doc.metadata?.notes || null,
        lines: doc.metadata?.lines || doc.metadata?.cart_lines || [],
      }));
      error = retry.error;
    } else if (documents) {
      // Map columns if they exist
      documents = documents.map((doc: any) => ({
        ...doc,
        issue_date: doc.issue_date || doc.metadata?.issue_date || doc.created_at,
        due_date: doc.due_date || doc.metadata?.due_date || null,
        notes: doc.notes || doc.metadata?.notes || null,
        lines: doc.metadata?.lines || doc.metadata?.cart_lines || [],
      }));
    }

    if (error) throw new Error(error.message);

    // Filter in-memory when fallback types are used so internal entries/petty cash don't leak into business lists
    if (documents && type === 'work_order') {
      documents = documents.filter((doc: any) => doc.type === 'work_order' || doc.metadata?.actual_type === 'work_order');
    } else if (documents && type === 'quote') {
      documents = documents.filter((doc: any) => (doc.type === 'quote' || doc.type === 'quotation') && doc.metadata?.actual_type !== 'work_order');
    } else if (documents && type === 'purchase_order') {
      documents = documents.filter((doc: any) => {
        const at = String(doc.metadata?.actual_type || '').toLowerCase();
        if (at === 'petty_cash_expense' || at === 'inventory_restock' || doc.metadata?.category === 'caja_chica') return false;
        if (doc.document_number?.startsWith('GAS-') || doc.document_number?.startsWith('COM-')) return false;
        return true;
      });
    } else if (documents && type === 'invoice') {
      documents = documents.filter((doc: any) => {
        const at = String(doc.metadata?.actual_type || '').toLowerCase();
        if (at === 'journal_entry' || at === 'whatsapp_log' || at === 'payroll_slip') return false;
        if (doc.document_number?.startsWith('JE-')) return false;
        return true;
      });
    }

    return { success: true, documents: documents || [] };
  } catch (err: any) {
    console.error('[getDocumentsAction Error]:', (err as Error).message);
    return { success: false, error: (err as Error).message, documents: [] };
  }
}

function resolvePaymentFundAccount(method?: string) {
  const m = String(method || '').toLowerCase().trim().replace(/[\s-]+/g, '_');
  if (['binance', 'binance_pay', 'usdt', 'crypto', 'cripto'].includes(m)) {
    return { code: '1.1.01.04', name: 'Billeteras Digitales y Cripto (Binance / USDT)', isCashDrawer: false, isVes: false };
  }
  if (m.includes('zelle')) {
    return { code: '1.1.01.03', name: 'Cuentas Bancarias y Digitales en Divisas (Zelle / USD)', isCashDrawer: false, isVes: false };
  }
  if (m === 'cash_ves') {
    return { code: '1.1.01.06', name: 'Caja Efectivo Moneda Local (Bs)', isCashDrawer: true, isVes: true };
  }
  if (['card', 'tarjeta', 'transfer', 'transferencia', 'pago_movil', 'pagomovil', 'pos', 'bank', 'punto'].some((x) => m.includes(x))) {
    return { code: '1.1.01.02', name: 'Bancos Nacionales (Pago Móvil / Transferencias / POS)', isCashDrawer: false, isVes: false };
  }
  return { code: '1.1.01.01', name: 'Caja Principal (Efectivo USD)', isCashDrawer: true, isVes: false };
}

export async function updateDocumentStatusAction(
  id: string,
  status: DocumentStatus,
  tenantId: string,
  actor: ActionActor,
  paymentOptions?: { paymentMethod?: string; override3WayMatch?: boolean }
) {
  try {
    if (!id || !tenantId) throw new Error('ID y Empresa requeridos.');

    if (isTemporaryId(id) || !isValidUUID(id)) {
      return { success: true, localOnly: true } as any;
    }

    const securityCheck = await validateUserTenantAccess(actor, tenantId);
    if (!securityCheck.authorized) {
      return { success: false, error: securityCheck.error || 'Acceso denegado.' };
    }

    // Obtener estado actual del documento para gestionar transiciones coherentes
    const { data: currentDoc, error: fetchErr } = await supabaseAdmin
      .from('documents')
      .select('id, status, metadata, type, document_number, total_amount')
      .eq('id', id)
      .eq('tenant_id', tenantId)
      .single();

    if (fetchErr || !currentDoc) {
      throw new Error('Documento no encontrado.');
    }

    let targetStatus = status;
    const targetMetadata = { ...(currentDoc.metadata || {}) };
    const isAlreadyReceived = currentDoc.status === 'received' || currentDoc.status === 'completed' || targetMetadata.delivery_status === 'received';

    if (status === 'paid') {
      const isAlreadyPaid = currentDoc.status === 'paid' || currentDoc.status === 'completed' || targetMetadata.payment_status === 'paid';
      if (isAlreadyPaid) {
        return { success: false, error: 'Esta orden ya fue marcada como pagada.' };
      }

      // Guardia real de 3-Way Match cuando hubo discrepancia detectada
      if (
        (currentDoc.type === 'purchase_order' || (currentDoc as any).type === 'purchase') &&
        targetMetadata.three_way_match &&
        targetMetadata.three_way_match.matched === false &&
        !paymentOptions?.override3WayMatch
      ) {
        return {
          success: false,
          error: 'Pago bloqueado: la conciliación 3-Way Match presenta discrepancias. Corrige la factura/recepción o autoriza como propietario.',
        };
      }

      targetMetadata.payment_status = 'paid';
      targetMetadata.paid_at = new Date().toISOString();
      targetMetadata.paid_by = actor.email;
      if (paymentOptions?.paymentMethod) {
        targetMetadata.payment_method = paymentOptions.paymentMethod;
      }

      // Si ya fue recibida en almacén, el estado global pasa a 'completed' (Completada: Recibida y Pagada)
      if (isAlreadyReceived) {
        targetStatus = 'completed';
      }
    } else if (status === 'annulled') {
      if (isAlreadyReceived) {
        return { success: false, error: 'No se puede anular una orden cuya mercancía ya fue ingresada a inventario.' };
      }
      if (currentDoc.status === 'paid' || targetMetadata.payment_status === 'paid') {
        return { success: false, error: 'No se puede anular una orden que ya fue marcada como pagada.' };
      }
      targetMetadata.annulled_at = new Date().toISOString();
      targetMetadata.annulled_by = actor.email;
    }

    const { data: updatedDoc, error } = await supabaseAdmin
      .from('documents')
      .update({ 
        status: targetStatus,
        metadata: targetMetadata,
      })
      .eq('id', id)
      .eq('tenant_id', tenantId)
      .select()
      .single();

    if (error) throw new Error('Error al actualizar estado: ' + error.message);

    // Contabilizar pago a proveedor si es Orden de Compra pasando a 'paid' / 'completed'
    if (status === 'paid' && (currentDoc.type === 'purchase_order' || (currentDoc as any).type === 'purchase')) {
      const chosenMethod = paymentOptions?.paymentMethod || targetMetadata.payment_method || 'cash_usd';
      const fund = resolvePaymentFundAccount(chosenMethod);
      const payAmt = new Decimal(Number((updatedDoc as any).total_amount || 0)).toDecimalPlaces(2).toNumber();

      // Sincronizar salida de efectivo con sesión de Caja POS abierta si el pago sale de gaveta
      if (fund.isCashDrawer && payAmt > 0) {
        try {
          const { data: tRow } = await supabaseAdmin
            .from('tenants')
            .select('metadata')
            .eq('id', tenantId)
            .maybeSingle();
          const tMeta = (tRow?.metadata as any) || {};
          const sessions = Array.isArray(tMeta.cash_sessions) ? [...tMeta.cash_sessions] : [];
          const openIdx = sessions.findIndex((s: any) => s.status === 'open');
          if (openIdx >= 0) {
            const activeSess = sessions[openIdx];
            const sessRate = Number(activeSess.exchangeRate) || Number(tMeta.exchange_rate?.rate) || 849.56;
            const amtUsd = payAmt;
            const amtVes = fund.isVes ? new Decimal(amtUsd).times(sessRate).toDecimalPlaces(2).toNumber() : 0;
            const mv = {
              id: `CM-PO-${Date.now().toString().slice(-6)}`,
              type: 'out',
              amountUSD: fund.isVes ? 0 : amtUsd,
              amountVES: amtVes,
              amountTotalUSD: amtUsd,
              reason: `Pago Orden de Compra ${currentDoc.document_number || ''}`.trim(),
              createdAt: new Date().toISOString(),
              createdBy: actor.email,
              document_id: updatedDoc.id,
            };
            sessions[openIdx] = {
              ...activeSess,
              cash_movements: [...(activeSess.cash_movements || []), mv],
            };
            await supabaseAdmin
              .from('tenants')
              .update({ metadata: { ...tMeta, cash_sessions: sessions } })
              .eq('id', tenantId);
          }
        } catch {
          // non-fatal si no hay sesión de caja
        }
      }

      try {
        const contCheck = await assertModuleEnabled(tenantId, 'contabilidad');
        if (contCheck.authorized && payAmt > 0) {
          // Si ya fue recibida, cancela Pasivo 2.1.01.01; si se paga antes de recibir, registra Anticipo 1.1.04.05
          const debitAccCode = isAlreadyReceived ? '2.1.01.01' : '1.1.04.05';
          const debitAccName = isAlreadyReceived
            ? 'Proveedores Nacionales por Pagar (AP)'
            : 'Anticipos Entregados a Proveedores';

          const payLines = [
            {
              account_code: debitAccCode,
              account_name: debitAccName,
              debit: payAmt,
              credit: 0,
            },
            {
              account_code: fund.code,
              account_name: fund.name,
              debit: 0,
              credit: payAmt,
            },
          ];
          const kRes = await createKernelJournalEntry({
            tenant_id: tenantId,
            document_id: updatedDoc.id,
            entry_date: new Date().toISOString(),
            description: `Pago a proveedor ${(updatedDoc as any).document_number || updatedDoc.id}`,
            lines: payLines,
          });
          if (!kRes.success) {
            await supabaseAdmin.from('documents').insert([
              {
                tenant_id: tenantId,
                entity_id: (updatedDoc as any).entity_id || null,
                type: 'invoice',
                status: 'invoiced',
                document_number: `JE-PO-PAY-${Date.now().toString().slice(-6)}`,
                subtotal_amount: payAmt,
                tax_amount: 0,
                total_amount: payAmt,
                metadata: {
                  actual_type: 'journal_entry',
                  source_document_id: updatedDoc.id,
                  payment_method: chosenMethod,
                  notes: `Pago a proveedor ${(updatedDoc as any).document_number || ''}`,
                  journal_lines: payLines,
                  timestamp: new Date().toISOString(),
                },
              },
            ]);
          }
        }
      } catch {
        // non-fatal
      }

      await writeAuditLog({
        tenant_id: tenantId,
        actor_email: actor.email,
        actor_role: actor.role,
        action: 'purchase_order.paid',
        target_type: 'document',
        target_id: updatedDoc.id,
        metadata: { doc_number: currentDoc.document_number, amount: payAmt, method: chosenMethod },
      });
    }

    revalidatePath('/compras');
    revalidatePath('/calendario');
    revalidatePath('/contabilidad');

    return { success: true, document: updatedDoc };
  } catch (err: any) {
    console.error('[updateDocumentStatusAction Error]:', (err as Error).message);
    return { success: false, error: (err as Error).message };
  }
}

/**
 * Recibe la mercancía de una Orden de Compra e incrementa el stock de inventario automáticamente.
 */
export async function receivePurchaseOrderAction(
  poId: string,
  tenantId: string,
  actor: ActionActor
) {
  try {
    if (!poId || !tenantId) throw new Error('ID de orden y Empresa requeridos.');

    if (isTemporaryId(poId) || !isValidUUID(poId)) {
      return { success: true, localOnly: true } as any;
    }

    const securityCheck = await validateUserTenantAccess(actor, tenantId);
    if (!securityCheck.authorized) {
      return { success: false, error: securityCheck.error || 'Acceso denegado.' };
    }

    const { data: po, error: poErr } = await supabaseAdmin
      .from('documents')
      .select('*')
      .eq('id', poId)
      .eq('tenant_id', tenantId)
      .single();

    if (poErr || !po) {
      return { success: false, error: 'Orden de compra no encontrada.' };
    }

    if (po.status === 'received' || po.status === 'completed' || po.metadata?.delivery_status === 'received') {
      return { success: false, error: 'Esta orden ya fue marcada como recibida.' };
    }

    if (po.status === 'annulled') {
      return { success: false, error: 'No se puede recibir mercancía de una orden anulada.' };
    }

    // Extraer líneas desde metadata.lines o cart_lines
    const lines: Array<{ item_id?: string | null; quantity: number; description?: string }> =
      po.metadata?.lines || po.metadata?.cart_lines || [];

    // Incrementar stock en items si el producto es físico
    for (const line of lines) {
      const cleanItemId = sanitizeUUID(line.item_id);
      if (cleanItemId) {
        try {
          const { data: itemData } = await supabaseAdmin
            .from('items')
            .select('*')
            .eq('id', cleanItemId)
            .eq('tenant_id', tenantId)
            .maybeSingle();

          if (itemData && itemData.type !== 'service') {
            const currentStock = Number(itemData.stock ?? itemData.stock_quantity ?? itemData.quantity ?? 0);
            const currentCost = Number(itemData.cost || 0);
            const addedQty = Number(line.quantity || 0);
            const unitCost = Number((line as any).unit_price || (line as any).cost || currentCost || 0);
            if (addedQty <= 0) continue;

            const avcoRes = calculateAVCO({
              currentStock,
              currentCost,
              newPurchasedQuantity: addedQty,
              newPurchasedUnitCost: unitCost,
            });
            const newStock = avcoRes.newStock;
            const newAvgCost = unitCost > 0 ? avcoRes.newAverageCost : currentCost;

            const useStockQtyCol = itemData.stock === undefined && itemData.stock_quantity !== undefined;
            const stockPayload = useStockQtyCol
              ? { stock_quantity: newStock, cost: newAvgCost }
              : { stock: newStock, cost: newAvgCost };

            const upRes = await supabaseAdmin
              .from('items')
              .update(stockPayload)
              .eq('id', cleanItemId)
              .eq('tenant_id', tenantId);

            if (upRes.error && (upRes.error.message.includes('stock') || upRes.error.message.includes('column'))) {
              await supabaseAdmin
                .from('items')
                .update({ stock_quantity: newStock, cost: newAvgCost })
                .eq('id', cleanItemId)
                .eq('tenant_id', tenantId);
            }

            await writeAuditLog({
              tenant_id: tenantId,
              actor_email: actor.email,
              actor_role: actor.role,
              action: 'item.updated',
              target_type: 'item',
              target_id: cleanItemId,
              metadata: {
                name: itemData.name,
                change: addedQty,
                previous_stock: currentStock,
                new_stock: newStock,
                new_avco_cost: newAvgCost,
                reason: `Recepción OC ${po.document_number}`,
              },
            });

            try {
              await supabaseAdmin
                .from('inventory_logs')
                .insert([{
                  item_id: cleanItemId,
                  tenant_id: tenantId,
                  change: addedQty,
                  previous_stock: currentStock,
                  new_stock: newStock,
                  reason: `Recepción de Orden ${po.document_number}`,
                  created_at: new Date().toISOString(),
                }]);
            } catch {
              // inventory_logs opcional
            }
          }
        } catch (stockErr: any) {
          console.warn(`[receivePurchaseOrderAction]: Error al actualizar stock de ${cleanItemId}:`, stockErr.message);
        }
      }
    }

    const isAlreadyPaid = po.status === 'paid' || po.metadata?.payment_status === 'paid';
    const nextStatus = isAlreadyPaid ? 'completed' : 'received';

    const updatedMetadata = {
      ...(po.metadata || {}),
      received_at: new Date().toISOString(),
      received_by: actor.email,
      delivery_status: 'received',
    };

    const { data: updatedDoc, error: updateErr } = await supabaseAdmin
      .from('documents')
      .update({
        status: nextStatus,
        metadata: updatedMetadata,
      })
      .eq('id', poId)
      .eq('tenant_id', tenantId)
      .select()
      .single();

    if (updateErr) throw updateErr;

    // Asiento contable NIC 2 al recibir Orden de Compra (Inventario 1.1.03.01 + IVA Crédito 1.1.04.01 vs Proveedores 2.1.01.01)
    try {
      const contCheck = await assertModuleEnabled(tenantId, 'contabilidad');
      const totalAmt = new Decimal(Number(po.total_amount || 0)).toDecimalPlaces(2).toNumber();
      const taxAmt = new Decimal(Number(po.tax_amount || 0)).toDecimalPlaces(2).toNumber();
      const subAmt = new Decimal(Number(po.subtotal_amount ?? (totalAmt - taxAmt))).toDecimalPlaces(2).toNumber();

      if (contCheck.authorized && totalAmt > 0) {
        // Si ya fue pagada antes de recibir, compensar el Anticipo a Proveedores 1.1.04.05 (cero doble descuento a Caja)
        const creditCode = isAlreadyPaid ? '1.1.04.05' : '2.1.01.01';
        const creditName = isAlreadyPaid
          ? 'Anticipos Entregados a Proveedores (Compensado)'
          : 'Proveedores Nacionales por Pagar (AP)';
        const receiptLines = [
          {
            account_code: '1.1.03.01',
            account_name: 'Inventario de Mercancías para la Venta',
            debit: subAmt,
            credit: 0,
          },
          ...(taxAmt > 0
            ? [
                {
                  account_code: '1.1.04.01',
                  account_name: 'IVA Crédito Fiscal (Compras y Gastos)',
                  debit: taxAmt,
                  credit: 0,
                },
              ]
            : []),
          {
            account_code: creditCode,
            account_name: creditName,
            debit: 0,
            credit: totalAmt,
          },
        ];

        const kRes = await createKernelJournalEntry({
          tenant_id: tenantId,
          document_id: po.id,
          entry_date: new Date().toISOString(),
          description: `Recepción Inventario OC ${po.document_number}`,
          lines: receiptLines,
        });
        if (!kRes.success) {
          await supabaseAdmin.from('documents').insert([
            {
              tenant_id: tenantId,
              entity_id: po.entity_id || null,
              type: 'invoice',
              status: 'invoiced',
              document_number: `JE-REC-${Date.now().toString().slice(-6)}`,
              subtotal_amount: totalAmt,
              tax_amount: 0,
              total_amount: totalAmt,
              metadata: {
                actual_type: 'journal_entry',
                source_document_id: po.id,
                notes: `Recepción Inventario OC ${po.document_number}`,
                journal_lines: receiptLines,
                timestamp: new Date().toISOString(),
              },
            },
          ]);
        }
      }
    } catch {
      // non-fatal
    }

    await writeAuditLog({
      tenant_id: tenantId,
      actor_email: actor.email,
      actor_role: actor.role,
      action: 'purchase_order.received',
      target_type: 'document',
      target_id: po.id,
      metadata: { doc_number: po.document_number, lines_count: lines.length },
    });

    revalidatePath('/compras');
    revalidatePath('/inventario');
    revalidatePath('/catalogo');

    return { success: true, document: updatedDoc };
  } catch (err: any) {
    console.error('[receivePurchaseOrderAction Error]:', (err as Error).message);
    return { success: false, error: (err as Error).message };
  }
}

/**
 * Persiste la validación tripartita 3-Way Match en la orden de compra.
 */
export async function updatePurchaseOrderMatchAction(
  poId: string,
  data: {
    billNumber: string;
    goodsReceiptAmt: number;
    billAmt: number;
    statusMessage?: string;
  },
  tenantId: string,
  actor: ActionActor
) {
  try {
    if (!poId || !tenantId) throw new Error('ID de orden y Empresa requeridos.');

    if (isTemporaryId(poId) || !isValidUUID(poId)) {
      return { success: true, localOnly: true } as any;
    }

    const securityCheck = await validateUserTenantAccess(actor, tenantId);
    if (!securityCheck.authorized) {
      return { success: false, error: securityCheck.error || 'Acceso denegado.' };
    }

    const { data: po, error: poErr } = await supabaseAdmin
      .from('documents')
      .select('id, metadata')
      .eq('id', poId)
      .eq('tenant_id', tenantId)
      .single();

    if (poErr || !po) {
      return { success: false, error: 'Orden de compra no encontrada.' };
    }

    const updatedMetadata = {
      ...(po.metadata || {}),
      three_way_match: {
        verified_at: new Date().toISOString(),
        verified_by: actor.email,
        supplier_bill_number: data.billNumber,
        goods_receipt_amount: data.goodsReceiptAmt,
        supplier_bill_amount: data.billAmt,
        match_status: data.statusMessage || 'Conciliado con éxito',
      },
    };

    const { data: updatedDoc, error: updateErr } = await supabaseAdmin
      .from('documents')
      .update({
        metadata: updatedMetadata,
      })
      .eq('id', poId)
      .eq('tenant_id', tenantId)
      .select()
      .single();

    if (updateErr) throw updateErr;

    revalidatePath('/compras');
    return { success: true, document: updatedDoc };
  } catch (err: any) {
    console.error('[updatePurchaseOrderMatchAction Error]:', (err as Error).message);
    return { success: false, error: (err as Error).message };
  }
}


/**
 * Marca o desmarca un paso de proceso en una orden de trabajo (Kanban por pasos).
 * ProcessStep vive en document.metadata.steps[].
 */
export async function toggleProcessStepAction(
  documentId: string,
  stepId: string,
  isCompleted: boolean,
  tenantId: string,
  actor: ActionActor
): Promise<{ success: boolean; allCompleted?: boolean; localOnly?: boolean; error?: string }> {
  'use server';
  try {
    if (isTemporaryId(documentId) || !isValidUUID(documentId)) {
      return { success: true, allCompleted: isCompleted, localOnly: true };
    }

    const securityCheck = await validateUserTenantAccess(actor, tenantId);
    if (!securityCheck.authorized) {
      return { success: false, error: securityCheck.error || 'Acceso denegado.' };
    }

    // Leer documento actual
    const { data: doc, error: fetchErr } = await supabaseAdmin
      .from('documents')
      .select('metadata')
      .eq('id', documentId)
      .eq('tenant_id', tenantId)
      .single();

    if (fetchErr || !doc) {
      return { success: false, error: 'Documento no encontrado.' };
    }

    const meta = (typeof doc.metadata === 'object' && doc.metadata !== null)
      ? { ...doc.metadata as Record<string, unknown> }
      : {};

    const steps = Array.isArray(meta.steps) ? [...meta.steps as Array<Record<string, unknown>>] : [];
    const stepIndex = steps.findIndex((s) => s.id === stepId);

    if (stepIndex === -1) {
      return { success: false, error: 'Paso no encontrado.' };
    }

    steps[stepIndex] = { ...steps[stepIndex], completed: isCompleted, completed_at: isCompleted ? new Date().toISOString() : null };
    meta.steps = steps;

    const { error: updateErr } = await supabaseAdmin
      .from('documents')
      .update({ metadata: meta })
      .eq('id', documentId)
      .eq('tenant_id', tenantId);

    if (updateErr) {
      return { success: false, error: updateErr.message };
    }

    const allCompleted = steps.every((s) => s.completed === true);

    await writeAuditLog({
      tenant_id: tenantId,
      actor_email: actor.email,
      actor_role: actor.role,
      action: 'document.step_toggled',
      target_type: 'document',
      target_id: documentId,
      metadata: { stepId, isCompleted, allCompleted },
    });

    return { success: true, allCompleted };
  } catch (err: unknown) {
    console.error('[toggleProcessStepAction]:', err);
    return { success: false, error: (err as Error).message };
  }
}

/**
 * Guarda las plantillas de pasos reutilizables de un negocio en los metadatos del tenant.
 * Las plantillas se almacenan en tenant.metadata.step_templates[].
 */
export async function saveStepTemplateAction(
  templateName: string,
  steps: Array<{ title: string; description?: string }>,
  tenantId: string,
  actor: ActionActor
): Promise<{ success: boolean; error?: string }> {
  'use server';
  try {
    const securityCheck = await validateUserTenantAccess(actor, tenantId);
    if (!securityCheck.authorized) {
      return { success: false, error: securityCheck.error || 'Acceso denegado.' };
    }

    const { data: tenant, error: fetchErr } = await supabaseAdmin
      .from('tenants')
      .select('metadata')
      .eq('id', tenantId)
      .single();

    if (fetchErr || !tenant) {
      return { success: false, error: 'Empresa no encontrada.' };
    }

    const currentMeta = (typeof tenant.metadata === 'object' && tenant.metadata !== null)
      ? { ...tenant.metadata as Record<string, unknown> }
      : {};

    const existingTemplates = Array.isArray(currentMeta.step_templates)
      ? currentMeta.step_templates as Array<Record<string, unknown>>
      : [];

    const newTemplate = {
      id: `tpl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: templateName,
      steps: steps.map((s, idx) => ({ ...s, order: idx + 1 })),
      created_at: new Date().toISOString(),
    };

    const updatedTemplates = [...existingTemplates, newTemplate];
    currentMeta.step_templates = updatedTemplates;

    const { error: updateErr } = await supabaseAdmin
      .from('tenants')
      .update({ metadata: currentMeta })
      .eq('id', tenantId);

    if (updateErr) {
      return { success: false, error: updateErr.message };
    }

    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: (err as Error).message };
  }
}

/**
 * Obtiene las plantillas de pasos reutilizables guardadas para un tenant.
 */
export async function getStepTemplatesAction(
  tenantId: string,
  actor: ActionActor
): Promise<{ success: boolean; templates?: Array<{ id: string; name: string; steps: Array<{ title: string; description?: string; order: number }> }>; error?: string }> {
  'use server';
  try {
    const securityCheck = await validateUserTenantAccess(actor, tenantId);
    if (!securityCheck.authorized) {
      return { success: false, error: securityCheck.error || 'Acceso denegado.' };
    }

    const { data: tenant, error } = await supabaseAdmin
      .from('tenants')
      .select('metadata')
      .eq('id', tenantId)
      .single();

    if (error || !tenant) {
      return { success: false, error: 'Empresa no encontrada.' };
    }

    const meta = (typeof tenant.metadata === 'object' && tenant.metadata !== null)
      ? tenant.metadata as Record<string, unknown>
      : {};

    const templates = Array.isArray(meta.step_templates) ? meta.step_templates : [];

    return { success: true, templates: templates as Array<{ id: string; name: string; steps: Array<{ title: string; description?: string; order: number }> }> };
  } catch (err: unknown) {
    return { success: false, error: (err as Error).message };
  }
}

// ─────────────────────────────────────────────────────────────
// Facturación Digital Providencia SNAT/2026/00093
// ─────────────────────────────────────────────────────────────
import {
  createProvidencia00093InvoiceAction as _createProvidencia00093InvoiceAction,
  convertQuoteToDeliveryAndInvoiceAction as _convertQuoteToDeliveryAndInvoiceAction,
  recordFiscalRetentionVoucherAction as _recordFiscalRetentionVoucherAction,
} from './digitalInvoicingActions';
import type { CreateProvidencia00093InvoiceInput } from './digitalInvoicingActions';

export async function createProvidencia00093InvoiceAction(
  input: CreateProvidencia00093InvoiceInput,
  tenantId: string,
  actor: ActionActor
) {
  return await _createProvidencia00093InvoiceAction(input, tenantId, actor);
}

export async function convertQuoteToDeliveryAndInvoiceAction(
  params: Parameters<typeof _convertQuoteToDeliveryAndInvoiceAction>[0],
  tenantId: string,
  actor: ActionActor
) {
  return await _convertQuoteToDeliveryAndInvoiceAction(params, tenantId, actor);
}

export async function recordFiscalRetentionVoucherAction(
  params: Parameters<typeof _recordFiscalRetentionVoucherAction>[0],
  tenantId: string,
  actor: ActionActor
) {
  return await _recordFiscalRetentionVoucherAction(params, tenantId, actor);
}

