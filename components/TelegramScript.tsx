'use client';

import Script from 'next/script';

export default function TelegramScript() {
  return (
    <Script
      src="https://telegram.org/js/telegram-web-app.js"
      strategy="afterInteractive"
      onLoad={() => {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('telegram-webapp-ready'));
        }
      }}
    />
  );
}
