'use client';

import React, { useState, useEffect } from 'react';
import { X, AlertTriangle, ShieldCheck } from 'lucide-react';
import { getStoredAuth } from '../lib/runtime';

export const SENDER_CANCELLABLE_STATUSES = [
  'pending',
  'searching_rider',
  'rider_assigned',
  'arrived_pickup',
] as const;

export function isOrderCancellableByCustomer(status?: string): boolean {
  return Boolean(status && SENDER_CANCELLABLE_STATUSES.includes(status as any));
}

export const QUICK_CANCEL_REASONS = [
  'Changed my mind',
  'Rider is taking too long',
  'Wrong pickup or drop-off address',
  'Package not ready yet',
] as const;

export interface CancelDeliveryModalProps {
  isOpen: boolean;
  trackingCode: string;
  orderIdOrCode: string;
  paymentMethod?: string;
  onClose: () => void;
  onCancelled: (result: {
    trackingCode: string;
    reason: string;
    refunded: boolean;
    order?: any;
  }) => void;
}

export function CancelDeliveryModal({
  isOpen,
  trackingCode,
  orderIdOrCode,
  paymentMethod,
  onClose,
  onCancelled,
}: CancelDeliveryModalProps) {
  const [selectedPreset, setSelectedPreset] = useState<string>(QUICK_CANCEL_REASONS[0]);
  const [customReason, setCustomReason] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setSelectedPreset(QUICK_CANCEL_REASONS[0]);
      setCustomReason('');
      setError(null);
      setIsSubmitting(false);
    }
  }, [isOpen, orderIdOrCode]);

  if (!isOpen) return null;

  const showsEscrowRefundNote =
    paymentMethod !== 'pay_on_pickup' && paymentMethod !== 'pay_on_delivery';

  const handleConfirmCancel = async () => {
    const { token } = getStoredAuth();
    if (!token) {
      setError('Please sign in as the order sender to cancel this delivery.');
      return;
    }

    const effectiveReason = customReason.trim() || selectedPreset || 'Cancelled by sender';
    setIsSubmitting(true);
    setError(null);

    try {
      const target = orderIdOrCode || trackingCode;
      const res = await fetch(`/api/v1/orders/${encodeURIComponent(target)}/cancel`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ reason: effectiveReason }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || 'Could not cancel this delivery right now.');
        return;
      }

      onCancelled({
        trackingCode,
        reason: effectiveReason,
        refunded: data?.order?.paymentStatus === 'refunded',
        order: data?.order,
      });
      onClose();
    } catch {
      setError('Network error cancelling delivery. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div
        data-testid="cancel-delivery-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cancel-delivery-modal-title"
        className="w-full max-w-md bg-white rounded-3xl p-5 space-y-4 border border-zinc-200 shadow-2xl text-zinc-900"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#18181B] text-[#FF5722] flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4.5 h-4.5" />
            </div>
            <div>
              <h3
                id="cancel-delivery-modal-title"
                className="text-base font-extrabold text-[#18181B]"
              >
                Cancel Delivery
              </h3>
              <p className="text-[11px] font-mono font-bold text-zinc-500">#{trackingCode}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close cancel delivery modal"
            className="p-1.5 rounded-full text-zinc-400 hover:text-zinc-800 hover:bg-zinc-100 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {showsEscrowRefundNote && (
          <div className="rounded-2xl bg-zinc-50 border border-zinc-200 p-3 flex items-start gap-2.5 text-xs text-zinc-700">
            <ShieldCheck className="w-4 h-4 text-[#FF5722] shrink-0 mt-0.5" />
            <span>
              Any paid wallet or card escrow will be automatically refunded to your Bayniks Wallet.
            </span>
          </div>
        )}

        <div className="space-y-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 block">
            Select a reason
          </span>
          <div className="flex flex-wrap gap-2">
            {QUICK_CANCEL_REASONS.map((preset) => {
              const isSelected = selectedPreset === preset && !customReason.trim();
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setSelectedPreset(preset);
                    setCustomReason('');
                  }}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition inline-flex items-center gap-1.5 cursor-pointer ${
                    isSelected
                      ? 'bg-[#18181B] text-white border-[#18181B]'
                      : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:border-zinc-400'
                  }`}
                >
                  {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-[#FF5722]" />}
                  <span>{preset}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="cancel-reason-textarea"
            className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 block"
          >
            Additional Note (Optional)
          </label>
          <textarea
            id="cancel-reason-textarea"
            rows={2}
            value={customReason}
            onChange={(e) => setCustomReason(e.target.value)}
            placeholder="Write a custom cancellation note..."
            data-testid="cancel-reason-input"
            className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 text-xs bg-zinc-50 focus:outline-none focus:border-[#18181B]"
          />
        </div>

        {error && (
          <div
            data-testid="cancel-delivery-error"
            className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700"
          >
            {error}
          </div>
        )}

        <div className="flex items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="flex-1 py-2.5 rounded-full border border-zinc-200 text-xs font-bold text-zinc-700 hover:bg-zinc-50 transition cursor-pointer"
          >
            Keep Delivery
          </button>
          <button
            type="button"
            onClick={() => void handleConfirmCancel()}
            disabled={isSubmitting}
            data-testid="confirm-cancel-delivery-btn"
            className="flex-1 py-2.5 rounded-full bg-[#18181B] hover:bg-rose-600 disabled:opacity-60 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#FF5722]" />
            <span>{isSubmitting ? 'Cancelling...' : 'Confirm Cancel'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

