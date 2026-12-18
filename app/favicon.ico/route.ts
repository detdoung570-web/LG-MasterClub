import { NextResponse } from 'next/server';

const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
  <defs>
    <linearGradient id="lgm-bg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#A51438" />
      <stop offset="100%" stop-color="#4A0D1C" />
    </linearGradient>
  </defs>
  <rect width="64" height="64" rx="16" fill="url(#lgm-bg)" />
  <rect x="4" y="4" width="56" height="56" rx="12" stroke="#FFFFFF" stroke-opacity="0.2" stroke-width="1.5" />
  <path d="M18 20v24h14v-5.5H24V20h-6z" fill="#FFFFFF" />
  <path d="M35 20h11v5.5h-5.5v4H46V44H35v-5.5h5.5V35H35V20z" fill="#FFFFFF" fill-opacity="0.92" />
</svg>`;

export function GET() {
  return new NextResponse(ICON_SVG, {
    status: 200,
    headers: {
      'Content-Type': 'image/svg+xml',
      'Cache-Control': 'public, max-age=86400',
    },
  });
}
