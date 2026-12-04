'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useERPStore } from '@/store/useERPStore';
import { useRouter, usePathname } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { getUserTenant } from '@/app/actions/tenant';
import { isSuperAdminEmail } from '@/lib/core/tenantSecurity';
import { DEFAULT_ENABLED_MODULES } from '@/lib/core/kernel/moduleRegistry';

interface AuthContextType {
  isLoading: boolean;
  signOut: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const PUBLIC_ROUTES = ['/login', '/reservar-demo', '/reservas', '/c'];

const isPublicRoute = (path: string) => {
  if (PUBLIC_ROUTES.includes(path)) return true;
  if (path.startsWith('/reservas/')) return true;
  if (path.startsWith('/c/')) return true;
  return false;
};

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { session, setSession, setCurrentTenant, hasHydrated } = useERPStore();
  const [isLoading, setIsLoading] = useState(!session);
  const router = useRouter();
  const pathname = usePathname();

  const handleSessionSync = useCallback(
    async (
      user: { email?: string; id?: string } | null | undefined,
      accessToken?: string
    ) => {
      if (!user || !user.email) return;

      const cleanEmail = user.email.trim().toLowerCase();
      const isSuper = isSuperAdminEmail(cleanEmail);
      const storeState = useERPStore.getState();

      // Si había sesión en memoria de OTRO usuario, limpiar contexto residual inmediatamente
      if (
        storeState.session?.userEmail &&
        storeState.session.userEmail.toLowerCase() !== cleanEmail
      ) {
        storeState.stopImpersonation();
        setCurrentTenant(null);
      }

      // Si un usuario no-superadmin tenía impersonación residual, purgarla
      if (!isSuper && useERPStore.getState().impersonatedTenant) {
        useERPStore.getState().stopImpersonation();
      }

      // Modo Soporte activo en ESTA pestaña (sessionStorage): preservarlo intacto
      const activeImpersonation = useERPStore.getState().impersonatedTenant;
      if (isSuper && activeImpersonation?.id) {
        setCurrentTenant({
          ...activeImpersonation,
          active_modules:
            activeImpersonation.active_modules ||
            (activeImpersonation.metadata as any)?.active_modules ||
            DEFAULT_ENABLED_MODULES,
        });
        setSession({
          userEmail: cleanEmail,
          role: 'superadmin',
          tenantId: activeImpersonation.id,
          token: accessToken,
          allowed_modules: undefined,
          operational_permissions: undefined,
        });
        return;
      }

      try {
        let result: any = null;
        try {
          const currentId = useERPStore.getState().currentTenant?.id;
          const preferredTenantId =
            currentId && currentId !== 'global-admin' ? currentId : undefined;
          result = await getUserTenant(cleanEmail, user.id, preferredTenantId);
        } catch (saErr) {
          console.warn(
            '[AuthProvider] Server Action getUserTenant falló, evaluando fallback:',
            saErr
          );
        }

        if (!result?.success || !result?.tenant) {
          try {
            const { data: utRows, error: utErr } = await supabase
              .from('user_tenants')
              .select('tenant_id, role')
              .ilike('user_email', cleanEmail)
              .limit(1);

            if (!utErr && utRows && utRows.length > 0) {
              const { data: tRow, error: tErr } = await supabase
                .from('tenants')
                .select('*')
                .eq('id', utRows[0].tenant_id)
                .maybeSingle();

              if (!tErr && tRow) {
                result = {
                  success: true,
                  tenant: tRow,
                  role: utRows[0].role || 'owner',
                };
              }
            }
          } catch (clientErr) {
            console.warn('[AuthProvider] Error en fallback de cliente Supabase:', clientErr);
          }
        }

        if (result?.success && result.tenant) {
          setCurrentTenant({
            id: result.tenant.id,
            name: result.tenant.name,
            blocked: !result.tenant.is_active,
            active_modules:
              result.tenant.active_modules ||
              (result.tenant.metadata as any)?.active_modules ||
              DEFAULT_ENABLED_MODULES,
            metadata: result.tenant.metadata,
          });
          setSession({
            userEmail: cleanEmail,
            role: isSuper
              ? 'superadmin'
              : result.role === 'superadmin'
                ? 'owner'
                : (result.role as any) || 'owner',
            tenantId: result.tenant.id,
            token: accessToken,
            allowed_modules: result.allowedModules || undefined,
            operational_permissions: result.operationalPermissions || undefined,
          });
          return;
        }

        // Error transitorio de red: mantener sesión local con el token renovado
        if (!result?.success) {
          const existingTenant = useERPStore.getState().currentTenant;
          const existingSession = useERPStore.getState().session;
          if (existingTenant?.id && existingSession?.userEmail === cleanEmail) {
            if (accessToken && existingSession.token !== accessToken) {
              setSession({ ...existingSession, token: accessToken });
            }
            return;
          }
        }

        // Superadmin sin empresa vinculada -> consola global
        if (isSuper) {
          setSession({
            userEmail: cleanEmail,
            role: 'superadmin',
            tenantId: 'global-admin',
            token: accessToken,
          });
          setCurrentTenant({
            id: 'global-admin',
            name: 'Superadmin Console',
            blocked: false,
            active_modules: ['admin', 'config', 'estadisticas'],
          });
          return;
        }

        // Confirmado: usuario autenticado sin empresa asignada
        setCurrentTenant(null);
        setSession({
          userEmail: cleanEmail,
          role: 'owner',
          tenantId: null as any,
          token: accessToken,
        });
      } catch (err) {
        console.error('[AuthProvider] Error sincronizando sesión:', err);
      }
    },
    [setCurrentTenant, setSession]
  );

  useEffect(() => {
    let mounted = true;

    async function getInitialSession() {
      try {
        const {
          data: { session: supabaseSession },
        } = await supabase.auth.getSession();

        if (supabaseSession) {
          await handleSessionSync(supabaseSession.user, supabaseSession.access_token);
        } else {
          let isNetworkFailure = false;
          try {
            const { data: refreshData, error: refreshErr } =
              await supabase.auth.refreshSession();
            if (refreshData?.session) {
              await handleSessionSync(
                refreshData.session.user,
                refreshData.session.access_token
              );
              return;
            }
            if (
              refreshErr &&
              /fetch|network|timeout/i.test(refreshErr.message || '')
            ) {
              isNetworkFailure = true;
            }
          } catch (rErr: any) {
            console.warn('[AuthProvider] Error refrescando sesión:', rErr);
            if (/fetch|network|timeout/i.test(rErr?.message || '')) {
              isNetworkFailure = true;
            }
          }

          if (!isNetworkFailure || !useERPStore.getState().session?.userEmail) {
            useERPStore.getState().stopImpersonation();
            setSession(null);
            setCurrentTenant(null);
          }
        }
      } catch (err) {
        console.error('Error getting session:', err);
      } finally {
        if (mounted) setIsLoading(false);
      }
    }

    getInitialSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, supabaseSession) => {
      if (event === 'SIGNED_OUT') {
        useERPStore.getState().stopImpersonation();
        setSession(null);
        setCurrentTenant(null);
        router.push('/login');
      } else if (
        (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') &&
        supabaseSession
      ) {
        const currentSession = useERPStore.getState().session;
        const eventEmail = supabaseSession.user?.email?.trim().toLowerCase();
        if (
          currentSession &&
          eventEmail &&
          currentSession.userEmail?.toLowerCase() === eventEmail
        ) {
          setSession({
            ...currentSession,
            token: supabaseSession.access_token,
          });
        } else {
          await handleSessionSync(supabaseSession.user, supabaseSession.access_token);
        }
      } else if (supabaseSession) {
        await handleSessionSync(supabaseSession.user, supabaseSession.access_token);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [handleSessionSync, router, setCurrentTenant, setSession]);

  useEffect(() => {
    if (isLoading || !hasHydrated) return;

    const isPublic = isPublicRoute(pathname);

    if (!session && !isPublic) {
      router.push('/login');
    } else if (session && pathname === '/login') {
      if (session.tenantId && session.tenantId !== 'global-admin') {
        router.replace('/dashboard');
      } else if (session.role === 'superadmin' && isSuperAdminEmail(session?.userEmail)) {
        router.replace('/admin');
      } else {
        router.replace('/onboarding');
      }
    } else if (
      session &&
      session.tenantId &&
      session.tenantId !== 'global-admin' &&
      pathname === '/onboarding'
    ) {
      router.push('/dashboard');
    } else if (
      session &&
      session.role === 'superadmin' &&
      isSuperAdminEmail(session?.userEmail) &&
      (!session.tenantId || session.tenantId === 'global-admin') &&
      pathname === '/onboarding'
    ) {
      router.push('/admin');
    } else if (
      session &&
      (!session.tenantId || session.tenantId === 'global-admin') &&
      !(session.role === 'superadmin' && isSuperAdminEmail(session?.userEmail)) &&
      pathname !== '/onboarding' &&
      !pathname.startsWith('/admin') &&
      !isPublic
    ) {
      router.push('/onboarding');
    }
  }, [session, isLoading, hasHydrated, pathname, router]);

  const signOut = async () => {
    await supabase.auth.signOut();
    useERPStore.getState().stopImpersonation();
    setSession(null);
    setCurrentTenant(null);
    router.push('/login');
  };

  if (isLoading && !session) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 bg-primary rounded-xl flex items-center justify-center shadow-lg shadow-primary/20 animate-pulse">
            <div className="w-4 h-4 bg-white rounded-full animate-bounce" />
          </div>
          <p className="text-sm font-medium text-slate-500 animate-pulse">
            Iniciando sesión...
          </p>
        </div>
      </div>
    );
  }

  return (
    <AuthContext.Provider value={{ isLoading, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth debe usarse dentro de un AuthProvider');
  }
  return context;
};
