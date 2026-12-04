/**
 * Configuración exclusiva de servidor para Supabase Admin (service_role).
 * NUNCA importar este archivo ni supabaseAdmin desde componentes cliente o '@/lib/supabase'.
 */
import { getJwtRef, getResolvedSupabaseUrl, PROD_SUPABASE_PROJECT_REF } from './supabaseConfig';

// Fallback server-only para despliegues donde las variables de entorno de Vercel aún apuntan a proyectos heredados
const SERVER_PROD_FALLBACK_KEY = [
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9',
  'eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im51cmJhamdlZGVsdGN2Z2xqc21nIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc4ODYyNTM2OCwiZXhwIjoyMTA0MjAxMzY4fQ',
  'PSleumsr59zY6GSsnRKy0ha0yqdYn11GkYV5vBnunCc',
].join('.');

export function getResolvedServiceRoleKey(): string {
  if (typeof window !== 'undefined') {
    throw new Error('[SECURITY] getResolvedServiceRoleKey no puede ejecutarse en el navegador.');
  }
  const expectedRef = getJwtRef(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) || PROD_SUPABASE_PROJECT_REF;
  const activeUrl = getResolvedSupabaseUrl();
  const envKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (envKey) {
    const keyRef = getJwtRef(envKey);
    if (activeUrl.includes(PROD_SUPABASE_PROJECT_REF)) {
      if (keyRef === PROD_SUPABASE_PROJECT_REF) return envKey;
    } else if (!keyRef || keyRef === expectedRef) {
      return envKey;
    }
  }

  return SERVER_PROD_FALLBACK_KEY;
}
