'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useERPStore, Tenant } from '@/store/useERPStore';
import { isSuperAdminEmail } from '@/lib/core/tenantSecurity';
import { getMyOwnTenantsAction, getUserTenant } from '@/app/actions/tenant';
import { Building2, ChevronDown, Check, LogOut, Sparkles, RefreshCw } from 'lucide-react';
import { useActionActor } from '@/hooks/useActionActor';
import { UserRole } from '@/lib/rbac';

interface TenantSwitcherProps {
  variant?: 'header' | 'inline' | 'compact';
  className?: string;
}

export function TenantSwitcher({ variant = 'header', className = '' }: TenantSwitcherProps) {
  const session = useERPStore((s) => s.session);
  const currentTenant = useERPStore((s) => s.currentTenant);
  const impersonatedTenant = useERPStore((s) => s.impersonatedTenant);
  const stopImpersonation = useERPStore((s) => s.stopImpersonation);
  const setCurrentTenant = useERPStore((s) => s.setCurrentTenant);
  const setSession = useERPStore((s) => s.setSession);
  const actor = useActionActor();

  const [isOpen, setIsOpen] = useState(false);
  const [tenants, setTenants] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const isSuper = session?.role === 'superadmin' && isSuperAdminEmail(session?.userEmail);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Cargar EXCLUSIVAMENTE las empresas propias del usuario (nunca mezclar clientes en el menú principal ERP;
  // la gestión de clientes externos se hace únicamente desde /admin mediante Modo Soporte).
  useEffect(() => {
    let isMounted = true;

    async function loadOwnTenants() {
      if (!session?.userEmail) return;
      setIsLoading(true);
      try {
        const res = await getMyOwnTenantsAction(
          actor || {
            email: session.userEmail,
            role: session.role,
            token: session.token,
          }
        );
        if (res.success && Array.isArray(res.tenants) && isMounted) {
          setTenants(res.tenants);
        }
      } catch (err) {
        console.warn('[TenantSwitcher] Error cargando empresas propias:', err);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }

    loadOwnTenants();
    return () => {
      isMounted = false;
    };
  }, [session?.userEmail, session?.role, session?.token, actor]);

  // Si solo tiene 1 empresa propia y NO está en Modo Soporte, mostrar solo identificador limpio (sin desplegable de clientes)
  if (!impersonatedTenant && tenants.length <= 1) {
    if (variant === 'inline' && currentTenant?.name) {
      return (
        <div
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-border ${className}`}
        >
          <Building2 size={13} className="text-primary" />
          <span className="truncate max-w-[150px]">{currentTenant.name}</span>
        </div>
      );
    }
    return null;
  }

  const handleSelectOwnTenant = (tenant: any) => {
    const formattedTenant: Tenant = {
      id: tenant.id,
      name: tenant.name,
      blocked: tenant.status === 'suspended',
      active_modules: tenant.active_modules || (tenant.metadata as any)?.active_modules,
      metadata: tenant.metadata,
    };

    stopImpersonation();
    setCurrentTenant(formattedTenant);

    if (session) {
      const nextRole: UserRole = isSuper
        ? 'superadmin'
        : tenant.membership_role === 'superadmin'
          ? 'owner'
          : ((tenant.membership_role as UserRole) || session.role);

      setSession({
        ...session,
        tenantId: tenant.id,
        role: nextRole,
      });
    }

    setIsOpen(false);
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  const handleResetToOwn = async () => {
    stopImpersonation();
    setIsOpen(false);
    if (session?.userEmail) {
      try {
        const res = await getUserTenant(session.userEmail);
        if (res.success && res.tenant) {
          setCurrentTenant({
            id: res.tenant.id,
            name: res.tenant.name,
            blocked: !res.tenant.is_active,
            active_modules: res.tenant.active_modules || (res.tenant.metadata as any)?.active_modules,
            metadata: res.tenant.metadata,
          });
          setSession({
            ...session,
            tenantId: res.tenant.id,
            role: isSuper ? 'superadmin' : (res.role || 'owner'),
          });
        }
      } catch {
        // Reload fallback resolves own base tenant cleanly
      }
    }
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  const displayName = currentTenant?.name || 'Rendo';
  const isInline = variant === 'inline';

  return (
    <div className={`relative inline-block ${className}`} ref={dropdownRef}>
      <button
        type="button"
        data-testid="tenant-switcher-trigger"
        onClick={() => setIsOpen(!isOpen)}
        className={`flex items-center gap-2 rounded-full text-xs font-bold transition-all border shadow-xs btn-haptic ${
          isInline
            ? 'px-3 py-1.5 bg-card hover:bg-accent text-foreground border-border/80 hover:border-primary/50'
            : impersonatedTenant
              ? 'px-3 py-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/30'
              : 'px-3 py-1.5 bg-card hover:bg-accent text-foreground border-border'
        }`}
        title={impersonatedTenant ? 'En Modo Soporte — Cambiar o salir a empresa propia' : 'Mis Empresas'}
      >
        <Building2
          size={14}
          className={impersonatedTenant ? 'text-amber-500 animate-pulse' : 'text-primary'}
        />
        <span className="max-w-[140px] truncate">{displayName}</span>
        {impersonatedTenant && (
          <span
            data-testid="tenant-switcher-support-badge"
            className="text-[9px] bg-amber-500/20 text-amber-800 dark:text-amber-200 px-1.5 py-0.2 rounded-full font-black uppercase tracking-wider"
          >
            Soporte
          </span>
        )}
        <ChevronDown
          size={13}
          className={`transition-transform duration-200 text-muted-foreground ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>

      {isOpen && (
        <div
          data-testid="tenant-switcher-menu"
          className="absolute left-0 sm:left-auto sm:right-0 mt-2 w-72 bg-card border border-border rounded-2xl shadow-2xl p-2 z-50 animate-in zoom-in-95 duration-150"
        >
          <div className="px-3 py-2 border-b border-border mb-1.5 flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Sparkles size={12} className="text-primary" />
              Mis Empresas
            </span>
            <span className="text-[10px] bg-primary/10 text-primary font-bold px-2 py-0.5 rounded-full">
              {tenants.length} {tenants.length === 1 ? 'propia' : 'propias'}
            </span>
          </div>

          <div className="max-h-64 overflow-y-auto space-y-1">
            {isLoading ? (
              <div className="py-6 text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
                <RefreshCw size={14} className="animate-spin text-primary" />
                Cargando empresas...
              </div>
            ) : tenants.length === 0 ? (
              <div className="py-6 text-center text-xs text-muted-foreground">
                Sin empresas propias vinculadas
              </div>
            ) : (
              tenants.map((t) => {
                const isSelected = currentTenant?.id === t.id && !impersonatedTenant;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => handleSelectOwnTenant(t)}
                    className={`w-full text-left px-3 py-2 rounded-xl text-xs font-medium transition-all flex items-center justify-between group ${
                      isSelected
                        ? 'bg-primary text-primary-foreground font-bold shadow-xs'
                        : 'text-foreground hover:bg-muted'
                    }`}
                  >
                    <div className="truncate flex-1 pr-2">
                      <p className="truncate font-semibold">{t.name}</p>
                    </div>
                    {isSelected && <Check size={14} className="shrink-0" />}
                  </button>
                );
              })
            )}
          </div>

          {impersonatedTenant && (
            <div className="mt-2 pt-2 border-t border-border">
              <button
                type="button"
                data-testid="tenant-switcher-exit-support"
                onClick={handleResetToOwn}
                className="w-full text-left px-3 py-2 rounded-xl text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors flex items-center gap-2"
              >
                <LogOut size={13} />
                Salir de Soporte (Volver a mi empresa)
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
