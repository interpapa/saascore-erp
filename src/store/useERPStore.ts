import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { UserRole } from '@/lib/rbac';
import { isSuperAdminEmail } from '@/lib/core/superadminWhitelist';

export interface Tenant {
  id: string;
  name: string;
  slug?: string;
  blocked: boolean;
  active_modules?: string[];
  metadata?: Record<string, any>;
}

export interface SessionData {
  userEmail: string;
  role: UserRole;
  tenantId: string;
  token?: string;
  expiresAt?: number;
  allowed_modules?: string[];
  operational_permissions?: string[];
}

export function isSessionExpired(session: SessionData | null): boolean {
  if (!session) return true;
  if (!session.expiresAt) return false;
  return Date.now() > session.expiresAt;
}

interface ERPState {
  session: SessionData | null;
  currentTenant: Tenant | null;
  hasHydrated: boolean;
  impersonatedTenant: Tenant | null;
  originalTenant: Tenant | null;

  setSession: (session: SessionData | null) => void;
  setCurrentTenant: (tenant: Tenant | null) => void;
  setHasHydrated: (state: boolean) => void;
  impersonateTenant: (tenant: Tenant) => void;
  stopImpersonation: () => void;
}

export const useERPStore = create<ERPState>()(
  persist(
    (set) => ({
      session: null,
      currentTenant: null,
      hasHydrated: false,
      impersonatedTenant: null,
      originalTenant: null,

      setSession: (session) => set({ session }),
      setCurrentTenant: (tenant) => set({ currentTenant: tenant }),
      setHasHydrated: (hasHydrated) => set({ hasHydrated }),

      impersonateTenant: (tenant: Tenant) =>
        set((state) => ({
          originalTenant:
            state.originalTenant ||
            (state.currentTenant && state.currentTenant.id !== 'global-admin'
              ? state.currentTenant
              : null),
          impersonatedTenant: tenant,
          currentTenant: tenant,
          session: state.session ? { ...state.session, tenantId: tenant.id } : null,
        })),

      stopImpersonation: () =>
        set((state) => {
          const restored = state.originalTenant;
          return {
            currentTenant: restored || null,
            session: state.session
              ? {
                  ...state.session,
                  tenantId: restored?.id || (null as any),
                }
              : null,
            impersonatedTenant: null,
            originalTenant: null,
          };
        }),
    }),
    {
      name: 'Rendo-erp-storage',
      // Aislamiento por pestaña (sessionStorage): evita que pestañas distintas o Modo Soporte se pisen entre sí.
      // La sesión autenticada persistente entre pestañas proviene de las cookies SSR de Supabase Auth.
      storage: createJSONStorage(() => {
        if (typeof window !== 'undefined' && window.sessionStorage) {
          try {
            // Limpiar almacenamiento compartido legado en localStorage si quedó de versiones anteriores
            if (window.localStorage?.getItem('Rendo-erp-storage')) {
              window.localStorage.removeItem('Rendo-erp-storage');
            }
          } catch {
            // ignore
          }
          return window.sessionStorage;
        }
        return {
          getItem: () => null,
          setItem: () => {},
          removeItem: () => {},
        };
      }),
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
        if (state?.session && isSessionExpired(state.session)) {
          state.setSession(null);
        }
        if (state) {
          const cleanEmail = state.session?.userEmail?.trim().toLowerCase();
          const isSuper = isSuperAdminEmail(cleanEmail);
          if (!isSuper) {
            if (
              state.session &&
              (state.session.role === 'superadmin' || state.session.role === 'admin')
            ) {
              state.setSession({ ...state.session, role: 'owner' });
            }
            if (state.impersonatedTenant) {
              state.stopImpersonation();
            }
          }
        }
      },
    }
  )
);
