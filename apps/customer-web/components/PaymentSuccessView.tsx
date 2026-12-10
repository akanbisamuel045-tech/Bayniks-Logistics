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
    <div className="min-h-screen w-full flex flex-col justify-between bg-slate-50 text-slate-900">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-50 bg-bayniks-orange text-white text-xs font-bold px-4 py-2.5 rounded-full shadow-bolt-glow flex items-center space-x-2 animate-bounce">
          <Zap className="w-4 h-4" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Top Header */}
      <header className="px-6 py-4 flex items-center justify-between max-w-xl w-full mx-auto shrink-0 border-b border-slate-200 bg-white">
        <div className="flex items-center space-x-2">
          <div className="w-8 h-8 rounded-xl bg-bayniks-orange text-white font-mono font-bold flex items-center justify-center shadow-bolt-glow text-sm">
            <Zap className="w-4 h-4" />
          </div>
          <span className="font-mono font-extrabold text-sm tracking-wider text-slate-900">BAYNIKS</span>
        </div>

        <div className="w-8" />
      </header>

      {/* Main Celebration Chassis */}
      <main className="flex-1 w-full max-w-xl mx-auto px-6 py-6 overflow-y-auto space-y-6 text-center">
        {/* Animated Status Circle */}
        <div
          className={`w-20 h-20 rounded-full border-2 mx-auto flex items-center justify-center shadow-sm transform transition hover:scale-105 ${
            isUnpaidPending
              ? 'bg-amber-100 border-amber-500 text-amber-600'
              : 'bg-orange-100 border-bayniks-orange text-bayniks-orange'
          }`}
        >
          {isUnpaidPending ? (
            <Clock className="w-10 h-10 text-amber-600" />
          ) : (
            <CheckCircle2 className="w-10 h-10 text-bayniks-orange" />
          )}
        </div>

        <div>
          <span
            className={`px-3.5 py-1 rounded-full font-mono text-[10px] font-extrabold uppercase tracking-wider inline-flex items-center space-x-1.5 border ${
              isUnpaidPending
                ? 'bg-amber-50 text-amber-700 border-amber-200'
                : 'bg-orange-50 text-bayniks-orange border-orange-200'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full animate-ping ${
                isUnpaidPending ? 'bg-amber-500' : 'bg-bayniks-orange'
              }`}
            />
            <span>
              {isUnpaidPending
                ? 'PAYMENT PENDING • AWAITING CONFIRMATION'
                : isPayOnArrival
                ? `${effectiveStatus.replace(/_/g, ' ').toUpperCase()} • ${
                    activeOrder.paymentMethod === 'pay_on_delivery' ? 'PAY ON DELIVERY' : 'PAY ON PICKUP'
                  }`
                : effectiveStatus === 'rider_assigned'
                ? 'COURIER ASSIGNED • LIVE RADAR ACTIVE'
                : 'COURIER DISPATCHED • REDIS GEO-MATCHED'}
            </span>
          </span>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight mt-2.5 text-slate-900">
            {isPaid
              ? 'Payment Confirmed!'
              : isPayOnArrival
              ? activeOrder.paymentMethod === 'pay_on_delivery'
                ? 'Order Dispatched (Pay on Delivery)'
                : 'Order Dispatched (Pay on Pickup)'
              : 'Awaiting Payment Confirmation'}
          </h1>
          <p className="text-3xl sm:text-4xl font-mono font-black text-bayniks-orange mt-1">
            {formatNaira(activeOrder.fareKobo)}
          </p>
          <p className="text-[11px] font-mono text-slate-500 mt-1">
            Reference: {activeOrder.transactionRef}
          </p>
        </div>

        {isUnpaidPending && (
          <div className="rounded-2xl p-4 bg-amber-50 border border-amber-200 text-left space-y-2.5">
            <div className="flex items-start gap-2 text-xs text-amber-900 font-medium">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                Your shipment is saved as pending until Paystack confirms payment. Dispatch starts automatically once settled.
              </span>
            </div>
            {verifyError && <p className="text-[11px] text-rose-700 font-semibold">{verifyError}</p>}
            <button
              type="button"
              disabled={isVerifyingRef}
              onClick={handleVerifyPendingPayment}
              className="w-full py-2.5 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold transition disabled:opacity-50"
            >
              {isVerifyingRef ? 'Verifying with Paystack...' : 'Verify Paystack Payment Now'}
            </button>
          </div>
        )}

        {/* Receiver Delivery PIN Card */}
        <div className="rounded-3xl p-5 border text-left flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm bg-white border-slate-200">
          <div>
            <span className="text-[10px] uppercase font-mono font-bold text-slate-500 block tracking-wider">
              Receiver Delivery PIN
            </span>
            <div className="font-mono text-3xl font-black text-slate-900 tracking-[0.25em] mt-1">
              {activeOrder.handoverPin}
            </div>
            <p className="text-[10px] text-slate-500 mt-0.5">
              Sent to receiver — not used at pickup. Receiver gives this 4-digit PIN to the rider before collecting the package.
            </p>
          </div>

          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={handleCopyOtp}
              className="px-4 py-2.5 rounded-xl bg-bayniks-orange text-white text-xs font-extrabold shadow-bolt-glow active:scale-95 transition flex items-center gap-1.5"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy PIN'}</span>
            </button>
            <button
              type="button"
              onClick={handleWhatsAppShare}
              title="Send PIN to Receiver via WhatsApp"
              className="p-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition flex items-center space-x-1.5"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span className="text-[11px]">WhatsApp Receiver</span>
            </button>
          </div>
        </div>

        {/* Itemized Order & Route Summary */}
        <div className="rounded-3xl p-5 border text-left space-y-3.5 bg-white border-slate-200 shadow-sm">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <span className="text-slate-500 font-mono font-bold uppercase text-[10px]">
              Waybill Tracking ID
            </span>
            <span className="font-mono font-extrabold text-slate-900 text-xs">
              #{activeOrder.waybillId}
            </span>
          </div>

          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <span className="text-slate-500 font-mono font-bold uppercase text-[10px]">
              Assigned Motorcycle Courier
            </span>
            <span className="font-bold text-slate-900 text-xs flex items-center gap-1">
              <span>{activeOrder.courierName}</span>
              <span className="inline-flex items-center gap-0.5 text-bayniks-orange">
                <Star className="w-3 h-3 fill-bayniks-orange text-bayniks-orange" />
                <span>{activeOrder.courierRating}</span>
              </span>
              <span>({activeOrder.courierPlate})</span>
            </span>
          </div>

          {/* Explicitly rendered Pickup & Dropoff elements with landmarks */}
          <div className="space-y-2.5 text-xs">
            <div>
              <span className="text-slate-500 font-mono uppercase text-[10px] block">
                Pickup Address & Landmark
              </span>
              <div id="paySuccessPickupDisplay" className="font-medium text-slate-900 mt-0.5">
                {activeOrder.shipmentData?.pickupAddress || ''}
              </div>
              <div className="text-[11px] text-slate-500 font-mono">
                Landmark: {activeOrder.shipmentData?.pickupLandmark || ''}
              </div>
            </div>

            <div>
              <span className="text-slate-500 font-mono uppercase text-[10px] block">
                Drop-off Destination & Landmark
              </span>
              <div id="paySuccessDropoffDisplay" className="font-medium text-slate-900 mt-0.5">
                {activeOrder.shipmentData?.dropoffAddress || ''}
              </div>
              <div className="text-[11px] text-slate-500 font-mono">
                Landmark: {activeOrder.shipmentData?.dropoffLandmark || ''}
              </div>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="space-y-3 pt-2">
          <button
            type="button"
            onClick={handleTrack}
            className="w-full py-4 px-6 bg-bayniks-orange hover:bg-bayniks-orangeDark text-white font-extrabold text-sm rounded-2xl shadow-bolt-glow active:scale-[0.98] transition flex items-center justify-center space-x-2"
          >
            <span>Track Live Courier on Radar</span>
            <span>→</span>
          </button>

          <button
            type="button"
            onClick={handleDashboard}
            className="w-full py-3.5 px-6 rounded-2xl font-bold text-xs transition border bg-white border-slate-300 text-slate-700 hover:bg-slate-100"
          >
            Return to Dispatch Dashboard
          </button>

          {isOrderCancellableByCustomer(activeOrder.status || 'searching_rider') && (
            <button
              type="button"
              onClick={() => setIsCancelModalOpen(true)}
              data-testid="payment-success-cancel-btn"
              className="w-full py-3 px-6 rounded-2xl font-bold text-xs transition border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
            >
              Cancel Delivery
            </button>
          )}
        </div>
      </main>

      {/* Footer */}
      <footer className="py-4 text-center text-[11px] font-mono text-slate-500 shrink-0 border-t border-slate-200 bg-white">
        Escrow Protected by Bayniks Logistics • ₦500k Cargo Insurance Active
      </footer>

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

