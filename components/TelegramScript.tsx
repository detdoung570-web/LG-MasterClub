'use client';

import { useEffect } from 'react';

const TELEGRAM_SDK_SRC = 'https://telegram.org/js/telegram-web-app.js';

export default function TelegramScript() {
  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (window.Telegram?.WebApp) {
      window.dispatchEvent(new Event('telegram-webapp-ready'));
      return;
    }

    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${TELEGRAM_SDK_SRC}"]`
    );
    if (existing) {
      const handleLoad = () =>
        window.dispatchEvent(new Event('telegram-webapp-ready'));
      existing.addEventListener('load', handleLoad, { once: true });
      return () => existing.removeEventListener('load', handleLoad);
    }

    const script = document.createElement('script');
    script.src = TELEGRAM_SDK_SRC;
    script.async = true;
    script.onload = () => {
      window.dispatchEvent(new Event('telegram-webapp-ready'));
    };
    document.head.appendChild(script);
  }, []);

  return null;
}
