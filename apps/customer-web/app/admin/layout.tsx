import type { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
  title: 'BAYNIKS Admin — Command Center',
  description:
    'Real-time dispatch telemetry, KYC approval, finance reconciliation, and fleet operations for BAYNIKS Logistics.',
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
