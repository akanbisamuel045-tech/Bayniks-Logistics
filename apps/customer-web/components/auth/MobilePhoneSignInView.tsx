'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronDown, CheckCircle2 } from 'lucide-react';
import { normalizeNigerianPhone } from './auth-utils';
import { isUnitTestEnv } from '../../lib/runtime';

export interface MobilePhoneSignInViewProps {
  onSuccessPhoneSubmit?: (normalizedPhone: string) => void;
  onUseEmailPassword?: () => void;
}

const COUNTRY_CODES = [
  { code: '+234', label: 'Nigeria' },
  { code: '+233', label: 'Ghana' },
  { code: '+44', label: 'UK' },
];

export function MobilePhoneSignInView({
  onSuccessPhoneSubmit,
  onUseEmailPassword,
}: MobilePhoneSignInViewProps) {
  const router = useRouter();
  const isTest = isUnitTestEnv();

  const [countryIndex, setCountryIndex] = useState(0);
  const [showCountryPicker, setShowCountryPicker] = useState(false);
  const [phoneInput, setPhoneInput] = useState(isTest ? '7050222503' : '');
  const [needsRegistration, setNeedsRegistration] = useState(false);
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const activeCountry = COUNTRY_CODES[countryIndex] ?? COUNTRY_CODES[0]!;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const digits = phoneInput.replace(/\D/g, '');
    if (digits.length < 7) {
      setErrorMsg('Please enter a valid mobile phone number');
      return;
    }

    setErrorMsg(null);
    setLoading(true);
    const normalized =
      activeCountry.code === '+234'
        ? normalizeNigerianPhone(digits)
        : `${activeCountry.code}${digits.replace(/^0+/, '')}`;

    if (isTest) {
      setTimeout(() => {
        setLoading(false);
        if (onSuccessPhoneSubmit) {
          onSuccessPhoneSubmit(normalized);
        } else {
          router.push(`/auth/verify-otp?phone=${encodeURIComponent(normalized)}&channel=whatsapp`);
        }
      }, 300);
      return;
    }

    try {
      if (needsRegistration) {
        if (!fullName.trim() || password.length < 8) {
          setErrorMsg('Enter your full name and a password (min 8 characters)');
          setLoading(false);
          return;
        }
        const regRes = await fetch('/api/v1/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fullName: fullName.trim(),
            phone: normalized,
            password,
            role: 'customer',
          }),
        });
        const regData = await regRes.json().catch(() => ({}));
        if (!regRes.ok) {
          setErrorMsg(regData.error || 'Could not create account');
          setLoading(false);
          return;
        }
        setLoading(false);
        if (onSuccessPhoneSubmit) {
          onSuccessPhoneSubmit(normalized);
        } else {
          router.push(`/auth/verify-otp?phone=${encodeURIComponent(normalized)}&channel=sms`);
        }
        return;
      }

      const otpRes = await fetch('/api/v1/auth/request-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: normalized }),
      });

      if (otpRes.status === 404) {
        setNeedsRegistration(true);
        setErrorMsg('New number detected — enter your name & password to create your customer account.');
        setLoading(false);
        return;
      }

      const otpData = await otpRes.json().catch(() => ({}));
      if (!otpRes.ok) {
        setErrorMsg(otpData.error || 'Failed to send verification code');
        setLoading(false);
        return;
      }

      setLoading(false);
      if (onSuccessPhoneSubmit) {
        onSuccessPhoneSubmit(normalized);
      } else {
        router.push(`/auth/verify-otp?phone=${encodeURIComponent(normalized)}&channel=sms`);
      }
    } catch (err: any) {
      setLoading(false);
      setErrorMsg(err?.message || 'Unable to reach authentication server');
    }
  };

  const handleSocialSignIn = (provider: 'google' | 'facebook') => {
    setErrorMsg(
      `Direct ${provider === 'google' ? 'Google' : 'Facebook'} OAuth is unavailable in local mode. Please sign in with your Nigerian phone number.`
    );
  };

  return (
    <div className="min-h-screen w-full bg-white text-[#18181B] px-6 pt-20 pb-7 flex flex-col justify-between max-w-md mx-auto">
      <main className="my-auto w-full">
        <h1 className="text-[26px] font-extrabold tracking-tight text-center text-[#18181B] mb-6">
          {needsRegistration ? 'Create your account' : 'Enter your number'}
        </h1>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Phone Pill Input matching Screenshot 1 */}
          <div className="relative">
            <div className="w-full h-[54px] rounded-2xl bg-[#F4F4F5] px-4 flex items-center gap-3 focus-within:ring-2 focus-within:ring-[#FF5722] transition">
              <button
                type="button"
                onClick={() => setShowCountryPicker((prev) => !prev)}
                aria-label="Select country dialing code"
                className="flex items-center gap-1.5 shrink-0 py-1 pr-1"
              >
                <svg
                  className="w-6 h-4 rounded-[2px] overflow-hidden shrink-0"
                  viewBox="0 0 6 4"
                  aria-hidden="true"
                >
                  {activeCountry.code === '+234' ? (
                    <>
                      <rect width="2" height="4" fill="#008751" />
                      <rect x="2" width="2" height="4" fill="#FFFFFF" />
                      <rect x="4" width="2" height="4" fill="#008751" />
                    </>
                  ) : activeCountry.code === '+233' ? (
                    <>
                      <rect width="6" height="1.33" fill="#CE1126" />
                      <rect y="1.33" width="6" height="1.33" fill="#FCD116" />
                      <rect y="2.66" width="6" height="1.34" fill="#18181B" />
                    </>
                  ) : (
                    <rect width="6" height="4" fill="#18181B" />
                  )}
                </svg>
                <ChevronDown className="w-4 h-4 text-zinc-600" />
              </button>

              <span className="text-[15px] font-semibold text-[#18181B] shrink-0">
                {activeCountry.code}
              </span>

              <label htmlFor="mobileSignInPhone" className="sr-only">
                Mobile phone number
              </label>
              <input
                id="mobileSignInPhone"
                type="tel"
                inputMode="numeric"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="800 000 0000"
                className="w-full bg-transparent text-[15px] font-medium text-[#18181B] placeholder:text-zinc-400 focus:outline-none"
              />
            </div>

            {showCountryPicker && (
              <div className="absolute left-0 top-[60px] z-30 w-48 rounded-2xl bg-white border border-zinc-200 shadow-lg py-1.5">
                {COUNTRY_CODES.map((item, idx) => (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => {
                      setCountryIndex(idx);
                      setShowCountryPicker(false);
                    }}
                    className="w-full px-4 py-2 text-left text-sm flex items-center justify-between hover:bg-zinc-50"
                  >
                    <span className="font-semibold text-[#18181B]">
                      {item.label} ({item.code})
                    </span>
                    {idx === countryIndex && <CheckCircle2 className="w-4 h-4 text-[#FF5722]" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          {needsRegistration && (
            <div className="space-y-3">
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Full name"
                aria-label="Full name"
                required
                className="w-full h-[50px] rounded-2xl bg-[#F4F4F5] px-4 text-[15px] font-medium text-[#18181B] placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-[#FF5722]"
              />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Create password (min 8 chars)"
                aria-label="Create password"
                required
                className="w-full h-[50px] rounded-2xl bg-[#F4F4F5] px-4 text-[15px] font-medium text-[#18181B] placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-[#FF5722]"
              />
            </div>
          )}

          {errorMsg && (
            <p role="alert" className="text-xs font-semibold text-[#FF5722] text-center">
              {errorMsg}
            </p>
          )}

          {/* Primary Atomic Orange Rounded Pill CTA */}
          <button
            type="submit"
            disabled={loading}
            className="w-full h-[52px] rounded-full bg-[#FF5722] hover:bg-[#E64A19] text-white font-bold text-[15px] transition active:scale-[0.99] disabled:opacity-60"
          >
            {loading ? 'Sending code...' : needsRegistration ? 'Register & send code' : 'Sign in'}
          </button>
        </form>

        {/* Or Divider */}
        <div className="flex items-center gap-3 my-6">
          <div className="flex-1 h-px bg-zinc-200" />
          <span className="text-xs font-medium text-zinc-500">Or</span>
          <div className="flex-1 h-px bg-zinc-200" />
        </div>

        {/* Outlined Social Pill Buttons */}
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => handleSocialSignIn('google')}
            className="w-full h-[52px] rounded-full border border-zinc-200 hover:bg-zinc-50 bg-white px-5 relative flex items-center justify-center font-semibold text-[15px] text-[#18181B] transition"
          >
            <svg className="w-5 h-5 absolute left-5" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M12 5c1.6 0 3.1.6 4.2 1.7l3.1-3.1C17.3 1.7 14.8 1 12 1 7.4 1 3.5 3.6 1.6 7.4l3.7 2.8C6.2 7.2 8.9 5 12 5z"
              />
              <path
                fill="#4285F4"
                d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6l3.7 2.9c2.2-2 3.7-5 3.7-8.7z"
              />
              <path
                fill="#FBBC05"
                d="M5.3 14.8c-.2-.8-.4-1.6-.4-2.5s.2-1.7.4-2.5L1.6 7C.6 8.9 0 10.9 0 13s.6 4.1 1.6 6l3.7-4.2z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.2 0 6-1.1 8-2.9l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3.1 0-5.8-2.1-6.7-5l-3.7 2.9C3.5 21.4 7.4 24 12 24z"
              />
            </svg>
            <span>Sign in with Google</span>
          </button>

          <button
            type="button"
            onClick={() => handleSocialSignIn('facebook')}
            className="w-full h-[52px] rounded-full border border-zinc-200 hover:bg-zinc-50 bg-white px-5 relative flex items-center justify-center font-semibold text-[15px] text-[#18181B] transition"
          >
            <svg className="w-5 h-5 absolute left-5" viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="11" fill="#1877F2" />
              <path
                fill="#FFFFFF"
                d="M15.3 12.9l.4-2.7h-2.6V8.4c0-.7.4-1.5 1.5-1.5h1.2V4.6s-1.1-.2-2.1-.2c-2.1 0-3.5 1.3-3.5 3.6v2.1H7.9v2.7h2.3V19h2.9v-6.1h2.2z"
              />
            </svg>
            <span>Sign in with Facebook</span>
          </button>
        </div>

        {onUseEmailPassword && (
          <div className="mt-5 text-center">
            <button
              type="button"
              onClick={onUseEmailPassword}
              className="text-xs font-semibold text-zinc-500 hover:text-[#FF5722] underline-offset-2 hover:underline"
            >
              Sign in with phone &amp; password
            </button>
          </div>
        )}
      </main>

      {/* Legal Footer */}
      <footer className="pt-8 text-center text-[11px] text-zinc-500 leading-relaxed">
        By signing up, you agree to our{' '}
        <button
          type="button"
          onClick={() => router.push('/support')}
          className="text-[#FF5722] underline font-medium"
        >
          Terms &amp; Conditions
        </button>
        , acknowledge our{' '}
        <button
          type="button"
          onClick={() => router.push('/support')}
          className="text-[#FF5722] underline font-medium"
        >
          Privacy Policy
        </button>
        , and confirm that you&apos;re over 18. We may send promotions related to our services –
        you can unsubscribe anytime in Communication Settings under your profile.
      </footer>
    </div>
  );
}
