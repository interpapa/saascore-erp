'use client';

import { useMemo, useEffect, useState } from 'react';
import { useERPStore } from '@/store/useERPStore';
import { ActionActor } from '@/app/actions/entities';
import { supabase } from '@/lib/supabase';

/**
 * Reusable Hook to construct the ActionActor object for Server Actions.
 * Syncs the live JWT access token via both initial check and onAuthStateChange
 * so Server Actions never receive stale/expired tokens after refresh rotation.
 */
export function useActionActor(): ActionActor | null {
  const session = useERPStore((s) => s.session);
  const [liveToken, setLiveToken] = useState<string | undefined>(session?.token);
  const [tokenReady, setTokenReady] = useState(false);

  useEffect(() => {
    let isMounted = true;

    async function syncToken() {
      if (typeof window === 'undefined') return;
      try {
        const {
          data: { session: currentSupabaseSession },
        } = await supabase.auth.getSession();

        if (!isMounted) return;

        if (currentSupabaseSession?.access_token) {
          setLiveToken(currentSupabaseSession.access_token);
          const currentStore = useERPStore.getState().session;
          if (
            currentStore &&
            currentStore.userEmail?.toLowerCase() ===
              currentSupabaseSession.user?.email?.toLowerCase() &&
            currentStore.token !== currentSupabaseSession.access_token
          ) {
            useERPStore.getState().setSession({
              ...currentStore,
              token: currentSupabaseSession.access_token,
            });
          }
        } else {
          try {
            const { data: refreshData } = await supabase.auth.refreshSession();
            if (isMounted && refreshData?.session?.access_token) {
              setLiveToken(refreshData.session.access_token);
              const currentStore = useERPStore.getState().session;
              if (
                currentStore &&
                currentStore.userEmail?.toLowerCase() ===
                  refreshData.session.user?.email?.toLowerCase()
              ) {
                useERPStore.getState().setSession({
                  ...currentStore,
                  token: refreshData.session.access_token,
                });
              }
            }
          } catch {
            // Transient network error handled gracefully
          }
        }
      } catch {
        // Non-fatal init error
      } finally {
        if (isMounted) setTokenReady(true);
      }
    }

    syncToken();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, supabaseSession) => {
      if (!isMounted) return;
      if (event === 'SIGNED_OUT') {
        setLiveToken(undefined);
        return;
      }
      if (supabaseSession?.access_token) {
        setLiveToken(supabaseSession.access_token);
      }
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, []);

  return useMemo(() => {
    if (!session?.userEmail) return null;
    const token = session.token || liveToken;
    return {
      email: session.userEmail,
      role: session.role,
      token,
    };
  }, [session?.userEmail, session?.role, session?.token, liveToken, tokenReady]);
}
