import React from 'react';
import fs from 'fs';
import path from 'path';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { CustomerDesktopGate } from '../components/CustomerDesktopGate';
import { MobileBottomNav } from '../components/MobileBottomNav';
import { MobileCustomerHome } from '../components/MobileCustomerHome';
import { ResponsiveSignInShell } from '../components/auth/ResponsiveSignInShell';

let mockPathname = '/';

vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
  }),
}));

describe('Customer Desktop Removal & Tablet-Shows-Mobile Parity', () => {
  beforeEach(() => {
    mockPathname = '/';
  });

  it('1. CustomerDesktopGate shows Mobile-only splash gate on xl (>= 1280px) and mobile/tablet shell below xl', () => {
    const { container } = render(
      <CustomerDesktopGate>
        <div data-testid="app-child">Mobile & Tablet UI</div>
      </CustomerDesktopGate>
    );

    const mobileTabletShell = screen.getByTestId('customer-mobile-tablet-shell');
    const desktopGate = screen.getByTestId('customer-desktop-gate');

    expect(mobileTabletShell.className).toContain('xl:hidden');
    expect(desktopGate.className).toContain('hidden');
    expect(desktopGate.className).toContain('xl:flex');

    expect(screen.getByText('BAYNIKS')).toBeInTheDocument();
    expect(screen.getByText('DISPATCH')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Mobile only for now/i })).toBeInTheDocument();
    expect(
      screen.getByText(/You can't use this app from desktop yet\. Please continue on your mobile device\./i)
    ).toBeInTheDocument();
    expect(container.querySelector('[data-testid="app-child"]')).not.toBeNull();
  });

  it('2. CustomerDesktopGate bypasses desktop restriction for /admin, /secure/admin, /secure/admin/signin, and /vendor portals', () => {
    mockPathname = '/admin';
    const { rerender } = render(
      <CustomerDesktopGate>
        <div data-testid="portal-child">Admin Console</div>
      </CustomerDesktopGate>
    );
    expect(screen.queryByTestId('customer-desktop-gate')).toBeNull();
    expect(screen.getByTestId('portal-child')).toBeInTheDocument();

    mockPathname = '/secure/admin';
    rerender(
      <CustomerDesktopGate>
        <div data-testid="portal-child">Secure Admin Console</div>
      </CustomerDesktopGate>
    );
    expect(screen.queryByTestId('customer-desktop-gate')).toBeNull();
    expect(screen.getByTestId('portal-child')).toBeInTheDocument();

    mockPathname = '/secure/admin/signin';
    rerender(
      <CustomerDesktopGate>
        <div data-testid="portal-child">Secure Admin Sign In</div>
      </CustomerDesktopGate>
    );
    expect(screen.queryByTestId('customer-desktop-gate')).toBeNull();
    expect(screen.getByTestId('portal-child')).toBeInTheDocument();

    mockPathname = '/vendor';
    rerender(
      <CustomerDesktopGate>
        <div data-testid="portal-child">Vendor Portal</div>
      </CustomerDesktopGate>
    );
    expect(screen.queryByTestId('customer-desktop-gate')).toBeNull();
    expect(screen.getByTestId('portal-child')).toBeInTheDocument();

    const webRoot = path.resolve(__dirname, '..');
    expect(fs.existsSync(path.join(webRoot, 'app/secure/admin/layout.tsx'))).toBe(true);
    expect(fs.existsSync(path.join(webRoot, 'app/secure/admin/page.tsx'))).toBe(true);
    expect(fs.existsSync(path.join(webRoot, 'app/secure/admin/signin/page.tsx'))).toBe(true);
  });

  it('3. Deleted customer desktop files no longer exist and app/page.tsx uses mobile/tablet views only', () => {
    const webRoot = path.resolve(__dirname, '..');
    expect(fs.existsSync(path.join(webRoot, 'components/CustomerDashboard.tsx'))).toBe(false);
    expect(fs.existsSync(path.join(webRoot, 'components/DesktopHeader.tsx'))).toBe(false);
    expect(fs.existsSync(path.join(webRoot, 'components/DesktopSidebar.tsx'))).toBe(false);
    expect(fs.existsSync(path.join(webRoot, 'components/BookingMap.tsx'))).toBe(false);

    const homePageSrc = fs.readFileSync(path.join(webRoot, 'app/page.tsx'), 'utf8');
    expect(homePageSrc).not.toContain('DesktopSidebar');
    expect(homePageSrc).not.toContain('DesktopHeader');
    expect(homePageSrc).not.toContain('CustomerDashboard');
    expect(homePageSrc).not.toContain('BookingMap');
  });

  it('4. Tablet viewports (e.g. 1024px) render MobileBottomNav, ResponsiveSignInShell, and MobileCustomerMap without hiding at lg', () => {
    const matchMediaMock = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('1024px') ? true : false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: matchMediaMock,
    });

    const { container } = render(
      <>
        <MobileCustomerHome />
        <MobileBottomNav activeTab="dashboard" onSelectTab={vi.fn()} />
        <ResponsiveSignInShell />
      </>
    );

    const nav = container.querySelector('nav');
    expect(nav?.className).toContain('xl:hidden');
    expect(nav?.className).not.toContain('lg:hidden');

    // Tablet 1024px keeps the mobile map mounted (only >= 1280px skips map mount)
    expect(screen.getByTestId('mobile-fallback-map')).toBeInTheDocument();
    expect(matchMediaMock).toHaveBeenCalledWith('(min-width: 1280px)');
  });

  it('5. CustomerDesktopGate bypasses desktop restriction on / when NEXT_PUBLIC_PORTAL_MODE=admin', () => {
    const prev = process.env.NEXT_PUBLIC_PORTAL_MODE;
    process.env.NEXT_PUBLIC_PORTAL_MODE = 'admin';
    try {
      mockPathname = '/';
      render(
        <CustomerDesktopGate>
          <div data-testid="admin-standalone-child">Standalone Admin Portal</div>
        </CustomerDesktopGate>
      );
      expect(screen.queryByTestId('customer-desktop-gate')).toBeNull();
      expect(screen.getByTestId('admin-standalone-child')).toBeInTheDocument();
    } finally {
      if (prev === undefined) {
        delete process.env.NEXT_PUBLIC_PORTAL_MODE;
      } else {
        process.env.NEXT_PUBLIC_PORTAL_MODE = prev;
      }
    }
  });

  it('6. app/page.tsx renders AdminCommandCenterPage directly when NEXT_PUBLIC_PORTAL_MODE=admin', () => {
    const webRoot = path.resolve(__dirname, '..');
    const homePageSrc = fs.readFileSync(path.join(webRoot, 'app/page.tsx'), 'utf8');
    expect(homePageSrc).toContain("process.env.NEXT_PUBLIC_PORTAL_MODE === 'admin'");
    expect(homePageSrc).toContain('<AdminCommandCenterPage />');
  });
});

