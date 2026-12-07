import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { VerifyOtpView } from '../../../components/auth/VerifyOtpView';
import { MobileVerifyOtpView } from '../../../components/auth/MobileVerifyOtpView';

export const metadata: Metadata = {
  title: 'Verify Phone via OTP — Bayniks Express Logistics',
  description: 'Enter the 4-digit verification code sent to your WhatsApp or SMS.',
};

export default function VerifyOtpPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen w-full bg-white flex items-center justify-center text-zinc-500 text-xs font-mono">
          <span>Loading verification...</span>
        </div>
      }
    >
      <div className="lg:hidden">
        <MobileVerifyOtpView />
      </div>
      <div className="hidden lg:block">
        <VerifyOtpView />
      </div>
    </Suspense>
  );
}
