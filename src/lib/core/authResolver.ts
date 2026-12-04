import { supabaseAdmin } from '@/lib/supabaseAdmin';

export function isValidJwt(token?: string | null): boolean {
  if (!token || typeof token !== 'string') return false;
  const trimmed = token.trim();
  if (
    trimmed === '' ||
    trimmed === '$undefined' ||
    trimmed === 'undefined' ||
    trimmed === 'null'
  ) {
    return false;
  }
  const parts = trimmed.split('.');
  return parts.length === 3 && parts[0].length > 0 && parts[1].length > 0;
}

function extractTokenFromCookieRaw(rawValue: string): string | null {
  if (!rawValue) return null;
  let candidate = rawValue;

  try {
    candidate = decodeURIComponent(candidate);
  } catch {
    // keep rawValue if not URI-encoded
  }

  // @supabase/ssr encodes JSON session payloads as "base64-<base64url>"
  if (candidate.startsWith('base64-')) {
    try {
      const b64 = candidate.slice('base64-'.length).replace(/-/g, '+').replace(/_/g, '/');
      candidate = Buffer.from(b64, 'base64').toString('utf8');
    } catch {
      // fall through
    }
  }

  try {
    const parsed = JSON.parse(candidate);
    if (parsed?.access_token && isValidJwt(parsed.access_token)) {
      return parsed.access_token;
    }
    if (Array.isArray(parsed) && typeof parsed[0] === 'string' && isValidJwt(parsed[0])) {
      return parsed[0];
    }
  } catch {
    // might already be raw JWT
  }

  return isValidJwt(candidate) ? candidate : null;
}

function extractAuthCookieToken(allCookies: Array<{ name: string; value: string }>): string | null {
  const matching = allCookies.filter((c) => /-auth-token(?:\.\d+)?$/.test(c.name));
  if (matching.length === 0) return null;

  // Group chunked cookies by base cookie name (e.g. sb-ref-auth-token.0 + .1)
  const groups = new Map<string, Array<{ index: number; value: string }>>();
  for (const c of matching) {
    const m = c.name.match(/^(.*-auth-token)(?:\.(\d+))?$/);
    if (!m) continue;
    const base = m[1];
    const index = m[2] ? Number(m[2]) : -1;
    const list = groups.get(base) || [];
    list.push({ index, value: c.value });
    groups.set(base, list);
  }

  for (const [, chunks] of groups.entries()) {
    chunks.sort((a, b) => a.index - b.index);
    const joined = chunks.map((c) => c.value).join('');
    const token = extractTokenFromCookieRaw(joined);
    if (token) return token;
  }

  return null;
}

export interface ResolvedAuthContext {
  user: any | null;
  tokenVerified: boolean;
  inHttpContext: boolean;
}

/**
 * Resolves and cryptographically verifies the calling Supabase user via:
 * 1) Explicit actor JWT (`actorToken`)
 * 2) HTTP Authorization Bearer header
 * 3) Next.js SSR Supabase auth cookies (including chunked @supabase/ssr cookies)
 */
export async function resolveAuthenticatedUser(actorToken?: string | null): Promise<ResolvedAuthContext> {
  let inHttpContext = false;
  let headerToken: string | null = null;
  let allCookies: Array<{ name: string; value: string }> = [];

  try {
    const { cookies, headers } = await import('next/headers');
    const cookieStore = await cookies();
    const headerStore = await headers();
    inHttpContext = true;
    allCookies = cookieStore.getAll();
    const authHeader = headerStore.get('authorization');
    if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
      const candidate = authHeader.slice(7).trim();
      if (isValidJwt(candidate)) headerToken = candidate;
    }
  } catch {
    inHttpContext = false;
  }

  const candidateTokens: string[] = [];
  if (isValidJwt(actorToken)) candidateTokens.push(actorToken!.trim());
  if (headerToken && !candidateTokens.includes(headerToken)) candidateTokens.push(headerToken);

  if (inHttpContext && allCookies.length > 0) {
    const cookieToken = extractAuthCookieToken(allCookies);
    if (cookieToken && !candidateTokens.includes(cookieToken)) {
      candidateTokens.push(cookieToken);
    }
  }

  for (const jwt of candidateTokens) {
    try {
      const { data, error } = await supabaseAdmin.auth.getUser(jwt);
      if (!error && data?.user) {
        return { user: data.user, tokenVerified: true, inHttpContext };
      }
    } catch {
      // try next candidate token (e.g. rotated cookie after stale actor.token)
    }
  }

  return { user: null, tokenVerified: false, inHttpContext };
}

export function isLocalNonHttpTestExecution(inHttpContext: boolean): boolean {
  return !inHttpContext && !process.env.VERCEL && (process.env.NODE_ENV === 'test' || typeof require !== 'undefined');
}
