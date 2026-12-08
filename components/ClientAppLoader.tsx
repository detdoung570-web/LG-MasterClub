'use client';

import dynamic from 'next/dynamic';

const ClubApp = dynamic(() => import('@/components/ClubApp'), {
  ssr: false,
  loading: () => (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex items-center justify-center">
      <div className="w-full max-w-md px-6 py-12 text-center space-y-3">
        <div className="mx-auto w-12 h-12 rounded-2xl bg-white border border-slate-200 shadow-sm animate-pulse" />
        <p className="text-xs font-medium text-slate-500">
          LG Master Installation Club
        </p>
      </div>
    </div>
  ),
});

export default function ClientAppLoader() {
  return <ClubApp />;
}
