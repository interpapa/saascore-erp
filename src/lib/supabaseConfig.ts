/**
 * Configuración pública segura de Supabase (SOLO claves públicas ANON y URL).
 * Las claves secretas de servidor viven exclusivamente en './supabaseServerConfig'.
 */

export const PROD_SUPABASE_PROJECT_REF = 'nurbajgedeltcvgljsmg';
export const PROD_SUPABASE_URL = 'https://nurbajgedeltcvgljsmg.supabase.co';
export const PROD_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im51cmJhamdlZGVsdGN2Z2xqc21nIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg2MjUzNjgsImV4cCI6MjEwNDIwMTM2OH0.znxIyz6E3EoPCd_XBVW2FF_Ym0sR355itlJzWbyxIOM';

export const ACTIVE_SUPABASE_URL = PROD_SUPABASE_URL;
export const ACTIVE_SUPABASE_ANON_KEY = PROD_SUPABASE_ANON_KEY;

export function getJwtRef(token?: string): string | null {
  if (!token || !token.includes('.')) return null;
  try {
    const parts = token.split('.');
    if (parts.length < 2) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json =
      typeof Buffer !== 'undefined'
        ? Buffer.from(base64, 'base64').toString('utf8')
        : atob(base64);
    const parsed = JSON.parse(json);
    return parsed.ref || null;
  } catch {
    return null;
  }
}

export function getResolvedSupabaseUrl(): string {
  const envUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  // Protege contra variables de entorno heredadas de proyectos inactivos (pfgfsnoblxasiixeveue / acyvim)
  if (envUrl && envUrl.includes(PROD_SUPABASE_PROJECT_REF)) {
    return envUrl;
  }
  return PROD_SUPABASE_URL;
}

export function getResolvedAnonKey(): string {
  const envKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (envKey && getJwtRef(envKey) === PROD_SUPABASE_PROJECT_REF) {
    return envKey;
  }
  return PROD_SUPABASE_ANON_KEY;
}

export function getActiveEnvironmentInfo() {
  const url = getResolvedSupabaseUrl();
  const isProd = url.includes(PROD_SUPABASE_PROJECT_REF);
  return {
    isProd,
    projectRef: isProd ? PROD_SUPABASE_PROJECT_REF : 'custom',
    environmentName: isProd ? 'Producción (Vercel)' : 'Entorno Personalizado',
    url,
  };
}
