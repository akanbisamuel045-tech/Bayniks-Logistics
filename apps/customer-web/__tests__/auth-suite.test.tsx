import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { SignInView } from '../components/auth/SignInView';
import { SignUpView } from '../components/auth/SignUpView';
import { VerifyOtpView } from '../components/auth/VerifyOtpView';
import { PortalRoleGuard } from '../components/auth/PortalRoleGuard';
import { saveStoredAuth, clearStoredAuth } from '../lib/runtime';
import {
  normalizeNigerianPhone,
  formatNigerianPhoneDisplay,
  evaluatePasswordStrength,
} from '../components/auth/auth-utils';
import { ThemeProvider } from '../components/ThemeProvider';

// Mock Next.js navigation
const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
  }),
  useSearchParams: () => ({
    get: (key: string) => (key === 'phone' ? '+2348123456789' : null),
  }),
}));

describe('Stage 3: Authentication Suite (SignIn, SignUp & 6-Digit OTP)', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    mockPush.mockClear();
    clearStoredAuth();
    global.fetch = originalFetch;
    vi.useRealTimers();
  });

  describe('1. Nigerian Auth & Phone Normalization Utilities', () => {
    it('normalizes local Nigerian phone formats to E.164 (+234...) correctly', () => {
      expect(normalizeNigerianPhone('08012345678')).toBe('+2348012345678');
      expect(normalizeNigerianPhone('2348123456789')).toBe('+2348123456789');
      expect(normalizeNigerianPhone('+234 809 999 1122')).toBe('+2348099991122');
    });

    it('formats phone numbers for clear visual display with spaces', () => {
      expect(formatNigerianPhoneDisplay('+2348123456789')).toBe('+234 812 345 6789');
    });

    it('calculates progressive password strength scores', () => {
      expect(evaluatePasswordStrength('').score).toBe(0);
      expect(evaluatePasswordStrength('short').score).toBe(0);
      expect(evaluatePasswordStrength('password123').score).toBe(2);
      expect(evaluatePasswordStrength('LagosExpress2026!').score).toBe(4);
    });
  });

  describe('2. SignInView Component', () => {
    it('renders phone input by default and allows switching to email tab', () => {
      render(
        <ThemeProvider>
          <SignInView />
        </ThemeProvider>
      );

      expect(screen.getByLabelText(/mobile phone number/i)).toBeDefined();

      const emailTab = screen.getByRole('button', { name: /email address/i });
      fireEvent.click(emailTab);

      expect(screen.getByLabelText(/email address/i)).toBeDefined();
    });

    it('toggles password visibility between masked and plain text', () => {
      render(
        <ThemeProvider>
          <SignInView />
        </ThemeProvider>
      );

      const passwordInput = screen.getByLabelText(/^password/i) as HTMLInputElement;
      expect(passwordInput.type).toBe('password');

      const toggleBtn = screen.getByRole('button', { name: /show password/i });
      fireEvent.click(toggleBtn);

      expect(passwordInput.type).toBe('text');
    });

    it('executes onSuccess callback or router push on sign in form submission', async () => {
      vi.useFakeTimers();
      const onSuccessMock = vi.fn();

      render(
        <ThemeProvider>
          <SignInView onSuccess={onSuccessMock} />
        </ThemeProvider>
      );

      const submitBtn = screen.getByRole('button', { name: /sign in to account/i });
      fireEvent.click(submitBtn);

      act(() => {
        vi.advanceTimersByTime(500);
      });

      expect(onSuccessMock).toHaveBeenCalledTimes(1);
    });

    it('navigates to signup on register link click', () => {
      render(
        <ThemeProvider>
          <SignInView />
        </ThemeProvider>
      );

      const registerBtn = screen.getByRole('button', { name: /register/i });
      fireEvent.click(registerBtn);

      expect(mockPush).toHaveBeenCalledWith('/auth/signup');
    });
  });

  describe('3. SignUpView Component', () => {
    it('shows business name field when Business Pro account type is selected', () => {
      render(
        <ThemeProvider>
          <SignUpView />
        </ThemeProvider>
      );

      expect(screen.queryByLabelText(/business \/ store brand name/i)).toBeNull();

      const businessBtn = screen.getByRole('button', { name: /business pro/i });
      fireEvent.click(businessBtn);

      expect(screen.getByLabelText(/business \/ store brand name/i)).toBeDefined();
    });

    it('updates password strength indicator dynamically on input', () => {
      render(
        <ThemeProvider>
          <SignUpView />
        </ThemeProvider>
      );

      const passwordInput = screen.getByLabelText(/create secure password/i);
      fireEvent.change(passwordInput, { target: { value: 'Lagos2026!Secure' } });

      expect(screen.getByText(/Very Strong/i)).toBeDefined();
    });

    it('validates terms and proceeds to OTP verification with normalized phone', () => {
      const onProceedMock = vi.fn();

      render(
        <ThemeProvider>
          <SignUpView onProceedToOtp={onProceedMock} />
        </ThemeProvider>
      );

      const phoneInput = screen.getByLabelText(/mobile phone/i);
      fireEvent.change(phoneInput, { target: { value: '08123456789' } });

      const submitBtn = screen.getByRole('button', { name: /continue to phone verification/i });
      fireEvent.click(submitBtn);

      expect(onProceedMock).toHaveBeenCalledWith('+2348123456789');
    });

    it('allows selecting Email OTP verification on SignUpView and dispatches request-otp with channel: email', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ message: 'Registered' }),
      });
      global.fetch = fetchMock as any;

      render(
        <ThemeProvider>
          <SignUpView />
        </ThemeProvider>
      );

      fireEvent.click(screen.getByTestId('signup-verify-email'));
      const submitBtn = screen.getByRole('button', { name: /continue to email verification/i });
      await act(async () => {
        fireEvent.click(submitBtn);
      });

      expect(fetchMock).toHaveBeenCalledWith(
        '/api/v1/auth/register',
        expect.objectContaining({ method: 'POST' })
      );
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/v1/auth/request-otp',
        expect.objectContaining({
          method: 'POST',
          body: expect.stringContaining('"channel":"email"'),
        })
      );
      expect(mockPush).toHaveBeenCalledWith(
        expect.stringContaining('channel=email')
      );
    });
  });

  describe('4. VerifyOtpView Component (6-Digit Backend Contract)', () => {
    it('renders 6 digit inputs and target phone display', () => {
      render(
        <ThemeProvider>
          <VerifyOtpView initialPhone="+2348123456789" />
        </ThemeProvider>
      );

      expect(screen.getByText(/\+234 812 345 6789/i)).toBeDefined();
      expect(screen.getByLabelText('OTP Digit 1')).toBeDefined();
      expect(screen.getByLabelText('OTP Digit 2')).toBeDefined();
      expect(screen.getByLabelText('OTP Digit 3')).toBeDefined();
      expect(screen.getByLabelText('OTP Digit 4')).toBeDefined();
      expect(screen.getByLabelText('OTP Digit 5')).toBeDefined();
      expect(screen.getByLabelText('OTP Digit 6')).toBeDefined();
    });

    it('submits 6-digit OTP to backend and stores access + refresh tokens', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          accessToken: 'cust-access-123',
          refreshToken: 'cust-refresh-456',
          user: { id: 'u-1', fullName: 'Amina', phone: '+2348123456789', role: 'customer', isVerified: true },
        }),
      });
      global.fetch = fetchMock as any;
      const onSuccessMock = vi.fn();

      render(
        <ThemeProvider>
          <VerifyOtpView initialPhone="+2348123456789" onSuccess={onSuccessMock} />
        </ThemeProvider>
      );

      const vals = ['1', '2', '3', '4', '5', '6'];
      await act(async () => {
        vals.forEach((v, idx) => {
          fireEvent.change(screen.getByLabelText(`OTP Digit ${idx + 1}`), { target: { value: v } });
        });
      });

      await vi.waitFor(() => {
        expect(onSuccessMock).toHaveBeenCalledTimes(1);
      });
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/v1/auth/verify-otp',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ phone: '+2348123456789', otp: '123456' }),
        })
      );
      expect(localStorage.getItem('auth_token')).toBe('cust-access-123');
      expect(localStorage.getItem('bayniks_refresh_token')).toBe('cust-refresh-456');
    });

    it('handles clipboard paste of full 6-digit OTP code', () => {
      vi.useFakeTimers();
      render(
        <ThemeProvider>
          <VerifyOtpView initialPhone="+2348123456789" />
        </ThemeProvider>
      );

      const digit1 = screen.getByLabelText('OTP Digit 1') as HTMLInputElement;
      const digit6 = screen.getByLabelText('OTP Digit 6') as HTMLInputElement;

      fireEvent.paste(digit1, {
        clipboardData: {
          getData: () => '918273',
        },
      });

      expect(digit1.value).toBe('9');
      expect(digit6.value).toBe('3');

      act(() => {
        vi.advanceTimersByTime(1000);
      });
      vi.useRealTimers();
    });

    it('switches to Email OTP channel and calls request-otp with channel: email', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ message: 'OTP sent', channel: 'email' }),
      });
      global.fetch = fetchMock as any;

      render(
        <ThemeProvider>
          <VerifyOtpView initialPhone="+2348123456789" initialEmail="amina@bayniks.ng" />
        </ThemeProvider>
      );

      const emailToggleBtn = screen.getByRole('button', { name: /send code to email instead/i });
      await act(async () => {
        fireEvent.click(emailToggleBtn);
      });

      expect(fetchMock).toHaveBeenCalledWith(
        '/api/v1/auth/request-otp',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            phone: '+2348123456789',
            channel: 'email',
            email: 'amina@bayniks.ng',
          }),
        })
      );
    });
  });

  describe('5. Stage R1 Contracts (Email Login, Vendor Role SignUp & Portal Role Guard)', () => {
    it('sends { email, password } on email sign-in and saves vendor role on Business Pro signup', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          accessToken: 'vendor-access-jwt',
          refreshToken: 'vendor-refresh-jwt',
          user: { id: 'v-1', fullName: 'Lekki Electronics', role: 'vendor' },
        }),
      });
      global.fetch = fetchMock as any;

      const onSuccess = vi.fn();
      const { unmount } = render(
        <ThemeProvider>
          <SignInView onSuccess={onSuccess} />
        </ThemeProvider>
      );

      fireEvent.click(screen.getByRole('button', { name: /email address/i }));
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /sign in to account/i }));
      });

      await vi.waitFor(() => expect(onSuccess).toHaveBeenCalled());
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/v1/auth/login',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            email: 'kainul.merchant@bayniks.com',
            password: 'LagosExpress2026!',
          }),
        })
      );
      unmount();

      const onProceed = vi.fn();
      render(
        <ThemeProvider>
          <SignUpView onProceedToOtp={onProceed} />
        </ThemeProvider>
      );
      fireEvent.click(screen.getByRole('button', { name: /business pro/i }));
      fireEvent.change(screen.getByLabelText(/business \/ store brand name/i), {
        target: { value: 'Lekki Store' },
      });
      fireEvent.change(screen.getByLabelText(/mobile phone/i), {
        target: { value: '08123456789' },
      });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /continue to phone verification/i }));
      });

      await vi.waitFor(() => expect(onProceed).toHaveBeenCalledWith('+2348123456789'));
      const registerCall = fetchMock.mock.calls.find(([u]) => String(u) === '/api/v1/auth/register');
      expect(JSON.parse(String(registerCall?.[1]?.body)).role).toBe('vendor');
    });

    it('blocks unauthorized or customer-role sessions on protected Vendor/Admin portals', () => {
      saveStoredAuth('cust-jwt', { id: 'u1', role: 'customer', fullName: 'Customer' });

      const { rerender } = render(
        <PortalRoleGuard
          portalName="Admin Command Center"
          allowedRoles={['admin', 'fleet_owner']}
          requiredHint="Admin only"
          forceEnforce={true}
        >
          <div>Sensitive Admin Content</div>
        </PortalRoleGuard>
      );

      expect(screen.getByTestId('portal-role-guard-blocked')).toBeDefined();
      expect(screen.queryByText('Sensitive Admin Content')).toBeNull();

      saveStoredAuth('admin-jwt', { id: 'a1', role: 'admin', fullName: 'Super Admin' });
      rerender(
        <PortalRoleGuard
          portalName="Admin Command Center"
          allowedRoles={['admin', 'fleet_owner']}
          requiredHint="Admin only"
          forceEnforce={true}
        >
          <div>Sensitive Admin Content</div>
        </PortalRoleGuard>
      );
      expect(screen.getByText('Sensitive Admin Content')).toBeDefined();
    });
  });
});

