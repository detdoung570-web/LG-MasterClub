import type { Metadata, Viewport } from 'next';
import { Kantumruy_Pro, Plus_Jakarta_Sans, JetBrains_Mono, Bayon } from 'next/font/google';
import TelegramScript from '@/components/TelegramScript';
import './globals.css';

const kantumruyPro = Kantumruy_Pro({
  subsets: ['khmer', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-kantumruy',
  display: 'swap',
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-jakarta',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

const bayon = Bayon({
  subsets: ['khmer', 'latin'],
  weight: '400',
  variable: '--font-bayon',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'LG Master Installation Club',
  description:
    'Telegram Mini App loyalty rewards, barcode serial claiming, and R32 technical hub for HVAC installation technicians in Cambodia.',
  openGraph: {
    title: 'LG Master Installation Club',
    description:
      'Telegram Mini App loyalty rewards, barcode serial claiming, and R32 technical hub for HVAC installation technicians in Cambodia.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'LG Master Installation Club',
    description:
      'Telegram Mini App loyalty rewards, barcode serial claiming, and R32 technical hub for HVAC installation technicians in Cambodia.',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: '#18181B',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="km"
      suppressHydrationWarning
      className={`${kantumruyPro.variable} ${plusJakartaSans.variable} ${jetbrainsMono.variable} ${bayon.variable}`}
    >
      <body suppressHydrationWarning className="bg-[#f5f5f7] text-zinc-900 antialiased">
        <TelegramScript />
        {children}
      </body>
    </html>
  );
}
