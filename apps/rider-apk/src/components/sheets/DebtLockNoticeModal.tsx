import React from 'react';
import { AlertTriangle, CheckCircle2, CreditCard, X } from 'lucide-react';
import { RiderDebtLockNotice } from '../../store/riderStore';

export interface DebtLockNoticeModalProps {
  notice: RiderDebtLockNotice | null;
  onClose: () => void;
  onOpenDebtTopUp?: () => void;
}

function formatNaira(kobo: number): string {
  const naira = Math.floor(Math.abs(kobo) / 100);
  return `${kobo < 0 ? '-' : ''}\u20a6${naira.toLocaleString('en-NG')}`;
}

export const DebtLockNoticeModal: React.FC<DebtLockNoticeModalProps> = ({
  notice,
  onClose,
  onOpenDebtTopUp,
}) => {
  if (!notice) return null;
  const isLocked = notice.type === 'locked';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="debt-lock-notice-title"
      data-testid="debt-lock-notice-modal"
      className="absolute inset-0 z-[120] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4"
    >
      <div className="w-full max-w-[390px] bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden border border-zinc-200">
        <div
          className={`px-5 py-4 flex items-center justify-between text-white ${
            isLocked ? 'bg-[#18181B]' : 'bg-emerald-600'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                isLocked ? 'bg-[#FF5722]' : 'bg-white/20'
              }`}
            >
              {isLocked ? <AlertTriangle size={18} /> : <CheckCircle2 size={18} />}
            </div>
            <h2 id="debt-lock-notice-title" className="text-sm font-black tracking-tight">
              {notice.title}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close debt notice"
            onClick={onClose}
            className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-sm text-zinc-700 leading-relaxed" data-testid="debt-lock-notice-message">
            {notice.message}
          </p>

          <div className="rounded-2xl bg-zinc-50 border border-zinc-200 px-4 py-3 flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-400">
              Wallet balance
            </span>
            <span
              className={`text-lg font-black tabular-nums ${
                notice.balanceKobo < 0 ? 'text-red-600' : 'text-zinc-900'
              }`}
            >
              {formatNaira(notice.balanceKobo)}
            </span>
          </div>

          {isLocked && (
            <ol className="text-xs text-zinc-600 space-y-1.5 list-decimal list-inside">
              <li>Open your Wallet and top up the outstanding amount via Paystack.</li>
              <li>Once the balance is back above the limit, dispatch unlocks automatically.</li>
              <li>Still locked? Contact Admin Support from the Help menu.</li>
            </ol>
          )}

          <div className="space-y-2.5 pt-1">
            {isLocked && onOpenDebtTopUp && (
              <button
                type="button"
                data-testid="debt-lock-notice-topup-btn"
                onClick={() => {
                  onClose();
                  onOpenDebtTopUp();
                }}
                className="w-full h-12 rounded-full bg-[#FF5722] hover:bg-[#E64A19] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <CreditCard size={16} />
                <span>Clear Debt via Paystack</span>
              </button>
            )}
            <button
              type="button"
              data-testid="debt-lock-notice-dismiss-btn"
              onClick={onClose}
              className="w-full h-12 rounded-full bg-[#18181B] hover:bg-black text-white font-bold text-sm cursor-pointer"
            >
              {isLocked ? 'I Understand' : 'Got it \u2014 Ready to Ride'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default DebtLockNoticeModal;

