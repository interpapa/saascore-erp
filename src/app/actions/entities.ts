'use server';

import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { UserRole } from '@/lib/rbac';
import { writeAuditLog } from '@/lib/core/auditLogger';
import { validateUserTenantAccess } from '@/lib/core/tenantSecurity';
import { assertModuleEnabled } from '@/lib/core/kernel/moduleRegistry';
import { createKernelJournalEntry } from '@/lib/core/kernel/ledgerKernel';
import { revalidatePath } from 'next/cache';
import { isValidUUID, isTemporaryId } from '@/lib/core/uuid';
import { findBestPatientMatch } from '@/lib/core/patientIdentity';

function safeRevalidate(path: string) {
  try {
    revalidatePath(path);
  } catch {
    // Graceful no-op when called outside Next.js request lifecycle
  }
}

export interface ActionActor {
  email: string;
  role: UserRole;
  token?: string;
}

export type EntityType = 'customer' | 'supplier' | 'employee' | 'lead' | 'branch';

export interface CreateEntityInput {
  type: EntityType;
  name: string;
  email?: string | null;
  phone?: string | null;
  tax_id?: string | null;
  address?: string | null;
  status?: string;
  metadata?: Record<string, unknown>;
  allowDuplicate?: boolean;
}

export async function createEntityAction(
  input: CreateEntityInput,
  tenantId: string,
  actor: ActionActor
): Promise<{ success: boolean; entity?: any; reusedExisting?: boolean; error?: string; errorCode?: string; dbDiagnostic?: any }> {
  try {
    const securityCheck = await validateUserTenantAccess(actor, tenantId);
    if (!securityCheck.authorized) {
      console.warn('[createEntityAction] Acceso denegado:', { actorEmail: actor?.email, tenantId, error: securityCheck.error });
      return { success: false, error: securityCheck.error || 'Acceso denegado.', errorCode: 'SECURITY_CHECK_FAILED' };
    }

    if (!tenantId || !input.name) {
      return { success: false, error: 'Empresa y Nombre son campos requeridos.', errorCode: 'VALIDATION_FAILED' };
    }

    // Deduplicación automática segura por Cédula/RIF para clientes/pacientes
    if (input.type === 'customer' && !input.allowDuplicate && (input.tax_id || input.phone)) {
      const { data: existingCustomers } = await supabaseAdmin
        .from('entities')
        .select('id, tenant_id, type, name, email, phone, tax_id, address, status, metadata, created_at, updated_at')
        .eq('tenant_id', tenantId)
        .in('type', ['customer', 'patient'])
        .is('deleted_at', null)
        .limit(1000);

      const match = findBestPatientMatch(existingCustomers || [], {
        taxId: input.tax_id,
        phone: input.phone,
        name: input.name,
      });

      if (match && match.matchBy === 'tax_id') {
        return { success: true, entity: match.entity, reusedExisting: true };
      }
    }

    const insertRecord = {
      tenant_id: tenantId,
      type: input.type,
      name: input.name.trim(),
      email: input.email ? input.email.trim() : null,
      phone: input.phone ? input.phone.trim() : null,
      tax_id: input.tax_id || null,
      address: input.address || null,
      status: input.status || 'active',
      metadata: input.metadata || {},
    };

    const { data: newEntity, error } = await supabaseAdmin
      .from('entities')
      .insert([insertRecord])
      .select()
      .single();

    if (error) {
      console.error('[createEntityAction DB Error]:', {
        tenantId,
        type: input.type,
        name: input.name,
        code: error.code,
        message: error.message,
        details: error.details,
        hint: error.hint,
      });
      return {
        success: false,
        error: 'Error al guardar en la base de datos: ' + error.message,
        errorCode: error.code || 'DB_INSERT_ERROR',
        dbDiagnostic: {
          code: error.code,
          message: error.message,
          details: error.details,
          hint: error.hint,
        },
      };
    }

    // Audit Log no-bloqueante
    try {
      await writeAuditLog({
        tenant_id: tenantId,
        actor_email: actor.email,
        actor_role: actor.role,
        action: 'entity.updated',
        target_type: 'entity',
        target_id: newEntity.id,
        metadata: { action: 'created', type: input.type, name: input.name },
      });
    } catch (auditErr) {
      console.warn('[createEntityAction] Audit log warning (non-blocking):', auditErr);
    }

    try {
      safeRevalidate('/clientes');
      safeRevalidate('/compras');
      safeRevalidate('/equipo');
      safeRevalidate('/franquicias');
    } catch {}

    return { success: true, entity: newEntity };
  } catch (err: any) {
    console.error('[createEntityAction Exception]:', err?.message, err?.stack);
    return { success: false, error: (err as Error).message, errorCode: 'UNHANDLED_EXCEPTION' };
  }
}

export async function updateEntityAction(
  id: string,
  updates: Partial<CreateEntityInput>,
  tenantId: string,
  actor: ActionActor
): Promise<{ success: boolean; entity?: any; error?: string; errorCode?: string; dbDiagnostic?: any; localOnly?: boolean }> {
  try {
    if (!id) return { success: false, error: 'ID requerido.', errorCode: 'MISSING_ID' };

    // Blindaje defensivo contra IDs temporales
    if (!isValidUUID(id) || isTemporaryId(id)) {
      return { success: true, localOnly: true, entity: { id, ...updates } as any };
    }

    const { data: existingEntity } = await supabaseAdmin
      .from('entities')
      .select('id, tenant_id')
      .eq('id', id)
      .maybeSingle();

    const targetTenantId = existingEntity?.tenant_id || tenantId;
    if (!targetTenantId) return { success: false, error: 'Empresa requerida.', errorCode: 'MISSING_TENANT' };

    const securityCheck = await validateUserTenantAccess(actor, targetTenantId);
    if (!securityCheck.authorized) {
      return { success: false, error: securityCheck.error || 'Acceso denegado.', errorCode: 'SECURITY_CHECK_FAILED' };
    }

    const { data: updatedEntity, error } = await supabaseAdmin
      .from('entities')
      .update(updates)
      .eq('id', id)
      .eq('tenant_id', targetTenantId)
      .select()
      .single();

    if (error) {
      console.error('[updateEntityAction DB Error]:', {
        id,
        tenantId: targetTenantId,
        code: error.code,
        message: error.message,
        details: error.details,
      });
      return {
        success: false,
        error: 'Error al actualizar entidad: ' + error.message,
        errorCode: error.code || 'DB_UPDATE_ERROR',
        dbDiagnostic: {
          code: error.code,
          message: error.message,
          details: error.details,
          hint: error.hint,
        },
      };
    }

    try {
      await writeAuditLog({
        tenant_id: targetTenantId,
        actor_email: actor.email,
        actor_role: actor.role,
        action: 'entity.updated',
        target_type: 'entity',
        target_id: id,
        metadata: { action: 'updated', updates },
      });
    } catch (auditErr) {
      console.warn('[updateEntityAction] Audit log warning:', auditErr);
    }

    try {
      safeRevalidate('/clientes');
      safeRevalidate('/compras');
      safeRevalidate('/equipo');
      safeRevalidate('/franquicias');
    } catch {}

    return { success: true, entity: updatedEntity };
  } catch (err: any) {
    console.error('[updateEntityAction Exception]:', err?.message);
    return { success: false, error: (err as Error).message, errorCode: 'UNHANDLED_EXCEPTION' };
  }
}

export async function deleteEntityAction(
  id: string,
  tenantId: string,
  actor: ActionActor
) {
  try {
    if (!id) throw new Error('ID requerido.');

    // Blindaje defensivo contra IDs temporales: descarte seguro local
    if (!isValidUUID(id) || isTemporaryId(id)) {
      return { success: true, localOnly: true };
    }

    const { data: existingEntity } = await supabaseAdmin
      .from('entities')
      .select('id, tenant_id')
      .eq('id', id)
      .maybeSingle();

    const targetTenantId = existingEntity?.tenant_id || tenantId;
    if (!targetTenantId) throw new Error('Empresa requerida.');

    const securityCheck = await validateUserTenantAccess(actor, targetTenantId);
    if (!securityCheck.authorized) {
      return { success: false, error: securityCheck.error || 'Acceso denegado.' };
    }

    // Soft delete: marcar deleted_at en lugar de destruir la fila
    let { error } = await supabaseAdmin
      .from('entities')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id)
      .eq('tenant_id', targetTenantId);

    if (error && (error.message.includes('deleted_at') || error.message.includes('column'))) {
      const retry = await supabaseAdmin
        .from('entities')
        .update({ status: 'inactive' })
        .eq('id', id)
        .eq('tenant_id', targetTenantId);
      error = retry.error;
    }

    if (error) throw new Error('Error al eliminar entidad: ' + error.message);

    await writeAuditLog({
      tenant_id: targetTenantId,
      actor_email: actor.email,
      actor_role: actor.role,
      action: 'entity.updated',
      target_type: 'entity',
      target_id: id,
      metadata: { action: 'soft_deleted' },
    });

    safeRevalidate('/clientes');
    safeRevalidate('/compras');
    safeRevalidate('/equipo');
    safeRevalidate('/franquicias');

    return { success: true };
  } catch (err: any) {
    console.error('[deleteEntityAction Error]:', (err as Error).message);
    return { success: false, error: (err as Error).message };
  }
}

export async function getEntitiesAction(
  tenantId: string,
  type: EntityType | undefined,
  limit: number = 50,
  actor: ActionActor
): Promise<{ success: boolean; entities: any[]; error?: string; errorCode?: string; dbDiagnostic?: any }> {
  try {
    if (!tenantId) return { success: true, entities: [] };
    if (!actor) return { success: false, error: 'Actor requerido para validación de seguridad.', errorCode: 'MISSING_ACTOR', entities: [] };

    const securityCheck = await validateUserTenantAccess(actor, tenantId);
    if (!securityCheck.authorized) {
      console.warn('[getEntitiesAction] Acceso denegado:', { actorEmail: actor?.email, tenantId, error: securityCheck.error });
      return { success: false, error: securityCheck.error || 'Acceso denegado.', errorCode: 'SECURITY_CHECK_FAILED', entities: [] };
    }

    let query = supabaseAdmin
      .from('entities')
      .select('id, tenant_id, type, name, email, phone, tax_id, address, status, metadata, created_at, updated_at, deleted_at')
      .eq('tenant_id', tenantId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .range(0, limit - 1);

    if (type) {
      query = query.eq('type', type);
    }

    const { data: entities, error } = await query;

    if (error) {
      console.error('[getEntitiesAction DB Error]:', {
        tenantId,
        type,
        code: error.code,
        message: error.message,
        details: error.details,
        hint: error.hint,
      });
      return {
        success: false,
        error: `Error de base de datos al obtener entidades: ${error.message}`,
        errorCode: error.code || 'DB_QUERY_FAILED',
        dbDiagnostic: {
          code: error.code,
          message: error.message,
          details: error.details,
          hint: error.hint,
        },
        entities: [],
      };
    }

    return { success: true, entities: entities || [] };
  } catch (err: any) {
    console.error('[getEntitiesAction Exception]:', err?.message);
    return { success: false, error: (err as Error).message, errorCode: 'UNHANDLED_EXCEPTION', entities: [] };
  }
}

export async function adjustCustomerDebtAction(
  tenantId: string,
  entityId: string,
  amount: number,
  concept: string,
  actor: ActionActor,
  options?: { revenueAccountCode?: string; revenueAccountName?: string }
): Promise<{ success: boolean; newDebt?: number; error?: string }> {
  try {
    const securityCheck = await validateUserTenantAccess(actor, tenantId);
    if (!securityCheck.authorized) {
      return { success: false, error: securityCheck.error || 'Acceso denegado.' };
    }

    if (!tenantId || !entityId || !isValidUUID(entityId) || isTemporaryId(entityId)) {
      return { success: false, error: 'ID de entidad inválido o temporal para ajuste de deuda.' };
    }

    const { data: entity, error: fetchErr } = await supabaseAdmin
      .from('entities')
      .select('metadata, name')
      .eq('id', entityId)
      .eq('tenant_id', tenantId)
      .single();

    if (fetchErr || !entity) {
      return { success: false, error: 'No se encontró el contacto.' };
    }

    const currentDebt = Number(entity.metadata?.total_debt || 0);
    const newDebt = Math.max(0, currentDebt + amount);

    const updatedMetadata = {
      ...(entity.metadata || {}),
      total_debt: newDebt,
    };

    const { error: updateErr } = await supabaseAdmin
      .from('entities')
      .update({
        metadata: updatedMetadata,
        updated_at: new Date().toISOString(),
      })
      .eq('id', entityId)
      .eq('tenant_id', tenantId);

    if (updateErr) throw updateErr;

    // Registrar en auditoría
    await writeAuditLog({
      tenant_id: tenantId,
      actor_email: actor.email,
      actor_role: actor.role,
      action: amount > 0 ? 'entity.updated' : 'payment.recorded',
      target_type: 'entity',
      target_id: entityId,
      metadata: {
        action: amount > 0 ? 'debt_added' : 'debt_reduced',
        amount_changed: amount,
        previous_debt: currentDebt,
        new_debt: newDebt,
        concept: concept || (amount > 0 ? 'Cargo manual de deuda' : 'Abono manual'),
        client_name: entity.name,
      },
    });

    // Si el módulo de contabilidad está activo, generar el asiento contable correspondiente
    try {
      const contabilidadCheck = await assertModuleEnabled(tenantId, 'contabilidad');
      if (contabilidadCheck.authorized && Math.abs(amount) > 0) {
        const absAmount = Math.abs(amount);
        const lines = amount > 0 ? [
          {
            account_code: '1.1.02.01',
            account_name: 'Clientes Nacionales / Comerciales por Cobrar (AR)',
            debit: absAmount,
            credit: 0
          },
          {
            account_code: options?.revenueAccountCode || '4.1.02',
            account_name: options?.revenueAccountName || 'Ingresos por Servicios Profesionales, Clínicos y Estéticos',
            debit: 0,
            credit: absAmount
          }
        ] : [
          {
            account_code: '1.1.01.01',
            account_name: 'Caja Principal (Efectivo)',
            debit: absAmount,
            credit: 0
          },
          {
            account_code: '1.1.02.01',
            account_name: 'Clientes Nacionales (AR)',
            debit: 0,
            credit: absAmount
          }
        ];

        let kernelCreated = false;
        try {
          const res = await createKernelJournalEntry({
            tenant_id: tenantId,
            entry_date: new Date().toISOString(),
            description: `Asiento por ajuste de deuda (${entity.name}): ${concept || (amount > 0 ? 'Cargo manual' : 'Abono manual')}`,
            lines
          });
          if (res?.success) kernelCreated = true;
        } catch {
          // Fallback a documents
        }

        if (!kernelCreated) {
          await supabaseAdmin.from('documents').insert([{
            tenant_id: tenantId,
            entity_id: entityId,
            type: 'invoice',
            status: 'invoiced',
            document_number: `JE-DEBT-${Date.now().toString().slice(-6)}`,
            subtotal_amount: absAmount,
            tax_amount: 0,
            total_amount: absAmount,
            metadata: {
              actual_type: 'journal_entry',
              notes: `Asiento por ajuste de deuda (${entity.name}): ${concept || (amount > 0 ? 'Cargo manual' : 'Abono manual')}`,
              action: amount > 0 ? 'debt_increase' : 'debt_payment',
              client_id: entityId,
              client_name: entity.name,
              amount: absAmount,
              journal_lines: lines,
              timestamp: new Date().toISOString()
            }
          }]);
        }
      }
    } catch (accountingErr) {
      console.warn('[adjustCustomerDebtAction] Advertencia al generar asiento de ajuste:', accountingErr);
    }

    safeRevalidate('/clientes');
    safeRevalidate('/contabilidad');
    return { success: true, newDebt };
  } catch (err: any) {
    console.error('[adjustCustomerDebtAction Error]:', err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Registra un abono/pago de deuda de cliente en CRM y genera el asiento contable de partida doble:
 * Débito a Caja Principal (1.1.01.01) o Bancos (1.1.01.02) y Crédito a Cuentas por Cobrar / Clientes Nacionales (1.1.02.01).
 */
export async function recordClientPaymentAction(
  tenantId: string,
  entityId: string,
  amount: number,
  actorOrConcept: ActionActor | string,
  conceptOrActor?: string | ActionActor,
  paymentMethod: string = 'cash'
): Promise<{ success: boolean; newDebt?: number; journalEntryId?: string; error?: string }> {
  try {
    let actor: ActionActor;
    let concept = 'Abono a deuda de cliente';
    let method = (paymentMethod || 'cash').toLowerCase().trim();

    const knownMethods = ['cash', 'efectivo', 'card', 'tarjeta', 'transfer', 'transferencia', 'pago_movil', 'pagomovil', 'zelle', 'pos', 'bank', 'punto'];

    if (typeof actorOrConcept === 'object' && actorOrConcept !== null && 'email' in actorOrConcept) {
      actor = actorOrConcept;
      if (typeof conceptOrActor === 'string' && conceptOrActor.trim().length > 0) {
        const candidate = conceptOrActor.toLowerCase().trim().replace(/[\s-]+/g, '_');
        if (knownMethods.includes(candidate) && paymentMethod === 'cash') {
          method = candidate;
        } else {
          concept = conceptOrActor.trim();
        }
      }
    } else {
      concept = typeof actorOrConcept === 'string' && actorOrConcept.trim().length > 0 ? actorOrConcept.trim() : 'Abono a deuda de cliente';
      actor = conceptOrActor as ActionActor;
    }

    if (!actor) {
      return { success: false, error: 'Actor requerido para validación de seguridad.' };
    }

    const securityCheck = await validateUserTenantAccess(actor, tenantId);
    if (!securityCheck.authorized) {
      return { success: false, error: securityCheck.error || 'Acceso denegado.' };
    }

    const cleanAmount = Math.round(Number(amount) * 100) / 100;
    if (!tenantId || !entityId || !isValidUUID(entityId) || isTemporaryId(entityId) || isNaN(cleanAmount) || cleanAmount <= 0) {
      if (isTemporaryId(entityId) || (entityId && !isValidUUID(entityId))) {
        return { success: false, error: 'No se puede registrar un abono a un cliente temporal sin guardar primero.' };
      }
      return { success: false, error: 'Monto mayor a 0, ID de cliente y empresa son requeridos.' };
    }

    const { data: entity, error: fetchErr } = await supabaseAdmin
      .from('entities')
      .select('metadata, name')
      .eq('id', entityId)
      .eq('tenant_id', tenantId)
      .single();

    if (fetchErr || !entity) {
      return { success: false, error: 'No se encontró el cliente.' };
    }

    const currentDebt = Math.round(Number(entity.metadata?.total_debt || 0) * 100) / 100;
    const newDebt = Math.max(0, Math.round((currentDebt - cleanAmount) * 100) / 100);

    const updatedMetadata = {
      ...(entity.metadata || {}),
      total_debt: newDebt,
    };

    const { error: updateErr } = await supabaseAdmin
      .from('entities')
      .update({
        metadata: updatedMetadata,
        updated_at: new Date().toISOString(),
      })
      .eq('id', entityId)
      .eq('tenant_id', tenantId);

    if (updateErr) throw updateErr;

    // Registrar en auditoría
    await writeAuditLog({
      tenant_id: tenantId,
      actor_email: actor.email,
      actor_role: actor.role,
      action: 'payment.recorded',
      target_type: 'entity',
      target_id: entityId,
      metadata: {
        action: 'debt_payment',
        amount_paid: cleanAmount,
        previous_debt: currentDebt,
        new_debt: newDebt,
        concept: concept || 'Abono a deuda de cliente',
        payment_method: method,
        client_name: entity.name,
      },
    });

    // Partida Doble Estricta NIIF discriminando Zelle (1.1.01.03), Binance (1.1.01.04), Efectivo Bs (1.1.01.06), Bancos (1.1.01.02) y Caja USD (1.1.01.01)
    const m = (method || '').toLowerCase().trim().replace(/[\s-]+/g, '_');
    let fundCode = '1.1.01.01';
    let fundName = 'Caja Principal (Efectivo USD)';
    if (['binance', 'binance_pay', 'usdt', 'crypto', 'cripto'].includes(m)) {
      fundCode = '1.1.01.04';
      fundName = 'Billeteras Digitales y Cripto (Binance / USDT)';
    } else if (m === 'zelle') {
      fundCode = '1.1.01.03';
      fundName = 'Cuentas Bancarias y Digitales en Divisas (Zelle / USD)';
    } else if (m === 'cash_ves') {
      fundCode = '1.1.01.06';
      fundName = 'Caja Efectivo Moneda Local (Bs)';
    } else if (['card', 'tarjeta', 'transfer', 'transferencia', 'pago_movil', 'pagomovil', 'pos', 'bank', 'punto'].includes(m)) {
      fundCode = '1.1.01.02';
      fundName = 'Bancos Nacionales (Pago Móvil / Transferencias / POS)';
    }

    const lines = [
      {
        account_code: fundCode,
        account_name: fundName,
        debit: cleanAmount,
        credit: 0
      },
      {
        account_code: '1.1.02.01',
        account_name: 'Clientes Nacionales / Comerciales por Cobrar (AR)',
        debit: 0,
        credit: cleanAmount
      }
    ];

    let entryId: string | undefined = undefined;
    try {
      const kernelRes = await createKernelJournalEntry({
        tenant_id: tenantId,
        entry_date: new Date().toISOString(),
        description: `Abono de deuda (${entity.name}): ${concept}`,
        lines
      });
      if (kernelRes?.success) {
        entryId = kernelRes.entryId;
      }
    } catch {
      // Fallback a documents si tabla journal_entries no existe
    }

    if (!entryId) {
      try {
        const { data: docEntry } = await supabaseAdmin.from('documents').insert([{
          tenant_id: tenantId,
          entity_id: entityId,
          type: 'invoice',
          status: 'invoiced',
          document_number: `JE-PAY-${Date.now().toString().slice(-6)}`,
          subtotal_amount: cleanAmount,
          tax_amount: 0,
          total_amount: cleanAmount,
          metadata: {
            actual_type: 'journal_entry',
            notes: `Asiento por abono a deuda (${entity.name}): ${concept}`,
            action: 'debt_payment',
            client_id: entityId,
            client_name: entity.name,
            amount: cleanAmount,
            payment_method: m || 'cash_usd',
            journal_lines: lines,
            timestamp: new Date().toISOString()
          }
        }]).select('id').single();
        entryId = docEntry?.id;
      } catch (docErr) {
        console.warn('[recordClientPaymentAction] Advertencia fallback document entry:', docErr);
      }
    }

    // Si el abono fue en efectivo, ingresar automáticamente el movimiento a la caja abierta activa
    if (fundCode === '1.1.01.01') {
      try {
        const { data: tenantData } = await supabaseAdmin
          .from('tenants')
          .select('metadata')
          .eq('id', tenantId)
          .single();

        const sessions: any[] = tenantData?.metadata?.cash_sessions || [];
        const openIdx = sessions.findIndex((s: any) => s.status === 'open');
        if (openIdx !== -1) {
          const openSession = sessions[openIdx];
          const rate = Number(openSession.exchangeRate) || 849.56;
          const movements = openSession.cash_movements || [];
          movements.push({
            id: `MOV-${Date.now()}`,
            type: 'in',
            amount_usd: cleanAmount,
            amount_ves: cleanAmount * rate,
            reason: `Abono de cliente (${entity.name}): ${concept}`,
            created_at: new Date().toISOString(),
            actor_email: actor.email,
          });
          openSession.cash_movements = movements;
          if (tenantData) {
            await supabaseAdmin
              .from('tenants')
              .update({
                metadata: {
                  ...tenantData.metadata,
                  cash_sessions: sessions,
                },
              })
              .eq('id', tenantId);
            safeRevalidate('/caja');
          }
        }
      } catch (cashErr) {
        console.warn('[recordClientPaymentAction] Advertencia sincronizando caja:', cashErr);
      }
    }

    safeRevalidate('/clientes');
    safeRevalidate('/contabilidad');
    return { success: true, newDebt, journalEntryId: entryId };
  } catch (err: any) {
    console.error('[recordClientPaymentAction Error]:', err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Habilita o deshabilita la ficha de historial/seguimiento para un cliente específico.
 * Permite mantener las fichas limpias y ligeras para negocios que no requieren bitácoras.
 */
export async function toggleEntityHistoryAction(
  entityId: string,
  enabled: boolean,
  tenantId: string,
  actor: ActionActor
): Promise<{ success: boolean; hasHistory?: boolean; error?: string }> {
  'use server';
  try {
    const securityCheck = await validateUserTenantAccess(actor, tenantId);
    if (!securityCheck.authorized) {
      return { success: false, error: securityCheck.error || 'Acceso denegado.' };
    }

    if (!isValidUUID(entityId) || isTemporaryId(entityId)) {
      return { success: true, hasHistory: enabled };
    }

    const { data: current, error: fetchErr } = await supabaseAdmin
      .from('entities')
      .select('metadata')
      .eq('id', entityId)
      .eq('tenant_id', tenantId)
      .single();

    if (fetchErr || !current) {
      return { success: false, error: 'Cliente no encontrado.' };
    }

    const currentMeta = (typeof current.metadata === 'object' && current.metadata !== null)
      ? { ...current.metadata as Record<string, unknown> }
      : {};

    currentMeta.has_history = enabled;

    const { error: updateErr } = await supabaseAdmin
      .from('entities')
      .update({ metadata: currentMeta })
      .eq('id', entityId)
      .eq('tenant_id', tenantId);

    if (updateErr) {
      return { success: false, error: updateErr.message };
    }

    await writeAuditLog({
      tenant_id: tenantId,
      actor_email: actor.email,
      actor_role: actor.role,
      action: 'entity.history_toggled',
      target_type: 'entity',
      target_id: entityId,
      metadata: { enabled },
    });

    safeRevalidate('/clientes');
    return { success: true, hasHistory: enabled };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Unifica una ficha duplicada de paciente/cliente dentro de la ficha principal,
 * reasignando citas, documentos, evoluciones médicas, adjuntos y metadata clínica,
 * y aplicando soft-delete sobre el registro duplicado.
 */
export async function mergeDuplicateEntitiesAction(
  primaryEntityId: string,
  duplicateEntityId: string,
  tenantId: string,
  actor: ActionActor
): Promise<{ success: boolean; error?: string }> {
  'use server';
  try {
    const securityCheck = await validateUserTenantAccess(actor, tenantId);
    if (!securityCheck.authorized) {
      return { success: false, error: securityCheck.error || 'Acceso denegado.' };
    }

    if (
      !isValidUUID(primaryEntityId) ||
      !isValidUUID(duplicateEntityId) ||
      primaryEntityId === duplicateEntityId
    ) {
      return { success: false, error: 'IDs de fichas inválidos o idénticos.' };
    }

    const { data: rows, error: fetchErr } = await supabaseAdmin
      .from('entities')
      .select('id, tenant_id, name, phone, email, tax_id, metadata')
      .eq('tenant_id', tenantId)
      .in('id', [primaryEntityId, duplicateEntityId]);

    if (fetchErr || !rows || rows.length < 2) {
      return { success: false, error: 'No se encontraron ambas fichas en esta empresa.' };
    }

    const primary = rows.find((r) => r.id === primaryEntityId)!;
    const duplicate = rows.find((r) => r.id === duplicateEntityId)!;

    const pMeta = (primary.metadata || {}) as Record<string, any>;
    const dMeta = (duplicate.metadata || {}) as Record<string, any>;

    const mergeArray = (a: unknown, b: unknown) => [
      ...(Array.isArray(a) ? a : []),
      ...(Array.isArray(b) ? b : []),
    ];

    const mergedMetadata = {
      ...dMeta,
      ...pMeta,
      clinical_encounters: mergeArray(pMeta.clinical_encounters, dMeta.clinical_encounters),
      gineco_encounters: mergeArray(pMeta.gineco_encounters, dMeta.gineco_encounters),
      vitals_history: mergeArray(pMeta.vitals_history, dMeta.vitals_history),
      records: mergeArray(pMeta.records, dMeta.records),
      merged_from_ids: [...(Array.isArray(pMeta.merged_from_ids) ? pMeta.merged_from_ids : []), duplicateEntityId],
    };

    // 1. Reasignar registros relacionados sin pérdida
    await supabaseAdmin
      .from('appointments')
      .update({ client_id: primaryEntityId, client_name: primary.name })
      .eq('tenant_id', tenantId)
      .eq('client_id', duplicateEntityId);

    await supabaseAdmin
      .from('documents')
      .update({ entity_id: primaryEntityId })
      .eq('tenant_id', tenantId)
      .eq('entity_id', duplicateEntityId);

    try {
      await supabaseAdmin
        .from('entity_records')
        .update({ entity_id: primaryEntityId })
        .eq('tenant_id', tenantId)
        .eq('entity_id', duplicateEntityId);
    } catch {}

    try {
      await supabaseAdmin
        .from('entity_attachments')
        .update({ entity_id: primaryEntityId })
        .eq('tenant_id', tenantId)
        .eq('entity_id', duplicateEntityId);
    } catch {}

    // 2. Actualizar ficha principal con datos faltantes
    await supabaseAdmin
      .from('entities')
      .update({
        phone: primary.phone || duplicate.phone || null,
        email: primary.email || duplicate.email || null,
        tax_id: primary.tax_id || duplicate.tax_id || null,
        metadata: mergedMetadata,
      })
      .eq('id', primaryEntityId)
      .eq('tenant_id', tenantId);

    // 3. Soft-delete de ficha duplicada
    await supabaseAdmin
      .from('entities')
      .update({
        status: 'inactive',
        deleted_at: new Date().toISOString(),
        metadata: { ...dMeta, merged_into: primaryEntityId },
      })
      .eq('id', duplicateEntityId)
      .eq('tenant_id', tenantId);

    await writeAuditLog({
      tenant_id: tenantId,
      actor_email: actor.email,
      actor_role: actor.role,
      action: 'entity.merged',
      target_type: 'entity',
      target_id: primaryEntityId,
      metadata: { duplicateEntityId, duplicateName: duplicate.name },
    });

    safeRevalidate('/clientes');
    safeRevalidate('/clinica');
    safeRevalidate('/ginecologia');
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error unificando fichas.' };
  }
}


