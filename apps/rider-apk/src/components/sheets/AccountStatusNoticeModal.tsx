import React from 'react';
import { CheckCircle2, ShieldAlert, PowerOff, X } from 'lucide-react';
import { RiderAccountStatusNotice } from '../../store/riderStore';

export interface AccountStatusNoticeModalProps {
  notice: RiderAccountStatusNotice | null;
  onClose: () => void;
}

export const AccountStatusNoticeModal: React.FC<AccountStatusNoticeModalProps> = ({
  notice,
  onClose,
}) => {
  if (!notice) return null;
  const isGood = notice.type === 'reactivated';
  const Icon = isGood ? CheckCircle2 : notice.type === 'forced_offline' ? PowerOff : ShieldAlert;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-status-notice-title"
      data-testid="account-status-notice-modal"
      className="absolute inset-0 z-[120] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4"
    >
      <div className="w-full max-w-[390px] bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden border border-zinc-200">
        <div
          className={`px-5 py-4 flex items-center justify-between text-white ${
            isGood ? 'bg-emerald-600' : 'bg-[#18181B]'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                isGood ? 'bg-white/20' : 'bg-[#FF5722]'
              }`}
            >
              <Icon size={18} />
            </div>
            <h2 id="account-status-notice-title" className="text-sm font-black tracking-tight">
              {notice.title}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close account notice"
            onClick={onClose}
            className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>
        <div className="p-5 space-y-4">
          <p className="text-sm text-zinc-700 leading-relaxed" data-testid="account-status-notice-message">
            {notice.message}
          </p>
          <button
            type="button"
            data-testid="account-status-notice-dismiss-btn"
            onClick={onClose}
            className="w-full h-12 rounded-full bg-[#18181B] hover:bg-black text-white font-bold text-sm cursor-pointer"
          >
            Got It
          </button>
        </div>
      </div>
    </div>
  );
};

export default AccountStatusNoticeModal;

