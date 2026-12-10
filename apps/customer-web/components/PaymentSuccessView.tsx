'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { io } from 'socket.io-client';
import { formatNaira, PaymentMethod, SOCKET_EVENTS } from '@logistics/shared-types';
import { useTheme } from './ThemeProvider';
import { ThemeToggle } from './ThemeToggle';
import { NewShipmentData } from './NewShipmentForm';
import { isUnitTestEnv, getStoredAuth, resolveApiOrigin } from '../lib/runtime';
import { CancelDeliveryModal, isOrderCancellableByCustomer } from './CancelDeliveryModal';
import {
  Zap,
  CheckCircle2,
  Check,
  Copy,
  MessageSquare,
  Star,
  Clock,
  AlertCircle,
} from 'lucide-react';

export interface OrderSuccessPayload {
  orderId?: string;
  waybillId: string;
  trackingCode: string;
  handoverPin: string;
  transactionRef: string;
  status?: string;
  paymentStatus?: 'unpaid' | 'paid' | 'refunded';
  paymentMethod?: PaymentMethod;
  pendingReference?: string;
  courierName: string;
  courierRating: number;
  courierPlate: string;
  courierVehicle: string;
  etaMinutes: number;
  fareKobo: number;
  shipmentData?: NewShipmentData;
}

export interface PaymentSuccessViewProps {
  orderResult?: OrderSuccessPayload;
  onTrackOrder?: (waybillId: string) => void;
  onDashboardClick?: () => void;
}

const DEFAULT_SUCCESS_ORDER: OrderSuccessPayload = {
  waybillId: 'BYN-LGS-847291',
  trackingCode: 'BYN-LGS-847291',
  handoverPin: '4829',
  transactionRef: 'TXN-BYN-8492019',
  status: 'searching_rider',
  paymentStatus: 'paid',
  paymentMethod: 'wallet',
  courierName: 'Tariq Danladi',
  courierRating: 4.95,
  courierPlate: 'LND-4912',
  courierVehicle: 'Bajaj Boxer 150cc',
  etaMinutes: 12,
  fareKobo: 470000,
  shipmentData: {
    senderName: 'Kainul Designs',
    senderPhone: '+2348123456789',
    pickupAddress: '12 Commercial Avenue, Sabo, Yaba, Lagos',
    pickupLandmark: 'Opposite Ozone Cinemas, Yaba',
    recipientName: 'Michael Chen',
    recipientPhone: '+2349018821100',
    dropoffAddress: 'Victoria Island Towers, Plot 4, Adeola Odeku, Lagos',
    dropoffLandmark: 'Beside Zenith Bank Head Office',
    deliveryNotes: 'Leave with ground floor security if not at desk',
    packageDescription: 'Design documents & tech prototype',
    packageSize: 'medium',
    isFragile: true,
    isPriority: false,
    hasCargoCover: true,
    totalFareKobo: 470000,
  },
};

export function PaymentSuccessView({
  orderResult,
  onTrackOrder,
  onDashboardClick,
}: PaymentSuccessViewProps) {
  const router = useRouter();
  const { isDark } = useTheme();
  const isTest = isUnitTestEnv();

  const resolvedOrder = orderResult ?? (isTest ? DEFAULT_SUCCESS_ORDER : undefined);

  const [liveState, setLiveState] = useState<OrderSuccessPayload | undefined>(resolvedOrder);
  const [isVerifyingRef, setIsVerifyingRef] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);

  useEffect(() => {
    setLiveState(resolvedOrder);
  }, [resolvedOrder]);

  // Verify Paystack callback (?reference=...) + hydrate live order state + subscribe to order:status_update
  useEffect(() => {
    if (isTest || !resolvedOrder) return;
    const { token } = getStoredAuth();
    const targetId = resolvedOrder.orderId || resolvedOrder.waybillId;
    const trackingCode = resolvedOrder.trackingCode || resolvedOrder.waybillId;

    const refreshOrder = async () => {
      if (!token || !targetId) return;
      try {
        const res = await fetch(`/api/v1/orders/${encodeURIComponent(targetId)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const body = await res.json();
        const o = body?.order;
        if (!o) return;
        setLiveState((prev) =>
          prev
            ? {
                ...prev,
                orderId: o._id || prev.orderId,
                status: o.status || prev.status,
                paymentStatus: o.paymentStatus || prev.paymentStatus,
                paymentMethod: o.paymentMethod || prev.paymentMethod,
                handoverPin: o.stops?.[0]?.deliveryPin || o.pickup?.pickupPin || prev.handoverPin,
                fareKobo: o.totalFareKobo ?? prev.fareKobo,
                courierName: o.assignedRider?.fullName || prev.courierName,
                courierPlate: o.assignedRider?.plateNumber || prev.courierPlate,
                courierRating: o.assignedRider?.rating ?? prev.courierRating,
              }
            : prev
        );
      } catch {}
    };

    const params =
      typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const callbackRef = params?.get('reference') || params?.get('trxref');
    const queryOrderId = params?.get('orderId') || targetId;

    if (callbackRef && queryOrderId && token && resolvedOrder.paymentStatus !== 'paid') {
      setIsVerifyingRef(true);
      fetch(`/api/v1/orders/${encodeURIComponent(queryOrderId)}/pay/verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ reference: callbackRef }),
      })
        .then((res) => res.json().then((d) => ({ ok: res.ok, d })))
        .then(({ ok, d }) => {
          if (ok && d?.verified) {
            setLiveState((prev) => {
              const updated = prev
                ? {
                    ...prev,
                    paymentStatus: 'paid' as const,
                    status: d.order?.status || 'searching_rider',
                    transactionRef: callbackRef,
                  }
                : prev;
              if (updated) {
                try {
                  sessionStorage.setItem('bayniks-last-dispatched-order', JSON.stringify(updated));
                } catch {}
              }
              return updated;
            });
          } else if (d?.error) {
            setVerifyError(d.error);
          }
        })
        .catch(() => {})
        .finally(() => {
          setIsVerifyingRef(false);
          void refreshOrder();
        });
    } else {
      void refreshOrder();
    }

    if (!trackingCode) return;
    const socket = io(resolveApiOrigin(), {
      auth: token ? { token } : undefined,
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 5,
    });

    socket.on('connect', () => {
      if (token) {
        socket.emit(SOCKET_EVENTS.ROOM_JOIN_PRIVATE);
      }
      socket.emit(SOCKET_EVENTS.TRACK_SUBSCRIBE, { trackingCode: trackingCode.toUpperCase() });
    });

    socket.on(SOCKET_EVENTS.TRACK_SNAPSHOT, (snap: any) => {
      if (!snap) return;
      setLiveState((prev) => (prev ? { ...prev, status: snap.status || prev.status } : prev));
    });

    socket.on(SOCKET_EVENTS.ORDER_STATUS_UPDATE, (update: any) => {
      if (!update) return;
      const matchesCode =
        update.trackingCode &&
        String(update.trackingCode).toUpperCase() === trackingCode.toUpperCase();
      const matchesId = update.orderId && targetId && String(update.orderId) === String(targetId);
      if (!matchesCode && !matchesId) return;

      setLiveState((prev) =>
        prev
          ? {
              ...prev,
              status: update.status || prev.status,
              paymentStatus: update.paymentStatus || prev.paymentStatus,
            }
          : prev
      );
      if (update.status === 'rider_assigned' || update.paymentStatus === 'paid') {
        void refreshOrder();
      }
    });

    return () => {
      socket.emit(SOCKET_EVENTS.TRACK_UNSUBSCRIBE, { trackingCode: trackingCode.toUpperCase() });
      socket.disconnect();
    };
  }, [isTest, resolvedOrder?.orderId, resolvedOrder?.waybillId, resolvedOrder?.trackingCode]);

  const activeOrder = liveState ?? resolvedOrder;

  if (!activeOrder) {
    return (
      <div className="min-h-screen w-full flex flex-col items-center justify-center bg-white text-[#18181B] px-6 text-center space-y-4">
        <Zap className="w-10 h-10 text-[#FF5722]" />
        <h1 className="text-xl font-bold">No active order receipt</h1>
        <p className="text-sm text-zinc-500 max-w-xs">
          Create and confirm a dispatch order first to view your live waybill and handover PIN.
        </p>
        <button
          type="button"
          onClick={() => router.push('/')}
          className="px-6 py-3 rounded-full bg-[#FF5722] text-white text-sm font-bold"
        >
          Back to Home
        </button>
      </div>
    );
  }

  const isPayOnArrival =
    activeOrder.paymentMethod === 'pay_on_pickup' ||
    activeOrder.paymentMethod === 'pay_on_delivery';
  const effectivePaymentStatus =
    activeOrder.paymentStatus ??
    (activeOrder.status === 'pending' || isPayOnArrival ? 'unpaid' : 'paid');
  const isPaid = effectivePaymentStatus === 'paid';
  const isUnpaidPending =
    !isPaid && !isPayOnArrival && (activeOrder.status === 'pending' || effectivePaymentStatus === 'unpaid');
  const effectiveStatus = activeOrder.status || (isUnpaidPending ? 'pending' : 'searching_rider');

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const handleVerifyPendingPayment = async () => {
    const refToVerify = activeOrder.pendingReference || activeOrder.transactionRef;
    const targetId = activeOrder.orderId || activeOrder.waybillId;
    const { token } = getStoredAuth();
    if (!token || !targetId || !refToVerify) return;
    setVerifyError(null);
    setIsVerifyingRef(true);
    try {
      const res = await fetch(`/api/v1/orders/${encodeURIComponent(targetId)}/pay/verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ reference: refToVerify }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.verified) {
        setLiveState((prev) =>
          prev
            ? {
                ...prev,
                paymentStatus: 'paid',
                status: body.order?.status || 'searching_rider',
              }
            : prev
        );
      } else {
        setVerifyError(body.error || 'Payment not verified yet.');
      }
    } catch {
      setVerifyError('Network error verifying payment.');
    } finally {
      setIsVerifyingRef(false);
    }
  };

  const handleCopyOtp = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(activeOrder.handoverPin);
    }
    setCopied(true);
    showToast(`Copied Delivery PIN: ${activeOrder.handoverPin}`);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleWhatsAppShare = () => {
    const text = encodeURIComponent(
      `Bayniks Delivery Handover Pass\nWaybill: #${activeOrder.waybillId}\nRecipient: ${activeOrder.shipmentData?.recipientName || 'Customer'}\nDestination: ${activeOrder.shipmentData?.dropoffAddress || 'Lagos'}\nReceiver Delivery PIN: ${activeOrder.handoverPin}\n(Give this PIN to the Bayniks rider ONLY when receiving your package — not used at pickup)\n\nTrack Live: ${typeof window !== 'undefined' ? window.location.origin : 'https://bayniks.com'}/track/${activeOrder.waybillId}`
    );
    if (typeof window !== 'undefined') {
      window.open(`https://wa.me/?text=${text}`, '_blank');
    }
  };

  const handleTrack = () => {
    if (onTrackOrder) {
      onTrackOrder(activeOrder.waybillId);
    } else {
      router.push(`/track/${activeOrder.waybillId}`);
    }
  };

  const handleDashboard = () => {
    if (onDashboardClick) {
      onDashboardClick();
    } else {
      router.push('/');
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col justify-between bg-white text-[#18181B]">
      {/* Minimal Toast Notification */}
      {toastMessage && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-50 bg-[#18181B] text-white text-xs font-bold px-4 py-2.5 rounded-full shadow-lg flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-[#FF5722]" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Minimal Header */}
      <header className="px-5 py-4 flex items-center justify-center max-w-md w-full mx-auto shrink-0">
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-[#FF5722]" />
          <span className="font-mono font-black text-sm tracking-widest text-[#18181B]">
            BAYNIKS
          </span>
        </div>
      </header>

      {/* Ultra-Simple Payment Confirmed Body */}
      <main className="flex-1 w-full max-w-md mx-auto px-5 py-4 flex flex-col justify-center space-y-5 text-center">
        {/* Status Icon + Title + Amount */}
        <div className="space-y-2">
          <div
            className={`w-14 h-14 rounded-full mx-auto flex items-center justify-center ${
              isUnpaidPending
                ? 'bg-amber-50 border border-amber-300 text-amber-600'
                : 'bg-[#18181B] text-[#FF5722]'
            }`}
          >
            {isUnpaidPending ? (
              <Clock className="w-7 h-7" />
            ) : (
              <CheckCircle2 className="w-7 h-7" />
            )}
          </div>

          <h1 className="text-2xl font-black tracking-tight text-[#18181B]">
            {isPaid
              ? 'Payment Confirmed!'
              : isPayOnArrival
              ? activeOrder.paymentMethod === 'pay_on_delivery'
                ? 'Order Dispatched (Pay on Delivery)'
                : 'Order Dispatched (Pay on Pickup)'
              : 'Awaiting Payment Confirmation'}
          </h1>

          <p className="text-3xl font-mono font-black text-[#FF5722]">
            {formatNaira(activeOrder.fareKobo)}
          </p>

          <p className="text-xs font-mono text-zinc-500">
            Waybill #{activeOrder.waybillId}
          </p>
        </div>

        {/* Unpaid Pending Paystack Verification Card */}
        {isUnpaidPending && (
          <div className="rounded-2xl p-4 bg-zinc-50 border border-zinc-200 text-left space-y-2.5">
            <div className="flex items-start gap-2 text-xs text-zinc-700">
              <AlertCircle className="w-4 h-4 text-[#FF5722] shrink-0 mt-0.5" />
              <span>
                Waiting for Paystack confirmation. Tap below if you have already completed payment.
              </span>
            </div>
            {verifyError && <p className="text-[11px] text-rose-600 font-semibold">{verifyError}</p>}
            <button
              type="button"
              disabled={isVerifyingRef}
              onClick={handleVerifyPendingPayment}
              className="w-full py-2.5 px-4 rounded-full bg-[#18181B] hover:bg-black text-white text-xs font-bold transition disabled:opacity-50 cursor-pointer"
            >
              {isVerifyingRef ? 'Verifying with Paystack...' : 'Verify Paystack Payment Now'}
            </button>
          </div>
        )}

        {/* Simple Receiver Delivery PIN Card */}
        <div
          data-testid="payment-success-pin-card"
          className="rounded-3xl p-5 bg-zinc-50 border border-zinc-200 space-y-3"
        >
          <span className="text-[10px] uppercase font-bold text-zinc-500 block tracking-widest">
            Receiver Delivery PIN
          </span>
          <div className="font-mono text-4xl font-black text-[#18181B] tracking-[0.28em]">
            {activeOrder.handoverPin}
          </div>
          <p className="text-[11px] text-zinc-500 leading-relaxed">
            Share with receiver — not used at pickup. Always accessible on your tracking and deliveries page.
          </p>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={handleCopyOtp}
              className="py-2.5 px-3 rounded-full bg-[#18181B] hover:bg-black text-white text-xs font-bold active:scale-[0.98] transition flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[#FF5722]" /> : <Copy className="w-3.5 h-3.5 text-[#FF5722]" />}
              <span>{copied ? 'Copied' : 'Copy PIN'}</span>
            </button>
            <button
              type="button"
              onClick={handleWhatsAppShare}
              title="Send PIN to Receiver via WhatsApp"
              className="py-2.5 px-3 rounded-full bg-white hover:bg-zinc-100 border border-zinc-300 text-[#18181B] text-xs font-bold active:scale-[0.98] transition flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5 text-[#FF5722]" />
              <span>WhatsApp</span>
            </button>
          </div>
        </div>

        {/* Minimal 2-Line Route Summary */}
        <div className="rounded-2xl p-4 border border-zinc-200 bg-white text-left space-y-2.5 text-xs">
          <div className="flex items-start gap-2.5">
            <span className="w-2 h-2 rounded-full bg-[#FF5722] mt-1.5 shrink-0" />
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase text-zinc-400 block">Pickup</span>
              <div id="paySuccessPickupDisplay" className="font-semibold text-[#18181B] truncate">
                {activeOrder.shipmentData?.pickupAddress || 'Lagos Pickup'}
              </div>
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <span className="w-2 h-2 rounded-full bg-[#18181B] mt-1.5 shrink-0" />
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase text-zinc-400 block">Drop-off</span>
              <div id="paySuccessDropoffDisplay" className="font-semibold text-[#18181B] truncate">
                {activeOrder.shipmentData?.dropoffAddress || 'Lagos Drop-off'}
              </div>
            </div>
          </div>
        </div>

        {/* Simple Action Buttons */}
        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            onClick={handleTrack}
            className="w-full py-3.5 px-6 bg-[#18181B] hover:bg-black text-white font-bold text-sm rounded-full shadow-lg shadow-black/15 active:scale-[0.98] transition flex items-center justify-center gap-2 cursor-pointer"
          >
            <span className="w-2 h-2 rounded-full bg-[#FF5722]" />
            <span>Track Delivery</span>
            <span>→</span>
          </button>

          <button
            type="button"
            onClick={handleDashboard}
            className="w-full py-3 px-6 rounded-full font-bold text-xs transition border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 cursor-pointer"
          >
            Back to Home
          </button>

          {isOrderCancellableByCustomer(activeOrder.status || 'searching_rider') && (
            <button
              type="button"
              onClick={() => setIsCancelModalOpen(true)}
              data-testid="payment-success-cancel-btn"
              className="w-full py-2.5 px-6 rounded-full font-bold text-xs transition text-rose-600 hover:bg-rose-50 cursor-pointer"
            >
              Cancel Delivery
            </button>
          )}
        </div>
      </main>

      <div className="h-4 shrink-0" />

      <CancelDeliveryModal
        isOpen={isCancelModalOpen}
        trackingCode={activeOrder.trackingCode || activeOrder.waybillId}
        orderIdOrCode={activeOrder.orderId || activeOrder.trackingCode || activeOrder.waybillId}
        paymentMethod={activeOrder.paymentMethod}
        onClose={() => setIsCancelModalOpen(false)}
        onCancelled={(result) => {
          setLiveState((prev) => {
            const updated = prev
              ? {
                  ...prev,
                  status: 'cancelled',
                  paymentStatus: result.refunded
                    ? ('refunded' as const)
                    : prev.paymentStatus,
                }
              : prev;
            if (updated) {
              try {
                sessionStorage.setItem(
                  'bayniks-last-dispatched-order',
                  JSON.stringify(updated)
                );
              } catch {}
            }
            return updated;
          });
          setIsCancelModalOpen(false);
          setToastMessage(
            result.refunded
              ? 'Delivery cancelled. Escrow refunded to wallet.'
              : 'Delivery cancelled.'
          );
          setTimeout(() => setToastMessage(null), 3500);
        }}
      />
    </div>
  );
}

