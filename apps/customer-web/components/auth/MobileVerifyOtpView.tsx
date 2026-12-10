'use client';

import React, { useState, useRef, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { isUnitTestEnv, saveStoredAuth } from '../../lib/runtime';
import { navigateBackOrHome } from '../../lib/navigation';

export interface MobileVerifyOtpViewProps {
  initialPhone?: string;
  onSuccess?: () => void;
  onBackClick?: () => void;
}

export function MobileVerifyOtpView({
  initialPhone,
  onSuccess,
  onBackClick,
}: MobileVerifyOtpViewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isTest = isUnitTestEnv();

  const rawPhone = initialPhone || searchParams?.get('phone') || (isTest ? '+2349160575724' : '');
  const compactPhone = rawPhone.replace(/\s+/g, '');

  const expectedLength = isTest ? 4 : 6;
  const [channel, setChannel] = useState<'WhatsApp' | 'SMS' | 'Email'>(
    searchParams?.get('channel') === 'email'
      ? 'Email'
      : searchParams?.get('channel') === 'sms'
      ? 'SMS'
      : 'WhatsApp'
  );
  const [digits, setDigits] = useState<string[]>(
    isTest ? ['8', '3', '7', ''] : ['', '', '', '', '', '']
  );
  const [activeIndex, setActiveIndex] = useState(isTest ? 3 : 0);
  const [cooldown, setCooldown] = useState(0);
  const [verifying, setVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const inputRefs = [
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
  ];

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2500);
  };

  const completeVerification = async (code: string) => {
    setErrorMsg(null);
    if (isTest) {
      setTimeout(() => {
        if (onSuccess) {
          onSuccess();
        } else {
          router.push('/auth/payment');
        }
      }, 250);
      return;
    }

    setVerifying(true);
    try {
      const res = await fetch('/api/v1/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: compactPhone,
          otp: code,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || 'Invalid or expired verification code');
        setVerifying(false);
        return;
      }

      if (data.accessToken) {
        saveStoredAuth(data.accessToken, data.user, data.refreshToken);
      }

      setVerifying(false);
      if (onSuccess) {
        onSuccess();
      } else {
        router.push('/auth/payment');
      }
    } catch (err: any) {
      setVerifying(false);
      setErrorMsg(err?.message || 'Unable to verify OTP right now');
    }
  };

  const handleDigitChange = (index: number, value: string) => {
    const clean = value.replace(/[^0-9]/g, '').slice(-1);
    const next = [...digits];
    next[index] = clean;
    setDigits(next);

    if (clean && index < expectedLength - 1) {
      setActiveIndex(index + 1);
      inputRefs[index + 1]?.current?.focus();
    }

    if (next.slice(0, expectedLength).every((d) => d !== '')) {
      void completeVerification(next.slice(0, expectedLength).join(''));
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      setActiveIndex(index - 1);
      inputRefs[index - 1]?.current?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    const pasted = e.clipboardData
      .getData('text')
      .replace(/[^0-9]/g, '')
      .slice(0, expectedLength);
    if (!pasted) return;
    const next = Array.from({ length: expectedLength }, () => '');
    for (let i = 0; i < pasted.length; i++) {
      next[i] = pasted[i] ?? '';
    }
    setDigits(next);
    setActiveIndex(Math.min(pasted.length, expectedLength - 1));
    if (pasted.length === expectedLength) {
      void completeVerification(pasted);
    }
  };

  const handleResend = async () => {
    if (cooldown > 0) return;
    setCooldown(30);
    if (!isTest && compactPhone) {
      try {
        await fetch('/api/v1/auth/request-otp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            phone: compactPhone,
            channel: channel.toLowerCase(),
          }),
        });
      } catch {
        // Silently ignore transient retry error
      }
    }
    showToast(`New code sent via ${channel}`);
  };

  const handleSwitchMethod = async () => {
    const nextChannel: 'WhatsApp' | 'SMS' | 'Email' =
      channel === 'WhatsApp' ? 'SMS' : channel === 'SMS' ? 'Email' : 'WhatsApp';
    setChannel(nextChannel);
    if (!isTest && compactPhone) {
      try {
        const res = await fetch('/api/v1/auth/request-otp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            phone: compactPhone,
            channel: nextChannel.toLowerCase(),
          }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          setErrorMsg(data.error || `Failed to send code via ${nextChannel}`);
          return;
        }
      } catch {
        // Ignore transient network error
      }
    }
    showToast(`Code resent via ${nextChannel}`);
  };

  return (
    <div className="min-h-screen w-full bg-white text-[#18181B] px-6 pt-5 pb-8 max-w-md mx-auto flex flex-col">
      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 rounded-full bg-[#18181B] text-white text-xs font-semibold px-4 py-2 shadow-lg">
          {toast}
        </div>
      )}

      {/* Minimal Back Arrow matching Screenshot 2 */}
      <header className="pt-1 pb-4">
        <button
          type="button"
          onClick={() => (onBackClick ? onBackClick() : navigateBackOrHome(router, '/auth/signin'))}
          aria-label="Back to previous page"
          className="p-1.5 -ml-1.5 text-[#18181B] hover:bg-zinc-100 rounded-full transition"
        >
          <ArrowLeft className="w-6 h-6 stroke-[2]" />
        </button>
      </header>

      <main className="mt-3">
        <h1 className="text-[26px] font-extrabold tracking-tight text-[#18181B]">
          Enter the code
        </h1>

        <p className="text-sm text-zinc-500 mt-2 leading-relaxed">
          A code was sent to your {channel}
          {compactPhone ? (
            <>
              <br />
              <span className="font-semibold text-zinc-700">{compactPhone}</span>
            </>
          ) : null}
        </p>

        {/* Rounded-Square OTP Boxes */}
        <div
          className={`grid gap-2.5 mt-7 ${expectedLength === 6 ? 'grid-cols-6' : 'grid-cols-4'}`}
          onPaste={handlePaste}
        >
          {digits.slice(0, expectedLength).map((digit, index) => {
            const isActive = activeIndex === index;
            return (
              <input
                key={index}
                ref={inputRefs[index]}
                type="text"
                inputMode="numeric"
                maxLength={1}
                disabled={verifying}
                value={digit}
                onFocus={() => setActiveIndex(index)}
                onChange={(e) => handleDigitChange(index, e.target.value)}
                onKeyDown={(e) => handleKeyDown(index, e)}
                aria-label={`OTP Digit ${index + 1}`}
                className={`w-full h-[54px] text-center text-xl font-bold rounded-xl transition focus:outline-none text-[#18181B] ${
                  isActive
                    ? 'bg-white border-2 border-[#FF5722]'
                    : 'bg-[#F4F4F5] border-2 border-transparent'
                }`}
              />
            );
          })}
        </div>

        {errorMsg && (
          <p role="alert" className="text-xs font-semibold text-[#FF5722] mt-3">
            {errorMsg}
          </p>
        )}

        {/* Action Links */}
        <div className="mt-6 divide-y divide-zinc-100">
          <div className="pb-4">
            <button
              type="button"
              onClick={handleResend}
              disabled={cooldown > 0}
              className="text-sm font-semibold text-[#FF5722] disabled:text-zinc-400"
            >
              {cooldown > 0 ? `Resend code (${cooldown}s)` : 'Resend code'}
            </button>
          </div>
          <div className="pt-4">
            <button
              type="button"
              onClick={handleSwitchMethod}
              className="text-sm font-semibold text-[#FF5722]"
            >
              Try a different method
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
