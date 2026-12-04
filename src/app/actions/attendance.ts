'use server';

import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { revalidatePath } from 'next/cache';

function safeRevalidate(path: string) {
  try {
    revalidatePath(path);
  } catch {
    // Graceful degradation when outside Next.js request context
  }
}
import { ActionActor } from './entities';
import { validateUserTenantAccess } from '@/lib/core/tenantSecurity';
import { assertModuleEnabled } from '@/lib/core/kernel/moduleRegistry';
import { getMembershipsAction } from './memberships';

export interface AttendanceInput {
  entity_id: string;
  entity_type: 'employee' | 'customer';
  log_type: 'check_in' | 'check_out' | 'class_attendance';
  status?: 'present' | 'absent' | 'excused' | 'no_show';
  reference_id?: string | null;
  metadata?: unknown;
}

function isMissingTableError(error: any): boolean {
  if (!error) return false;
  const code = error.code || '';
  const msg = (error.message || '').toLowerCase();
  return (
    code === 'PGRST204' ||
    code === 'PGRST205' ||
    code === '42P01' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('schema cache')
  );
}

/**
 * Trae los registros de asistencia con fallback JSONB automático.
 */
export async function getAttendanceLogsAction(tenantId: string, actor?: ActionActor) {
  try {
    if (!actor?.email) {
      return { success: false, error: 'Se requiere actor autenticado.', logs: [] };
    }
    const securityCheck = await validateUserTenantAccess(actor, tenantId);
    if (!securityCheck.authorized) {
      return { success: false, error: securityCheck.error || 'Acceso denegado.', logs: [] };
    }

    const moduleCheck = await assertModuleEnabled(tenantId, 'equipo');
    if (!moduleCheck.authorized) {
      return { success: false, error: moduleCheck.error || 'El módulo de Personal está desactivado.', logs: [] };
    }

    const db = supabaseAdmin;

    // 1. Intentar leer de la tabla física 'attendance_logs'
    const { data, error } = await db
      .from('attendance_logs')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('timestamp', { ascending: false });

    if (!error && data) {
      return { success: true, logs: data };
    }

    // 2. Fallback: Emulación JSONB en metadata de tenants
    if (error && isMissingTableError(error)) {
      const { data: tenant } = await db
        .from('tenants')
        .select('metadata')
        .eq('id', tenantId)
        .maybeSingle();

      const emulated = tenant?.metadata?.attendance_logs || [];
      return { success: true, logs: emulated };
    }

    throw new Error(error?.message || 'Error al consultar asistencia.');
  } catch (error: any) {
    console.error('[getAttendanceLogsAction Error]:', error.message);
    return { success: false, error: error.message, logs: [] };
  }
}

/**
 * Registra un marcaje de asistencia de empleado o cliente, validando límites y descontando cupos.
 */
export async function registerAttendanceAction(
  payload: AttendanceInput,
  tenantId: string,
  actor: ActionActor
) {
  try {
    const db = supabaseAdmin;
    const securityCheck = await validateUserTenantAccess(actor, tenantId);
    if (!securityCheck.authorized) {
      return { success: false, error: securityCheck.error || 'Acceso denegado.' };
    }

    const moduleCheck = await assertModuleEnabled(tenantId, 'equipo');
    if (!moduleCheck.authorized) {
      return { success: false, error: moduleCheck.error || 'El módulo de Personal está desactivado.' };
    }

    // Validación de estado previo para evitar doble check-in continuo sin salida (Soporte Dual: Tabla + Fallback JSONB)
    if (payload.log_type === 'check_in' || payload.log_type === 'check_out') {
      let lastLogType: string | null = null;
      try {
        const { data: lastLog, error } = await db
          .from('attendance_logs')
          .select('log_type')
          .eq('tenant_id', tenantId)
          .eq('entity_id', payload.entity_id)
          .order('timestamp', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (!error && lastLog) {
          lastLogType = lastLog.log_type;
        } else if (error && isMissingTableError(error)) {
          const { data: tenant } = await db
            .from('tenants')
            .select('metadata')
            .eq('id', tenantId)
            .single();
          const list = (tenant?.metadata?.attendance_logs || []) as any[];
          const entityLogs = list.filter((l: any) => l.entity_id === payload.entity_id);
          if (entityLogs.length > 0) {
            lastLogType = entityLogs[0].log_type;
          }
        }
      } catch {
        try {
          const { data: tenant } = await db
            .from('tenants')
            .select('metadata')
            .eq('id', tenantId)
            .single();
          const list = (tenant?.metadata?.attendance_logs || []) as any[];
          const entityLogs = list.filter((l: any) => l.entity_id === payload.entity_id);
          if (entityLogs.length > 0) {
            lastLogType = entityLogs[0].log_type;
          }
        } catch {
          // Si falla lectura, permitir continuar
        }
      }

      if (lastLogType && lastLogType === payload.log_type) {
        return { 
          success: false, 
          error: payload.log_type === 'check_in' 
            ? 'El colaborador ya tiene un ingreso (check-in) activo registrado.' 
            : 'El colaborador ya registró su salida previamente.' 
        };
      }
    }

    // Validación de límites si es check-in de clase de un alumno
    if (payload.entity_type === 'customer' && payload.log_type === 'class_attendance') {
      const { memberships } = await getMembershipsAction(tenantId);
      const activeMship = (memberships || []).find(
        (m: any) => m.client_id === payload.entity_id && m.status === 'active'
      );

      if (activeMship) {
        const limit = activeMship.max_sessions_per_cycle;
        const used = activeMship.sessions_used_current_cycle || 0;

        if (limit !== null && limit !== undefined && used >= limit) {
          return {
            success: false,
            error: `El alumno ha alcanzado el límite máximo de clases permitidas en su mensualidad (${used}/${limit}).`,
            limitExceeded: true,
          };
        }

        // Incrementar el uso de la mensualidad si todo está bien
        activeMship.sessions_used_current_cycle = used + 1;
        
        // Guardamos el incremento de la mensualidad
        const isTableError = await updateMembershipCount(activeMship, tenantId);
        if (!isTableError.success) throw new Error(isTableError.error);
      }
    }

    const newLog = {
      id: `att-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(-4)}`,
      tenant_id: tenantId,
      entity_id: payload.entity_id,
      entity_type: payload.entity_type,
      log_type: payload.log_type,
      timestamp: new Date().toISOString(),
      status: payload.status || 'present',
      reference_id: payload.reference_id || null,
      metadata: payload.metadata || null,
    };

    // 1. Intentar insertar en tabla física 'attendance_logs'
    const { data, error } = await db
      .from('attendance_logs')
      .insert([newLog])
      .select()
      .single();

    if (!error && data) {
      safeRevalidate('/equipo');
      safeRevalidate('/calendario');
      return { success: true, log: data };
    }

    // 2. Fallback: Si la tabla no existe físicamente, guardar en la metadata de tenants
    if (error && isMissingTableError(error)) {
      const { data: tenant } = await db
        .from('tenants')
        .select('metadata')
        .eq('id', tenantId)
        .single();

      const currentMetadata = tenant?.metadata || {};
      const currentList = currentMetadata.attendance_logs || [];
      const updatedList = [newLog, ...currentList].slice(0, 500);

      const { error: updateError } = await db
        .from('tenants')
        .update({
          metadata: {
            ...currentMetadata,
            attendance_logs: updatedList,
          },
        })
        .eq('id', tenantId);

      if (updateError) throw new Error(updateError.message);

      safeRevalidate('/equipo');
      safeRevalidate('/calendario');
      return { success: true, log: newLog };
    }

    throw new Error(error?.message || 'Error al guardar registro de asistencia.');
  } catch (error: any) {
    console.error('[registerAttendanceAction Error]:', error.message);
    return { success: false, error: error.message };
  }
}

/**
 * Helper interno para guardar el incremento del uso de la membresía.
 */
async function updateMembershipCount(mship: any, tenantId: string) {
  try {
    const db = supabaseAdmin;
    const { error } = await db
      .from('memberships')
      .update({ sessions_used_current_cycle: mship.sessions_used_current_cycle })
      .eq('id', mship.id);

    if (!error) return { success: true };

    if (error && isMissingTableError(error)) {
      const { data: tenant } = await db
        .from('tenants')
        .select('metadata')
        .eq('id', tenantId)
        .single();

      const currentMetadata = tenant?.metadata || {};
      const list = currentMetadata.memberships || [];
      const updated = list.map((m: any) => (m.id === mship.id ? mship : m));

      const { error: updateError } = await db
        .from('tenants')
        .update({
          metadata: {
            ...currentMetadata,
            memberships: updated,
          },
        })
        .eq('id', tenantId);

      if (updateError) throw new Error(updateError.message);
      return { success: true };
    }

    throw new Error(error.message);
  } catch (err: any) {
    return { success: false, error: (err as Error).message };
  }
}
