import type { Metadata, Viewport } from 'next';
import React from 'react';
import './globals.css';
import { ServiceWorkerRegister } from '../components/ServiceWorkerRegister';
import { ThemeProvider } from '../components/ThemeProvider';
import { CustomerDesktopGate } from '../components/CustomerDesktopGate';

export const viewport: Viewport = {
  themeColor: '#FF6D1F',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  title:
    process.env.NEXT_PUBLIC_PORTAL_MODE === 'admin'
      ? 'BAYNIKS Admin — Command Center'
      : 'Bayniks Express Logistics — Sub-Second Real-Time Fleet & Deliveries',
  description:
    'Enterprise motorcycle dispatch, parcel routing, live telemetry, and anti-fraud PIN escrow across Lagos State.',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Bayniks',
  },
  icons: {
    icon: '/icons/icon-192.png',
    apple: '/icons/icon-192.png',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <link rel="manifest" href="/manifest.json" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Space+Grotesk:wght@600;700&display=swap"
          rel="stylesheet"
        />
        <meta name="theme-color" content="#FF6D1F" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
      </head>
      <body className="bg-white text-slate-900 font-sans min-h-screen antialiased selection:bg-bayniks-orange selection:text-white">
        <ThemeProvider>
          <ServiceWorkerRegister />
          <CustomerDesktopGate>{children}</CustomerDesktopGate>
        </ThemeProvider>
      </body>
    </html>
  );
}
