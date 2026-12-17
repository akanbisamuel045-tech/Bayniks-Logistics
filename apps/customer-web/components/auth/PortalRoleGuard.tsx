'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ShieldAlert, ArrowRight, ArrowLeft } from 'lucide-react';
import { getStoredAdminAuth, getStoredAuth, isUnitTestEnv } from '../../lib/runtime';

export interface PortalRoleGuardProps {
  portalName: string;
  allowedRoles: string[];
  requiredHint: string;
  signInHref?: string;
  forceEnforce?: boolean;
  children: React.ReactNode;
}

export function PortalRoleGuard({
  portalName,
  allowedRoles,
  requiredHint,
  signInHref,
  forceEnforce = false,
  children,
}: PortalRoleGuardProps) {
  const isTest = isUnitTestEnv();
  const [resolvedSignInHref, setResolvedSignInHref] = useState(signInHref || '/auth/signin');
  const [authState, setAuthState] = useState<'checking' | 'authorized' | 'unauthorized'>(() =>
    isTest && !forceEnforce ? 'authorized' : 'checking'
  );

  useEffect(() => {
    if (
      !signInHref &&
      typeof window !== 'undefined' &&
      window.location.pathname.startsWith('/secure/admin')
    ) {
      setResolvedSignInHref('/secure/admin/signin');
    }
  }, [signInHref]);

  useEffect(() => {
    if (isTest && !forceEnforce) {
      setAuthState('authorized');
      return;
    }

    const isAdminPortal = allowedRoles.includes('admin');
    const { token, user } = isAdminPortal ? getStoredAdminAuth() : getStoredAuth();
    const role = user?.role || '';
    if (token && allowedRoles.includes(role)) {
      setAuthState('authorized');
    } else {
      setAuthState('unauthorized');
    }
  }, [allowedRoles, forceEnforce, isTest]);

  if (authState === 'checking') {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-slate-600 text-xs font-mono font-bold">
        Verifying {portalName} credentials...
      </div>
    );
  }

  if (authState === 'unauthorized') {
    return (
      <div
        data-testid="portal-role-guard-blocked"
        className="min-h-screen bg-slate-50 text-slate-900 flex items-center justify-center p-6"
      >
        <div className="w-full max-w-md rounded-3xl bg-white border border-slate-200 shadow-sm p-6 space-y-5 text-center">
          <div className="w-12 h-12 rounded-2xl bg-orange-50 border border-orange-200 flex items-center justify-center mx-auto text-[#FF5722]">
            <ShieldAlert className="w-6 h-6" />
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#FF5722]">
              Protected Bayniks Workspace
            </p>
            <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
              {portalName} Access Restricted
            </h1>
            <p className="text-xs text-slate-600 leading-relaxed">{requiredHint}</p>
          </div>

          <div className="flex flex-col gap-2.5 pt-1">
            <Link
              href={resolvedSignInHref}
              className="w-full py-3.5 px-5 rounded-2xl bg-[#18181B] hover:bg-black text-white font-bold text-xs flex items-center justify-center gap-2 transition"
            >
              <span>Sign In with Authorized Account</span>
              <ArrowRight className="w-4 h-4 text-[#FF5722]" />
            </Link>
            {process.env.NEXT_PUBLIC_PORTAL_MODE !== 'admin' && (
              <Link
                href="/"
                className="w-full py-3 px-5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center justify-center gap-1.5 transition"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Return to Customer Home</span>
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

