import React, { useState } from 'react';
import {
  Wallet,
  ArrowUpRight,
  TrendingUp,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Building,
  ChevronRight,
  X,
  CreditCard,
  Sparkles,
} from 'lucide-react';
import { useRiderStore } from '../store/riderStore';
import { koboToNaira } from '@logistics/shared-types';

interface RiderEarningsSheetProps {
  isOpen: boolean;
  onClose: () => void;
}

export const RiderEarningsSheet: React.FC<RiderEarningsSheetProps> = ({ isOpen, onClose }) => {
  const {
    todayEarningsKobo,
    walletBalanceKobo,
    bankDetails,
    shiftSettledTrips,
    tripsCompletedToday,
    distanceCoveredKm,
    onTimeSlaPercent,
    requestInstantCashout,
    recentPayouts,
    simulationMode,
  } = useRiderStore();
  const [isCashoutSuccess, setIsCashoutSuccess] = useState(false);
  const [cashoutError, setCashoutError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  if (!isOpen) return null;

  const availableKobo = Math.max(0, walletBalanceKobo || todayEarningsKobo);
  const availableNaira = koboToNaira(availableKobo);
  const totalNaira = koboToNaira(todayEarningsKobo);
  const formattedAvailable = `₦${availableNaira.toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
  const formattedEarnings = `₦${totalNaira.toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
  const bankLabel = simulationMode
    ? 'GTBank • 0123****89'
    : bankDetails?.accountNumber
    ? `${bankDetails.bankName} • ${bankDetails.accountNumber}`
    : 'No bank linked — update in Settings';

  const handleInstantCashout = async () => {
    if (availableKobo <= 0 || isProcessing) return;
    setCashoutError(null);
    setIsProcessing(true);
    const result = await requestInstantCashout(availableKobo);
    setIsProcessing(false);
    if (result.success) {
      setIsCashoutSuccess(true);
      setTimeout(() => setIsCashoutSuccess(false), 4000);
    } else {
      setCashoutError(result.message || 'Instant cashout failed');
    }
  };

  return (
    <div
      className="absolute inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-3 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200"
      data-testid="rider-earnings-sheet"
    >
      <div className="w-full max-w-[390px] bg-white border-t-2 sm:border-2 border-zinc-200 rounded-t-3xl sm:rounded-3xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden safe-bottom text-zinc-900">
        {/* Header */}
        <div className="p-4 border-b border-zinc-200 flex items-center justify-between bg-zinc-50">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-[#FF6D1F] flex items-center justify-center text-white shadow-md">
              <Wallet className="w-4 h-4 text-white" />
            </div>
            <div>
              <h2 className="text-base font-black text-zinc-900">Shift Earnings & Wallet</h2>
              <p className="text-[10px] text-zinc-500">Guaranteed instant Nigerian bank settlement</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close earnings sheet"
            className="w-8 h-8 rounded-full bg-zinc-100 border border-zinc-200 text-zinc-600 hover:bg-zinc-200 flex items-center justify-center transition-colors active:scale-95 shadow-sm"
          >
            <X className="w-4 h-4 text-black" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-4 space-y-4 overflow-y-auto hide-scrollbar">
          {cashoutError && (
            <div
              data-testid="earnings-cashout-error"
              className="p-3.5 rounded-2xl bg-red-50 border border-red-300 text-red-800 text-xs font-bold"
            >
              {cashoutError}
            </div>
          )}

          {/* Success Banner */}
          {isCashoutSuccess && (
            <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-300 text-emerald-800 flex items-center gap-2.5 text-xs animate-in slide-in-from-top">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <div>
                <span className="font-bold">Payout Initiated!</span>
                <p className="text-[11px] text-emerald-700">
                  {formattedAvailable} has been dispatched to {bankLabel} via NIP.
                </p>
              </div>
            </div>
          )}

          {/* Main Earnings Card (Bayniks Atomic Orange Accent) */}
          <div className="relative overflow-hidden p-5 rounded-3xl bg-gradient-to-br from-orange-50 to-orange-100/60 border-2 border-[#FF6D1F]/30 shadow-md">
            <div className="absolute top-0 right-0 -mr-6 -mt-6 w-32 h-32 rounded-full bg-[#FF6D1F]/10 blur-2xl pointer-events-none" />

            <div className="flex items-center justify-between text-xs text-zinc-600">
              <span className="font-bold uppercase tracking-wider">Available for Cashout</span>
              <span className="px-2 py-0.5 rounded-full bg-zinc-900 text-white font-mono text-[10px] font-bold">
                Today: {formattedEarnings}
              </span>
            </div>

            <div className="text-3xl sm:text-4xl font-black font-mono tracking-tight text-zinc-900 mt-2">
              {formattedAvailable}
            </div>

            <p className="text-xs text-zinc-500 mt-1">
              Includes net delivery payouts + 100% customer tips
            </p>

            {/* Quick Cashout CTA */}
            <div className="mt-4 pt-4 border-t border-orange-200/80 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-zinc-700 min-w-0">
                <Building className="w-4 h-4 text-[#FF6D1F] shrink-0" />
                <span className="font-mono text-[11px] truncate">{bankLabel}</span>
              </div>

              <button
                type="button"
                onClick={handleInstantCashout}
                disabled={isProcessing || availableKobo <= 0}
                data-testid="earnings-sheet-cashout-btn"
                className="py-2.5 px-4 rounded-xl bg-[#FF6D1F] hover:bg-orange-600 active:scale-95 text-white font-black text-xs uppercase tracking-wider shadow-md shadow-orange-500/25 flex items-center gap-1.5 transition-all shrink-0 disabled:opacity-50"
              >
                <ArrowUpRight className="w-4 h-4" />
                <span>{isProcessing ? 'SENDING NIP...' : 'CASHOUT NOW'}</span>
              </button>
            </div>
          </div>

          {recentPayouts.length > 0 && (
            <div className="p-3 rounded-2xl bg-zinc-50 border border-zinc-200 space-y-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                Recent Bank Transfers
              </div>
              {recentPayouts.slice(0, 3).map((p) => (
                <div key={p.payoutId} className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-zinc-800 truncate">
                    {p.bankName} • {p.accountNumber}
                  </span>
                  <span className="font-mono font-bold text-zinc-900">
                    ₦{Math.round(p.amountKobo / 100).toLocaleString('en-NG')} ({p.status})
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Metric Stats Grid (Customer Page Style) */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="p-3 rounded-2xl bg-zinc-50 border border-zinc-200 text-center">
              <span className="text-[10px] font-bold uppercase text-zinc-500 block">Trips Today</span>
              <span className="text-lg font-black text-zinc-900 font-mono mt-0.5 block">{tripsCompletedToday}</span>
              <span className="text-[9px] text-emerald-600 font-bold">+4 this shift</span>
            </div>

            <div className="p-3 rounded-2xl bg-zinc-50 border border-zinc-200 text-center">
              <span className="text-[10px] font-bold uppercase text-zinc-500 block">On-Time SLA</span>
              <span className="text-lg font-black text-zinc-900 font-mono mt-0.5 block">{onTimeSlaPercent}%</span>
              <span className="text-[9px] text-[#FF6D1F] font-bold">Top 1% Tier</span>
            </div>

            <div className="p-3 rounded-2xl bg-zinc-50 border border-zinc-200 text-center">
              <span className="text-[10px] font-bold uppercase text-zinc-500 block">Distance</span>
              <span className="text-lg font-black text-zinc-900 font-mono mt-0.5 block">{distanceCoveredKm} km</span>
              <span className="text-[9px] text-zinc-500 font-bold">Lagos Metro</span>
            </div>
          </div>

          {/* Today's Completed Trips Section */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-zinc-500">
              <span className="uppercase tracking-wider">Settled Shift Deliveries</span>
              <span className="text-[11px] font-mono">{shiftSettledTrips.length} Recorded</span>
            </div>

            {shiftSettledTrips.map((trip) => (
              <div
                key={trip.id}
                className="p-3 rounded-2xl bg-white border border-zinc-200 space-y-2 shadow-sm"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-mono font-bold text-zinc-900">{trip.id}</span>
                    <span className="text-[10px] text-zinc-400 font-mono">• {trip.time}</span>
                  </div>
                  <span className="text-xs font-mono font-black text-emerald-600">
                    +₦{koboToNaira(trip.fareKobo + trip.tipKobo).toLocaleString('en-NG')}
                  </span>
                </div>

                <div className="text-[11px] text-zinc-600 space-y-1">
                  <div className="flex items-center gap-1 truncate">
                    <span className="w-1.5 h-1.5 rounded-full bg-zinc-400 shrink-0" />
                    <span className="truncate">{trip.from}</span>
                  </div>
                  <div className="flex items-center gap-1 truncate">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#FF6D1F] shrink-0" />
                    <span className="truncate text-zinc-800">{trip.to}</span>
                  </div>
                </div>

                {trip.tipKobo > 0 && (
                  <div className="text-[10px] font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded border border-amber-200 inline-flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-amber-600" />
                    <span>Includes ₦{koboToNaira(trip.tipKobo).toLocaleString()} Customer Tip</span>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

