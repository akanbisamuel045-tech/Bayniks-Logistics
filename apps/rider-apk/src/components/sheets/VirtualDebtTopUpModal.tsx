import React, { useState } from 'react';
import { X, CreditCard, CheckCircle2, Lock, ArrowRight, Loader2 } from 'lucide-react';
import { playMissionAcceptChime, playKeypadChime, playErrorChime } from '../../utils/audioChimes';
import { useRiderStore } from '../../store/riderStore';

export interface VirtualDebtTopUpModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentBalanceKobo: number;
  onTopUpSuccess: (amountKobo: number, paymentRef?: string) => Promise<void>;
}

function formatKoboToNaira(kobo: number): string {
  const naira = Math.floor(Math.abs(kobo) / 100);
  return `₦${naira.toLocaleString('en-NG')}`;
}

export const VirtualDebtTopUpModal: React.FC<VirtualDebtTopUpModalProps> = ({
  isOpen,
  onClose,
  currentBalanceKobo,
  onTopUpSuccess,
}) => {
  const { initializePaystackTopUp, showToast, simulationMode } = useRiderStore();
  const isNegative = currentBalanceKobo < 0;
  const currentDebtKobo = isNegative ? Math.abs(currentBalanceKobo) : 0;
  const fullDebtNaira = Math.max(1000, Math.ceil(currentDebtKobo / 100));

  const [topUpAmountNaira, setTopUpAmountNaira] = useState<number>(fullDebtNaira);
  const [customInput, setCustomInput] = useState<string>('');
  const [paymentChannel, setPaymentChannel] = useState<'card' | 'bank_transfer' | 'ussd'>('card');
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [isSuccess, setIsSuccess] = useState<boolean>(false);
  const [paymentRef, setPaymentRef] = useState<string | null>(null);
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);
  const [awaitingCheckout, setAwaitingCheckout] = useState<boolean>(false);

  if (!isOpen) return null;

  const handleSelectPreset = (naira: number) => {
    playKeypadChime();
    setTopUpAmountNaira(naira);
    setCustomInput('');
  };

  const handleCustomChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.replace(/\D/g, '');
    setCustomInput(val);
    const num = parseInt(val, 10);
    if (!isNaN(num) && num > 0) {
      setTopUpAmountNaira(num);
    }
  };

  const handleExecutePayment = async () => {
    if (topUpAmountNaira < 500) return;
    setIsProcessing(true);

    try {
      const amountKobo = topUpAmountNaira * 100;
      const init = await initializePaystackTopUp(amountKobo);
      if (!init.success) {
        playErrorChime();
        showToast(init.error || 'Could not initialize Paystack checkout');
        setIsProcessing(false);
        return;
      }

      setPaymentRef(init.reference || null);
      if (init.authorizationUrl && !simulationMode) {
        setCheckoutUrl(init.authorizationUrl);
        setAwaitingCheckout(true);
        if (typeof window !== 'undefined' && typeof window.open === 'function') {
          try {
            window.open(init.authorizationUrl, '_blank', 'noopener,noreferrer');
          } catch {
            // Safe fallback link stays visible in modal
          }
        }
      }

      await onTopUpSuccess(amountKobo, init.reference);

      if (simulationMode) {
        playMissionAcceptChime();
        setIsSuccess(true);
        setTimeout(() => {
          setIsSuccess(false);
          setIsProcessing(false);
          onClose();
        }, 1000);
      } else {
        setIsProcessing(false);
      }
    } catch {
      setIsProcessing(false);
    }
  };

  const handleRefreshAfterPay = async () => {
    setIsProcessing(true);
    try {
      await onTopUpSuccess(topUpAmountNaira * 100, paymentRef || undefined);
      const updated = useRiderStore.getState();
      if (!updated.isDebtLocked && updated.walletBalanceKobo >= 0) {
        setAwaitingCheckout(false);
        setCheckoutUrl(null);
        setIsSuccess(true);
        setTimeout(() => {
          setIsSuccess(false);
          onClose();
        }, 900);
      }
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div
      className="absolute inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-3 bg-black/60 backdrop-blur-sm animate-fadeIn"
      data-testid="virtual-debt-topup-modal"
    >
      <div className="relative w-full max-w-[390px] bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden border border-neutral-200">
        {/* Header Ribbon */}
        <div className="bg-gradient-to-r from-[#1E1C1A] to-[#2B2724] px-5 py-4 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#FF5722] flex items-center justify-center text-white shadow-md">
              <CreditCard size={16} strokeWidth={2.4} />
            </div>
            <div>
              <h2 className="text-sm font-black tracking-tight">Top Up Rider Wallet</h2>
              <p className="text-[11px] text-zinc-300">Clear Commission Debt via Paystack</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
            aria-label="Close Top-Up Modal"
          >
            <X size={15} />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 space-y-4">
          {/* Current Debt Banner */}
          <div className="p-3.5 rounded-2xl bg-neutral-50 border border-neutral-200 flex items-center justify-between">
            <div>
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-neutral-400">
                Current Debt Balance
              </span>
              <div className="text-base font-black text-neutral-900 mt-0.5 font-mono">
                {isNegative ? `-${formatKoboToNaira(currentDebtKobo)}` : '₦0.00 (No Debt)'}
              </div>
            </div>
            <span className="text-[10px] font-bold text-neutral-600 bg-neutral-200/80 px-2 py-0.5 rounded-full">
              ₦5,000 Lock Limit
            </span>
          </div>

          {/* Preset Buttons */}
          <div>
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-neutral-400 block mb-1.5">
              Select Top-Up Amount
            </span>
            <div className="grid grid-cols-3 gap-1.5 mb-2">
              <button
                type="button"
                onClick={() => handleSelectPreset(fullDebtNaira)}
                className={`py-2 px-1 rounded-xl text-xs font-black border transition-all ${
                  topUpAmountNaira === fullDebtNaira && !customInput
                    ? 'border-neutral-900 bg-neutral-900 text-white'
                    : 'border-neutral-200 bg-neutral-50 text-neutral-800 hover:bg-neutral-100'
                }`}
              >
                Clear Full
              </button>
              {[2000, 5000].map((naira) => (
                <button
                  key={naira}
                  type="button"
                  onClick={() => handleSelectPreset(naira)}
                  className={`py-2 rounded-xl text-xs font-black border transition-all ${
                    topUpAmountNaira === naira && !customInput
                      ? 'border-neutral-900 bg-neutral-900 text-white'
                      : 'border-neutral-200 bg-neutral-50 text-neutral-800 hover:bg-neutral-100'
                  }`}
                >
                  ₦{naira.toLocaleString('en-NG')}
                </button>
              ))}
            </div>

            {/* Custom Input */}
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-bold text-neutral-500">₦</span>
              <input
                type="text"
                inputMode="numeric"
                value={customInput}
                onChange={handleCustomChange}
                placeholder="Enter custom top-up (Min ₦500)"
                className="w-full pl-8 pr-4 py-2.5 rounded-xl border border-neutral-300 text-xs font-bold text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-neutral-900"
              />
            </div>
          </div>

          {/* Payment Method Selector */}
          <div>
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-neutral-400 block mb-1.5">
              Payment Gateway Channel
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: 'card', label: 'Debit Card' },
                { id: 'bank_transfer', label: 'Bank Transfer' },
                { id: 'ussd', label: 'USSD' },
              ].map((method) => (
                <button
                  key={method.id}
                  type="button"
                  onClick={() => setPaymentChannel(method.id as any)}
                  className={`py-2 px-1 rounded-xl text-[11px] font-bold border transition-all ${
                    paymentChannel === method.id
                      ? 'border-[#FF5722] bg-[#18181B] text-[#FF5722] font-extrabold'
                      : 'border-neutral-200 bg-neutral-50 text-neutral-600 hover:bg-neutral-100'
                  }`}
                >
                  {method.label}
                </button>
              ))}
            </div>
          </div>

          {/* Secure Badge */}
          <div className="flex items-center justify-between text-[11px] text-neutral-500 pt-1 border-t border-neutral-100">
            <div className="flex items-center gap-1.5 font-bold">
              <Lock size={13} className="text-[#FF5722]" />
              <span>{paymentRef ? `Ref: ${paymentRef}` : 'Secured by Paystack PCI-DSS'}</span>
            </div>
            <span className="font-extrabold text-neutral-800">
              Total: ₦{topUpAmountNaira.toLocaleString('en-NG')}
            </span>
          </div>

          {awaitingCheckout && checkoutUrl && !isSuccess && (
            <div
              data-testid="paystack-awaiting-panel"
              className="p-3 rounded-xl bg-zinc-50 border border-zinc-200 space-y-2 text-xs"
            >
              <div className="font-bold text-zinc-900">
                Complete payment on Paystack ({paymentRef || 'Checkout ready'})
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={checkoutUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="paystack-checkout-anchor"
                  className="flex-1 py-2 px-3 rounded-lg bg-[#FF5722] text-white text-center font-bold"
                >
                  Open Paystack Page
                </a>
                <button
                  type="button"
                  onClick={handleRefreshAfterPay}
                  disabled={isProcessing}
                  data-testid="btn-refresh-debt-balance"
                  className="flex-1 py-2 px-3 rounded-lg bg-[#18181B] text-white font-bold"
                >
                  Refresh Balance
                </button>
              </div>
            </div>
          )}

          {/* Action Trigger */}
          <button
            type="button"
            disabled={isProcessing || topUpAmountNaira < 500}
            onClick={handleExecutePayment}
            className={`w-full py-3 px-4 rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-md transition-all active:scale-[0.98] ${
              isSuccess
                ? 'bg-[#FF5722] text-white'
                : isProcessing
                ? 'bg-neutral-800 text-white cursor-wait'
                : 'bg-[#18181B] hover:bg-black text-white'
            }`}
            data-testid="btn-execute-topup"
          >
            {isSuccess ? (
              <>
                <CheckCircle2 size={16} strokeWidth={2.4} />
                <span>Debt Cleared! Account Active</span>
              </>
            ) : isProcessing ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                <span>Processing Paystack Top-Up...</span>
              </>
            ) : (
              <>
                <span>Pay ₦{topUpAmountNaira.toLocaleString('en-NG')} via Paystack</span>
                <ArrowRight size={14} strokeWidth={2.4} />
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

