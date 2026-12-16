// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { RiderLandingScreen } from '../components/RiderLandingScreen';
import { RiderAuthModal } from '../components/RiderAuthModal';
import { RiderSettingsScreen } from '../components/RiderSettingsScreen';
import { nativeLifecycleService } from '../services/nativeLifecycle.service';

describe('RiderLandingScreen (Minimalist Bottom-Action Welcome Screen)', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders Bayniks Courier logo without hero image, tagline, partner badge, or bottom line bar', () => {
    const { container } = render(<RiderLandingScreen onSignIn={vi.fn()} onRegister={vi.fn()} />);

    expect(screen.getByText('Bayniks')).toBeDefined();
    expect(screen.getByText('Courier')).toBeDefined();
    expect(screen.getByTestId('landing-bottom-actions')).toBeDefined();
    expect(container.innerHTML).not.toContain('w-32 h-1 bg-zinc-300');

    // Ensure removed copy and hero image are absent
    expect(screen.queryByText(/Deliver with Bayniks/i)).toBeNull();
    expect(screen.queryByText(/Earn extra money delivering/i)).toBeNull();
    expect(screen.queryByText(/Nigeria Courier Partner/i)).toBeNull();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('renders the black Sign In pill button with orange brand accent', () => {
    const handleSignIn = vi.fn();
    render(<RiderLandingScreen onSignIn={handleSignIn} onRegister={vi.fn()} />);

    const signInBtn = screen.getByTestId('landing-sign-in-btn');
    expect(signInBtn).toBeDefined();
    expect(signInBtn.textContent).toContain('Sign in');
    expect(signInBtn.className).toContain('bg-[#18181B]');
    expect(signInBtn.className).toContain('text-white');

    fireEvent.click(signInBtn);
    expect(handleSignIn).toHaveBeenCalledTimes(1);
  });

  it('renders the minimalist light gray Register pill button', () => {
    const handleRegister = vi.fn();
    render(<RiderLandingScreen onSignIn={vi.fn()} onRegister={handleRegister} />);

    const registerBtn = screen.getByTestId('landing-register-btn');
    expect(registerBtn).toBeDefined();
    expect(registerBtn.textContent).toContain('Register');
    expect(registerBtn.className).toContain('bg-[#F4F4F5]');

    fireEvent.click(registerBtn);
    expect(handleRegister).toHaveBeenCalledTimes(1);
  });

  it('resets RiderAuthModal back to Sign In when reopened after switching to Register', () => {
    const { rerender } = render(
      <RiderAuthModal isOpen={true} onClose={vi.fn()} initialMode="login" />
    );

    fireEvent.click(screen.getByRole('button', { name: /Create Account/i }));
    expect(screen.getByRole('heading', { name: /^Become a rider$/i })).toBeDefined();

    rerender(<RiderAuthModal isOpen={false} onClose={vi.fn()} initialMode="login" />);
    rerender(<RiderAuthModal isOpen={true} onClose={vi.fn()} initialMode="login" />);

    expect(screen.getByText(/Rider Cockpit Sign-In/i)).toBeDefined();
  });

  it('navigates back through Settings sub-views via Android hardware back before minimizing', () => {
    const onHardwareBack = vi.fn(() => false);
    nativeLifecycleService.initNativeLifecycle({
      isOfferModalOpen: () => false,
      onDismissOffer: vi.fn(),
      onHardwareBack,
    });

    render(<RiderSettingsScreen onOpenKyc={vi.fn()} onOpenSupport={vi.fn()} />);
    fireEvent.click(screen.getByTestId('settings-account-row'));
    expect(screen.getByTestId('settings-account-view')).toBeDefined();

    let handledInSubView = false;
    act(() => {
      handledInSubView = nativeLifecycleService.dispatchHardwareBack();
    });
    expect(handledInSubView).toBe(true);
    expect(screen.queryByTestId('settings-account-view')).toBeNull();
    expect(onHardwareBack).not.toHaveBeenCalled();

    let handledAtRoot = true;
    act(() => {
      handledAtRoot = nativeLifecycleService.dispatchHardwareBack();
    });
    expect(handledAtRoot).toBe(false);
    expect(onHardwareBack).toHaveBeenCalledTimes(1);
  });
});
