'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { getTelegramUserId } from '@/hooks/useTelegram';
import {
  attemptTechnicianAutoLogin,
  fetchAuthSession,
  signOutSession,
  supabase,
} from '@/lib/supabaseClient';
import type { AuthConfigStatus, AuthSession } from '@/types/club';

const SESSION_TOKEN_STORAGE_KEY = 'lg_club_session_token';
const TECH_SESSION_STORAGE_KEY = 'lg_club_tech_session';
const EXPLICIT_LOGOUT_STORAGE_KEY = 'lg_club_explicit_logout';

interface StoredTechSession {
  id?: string;
  phone?: string;
  telegram_id?: string;
  displayName?: string;
  email?: string;
}

function readStoredSessionToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return (
      window.sessionStorage.getItem(SESSION_TOKEN_STORAGE_KEY) ||
      window.localStorage.getItem(SESSION_TOKEN_STORAGE_KEY)
    );
  } catch {
    return null;
  }
}

function writeStoredSessionToken(
  token: string | null,
  persistInLocalStorage: boolean
): void {
  if (typeof window === 'undefined') return;
  try {
    if (!token) {
      window.sessionStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
      window.localStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
      return;
    }

    if (persistInLocalStorage) {
      window.localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, token);
      window.sessionStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
    } else {
      window.sessionStorage.setItem(SESSION_TOKEN_STORAGE_KEY, token);
      window.localStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota or sandboxed iframe restrictions
  }
}

function readStoredTechSession(): StoredTechSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(TECH_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return null;
    const obj = parsed as Record<string, unknown>;
    return {
      id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : undefined,
      phone:
        typeof obj.phone === 'string' && obj.phone.trim()
          ? obj.phone.trim()
          : undefined,
      telegram_id:
        typeof obj.telegram_id === 'string' && obj.telegram_id.trim()
          ? obj.telegram_id.trim()
          : undefined,
      displayName:
        typeof obj.displayName === 'string' ? obj.displayName : undefined,
      email: typeof obj.email === 'string' ? obj.email : undefined,
    };
  } catch {
    return null;
  }
}

function writeStoredTechSession(session: AuthSession | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!session || session.role !== 'technician') {
      window.localStorage.removeItem(TECH_SESSION_STORAGE_KEY);
      return;
    }

    const payload: StoredTechSession = {
      id: session.technicianId,
      phone: session.phone,
      telegram_id: session.telegramId,
      displayName: session.displayName,
      email: session.email,
    };
    window.localStorage.setItem(
      TECH_SESSION_STORAGE_KEY,
      JSON.stringify(payload)
    );
  } catch {
    // Ignore storage restrictions
  }
}

function hasExplicitLogoutFlag(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(EXPLICIT_LOGOUT_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function setExplicitLogoutFlag(loggedOut: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (loggedOut) {
      window.localStorage.setItem(EXPLICIT_LOGOUT_STORAGE_KEY, '1');
    } else {
      window.localStorage.removeItem(EXPLICIT_LOGOUT_STORAGE_KEY);
    }
  } catch {
    // Ignore storage restrictions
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
      const isTechnician = session.role === 'technician';

      setExplicitLogoutFlag(false);
      if (isTechnician) {
        writeStoredTechSession(session);
      } else {
        writeStoredTechSession(null);
      }
      writeStoredSessionToken(nextToken, isTechnician);

      setCurrentUser(session);
      setAuthToken(nextToken);
      setIsAuthLoading(false);
    },
    []
  );

  const updateAuthStatus = useCallback((nextStatus: AuthConfigStatus) => {
    setAuthStatus(nextStatus);
  }, []);

  const logout = useCallback(async () => {
    setExplicitLogoutFlag(true);
    writeStoredTechSession(null);
    writeStoredSessionToken(null, true);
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

    const restoreSession = async () => {
      const storedToken = readStoredSessionToken();
      const savedTech = readStoredTechSession();
      const tgUserId = getTelegramUserId();
      const explicitLogout = hasExplicitLogoutFlag();

      const {
        session,
        authStatus: nextStatus,
        token: refreshedToken,
      } = await fetchAuthSession(storedToken);

      if (!isMounted) return;
      if (nextStatus) {
        setAuthStatus(nextStatus);
      }

      if (session) {
        const effectiveToken = refreshedToken || storedToken || null;
        if (session.role === 'technician') {
          writeStoredTechSession(session);
          if (effectiveToken) {
            writeStoredSessionToken(effectiveToken, true);
            setAuthToken(effectiveToken);
          }
          setCurrentUser(session);

          // Link Telegram user.id automatically on returning launch if not yet saved
          if (tgUserId && session.telegramId !== tgUserId) {
            const linkedRes = await attemptTechnicianAutoLogin({
              technicianId: session.technicianId,
              phone: session.phone,
              telegramId: tgUserId,
            });
            if (isMounted && linkedRes.success && linkedRes.session) {
              writeStoredTechSession(linkedRes.session);
              if (linkedRes.token) {
                writeStoredSessionToken(linkedRes.token, true);
                setAuthToken(linkedRes.token);
              }
              setCurrentUser(linkedRes.session);
            }
          }
        } else {
          if (effectiveToken) {
            writeStoredSessionToken(effectiveToken, false);
            setAuthToken(effectiveToken);
          }
          setCurrentUser(session);
        }
        return;
      }

      // Token missing/expired: attempt auto-login for technicians unless explicitly logged out
      if (!explicitLogout && (savedTech || tgUserId)) {
        const autoRes = await attemptTechnicianAutoLogin({
          technicianId: savedTech?.id,
          phone: savedTech?.phone,
          telegramId: tgUserId || savedTech?.telegram_id,
        });

        if (!isMounted) return;

        if (autoRes.success && autoRes.session) {
          writeStoredTechSession(autoRes.session);
          writeStoredSessionToken(autoRes.token ?? null, true);
          setAuthToken(autoRes.token ?? null);
          setCurrentUser(autoRes.session);
          return;
        }
      }

      // Clear stale persisted technician/token state when inactive, blocked, or unmatched
      writeStoredTechSession(null);
      writeStoredSessionToken(null, true);
      setAuthToken(null);
      setCurrentUser(null);
    };

    void restoreSession().finally(() => {
      if (isMounted) {
        setIsAuthLoading(false);
      }
    });

    // If Telegram WebApp script initializes slightly after initial mount, try Telegram ID auto-login once
    const handleTelegramReady = () => {
      if (!isMounted || currentUserRef.current || hasExplicitLogoutFlag()) {
        return;
      }
      const lateTgId = getTelegramUserId();
      const savedTech = readStoredTechSession();
      if (!lateTgId && !savedTech) return;

      void attemptTechnicianAutoLogin({
        technicianId: savedTech?.id,
        phone: savedTech?.phone,
        telegramId: lateTgId || savedTech?.telegram_id,
      }).then((autoRes) => {
        if (!isMounted || currentUserRef.current) return;
        if (autoRes.success && autoRes.session) {
          writeStoredTechSession(autoRes.session);
          writeStoredSessionToken(autoRes.token ?? null, true);
          setAuthToken(autoRes.token ?? null);
          setCurrentUser(autoRes.session);
        }
      });
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('telegram-webapp-ready', handleTelegramReady);
    }

    if (!supabase) {
      return () => {
        isMounted = false;
        if (typeof window !== 'undefined') {
          window.removeEventListener('telegram-webapp-ready', handleTelegramReady);
        }
      };
    }

    const { data: authListener } = supabase.auth.onAuthStateChange(
      (event, supaSession) => {
        if (!isMounted) return;

        if (event === 'SIGNED_OUT') {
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
          if (
            active &&
            active.email &&
            supaEmail &&
            active.email.toLowerCase() !== supaEmail
          ) {
            return;
          }

          if (!active && !hasExplicitLogoutFlag()) {
            const activeToken =
              readStoredSessionToken() || supaSession.access_token || null;
            void fetchAuthSession(activeToken).then(
              ({ session, authStatus: nextStatus, token: refreshedToken }) => {
                if (!isMounted) return;
                if (nextStatus) setAuthStatus(nextStatus);
                if (session) {
                  const effectiveToken = refreshedToken || activeToken || null;
                  if (session.role === 'technician') {
                    writeStoredTechSession(session);
                  }
                  if (effectiveToken) {
                    writeStoredSessionToken(
                      effectiveToken,
                      session.role === 'technician'
                    );
                    setAuthToken(effectiveToken);
                  }
                  setCurrentUser(session);
                }
              }
            );
          } else if (
            active &&
            supaSession.access_token &&
            !readStoredSessionToken()
          ) {
            void fetchAuthSession(supaSession.access_token).then(
              ({ token: refreshedToken }) => {
                if (!isMounted) return;
                const effectiveToken =
                  refreshedToken || supaSession.access_token || null;
                if (effectiveToken) {
                  writeStoredSessionToken(
                    effectiveToken,
                    active.role === 'technician'
                  );
                  setAuthToken(effectiveToken);
                }
              }
            );
          }
        }
      }
    );

    return () => {
      isMounted = false;
      if (typeof window !== 'undefined') {
        window.removeEventListener('telegram-webapp-ready', handleTelegramReady);
      }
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
