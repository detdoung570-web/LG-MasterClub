'use client';

import { useCallback, useEffect, useSyncExternalStore } from 'react';

interface TelegramHapticFeedback {
  impactOccurred: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
  notificationOccurred: (type: 'error' | 'success' | 'warning') => void;
  selectionChanged: () => void;
}

interface TelegramWebAppUser {
  id?: number | string;
  first_name?: string;
  last_name?: string;
  username?: string;
}

interface TelegramWebAppInstance {
  initData: string;
  initDataUnsafe?: {
    user?: TelegramWebAppUser;
  };
  version?: string;
  colorScheme?: 'light' | 'dark';
  isExpanded?: boolean;
  isVersionAtLeast?: (version: string) => boolean;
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

let hasSignaledTelegramReady = false;
let hasConfiguredTelegramChrome = false;

function isTelegramVersionAtLeast(
  webApp: TelegramWebAppInstance | null | undefined,
  minVersion: string
): boolean {
  if (!webApp) return false;
  if (typeof webApp.isVersionAtLeast === 'function') {
    try {
      return webApp.isVersionAtLeast(minVersion);
    } catch {
      // Fall back to numeric version comparison
    }
  }
  if (!webApp.version) return false;
  const currentParts = webApp.version
    .split('.')
    .map((part) => Number.parseInt(part, 10) || 0);
  const targetParts = minVersion
    .split('.')
    .map((part) => Number.parseInt(part, 10) || 0);
  const length = Math.max(currentParts.length, targetParts.length);
  for (let i = 0; i < length; i += 1) {
    const current = currentParts[i] ?? 0;
    const target = targetParts[i] ?? 0;
    if (current > target) return true;
    if (current < target) return false;
  }
  return true;
}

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

export function extractTelegramUserId(
  webApp: TelegramWebAppInstance | null | undefined
): string | null {
  const rawId = webApp?.initDataUnsafe?.user?.id;
  if (rawId === undefined || rawId === null) return null;
  const normalized = String(rawId).trim();
  if (!normalized || normalized === '0') return null;
  return normalized;
}

export function getTelegramUserId(): string | null {
  return extractTelegramUserId(getClientWebApp());
}

/**
 * Telegram Mini App UI & hardware helpers (WebView expand, haptics, native QR popup, user ID lookup).
 */
export function useTelegram() {
  const webApp = useSyncExternalStore(
    subscribeTelegramReady,
    getClientWebApp,
    getServerWebApp
  );

  const isInTelegram = Boolean(webApp && webApp.initData);
  const telegramUserId = extractTelegramUserId(webApp);

  useEffect(() => {
    if (!webApp) return;
    try {
      if (!hasSignaledTelegramReady) {
        hasSignaledTelegramReady = true;
        webApp.ready();
      }
      if (isInTelegram && !hasConfiguredTelegramChrome) {
        hasConfiguredTelegramChrome = true;
        webApp.expand();
        if (isTelegramVersionAtLeast(webApp, '6.1')) {
          webApp.setHeaderColor?.('#FFFFFF');
          webApp.setBackgroundColor?.('#F8FAFC');
        }
      }
    } catch {
      // Safely ignore unsupported WebApp version methods
    }
  }, [webApp, isInTelegram]);

  const hapticImpact = useCallback(
    (style: 'light' | 'medium' | 'heavy' = 'light') => {
      if (!isInTelegram || !isTelegramVersionAtLeast(webApp, '6.1')) return;
      try {
        webApp?.HapticFeedback?.impactOccurred(style);
      } catch {
        // No-op outside Telegram or unsupported versions
      }
    },
    [webApp, isInTelegram]
  );

  const hapticNotification = useCallback(
    (type: 'success' | 'warning' | 'error') => {
      if (!isInTelegram || !isTelegramVersionAtLeast(webApp, '6.1')) return;
      try {
        webApp?.HapticFeedback?.notificationOccurred(type);
      } catch {
        // No-op outside Telegram or unsupported versions
      }
    },
    [webApp, isInTelegram]
  );

  const hapticSelection = useCallback(() => {
    if (!isInTelegram || !isTelegramVersionAtLeast(webApp, '6.1')) return;
    try {
      webApp?.HapticFeedback?.selectionChanged();
    } catch {
      // No-op outside Telegram or unsupported versions
    }
  }, [webApp, isInTelegram]);

  const openNativeQrScanner = useCallback(
    (promptText: string, onScanned: (value: string) => void): boolean => {
      const tg =
        typeof window !== 'undefined' ? window.Telegram?.WebApp : webApp;
      if (
        tg?.initData &&
        tg.showScanQrPopup &&
        isTelegramVersionAtLeast(tg, '6.4')
      ) {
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
    isInTelegram,
    telegramUserId,
    hapticImpact,
    hapticNotification,
    hapticSelection,
    openNativeQrScanner,
  };
}
