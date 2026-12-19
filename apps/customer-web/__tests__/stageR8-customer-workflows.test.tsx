import React from 'react';
import fs from 'fs';
import path from 'path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ActiveDeliveriesView } from '../components/ActiveDeliveriesView';
import { ScheduleDeliveryView } from '../components/ScheduleDeliveryView';
import { SavedAddressesView } from '../components/SavedAddressesView';
import { ProfileSettingsView } from '../components/ProfileSettingsView';
import { ThemeProvider } from '../components/ThemeProvider';

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
  }),
}));

vi.mock('socket.io-client', () => ({
  io: () => ({
    on: vi.fn(),
    emit: vi.fn(),
    disconnect: vi.fn(),
  }),
}));

describe('Stage R8: Live Deliveries, Schedule, Saved Addresses, Profile Persistence & Nav', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem('auth_token', 'jwt-r8-customer');
    localStorage.setItem(
      'bayniks_user',
      JSON.stringify({ fullName: 'Amaka Okafor', phone: '+2348011223344', email: 'amaka@bayniks.ng' })
    );
    mockPush.mockClear();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('1. ActiveDeliveriesView & ShipmentHistoryView contain zero Jakarta/Surabaya fixtures and hydrate live orders', async () => {
    const activeSrc = fs.readFileSync(path.resolve(process.cwd(), 'components/ActiveDeliveriesView.tsx'), 'utf-8');
    const historySrc = fs.readFileSync(path.resolve(process.cwd(), 'components/ShipmentHistoryView.tsx'), 'utf-8');
    expect(activeSrc).not.toMatch(/Jakarta|Surabaya/i);
    expect(historySrc).not.toMatch(/Jakarta|Surabaya|Ponorogo|Lombok/i);

    global.fetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          orders: [
            {
              _id: 'ord-r8-live-1',
              trackingCode: 'LGS-R8100',
              status: 'in_transit',
              vehicleType: 'bike',
              estimatedDistanceKm: 6.5,
              totalFareKobo: 240000,
              assignedRider: {
                fullName: 'Sadiq Yusuf',
                phone: '+2348055599900',
                plateNumber: 'KJA-777-Z',
                vehicleType: 'bike',
                rating: 4.92,
              },
              pickup: {
                address: 'Allen Avenue, Ikeja',
                landmark: 'Opposite Alade Market',
                location: { lat: 6.6018, lng: 3.3515 },
                contactName: 'Amaka Okafor',
                pickupPin: '6192',
              },
              stops: [
                {
                  recipientName: 'Chidi Eze',
                  dropoffAddress: 'Marina Hub, Lagos Island',
                  dropoffLandmark: 'CMS Terminal',
                  packageDescription: 'Audit Docs',
                },
              ],
            },
          ],
        }),
        { status: 200 }
      );
    }) as any;

    render(
      <ThemeProvider>
        <ActiveDeliveriesView />
      </ThemeProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Sadiq Yusuf')).toBeDefined();
      expect(screen.getByText(/OTP: 6192/i)).toBeDefined();
    });
    expect(screen.queryByText('Tariq Danladi')).toBeNull();
  });

  it('2. ScheduleDeliveryView walks route -> time -> details with scheduledFor draft & mobile nav clearance', async () => {
    global.fetch = vi.fn().mockResolvedValue(new Response('{}', { status: 200 })) as any;
    sessionStorage.clear();

    const { container } = render(
      <ThemeProvider>
        <ScheduleDeliveryView />
      </ThemeProvider>
    );

    expect(container.firstElementChild?.className).toContain('pb-28');
    expect(screen.getByTestId('schedule-dropoff-search-input')).toBeDefined();

    fireEvent.click(screen.getByText('Onigbongbo'));
    expect(screen.getByTestId('schedule-datetime-card')).toBeDefined();

    fireEvent.click(screen.getByTestId('schedule-time-picker-btn'));
    fireEvent.click(screen.getByRole('button', { name: '14:00' }));
    fireEvent.click(screen.getByTestId('schedule-time-ok'));

    fireEvent.click(screen.getByTestId('schedule-continue-btn'));
    fireEvent.click(screen.getByRole('button', { name: /Continue to Scheduled Checkout/i }));

    await waitFor(() => {
      const rawDraft = sessionStorage.getItem('bayniks-active-draft-shipment');
      expect(rawDraft).not.toBeNull();
      const draft = JSON.parse(rawDraft!);
      expect(draft.scheduledFor).toBeDefined();
    });
  });

  it('3. SavedAddressesView loads from GET /api/v1/users/addresses, creates address via POST, and prefills booking sessionStorage', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/v1/users/addresses') && (!init || !init.method || init.method === 'GET')) {
        return new Response(
          JSON.stringify({
            addresses: [
              {
                _id: 'addr-db-1',
                label: 'Ikeja HQ',
                category: 'work',
                address: 'Otigba Street, Ikeja',
                landmark: 'Opposite Slot Gate',
                contactName: 'Amaka Okafor',
                contactPhone: '+2348011223344',
                isDefault: true,
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/api/v1/users/addresses') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            addresses: [
              {
                _id: 'addr-db-1',
                label: 'Ikeja HQ',
                category: 'work',
                address: 'Otigba Street, Ikeja',
                landmark: 'Opposite Slot Gate',
                contactName: 'Amaka Okafor',
                contactPhone: '+2348011223344',
                isDefault: true,
              },
              {
                _id: 'addr-db-2',
                label: 'VI Hub',
                category: 'depot',
                address: 'Adeola Odeku, VI',
                landmark: 'Beside Zenith HQ',
                contactName: 'Amaka Okafor',
                contactPhone: '+2348011223344',
                isDefault: false,
              },
            ],
          }),
          { status: 201 }
        );
      }
      return new Response('{}', { status: 200 });
    });
    global.fetch = fetchMock as any;

    render(
      <ThemeProvider>
        <SavedAddressesView />
      </ThemeProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Ikeja HQ')).toBeDefined();
    });

    fireEvent.click(screen.getByRole('button', { name: /Add New Address/i }));
    fireEvent.change(screen.getByLabelText(/Location Nickname/i), { target: { value: 'VI Hub' } });
    fireEvent.change(screen.getByLabelText(/Street Address & Lagos Corridor/i), {
      target: { value: 'Adeola Odeku, VI' },
    });
    fireEvent.change(screen.getByLabelText(/Nigerian Landmark/i), {
      target: { value: 'Beside Zenith HQ' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Address to Book/i }));

    await waitFor(() => {
      expect(screen.getByText('VI Hub')).toBeDefined();
    });

    fireEvent.click(screen.getAllByRole('button', { name: /Send from here/i })[0]!);
    expect(sessionStorage.getItem('bayniks-prefill-shipment')).toContain('Otigba Street, Ikeja');
    expect(mockPush).toHaveBeenCalledWith('/shipment/new');
  });

  it('4. ProfileSettingsView uses semantic buttons, omits fake badges, hydrates /auth/me, and saves via PATCH /auth/me', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/v1/auth/me') && init?.method === 'PATCH') {
        const parsed = JSON.parse(String(init.body || '{}'));
        return new Response(
          JSON.stringify({
            user: {
              fullName: parsed.fullName,
              phone: '+2348011223344',
              email: parsed.email || 'amaka@bayniks.ng',
              businessName: parsed.businessName,
            },
          }),
          { status: 200 }
        );
      }
      if (url.includes('/api/v1/auth/me')) {
        return new Response(
          JSON.stringify({
            user: {
              fullName: 'Amaka Hydrated',
              phone: '+2348011223344',
              email: 'amaka.hydrated@bayniks.ng',
              businessName: 'Amaka Logistics Ltd',
              savedAddresses: [{ _id: '1' }],
            },
            wallet: { balanceKobo: 125000 },
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ orders: [], notifications: [] }), { status: 200 });
    });
    global.fetch = fetchMock as any;

    render(
      <ThemeProvider>
        <ProfileSettingsView />
      </ThemeProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Amaka Hydrated')).toBeDefined();
      expect(screen.getByText('₦1,250.00')).toBeDefined();
    });

    // No hardcoded mock card or badges in live mode
    expect(screen.queryByText(/Mastercard •••• 4022/i)).toBeNull();
    expect(screen.queryByText('2 Live')).toBeNull();

    // Account menu item is a real accessible <button>
    const activeBtn = screen.getByRole('button', { name: /Active Deliveries/i });
    expect(activeBtn.tagName).toBe('BUTTON');

    // Open Edit tab -> hydrated name must appear in input (no race!) -> save via PATCH
    fireEvent.click(screen.getByRole('button', { name: /^Edit$/i }));
    const nameInput = screen.getByLabelText(/Full Name/i) as HTMLInputElement;
    expect(nameInput.value).toBe('Amaka Hydrated');

    fireEvent.change(nameInput, { target: { value: 'Amaka Updated' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/v1/auth/me',
        expect.objectContaining({ method: 'PATCH' })
      );
      expect(screen.getByText('Amaka Updated')).toBeDefined();
    });
  });

  it('5. app/page.tsx renders SavedAddressesView branch when saved_addresses tab is active', () => {
    const pageSrc = fs.readFileSync(path.resolve(process.cwd(), 'app/page.tsx'), 'utf-8');
    expect(pageSrc).toContain("activeTab === 'saved_addresses'");
    expect(pageSrc).toContain('<SavedAddressesView');
  });
});

