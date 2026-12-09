'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchAuthSession,
  signOutSession,
  supabase,
} from '@/lib/supabaseClient';
import type { AuthConfigStatus, AuthSession } from '@/types/club';

const SESSION_TOKEN_STORAGE_KEY = 'lg_club_session_token';

function readStoredSessionToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage.getItem(SESSION_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStoredSessionToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (token) {
      window.sessionStorage.setItem(SESSION_TOKEN_STORAGE_KEY, token);
    } else {
      window.sessionStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota or sandboxed iframe restrictions
  }
}

export function useAuth() {
  const [currentUser, setCurrentUser] = useState<AuthSession | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthConfigStatus | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);

  const currentUserRef = useRef<AuthSession | null>(null);
  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  const setAuthenticatedSession = useCallback(
    (session: AuthSession, token?: string | null) => {
      const nextToken = token ?? null;
      setCurrentUser(session);
      setAuthToken(nextToken);
      writeStoredSessionToken(nextToken);
      setIsAuthLoading(false);
    },
    []
  );

  const updateAuthStatus = useCallback((nextStatus: AuthConfigStatus) => {
    setAuthStatus(nextStatus);
  }, []);

  const logout = useCallback(async () => {
    writeStoredSessionToken(null);
    setCurrentUser(null);
    setAuthToken(null);
    await signOutSession();

    const { authStatus: refreshedStatus } = await fetchAuthSession(null);
    if (refreshedStatus) {
      setAuthStatus(refreshedStatus);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;
    const storedToken = readStoredSessionToken();

    void fetchAuthSession(storedToken)
      .then(({ session, authStatus: nextStatus }) => {
        if (!isMounted) return;
        if (nextStatus) {
          setAuthStatus(nextStatus);
        }
        if (session) {
          setCurrentUser(session);
          if (storedToken) {
            setAuthToken(storedToken);
          }
        } else {
          // Clear expired or invalid token so stale state cannot linger
          writeStoredSessionToken(null);
          setAuthToken(null);
          setCurrentUser(null);
        }
      })
      .finally(() => {
        if (isMounted) {
          setIsAuthLoading(false);
        }
      });

    if (!supabase) {
      return () => {
        isMounted = false;
      };
    }

    const { data: authListener } = supabase.auth.onAuthStateChange(
      (event, supaSession) => {
        if (!isMounted) return;

        if (event === 'SIGNED_OUT') {
          // Only clear if the user isn't authenticated via an active server cookie/token
          const activeToken = readStoredSessionToken();
          if (!activeToken) {
            void fetchAuthSession(null).then(({ session }) => {
              if (!isMounted) return;
              setCurrentUser(session);
            });
          }
          return;
        }

        if (
          (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') &&
          supaSession?.user
        ) {
          const active = currentUserRef.current;
          const supaEmail = supaSession.user.email?.toLowerCase();
          // Never allow a background Supabase auth event to overwrite a distinct active account
          if (
            active &&
            active.email &&
            supaEmail &&
            active.email.toLowerCase() !== supaEmail
          ) {
            return;
          }

          if (!active) {
            const activeToken = readStoredSessionToken();
            void fetchAuthSession(activeToken).then(
              ({ session, authStatus: nextStatus }) => {
                if (!isMounted) return;
                if (nextStatus) setAuthStatus(nextStatus);
                if (session) setCurrentUser(session);
              }
            );
          }
        }
      }
    );

    return () => {
      isMounted = false;
      authListener.subscription.unsubscribe();
    };
  }, []);

  return {
    currentUser,
    authToken,
    authStatus,
    isAuthLoading,
    setAuthenticatedSession,
    updateAuthStatus,
    logout,
  };
}
