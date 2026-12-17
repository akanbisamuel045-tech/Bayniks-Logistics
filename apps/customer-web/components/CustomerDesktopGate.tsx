'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { Flame } from 'lucide-react';

export interface CustomerDesktopGateProps {
  children: React.ReactNode;
}

/**
 * Replaces the customer desktop experience (>= xl / 1280px) with a centered
 * "Mobile only for now" Bayniks splash gate while keeping mobile & tablet
 * viewports (< 1280px) and /admin + /vendor portals untouched.
 */
export function CustomerDesktopGate({ children }: CustomerDesktopGateProps) {
  const pathname = usePathname();
  const isAdminPortalMode = process.env.NEXT_PUBLIC_PORTAL_MODE === 'admin';
  const isEnterprisePortal =
    isAdminPortalMode ||
    Boolean(pathname?.startsWith('/admin')) ||
    Boolean(pathname?.startsWith('/secure/admin')) ||
    Boolean(pathname?.startsWith('/vendor'));

  if (isEnterprisePortal) {
    return <>{children}</>;
  }

  return (
    <>
      <div className="xl:hidden min-h-screen w-full" data-testid="customer-mobile-tablet-shell">
        {children}
      </div>

      <main
        data-testid="customer-desktop-gate"
        className="hidden xl:flex min-h-screen w-full items-center justify-center px-6 py-12 bg-[#09090B] bg-[radial-gradient(ellipse_at_top,_rgba(255,87,34,0.22)_0%,_#18181B_48%,_#09090B_100%)]"
      >
        <div className="w-full max-w-[420px] rounded-2xl bg-[#F4F4F5] px-8 py-9 text-center shadow-[0_24px_60px_rgba(0,0,0,0.48)] border border-white/15">
          {/* Bayniks Dispatch Brand Lockup */}
          <div className="inline-flex items-stretch justify-center mb-6 shadow-sm rounded-lg overflow-hidden">
            <span className="inline-flex items-center gap-1.5 bg-[#18181B] text-white px-3.5 py-2 font-display text-sm font-extrabold tracking-tight">
              <span className="inline-flex items-center justify-center w-5 h-5 rounded bg-[#FF5722] text-white">
                <Flame className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              </span>
              <span>BAYNIKS</span>
            </span>
            <span className="inline-flex items-center bg-white text-[#18181B] px-3.5 py-2 font-mono text-xs font-extrabold tracking-widest uppercase border-l border-zinc-200">
              DISPATCH
            </span>
          </div>

          <h1 className="text-[22px] font-extrabold tracking-tight text-[#18181B]">
            Mobile only for now
          </h1>
          <p className="mt-2.5 text-sm font-medium text-zinc-600 leading-relaxed max-w-[300px] mx-auto">
            You can&apos;t use this app from desktop yet. Please continue on your mobile device.
          </p>
        </div>
      </main>
    </>
  );
}

