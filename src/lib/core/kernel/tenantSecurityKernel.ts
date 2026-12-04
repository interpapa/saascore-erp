/**
 * Rendo Kernel - Security & Multi-Tenant Guard
 *
 * Capa inmutable del núcleo para validación Zero-Trust de acceso multi-tenant y RBAC.
 */

import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { checkPermission, PERMISSION_ALIASES, UserRole } from '@/lib/rbac';
import { writeAuditLog } from '@/lib/core/auditLogger';
import { assertModuleEnabled, ModuleId } from '@/lib/core/kernel/moduleRegistry';
import { isSuperAdminAuthUser, isSuperAdminEmail } from '@/lib/core/tenantSecurity';
import { resolveAuthenticatedUser } from '@/lib/core/authResolver';

export interface KernelActor {
  email: string;
  role: UserRole;
  token?: string;
}

const MODULE_IDS_OPTIONAL = new Set<string>([
  'contabilidad',
  'compras',
  'caja',
  'calendario',
  'equipo',
  'whatsapp',
  'kanban',
  'catalogo',
  'clientes',
  'estadisticas',
  'franquicias',
  'integraciones',
  'inventario',
  'odontologia',
  'barberia',
  'grooming',
  'produccion',
  'suscripciones',
]);

export async function validateKernelAccess(
  actor: KernelActor,
  tenantId: string,
  requiredPermission?: string
): Promise<{ authorized: boolean; error?: string }> {
  try {
    if (!actor?.email || !tenantId) {
      return { authorized: false, error: 'Credenciales o empresa no especificadas.' };
    }

    const cleanEmail = actor.email.trim().toLowerCase();

    // 1. Verificación criptográfica Zero-Trust (actor.token / Bearer / cookies SSR)
    const { user, tokenVerified, inHttpContext } = await resolveAuthenticatedUser(actor.token);

    if (inHttpContext && (!tokenVerified || !user)) {
      return { authorized: false, error: 'Sesión inválida o expirada. Inicia sesión nuevamente.' };
    }

    if (user && user.email?.toLowerCase() !== cleanEmail) {
      return { authorized: false, error: 'El token no corresponde al actor declarado.' };
    }

    // 2. Superadmin verificado criptográficamente (Modo Soporte en /admin sin estar en user_tenants)
    const isVerifiedSuperAdmin =
      (user && isSuperAdminAuthUser(user)) ||
      (!inHttpContext && !process.env.VERCEL && isSuperAdminEmail(cleanEmail));

    let effectiveRole: UserRole = actor.role;

    if (isVerifiedSuperAdmin) {
      effectiveRole = 'owner';
    } else {
      // 3. Verificar pertenencia real al tenant en user_tenants
      const { data, error } = await supabaseAdmin
        .from('user_tenants')
        .select('role')
        .eq('tenant_id', tenantId)
        .ilike('user_email', cleanEmail)
        .limit(1);

      const isLinked = !error && data && data.length > 0;
      if (!isLinked) {
        return { authorized: false, error: 'No tienes acceso a esta empresa.' };
      }

      effectiveRole = data[0].role as UserRole;
      (actor as any).role = effectiveRole;
    }

    const normalizedPermission = requiredPermission
      ? PERMISSION_ALIASES[requiredPermission] || requiredPermission
      : undefined;

    if (normalizedPermission && !checkPermission(effectiveRole, normalizedPermission)) {
      await writeAuditLog({
        tenant_id: tenantId,
        actor_email: cleanEmail,
        actor_role: effectiveRole,
        action: 'permission.denied',
        target_type: 'kernel',
        metadata: { requiredPermission },
      });
      return { authorized: false, error: `Permiso insuficiente (${requiredPermission}).` };
    }

    // 4. Validación Backend de Módulo Activo
    if (requiredPermission && MODULE_IDS_OPTIONAL.has(requiredPermission)) {
      const moduleCheck = await assertModuleEnabled(tenantId, requiredPermission as ModuleId);
      if (!moduleCheck.authorized) {
        return { authorized: false, error: moduleCheck.error };
      }
    }

    return { authorized: true };
  } catch (err: unknown) {
    console.error('[TenantSecurityKernel Exception]:', err);
    return { authorized: false, error: 'Error en la verificación de seguridad del Kernel.' };
  }
}
