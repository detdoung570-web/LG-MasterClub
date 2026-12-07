'use client';

import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';

export interface TelegramUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  photo_url?: string;
}

interface TelegramHapticFeedback {
  impactOccurred: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
  notificationOccurred: (type: 'error' | 'success' | 'warning') => void;
  selectionChanged: () => void;
}

interface TelegramWebAppInstance {
  initData: string;
  initDataUnsafe?: {
    user?: TelegramUser;
    start_param?: string;
  };
  colorScheme?: 'light' | 'dark';
  isExpanded?: boolean;
  ready: () => void;
  expand: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  HapticFeedback?: TelegramHapticFeedback;
  showScanQrPopup?: (
    params: { text?: string },
    callback?: (text: string) => boolean | void
  ) => void;
  closeScanQrPopup?: () => void;
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebAppInstance;
    };
  }
}

const FALLBACK_TELEGRAM_USER: TelegramUser = {
  id: 8820419,
  first_name: 'Sokha',
  last_name: 'Tech',
  username: 'sokha_hvac',
  language_code: 'km',
};

function subscribeTelegramReady(callback: () => void) {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('telegram-webapp-ready', callback);
  return () => window.removeEventListener('telegram-webapp-ready', callback);
}

function getClientWebApp(): TelegramWebAppInstance | null {
  if (typeof window === 'undefined') return null;
  return window.Telegram?.WebApp ?? null;
}

function getServerWebApp(): TelegramWebAppInstance | null {
  return null;
}

export function useTelegram() {
  const webApp = useSyncExternalStore(
    subscribeTelegramReady,
    getClientWebApp,
    getServerWebApp
  );

  // Detect authentic Telegram WebView session with initDataUnsafe.user
  const hasTelegramUser = Boolean(webApp?.initDataUnsafe?.user?.id);
  const isInTelegram = Boolean(webApp && (webApp.initData || hasTelegramUser));

  useEffect(() => {
    if (!webApp) return;
    try {
      webApp.ready();
      if (isInTelegram) {
        webApp.expand();
        webApp.setHeaderColor?.('#0B1120');
        webApp.setBackgroundColor?.('#0B1120');
      }
    } catch {
      // Safely ignore unsupported WebApp version methods
    }
  }, [webApp, isInTelegram]);

  const telegramUser: TelegramUser | null = useMemo(() => {
    return webApp?.initDataUnsafe?.user ?? null;
  }, [webApp]);

  const user: TelegramUser = useMemo(() => {
    return telegramUser ?? FALLBACK_TELEGRAM_USER;
  }, [telegramUser]);

  const hapticImpact = useCallback(
    (style: 'light' | 'medium' | 'heavy' = 'light') => {
      try {
        webApp?.HapticFeedback?.impactOccurred(style);
      } catch {
        // No-op outside Telegram
      }
    },
    [webApp]
  );

  const hapticNotification = useCallback(
    (type: 'success' | 'warning' | 'error') => {
      try {
        webApp?.HapticFeedback?.notificationOccurred(type);
      } catch {
        // No-op outside Telegram
      }
    },
    [webApp]
  );

  const hapticSelection = useCallback(() => {
    try {
      webApp?.HapticFeedback?.selectionChanged();
    } catch {
      // No-op outside Telegram
    }
  }, [webApp]);

  const openNativeQrScanner = useCallback(
    (promptText: string, onScanned: (value: string) => void): boolean => {
      const tg =
        typeof window !== 'undefined' ? window.Telegram?.WebApp : webApp;
      if (tg?.initData && tg.showScanQrPopup) {
        try {
          tg.showScanQrPopup({ text: promptText }, (scannedText) => {
            if (scannedText) {
              onScanned(scannedText);
              tg.closeScanQrPopup?.();
              return true;
            }
            return false;
          });
          return true;
        } catch {
          return false;
        }
      }
      return false;
    },
    [webApp]
  );

  return {
    webApp,
    user,
    telegramUser,
    hasTelegramUser,
    isInTelegram,
    hapticImpact,
    hapticNotification,
    hapticSelection,
    openNativeQrScanner,
  };
}
