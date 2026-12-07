// @vitest-environment jsdom
import React from 'react';
import fs from 'fs';
import path from 'path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MobileBottomNav } from '../components/MobileBottomNav';
import { FullMapScreen } from '../components/FullMapScreen';
import { RiderNavigationDrawer } from '../components/RiderNavigationDrawer';
import { RiderSettingsScreen } from '../components/RiderSettingsScreen';
import { useRiderStore } from '../store/riderStore';
import { BAYNIKS_RIDER_APP_VERSION, resolveLagosCorridorLabel } from '../utils/appConfig';

describe('Stage R9: Rider UI Visual Fixes & Complete Delivery Terminology Unification', () => {
  beforeEach(() => {
    useRiderStore.setState({
      riderStatus: 'available',
      tripPhase: 'idle',
      activeOrder: null,
      toastMessage: null,
      riderName: 'Tariq Danladi',
      plateNumber: 'KJA-921BD',
      currentLocation: { lat: 6.5933, lng: 3.3421 },
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('purges all legacy taxi, passenger, EU banking, and stale version strings across all Rider components', () => {
    const componentsDir = path.resolve(__dirname, '../components');
    const collectTsxFiles = (dir: string): string[] => {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      return entries.flatMap((entry) => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return collectTsxFiles(full);
        return entry.name.endsWith('.tsx') ? [full] : [];
      });
    };

    const files = collectTsxFiles(componentsDir);
    expect(files.length).toBeGreaterThan(10);

    const forbiddenPatterns = [
      /Bayniks Driver/i,
      /Driver Score/i,
      /Driver Portal/i,
      /Driver's/i,
      /Toyota Corolla/i,
      /DA\.44\.1/i,
      /\bIBAN\b/,
      /BIC\/SWIFT/i,
      /regstep4_/i,
      /Ride history/i,
      /Trip history/i,
      /Scheduled rides/i,
      /Get passenger app/i,
      /Want to request a trip\?/i,
      />Rides</,
      /aria-label="Rides"/i,
    ];

    for (const file of files) {
      const rawSrc = fs.readFileSync(file, 'utf8');
      const codeWithoutComments = rawSrc
        .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*$/gm, '')
        .replace(/^import\s+.*$/gm, '');
      for (const regex of forbiddenPatterns) {
        expect(codeWithoutComments, `${path.basename(file)} matched forbidden pattern ${regex}`).not.toMatch(
          regex
        );
      }
      // Verify rendered JSX text has zero 'Passenger' occurrences (allow internal prop/identifier names)
      const renderedTextOnly = codeWithoutComments
        .replace(/data-testid="[^"]*"/g, '')
        .replace(
          /\b(RatePassengerModalProps|RatePassengerModal|isRatePassengerOpen|setIsRatePassengerOpen|ratePassenger|passengerName|passengerPhone)\b/g,
          ''
        );
      expect(renderedTextOnly, `${path.basename(file)} contains Passenger text`).not.toMatch(
        />[^<{}]*Passenger[^<{}]*<|'\s*[^']*Passenger[^']*'|"\s*[^"]*Passenger[^"]*"/
      );
    }

    const storeSrc = fs.readFileSync(path.resolve(__dirname, '../store/riderStore.ts'), 'utf8');
    expect(storeSrc).not.toMatch(/Toyota Corolla/i);
  });

  it('replaces sr-only QR center button with visible Quick QR control and renames Rides tab to Deliveries', () => {
    render(
      <MobileBottomNav onSelectTab={() => {}} onOpenQr={() => {}} />
    );

    const qrBtn = screen.getByTestId('nav-center-qr-orb');
    expect(qrBtn.className).not.toContain('sr-only');
    expect(qrBtn.className).not.toContain('pointer-events-none');
    expect(qrBtn.getAttribute('aria-label')).toBe('Quick QR & Handover Scanner');

    const deliveriesTab = screen.getByRole('button', { name: 'Deliveries' });
    expect(deliveriesTab).toBeDefined();
    expect(deliveriesTab.textContent).toContain('Deliveries');
    expect(screen.queryByRole('button', { name: 'Rides' })).toBeNull();
  });

  it('positions MobileToast below top header (top-16 / 64px) to prevent Menu/Online/Search occlusion', () => {
    const toastSrc = fs.readFileSync(path.resolve(__dirname, '../components/MobileToast.tsx'), 'utf8');
    const cssSrc = fs.readFileSync(path.resolve(__dirname, '../index.css'), 'utf8');

    expect(toastSrc).toContain('!top-16');
    expect(cssSrc).toMatch(/\.mobile-toast[\s\S]*top:\s*64px;/);
  });

  it('synchronizes FullMapScreen corridor labels dynamically with rider GPS and keeps surge pins inside 390px bounds', () => {
    render(<FullMapScreen isOpen={true} onClose={() => {}} />);

    expect(resolveLagosCorridorLabel({ lat: 6.5933, lng: 3.3421 }).cityLabel).toBe(
      'Ikeja • Lagos Mainland'
    );
    expect(resolveLagosCorridorLabel({ lat: 6.5095, lng: 3.3711 }).cityLabel).toBe(
      'Yaba • Lagos Mainland'
    );
    expect(resolveLagosCorridorLabel({ lat: 6.4281, lng: 3.4219 }).cityLabel).toBe(
      'Victoria Island / Lekki'
    );

    expect(screen.getByText('Ikeja • Lagos Mainland')).toBeDefined();

    const fullMapSrc = fs.readFileSync(path.resolve(__dirname, '../components/FullMapScreen.tsx'), 'utf8');
    expect(fullMapSrc).toContain('!static !transform-none');
    expect(fullMapSrc).toContain('right-16 flex flex-wrap');
  });

  it('synchronizes app version constant and live plate across Navigation Drawer and Settings', () => {
    render(
      <RiderNavigationDrawer isOpen={true} onClose={() => {}} onSelectView={() => {}} />
    );
    expect(screen.getByText(/KJA-921BD/)).toBeDefined();
    expect(screen.getByText('Courier Score')).toBeDefined();
    expect(screen.getByText('Delivery history')).toBeDefined();
    expect(screen.getByText('Scheduled deliveries')).toBeDefined();
    expect(screen.getByText('Courier Portal')).toBeDefined();

    render(<RiderSettingsScreen onOpenKyc={() => {}} onOpenSupport={() => {}} />);
    expect(screen.getByText(`App version ${BAYNIKS_RIDER_APP_VERSION}`)).toBeDefined();
  });
});
