/**
 * Rendo Strict Multi-Tenant Security Guard
 *
 * Verifies on the server that an authenticated actor belongs to the
 * requested tenant_id in PostgreSQL before any database mutation or read.
 * Enforces Zero-Trust JWT/Cookie verification on all HTTP requests.
 */

import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { UserRole } from '@/lib/rbac';
import { writeAuditLog } from '@/lib/core/auditLogger';
import { resolveAuthenticatedUser } from '@/lib/core/authResolver';

export interface SecurityActor {
  email: string;
  role: UserRole;
  token?: string;
}

export { SUPERADMIN_EMAILS, isSuperAdminEmail } from './superadminWhitelist';
import { isSuperAdminEmail } from './superadminWhitelist';

export function isSuperAdminAuthUser(
  user?: { email?: string | null; app_metadata?: any; user_metadata?: any } | null
): boolean {
  if (!user || !user.email) return false;
  if (isSuperAdminEmail(user.email)) return true;

  // Solo app_metadata (firmado por servidor/admin); nunca confiar en user_metadata editable por cliente
  const role = user.app_metadata?.role;
  const isSuper = role === 'superadmin' || user.app_metadata?.is_superadmin === true;
  if (isSuper) {
    const email = user.email.toLowerCase();
    if (email.endsWith('@rendo.app') || email.endsWith('@rendo.com') || email.endsWith('@saascore.com')) {
      return true;
    }
  }
  return false;
}

export async function validateUserTenantAccess(
  actor: SecurityActor,
  tenantId: string
): Promise<{ authorized: boolean; error?: string; effectiveRole?: UserRole }> {
  try {
    if (!actor?.email || !tenantId) {
      return { authorized: false, error: 'Credenciales o ID de empresa inválidos.' };
    }

    const cleanEmail = actor.email.trim().toLowerCase();
    let effectiveRole: UserRole = actor.role || 'staff';

    // 1. Verificación criptográfica Zero-Trust (actor.token / Bearer / cookies SSR)
    const { user, tokenVerified, inHttpContext } = await resolveAuthenticatedUser(actor.token);

    if (inHttpContext && (!tokenVerified || !user)) {
      return {
        authorized: false,
        error: 'Sesión no autenticada o expirada. Inicia sesión nuevamente.',
      };
    }

    // 2. Si hay usuario verificado, bloquear spoofing de identidad y evaluar superadmin real
    if (user) {
      if (user.email && user.email.toLowerCase() !== cleanEmail) {
        console.error(
          `[ALERTA CRÍTICA DE SPOOFING]: El usuario autenticado ${user.email} intentó operar como ${cleanEmail}`
        );
        return { authorized: false, error: 'Falsificación de identidad detectada (Spoofing).' };
      }

      if (isSuperAdminAuthUser(user)) {
        try {
          await writeAuditLog({
            tenant_id: tenantId,
            actor_email: user.email || cleanEmail,
            actor_role: 'superadmin',
            action: 'impersonation.access_granted',
            target_type: 'tenant',
            target_id: tenantId,
            metadata: {
              reason: 'Soporte técnico de Superadmin verificado por JWT',
              impersonated_tenant_id: tenantId,
              impersonated_at: new Date().toISOString(),
            },
          });
        } catch (auditErr) {
          console.warn('[validateUserTenantAccess] Advertencia al registrar auditoría de impersonación:', auditErr);
        }
        return { authorized: true, effectiveRole: 'owner' };
      }
    } else if (!inHttpContext && !process.env.VERCEL) {
      // Solo CLI/test runner local fuera de HTTP (ej. preflight_canary_audit)
      if (isSuperAdminEmail(cleanEmail)) {
        return { authorized: true, effectiveRole: 'owner' };
      }
    }

    // 3. Validación estricta en base de datos: verificar pertenencia en user_tenants
    const { data: memberData, error: memberError } = await supabaseAdmin
      .from('user_tenants')
      .select('role')
      .eq('tenant_id', tenantId)
      .ilike('user_email', cleanEmail)
      .limit(1);

    if (!memberError && memberData && memberData.length > 0) {
      effectiveRole = memberData[0].role as UserRole;
      return { authorized: true, effectiveRole };
    }

    if (user?.id) {
      const { data: utData, error: utError } = await supabaseAdmin
        .from('user_tenants')
        .select('role')
        .eq('tenant_id', tenantId)
        .eq('user_id', user.id)
        .limit(1);

      if (!utError && utData && utData.length > 0) {
        effectiveRole = utData[0].role as UserRole;
        return { authorized: true, effectiveRole };
      }
    }

    // 4. Fallback si el tenant registra al usuario como owner en metadata
    const { data: tenantCheck } = await supabaseAdmin
      .from('tenants')
      .select('id, metadata')
      .eq('id', tenantId)
      .limit(1)
      .maybeSingle();

    if (tenantCheck) {
      const ownerEmail =
        (tenantCheck.metadata as any)?.owner_email || (tenantCheck.metadata as any)?.email;
      if (ownerEmail && ownerEmail.toLowerCase() === cleanEmail) {
        return { authorized: true, effectiveRole: 'owner' };
      }
    }

    return { authorized: false, error: 'No tienes acceso a esta empresa o tu sesión ha expirado.' };
  } catch (err: unknown) {
    console.error('[TenantSecurity Exception]:', err);
    return { authorized: false, error: 'Error de verificación de permisos multi-tenant.' };
  }
}
