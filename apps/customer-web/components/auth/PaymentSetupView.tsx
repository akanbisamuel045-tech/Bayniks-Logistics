'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Check, X } from 'lucide-react';

export interface PaymentSetupViewProps {
  onSelectPaymentMethod?: (method: 'card' | 'cash' | 'later') => void;
}

export function PaymentSetupView({ onSelectPaymentMethod }: PaymentSetupViewProps) {
  const router = useRouter();
  const [selected, setSelected] = useState<'card' | 'cash' | null>(null);
  const [showAddCardModal, setShowAddCardModal] = useState(false);
  const [cardLast4, setCardLast4] = useState('');

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') return;
    const savedMethod = localStorage.getItem('bayniks_default_payment_method');
    if (savedMethod === 'card' || savedMethod === 'cash') {
      setSelected(savedMethod);
    }
    const savedLast4 = localStorage.getItem('bayniks_card_last4');
    if (savedLast4) {
      setCardLast4(savedLast4);
    }
  }, []);

  const handleFinish = (method: 'card' | 'cash' | 'later') => {
    setSelected(method === 'later' ? null : method);
    if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
      try {
        localStorage.setItem('bayniks_default_payment_method', method);
        if (method === 'card' && cardLast4) {
          localStorage.setItem('bayniks_card_last4', cardLast4);
        }
      } catch {
        // Ignore storage quota restrictions
      }
    }
    if (onSelectPaymentMethod) {
      onSelectPaymentMethod(method);
    } else {
      router.push('/');
    }
  };

  return (
    <div className="min-h-screen w-full bg-white text-[#18181B] px-5 pt-12 pb-8 max-w-md mx-auto flex flex-col justify-between">
      <div>
        <h1 className="text-[24px] font-extrabold tracking-tight text-[#18181B]">
          How would you like to pay?
        </h1>
        <p className="text-sm text-zinc-500 mt-1.5 mb-7">
          Select a preferred payment method
        </p>

        <div className="divide-y divide-zinc-100">
          {/* Add Debit / Credit Card Row */}
          <button
            type="button"
            onClick={() => setShowAddCardModal(true)}
            className="w-full py-4 flex items-center justify-between text-left hover:bg-zinc-50 rounded-xl px-1 transition"
          >
            <span className="flex items-center gap-4">
              <span className="w-7 h-7 flex items-center justify-center text-[#18181B]">
                <Plus className="w-5 h-5 stroke-[2]" />
              </span>
              <span className="text-[15px] font-medium text-[#18181B]">
                {cardLast4 ? `Debit card •••• ${cardLast4}` : 'Add debit/credit card'}
              </span>
            </span>
            {selected === 'card' && <Check className="w-5 h-5 text-[#FF5722]" />}
          </button>

          {/* Cash Row */}
          <button
            type="button"
            onClick={() => handleFinish('cash')}
            className="w-full py-4 flex items-center justify-between text-left hover:bg-zinc-50 rounded-xl px-1 transition"
          >
            <span className="flex items-center gap-4">
              {/* Crisp Atomic Orange Banknote SVG icon */}
              <svg className="w-7 h-5 shrink-0" viewBox="0 0 28 20" aria-hidden="true">
                <rect x="1" y="2" width="26" height="16" rx="3" fill="#FF5722" />
                <circle cx="14" cy="10" r="3.5" fill="#FFE0D6" />
                <path d="M5 6 H6 M22 14 H23" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
              <span className="text-[15px] font-medium text-[#18181B]">Cash</span>
            </span>
            {selected === 'cash' && <Check className="w-5 h-5 text-[#FF5722]" />}
          </button>
        </div>
      </div>

      {/* Bottom Pill CTA */}
      <button
        type="button"
        onClick={() => handleFinish('later')}
        className="w-full h-[52px] rounded-full bg-[#F4F4F5] hover:bg-zinc-200 text-[#18181B] font-bold text-[15px] transition active:scale-[0.99]"
      >
        Set up later
      </button>

      {/* Lightweight Card Entry Sheet */}
      {showAddCardModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-3xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#18181B]">Add debit/credit card</h2>
              <button
                type="button"
                onClick={() => setShowAddCardModal(false)}
                aria-label="Close card dialog"
                className="p-1 text-zinc-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <input
              type="text"
              inputMode="numeric"
              maxLength={19}
              placeholder="5399 •••• •••• 4821"
              aria-label="Card number"
              onChange={(e) => setCardLast4(e.target.value.replace(/\D/g, '').slice(-4))}
              className="w-full h-12 rounded-2xl bg-[#F4F4F5] px-4 text-sm font-medium text-[#18181B] focus:outline-none focus:ring-2 focus:ring-[#FF5722]"
            />
            <button
              type="button"
              onClick={() => {
                setShowAddCardModal(false);
                handleFinish('card');
              }}
              className="w-full h-12 rounded-full bg-[#FF5722] text-white font-bold text-sm"
            >
              Save payment method
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

