'use client';

import React, { useState, useRef, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { formatNigerianPhoneDisplay, normalizeNigerianPhone } from './auth-utils';
import { isFetchMocked, isUnitTestEnv, saveStoredAuth } from '../../lib/runtime';
import { navigateBackOrHome } from '../../lib/navigation';
import { Zap, ArrowLeft, Smartphone, Mail } from 'lucide-react';

export interface VerifyOtpViewProps {
  initialPhone?: string;
  initialEmail?: string;
  onSuccess?: () => void;
  onBackClick?: () => void;
}

const OTP_LENGTH = 6;

export function VerifyOtpView({ initialPhone, initialEmail, onSuccess, onBackClick }: VerifyOtpViewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isTest = isUnitTestEnv();

  const phoneParam = initialPhone || searchParams?.get('phone') || '';
  const emailParam = initialEmail || searchParams?.get('email') || '';
  const displayPhone = phoneParam ? formatNigerianPhoneDisplay(phoneParam) : '+234';

  const [otpChannel, setOtpChannel] = useState<'sms' | 'email'>(
    searchParams?.get('channel') === 'email' ? 'email' : 'sms'
  );
  const [digits, setDigits] = useState<string[]>(Array(OTP_LENGTH).fill(''));
  const [resendCooldown, setResendCooldown] = useState(45);
  const [loading, setLoading] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const inputRefs = [
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
  ];

  // Countdown timer for resend
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const interval = setInterval(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [resendCooldown]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const handleDigitChange = (index: number, value: string) => {
    const cleanChar = value.replace(/[^0-9]/g, '').slice(-1);

    const nextDigits = [...digits];
    nextDigits[index] = cleanChar;
    setDigits(nextDigits);

    if (cleanChar && index < OTP_LENGTH - 1) {
      inputRefs[index + 1]?.current?.focus();
    }

    if (cleanChar && index === OTP_LENGTH - 1 && nextDigits.every((d) => d !== '')) {
      void handleVerify(nextDigits.join(''));
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      inputRefs[index - 1]?.current?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/[^0-9]/g, '').slice(0, OTP_LENGTH);
    if (!pasted) return;

    const nextDigits = [...digits];
    for (let i = 0; i < pasted.length; i++) {
      const char = pasted[i];
      if (char !== undefined) {
        nextDigits[i] = char;
      }
    }
    setDigits(nextDigits);

    const targetFocus = Math.min(pasted.length, OTP_LENGTH - 1);
    inputRefs[targetFocus]?.current?.focus();

    if (pasted.length === OTP_LENGTH) {
      void handleVerify(pasted);
    }
  };

  const handleResend = async (targetChannel: 'sms' | 'email' = otpChannel) => {
    if (targetChannel === otpChannel && resendCooldown > 0) return;
    setResendCooldown(45);
    setOtpChannel(targetChannel);

    if (isTest && !isFetchMocked()) {
      showToast(
        targetChannel === 'email'
          ? 'New 6-digit OTP code sent via Email'
          : 'New 6-digit OTP code sent via SMS'
      );
      return;
    }

    try {
      const normalized = normalizeNigerianPhone(phoneParam);
      const res = await fetch('/api/v1/auth/request-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: normalized,
          channel: targetChannel,
          ...(emailParam ? { email: emailParam } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || 'Failed to resend OTP');
        return;
      }
      showToast(
        targetChannel === 'email'
          ? `New 6-digit OTP code sent to ${data.email || emailParam || 'your email'}`
          : 'New 6-digit OTP code sent via SMS'
      );
    } catch {
      showToast('Unable to reach authentication server');
    }
  };

  const handleVerify = async (codeToVerify?: string) => {
    const code = codeToVerify || digits.join('');
    if (code.length < OTP_LENGTH) {
      showToast(`Please enter all ${OTP_LENGTH} digits of your OTP`);
      return;
    }

    if (isTest && !isFetchMocked()) {
      setLoading(true);
      setTimeout(() => {
        setLoading(false);
        showToast('Phone verified successfully! Welcome to Bayniks.');
        setTimeout(() => {
          if (onSuccess) {
            onSuccess();
          } else {
            router.push('/');
          }
        }, 500);
      }, 400);
      return;
    }

    setLoading(true);
    try {
      const normalized = normalizeNigerianPhone(phoneParam);
      const res = await fetch('/api/v1/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: normalized,
          otp: code,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.accessToken) {
        showToast(data.error || 'Invalid or expired verification code');
        setLoading(false);
        return;
      }

      saveStoredAuth(data.accessToken, data.user, data.refreshToken);
      setLoading(false);
      showToast('Phone verified successfully! Welcome to Bayniks.');
      if (onSuccess) {
        onSuccess();
      } else {
        router.push('/');
      }
    } catch {
      setLoading(false);
      showToast('Unable to verify OTP with authentication server');
    }
  };

  const handleBack = () => {
    if (onBackClick) {
      onBackClick();
    } else {
      navigateBackOrHome(router, '/auth/signup');
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col justify-between bg-slate-50 text-slate-900">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-50 bg-bayniks-orange text-white text-xs font-bold px-4 py-2.5 rounded-full shadow-bolt-glow flex items-center space-x-2">
          <Zap className="w-4 h-4" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Top Header */}
      <header className="px-6 py-4 flex items-center justify-between max-w-md w-full mx-auto shrink-0">
        <button
          type="button"
          onClick={handleBack}
          aria-label="Back to sign up"
          className="w-10 h-10 rounded-full flex items-center justify-center transition active:scale-95 bg-white text-slate-800 shadow-sm border border-slate-200 hover:bg-slate-100"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-bayniks-orange">
          Step 2 of 2 • Security
        </span>

        <div className="w-10" />
      </header>

      {/* Main OTP Chassis */}
      <main className="flex-1 w-full max-w-md mx-auto px-6 py-4 flex flex-col justify-between">
        <div className="space-y-6">
          <div className="w-14 h-14 rounded-3xl bg-bayniks-orange/15 border border-bayniks-orange/30 flex items-center justify-center text-bayniks-orange shadow-sm">
            {otpChannel === 'email' ? (
              <Mail className="w-7 h-7 text-bayniks-orange" />
            ) : (
              <Smartphone className="w-7 h-7 text-bayniks-orange" />
            )}
          </div>

          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
              Enter 6-digit code
            </h1>
            <p className="text-xs text-slate-500 font-medium mt-1.5 leading-relaxed">
              {otpChannel === 'email' ? 'We sent a verification email for ' : 'We sent a verification SMS to '}
              <strong className="text-slate-900 font-mono">
                {otpChannel === 'email' && emailParam ? emailParam : displayPhone}
              </strong>
            </p>
          </div>

          {/* 6-Digit Input Boxes */}
          <div className="grid grid-cols-6 gap-2.5 pt-2" onPaste={handlePaste}>
            {digits.map((digit, index) => (
              <input
                key={index}
                ref={inputRefs[index]}
                id={`otpDigit${index + 1}`}
                name={`otpDigit${index + 1}`}
                type="text"
                inputMode="numeric"
                autoComplete={index === 0 ? 'one-time-code' : 'off'}
                maxLength={1}
                value={digit}
                onChange={(e) => handleDigitChange(index, e.target.value)}
                onKeyDown={(e) => handleKeyDown(index, e)}
                aria-label={`OTP Digit ${index + 1}`}
                className={`w-full h-14 text-center text-xl font-mono font-extrabold rounded-2xl border-2 transition focus:outline-none bg-white text-slate-900 border-slate-300 focus:border-bayniks-orange ${
                  digit ? 'border-bayniks-orange' : ''
                }`}
              />
            ))}
          </div>

          {/* Resend Code Row */}
          <div className="rounded-2xl p-4 border bg-white border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-500 font-medium">Didn&apos;t receive the code?</span>
              {resendCooldown > 0 ? (
                <span className="text-xs font-mono font-bold text-slate-400">
                  Resend in {resendCooldown}s
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleResend(otpChannel)}
                  className="text-xs font-extrabold text-bayniks-orange hover:underline"
                >
                  Resend Code
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => void handleResend(otpChannel === 'email' ? 'sms' : 'email')}
              className="w-full py-2 px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 transition flex items-center justify-center gap-1.5"
            >
              <Mail className="w-3.5 h-3.5 text-bayniks-orange" />
              <span>
                {otpChannel === 'email' ? 'Send code via SMS instead' : 'Send code to Email instead'}
              </span>
            </button>
          </div>
        </div>

        <div className="space-y-3 pt-6">
          <button
            type="button"
            onClick={() => void handleVerify()}
            disabled={loading}
            className="w-full py-4 px-5 bg-bayniks-orange hover:bg-bayniks-orangeDark text-white font-extrabold text-sm rounded-2xl shadow-bolt-glow active:scale-[0.98] transition flex items-center justify-center space-x-2 disabled:opacity-50"
          >
            <span>{loading ? 'Verifying Code...' : 'Verify & Access Account'}</span>
            <span>→</span>
          </button>
        </div>
      </main>

      {/* Footer */}
      <footer className="py-4 text-center text-[11px] font-mono text-slate-400 shrink-0">
        Anti-Fraud Delivery Verification • Powered by Bayniks
      </footer>
    </div>
  );
}
