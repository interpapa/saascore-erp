'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Mail, Lock, ShieldCheck, CheckCircle2 } from 'lucide-react';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { supabase } from '@/lib/supabase';
import { getUserTenant } from '@/app/actions/tenant';
import { isSuperAdminEmail } from '@/lib/core/tenantSecurity';
import { DEFAULT_ENABLED_MODULES } from '@/lib/core/kernel/moduleRegistry';
import { useERPStore } from '@/store/useERPStore';

export default function LoginPage() {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const activeSession = useERPStore((s) => s.session);

  useEffect(() => {
    let isMounted = true;
    async function checkLiveSession() {
      try {
        const { data: { session: currentSupabaseSession } } = await supabase.auth.getSession();
        if (isMounted) {
          if (currentSupabaseSession?.user && activeSession?.userEmail && activeSession?.tenantId) {
            const destination = activeSession.tenantId !== 'global-admin' ? '/dashboard' : '/admin';
            router.replace(destination);
          } else if (!currentSupabaseSession?.user && activeSession) {
            // La sesión de Supabase no existe o expiró: purgar sesión zombie del store para permitir login limpio
            useERPStore.getState().setSession(null);
            useERPStore.getState().setCurrentTenant(null);
          }
        }
      } catch {
        // En caso de error, permanecer en login
      }
    }
    checkLiveSession();
    return () => { isMounted = false; };
  }, [activeSession, router]);

  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) {
      setCountdown(null);
      setError(null);
      return;
    }
    const timer = setTimeout(() => {
      setCountdown((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => clearTimeout(timer);
  }, [countdown]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);
    setStatusMessage(null);

    const cleanEmail = email.trim().toLowerCase();
    const rawPassword = password;
    const trimmedPassword = password.trim();

    if (!cleanEmail || !rawPassword) {
      setError('Por favor, ingresa tu correo y contraseña.');
      setIsLoading(false);
      return;
    }

    try {
      setStatusMessage('Verificando credenciales...');
      let { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password: rawPassword,
      });

      // Si falla y la contraseña tenía espacios adicionales al copiar/pegar, reintentar con trimmedPassword
      if (signInError && rawPassword !== trimmedPassword) {
        const retry = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password: trimmedPassword,
        });
        if (!retry.error) {
          signInData = retry.data;
          signInError = null;
        }
      }

      if (signInError) throw signInError;

      setStatusMessage('Acceso concedido. Entrando al sistema...');
      useERPStore.getState().stopImpersonation();

      const isSuper = isSuperAdminEmail(cleanEmail);

      let tenantId: string | null = null;
      let tenantName: string | null = null;
      let tenantModules = DEFAULT_ENABLED_MODULES;
      let tenantMetadata: any = {};
      let userRole: any = isSuper ? 'superadmin' : 'owner';

      let tenantFetchError: string | null = null;

      try {
        const result = await getUserTenant(cleanEmail, signInData.user?.id);
        if (result?.success && result.tenant) {
          tenantId = result.tenant.id;
          tenantName = result.tenant.name;
          tenantModules = result.tenant.active_modules || DEFAULT_ENABLED_MODULES;
          tenantMetadata = result.tenant.metadata || {};
          if (result.role) userRole = result.role;
        } else if (result && !result.success) {
          tenantFetchError = result.error || 'Error al conectar con la base de datos de tu empresa.';
        }
      } catch (tErr: any) {
        console.warn('[LoginPage] Error consultando empresa del usuario via Server Action:', tErr);
        tenantFetchError = (tErr as Error)?.message || 'Fallo de comunicación con el servidor al cargar la empresa.';
      }

      // Fallback de alta resiliencia: Si Server Action no resolvió tenant, consultar directamente vía cliente Supabase
      if (!tenantId) {
        try {
          const { data: utRows } = await supabase
            .from('user_tenants')
            .select('tenant_id, role')
            .ilike('user_email', cleanEmail)
            .limit(1);

          if (utRows && utRows.length > 0) {
            const clientTenantId = utRows[0].tenant_id;
            const clientRole = utRows[0].role;
            const { data: tRow } = await supabase
              .from('tenants')
              .select('*')
              .eq('id', clientTenantId)
              .maybeSingle();

            if (tRow) {
              tenantId = tRow.id;
              tenantName = tRow.name;
              tenantModules = tRow.active_modules || (tRow.metadata as any)?.active_modules || DEFAULT_ENABLED_MODULES;
              tenantMetadata = tRow.metadata || {};
              userRole = clientRole || 'owner';
              tenantFetchError = null; // Resuelto exitosamente por cliente!
            }
          }
        } catch (clientErr) {
          console.warn('[LoginPage] Error en fallback de cliente Supabase:', clientErr);
        }
      }

      // Si hubo un error técnico de conexión y no se resolvió la empresa, sanitizar mensaje amigable
      if (tenantFetchError && !tenantId) {
        const isServerComponentError = tenantFetchError.toLowerCase().includes('server components') || tenantFetchError.toLowerCase().includes('digest');
        const displayError = isServerComponentError
          ? 'Error de conexión temporal con el servicio de base de datos. Por favor reintenta en unos instantes.'
          : tenantFetchError;
        setError(displayError);
        setIsLoading(false);
        setStatusMessage(null);
        return;
      }

      if (tenantId && tenantName) {
        // Usuario con empresa existente vinculada -> Directo al panel principal (Dashboard)
        useERPStore.getState().setCurrentTenant({
          id: tenantId,
          name: tenantName,
          blocked: false,
          active_modules: tenantModules,
          metadata: tenantMetadata,
        });

        useERPStore.getState().setSession({
          userEmail: cleanEmail,
          role: isSuper ? 'superadmin' : (userRole === 'superadmin' ? 'owner' : userRole),
          tenantId: tenantId,
          token: signInData.session?.access_token,
        });

        router.replace('/dashboard');
        return;
      }

      if (isSuper) {
        // Superadmin global sin empresa vinculada -> Consola maestra
        useERPStore.getState().setSession({
          userEmail: cleanEmail,
          role: 'superadmin',
          tenantId: 'global-admin',
          token: signInData.session?.access_token,
        });
        useERPStore.getState().setCurrentTenant({
          id: 'global-admin',
          name: 'Superadmin Console',
          blocked: false,
          active_modules: ['admin', 'config', 'estadisticas'],
        });
        router.replace('/admin');
        return;
      }

      // Usuario nuevo sin empresa asociada -> Configurar su empresa (Onboarding)
      useERPStore.getState().setCurrentTenant(null);
      useERPStore.getState().setSession({
        userEmail: cleanEmail,
        role: 'owner',
        tenantId: null as any,
        token: signInData.session?.access_token,
      });

      router.replace('/onboarding');
      return;
    } catch (err: unknown) {
      setIsLoading(false);
      setStatusMessage(null);
      const rawMessage = (err as Error).message || 'Error en la autenticación';

      if (rawMessage.toLowerCase().includes('rate limit') || rawMessage.toLowerCase().includes('too many requests')) {
        const secondsMatch = rawMessage.match(/\d+/);
        const seconds = secondsMatch ? parseInt(secondsMatch[0], 10) : 30;
        setCountdown(seconds);
        setError(`Límite de intentos alcanzado. Espera ${seconds} segundos antes de reintentar.`);
        return;
      }

      if (rawMessage.includes('Invalid login credentials')) {
        setError('El correo o la contraseña no coinciden con los registrados en Supabase. Verifica que el correo esté dado de alta y la contraseña sea exacta.');
      } else if (rawMessage.toLowerCase().includes('email not confirmed')) {
        setError('Debes confirmar tu correo electrónico antes de ingresar. Revisa tu bandeja de entrada en Supabase.');
      } else {
        setError(rawMessage);
      }
    }
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4 selection:bg-primary/30">
      <div className="w-full max-w-[420px] bg-card rounded-[24px] shadow-2xl border border-border overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-500">
        
        {/* Cabecera del Formulario */}
        <div className="pt-10 px-8 pb-6 text-center">
          <div className="w-12 h-12 bg-primary rounded-xl mx-auto mb-6 flex items-center justify-center shadow-lg shadow-primary/20">
            <ShieldCheck className="text-primary-foreground w-6 h-6" />
          </div>
          <h1 className="text-2xl font-bold text-foreground tracking-tight mb-1">
            Iniciar Sesión
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 font-medium">
            Accede a tu cuenta de Rendo
          </p>
        </div>

        {/* Formulario */}
        <div className="px-8 pb-10">
          <form onSubmit={handleSubmit} noValidate className="space-y-5">
            {error && (
              <div className="bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/20 text-red-600 dark:text-red-400 text-sm p-3.5 rounded-xl font-medium leading-relaxed animate-in slide-in-from-top-2">
                {countdown !== null && countdown > 0
                  ? `Límite de intentos excedido. Espera ${countdown} segundos.`
                  : error}
              </div>
            )}

            {statusMessage && (
              <div className="bg-primary/10 border border-primary/20 text-primary text-sm p-3 rounded-xl font-medium flex items-center gap-2 animate-in fade-in">
                <CheckCircle2 size={16} className="animate-spin shrink-0" />
                {statusMessage}
              </div>
            )}

            <Input
              name="email"
              data-testid="login-email-input"
              type="text"
              inputMode="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              label="Correo Electrónico"
              placeholder="tu@negocio.com"
              icon={<Mail size={18} />}
              value={email}
              onChange={(e) => setEmail(e.target.value.replace(/\s+/g, '').toLowerCase())}
              required
              autoFocus
              disabled={isLoading || countdown !== null}
            />

            <Input
              name="password"
              data-testid="login-password-input"
              type="password"
              label="Contraseña"
              placeholder="••••••••"
              icon={<Lock size={18} />}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              disabled={isLoading || countdown !== null}
            />

            <Button
              type="submit"
              data-testid="login-submit-btn"
              className="w-full mt-2 font-bold py-2.5 rounded-xl shadow-md transition-all active:scale-[0.98]"
              size="lg"
              isLoading={isLoading}
              disabled={isLoading || countdown !== null}
            >
              Ingresar al Sistema
            </Button>
          </form>
        </div>

        {/* Footer Informativo */}
        <div className="py-4 bg-muted/40 border-t border-border/50 text-center text-xs text-muted-foreground flex flex-col gap-1.5 items-center">
          <span>Gestión de accesos centralizada vía Supabase</span>
          <button
            type="button"
            onClick={async () => {
              try {
                localStorage.clear();
                sessionStorage.clear();
                await supabase.auth.signOut();
              } catch {}
              window.location.href = '/login';
            }}
            className="text-[11px] text-primary hover:underline font-medium"
          >
            ¿Problemas para ver tus datos? Restablecer sesión local
          </button>
        </div>

      </div>
    </div>
  );
}
