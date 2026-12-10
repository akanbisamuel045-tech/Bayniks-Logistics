'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { formatNaira, normalizeNigerianPhone, PaymentMethod } from '@logistics/shared-types';
import { useTheme } from './ThemeProvider';
import { ThemeToggle } from './ThemeToggle';
import { NewShipmentData } from './NewShipmentForm';
import { isUnitTestEnv, getStoredAuth } from '../lib/runtime';
import {
  ArrowLeft,
  AlertTriangle,
  Package,
  Zap,
  CreditCard,
  Landmark,
  Banknote,
  ShieldCheck,
  ExternalLink,
  Copy,
  Check,
} from 'lucide-react';

export type PaymentMethodChoice =
  | 'wallet_escrow'
  | 'card'
  | 'bank_transfer'
  | 'pay_on_pickup'
  | 'pay_on_delivery';

function mapDraftPaymentChoice(method?: PaymentMethod, fallback: PaymentMethodChoice = 'pay_on_pickup'): PaymentMethodChoice {
  switch (method) {
    case 'wallet':
      return 'wallet_escrow';
    case 'card_bank':
      return 'card';
    case 'pay_on_delivery':
      return 'pay_on_delivery';
    case 'pay_on_pickup':
      return 'pay_on_pickup';
    default:
      return fallback;
  }
}

export interface CheckoutConfirmationViewProps {
  shipmentData?: NewShipmentData;
  walletBalanceKobo?: number;
  onBackClick?: () => void;
  onConfirmSuccess?: (orderResult: {
    waybillId: string;
    trackingCode: string;
    handoverPin: string;
    transactionRef: string;
    courierName: string;
    courierRating: number;
    courierPlate: string;
    courierVehicle: string;
    etaMinutes: number;
    fareKobo: number;
    shipmentData: NewShipmentData;
  }) => void;
}

const DEFAULT_SHIPMENT_DATA: NewShipmentData = {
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
  totalFareKobo: 470000, // ₦4,700.00
};

export function CheckoutConfirmationView({
  shipmentData,
  walletBalanceKobo,
  onBackClick,
  onConfirmSuccess,
}: CheckoutConfirmationViewProps) {
  const router = useRouter();
  const { isDark } = useTheme();
  const isTest = isUnitTestEnv();

  const effectiveShipmentData =
    shipmentData ?? (isTest ? DEFAULT_SHIPMENT_DATA : undefined);

  const [liveWalletBalanceKobo, setLiveWalletBalanceKobo] = useState<number>(
    walletBalanceKobo ?? (isTest ? 3425000 : 0)
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodChoice>(() =>
    mapDraftPaymentChoice(
      effectiveShipmentData?.paymentMethod,
      isTest ? 'wallet_escrow' : 'pay_on_pickup'
    )
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submissionError, setSubmissionError] = useState<string | null>(null);
  const [pendingPaystackCheckout, setPendingPaystackCheckout] = useState<{
    orderId: string;
    trackingCode: string;
    handoverPin: string;
    fareKobo: number;
    reference: string;
    authorizationUrl: string;
    channel: 'card' | 'bank_transfer';
    dedicatedAccount?: { accountNumber: string; bankName: string };
  } | null>(null);
  const [isVerifyingPaystack, setIsVerifyingPaystack] = useState(false);
  const [copiedAccount, setCopiedAccount] = useState(false);

  useEffect(() => {
    if (effectiveShipmentData?.paymentMethod) {
      setPaymentMethod(
        mapDraftPaymentChoice(
          effectiveShipmentData.paymentMethod,
          isTest ? 'wallet_escrow' : 'pay_on_pickup'
        )
      );
    }
  }, [effectiveShipmentData?.paymentMethod, isTest]);

  useEffect(() => {
    if (isTest || walletBalanceKobo !== undefined) return;
    const { token } = getStoredAuth();
    if (!token) return;
    fetch('/api/v1/wallet/me', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data.balanceKobo === 'number') {
          setLiveWalletBalanceKobo(data.balanceKobo);
        }
      })
      .catch(() => {});
  }, [isTest, walletBalanceKobo]);

  if (!effectiveShipmentData) {
    return (
      <div className="min-h-screen w-full flex flex-col items-center justify-center bg-white text-[#18181B] px-6 text-center space-y-4">
        <Package className="w-10 h-10 text-[#FF5722]" />
        <h1 className="text-xl font-bold">No active booking draft</h1>
        <p className="text-sm text-zinc-500 max-w-xs">
          Enter your pickup and drop-off locations first to continue to payment.
        </p>
        <button
          type="button"
          onClick={() => router.push('/')}
          className="px-6 py-3 rounded-full bg-[#FF5722] text-white text-sm font-bold"
        >
          Start New Booking
        </button>
      </div>
    );
  }

  const effectiveWalletBalance = walletBalanceKobo ?? liveWalletBalanceKobo;
  const isWalletSufficient = effectiveWalletBalance >= effectiveShipmentData.totalFareKobo;

  const handleBack = () => {
    if (onBackClick) {
      onBackClick();
    } else {
      router.push('/');
    }
  };

  const handleConfirmAndDispatch = async () => {
    setSubmissionError(null);

    if (paymentMethod === 'wallet_escrow' && !isWalletSufficient) {
      setSubmissionError('Insufficient Bayniks Wallet balance. Please top up or select another method.');
      return;
    }

    setIsSubmitting(true);

    if (isTest) {
      setTimeout(() => {
        setIsSubmitting(false);

        const generatedWaybillId = `BYN-LGS-${Math.floor(100000 + Math.random() * 900000)}`;
        const generatedOtp = `${Math.floor(1000 + Math.random() * 9000)}`;
        const generatedRef = `TXN-BYN-${Date.now().toString().slice(-7)}`;

        const orderResult = {
          waybillId: generatedWaybillId,
          trackingCode: generatedWaybillId,
          handoverPin: generatedOtp,
          transactionRef: generatedRef,
          courierName: 'Tariq Danladi',
          courierRating: 4.95,
          courierPlate: 'LND-4912',
          courierVehicle: 'Bajaj Boxer 150cc',
          etaMinutes: 12,
          fareKobo: effectiveShipmentData.totalFareKobo,
          shipmentData: effectiveShipmentData,
        };

        try {
          sessionStorage.setItem('bayniks-last-dispatched-order', JSON.stringify(orderResult));
        } catch {}

        if (onConfirmSuccess) {
          onConfirmSuccess(orderResult);
        } else {
          router.push('/shipment/success');
        }
      }, 600);
      return;
    }

    try {
      const { token } = getStoredAuth();
      if (!token) {
        setIsSubmitting(false);
        setSubmissionError('Please sign in first to dispatch a live delivery order.');
        return;
      }

      const apiPaymentMethod: PaymentMethod =
        paymentMethod === 'wallet_escrow'
          ? 'wallet'
          : paymentMethod === 'card' || paymentMethod === 'bank_transfer'
          ? 'card_bank'
          : paymentMethod === 'pay_on_delivery'
          ? 'pay_on_delivery'
          : 'pay_on_pickup';

      const stopsPayload =
        effectiveShipmentData.stops && effectiveShipmentData.stops.length > 0
          ? effectiveShipmentData.stops.map((s) => ({
              recipientName: s.recipientName,
              recipientPhone: normalizeNigerianPhone(s.recipientPhone),
              dropoffAddress: s.dropoffAddress,
              dropoffLandmark: s.dropoffLandmark,
              dropoffLocation: s.dropoffLocation || { lat: 6.4474, lng: 3.4723 },
              packageDescription: s.packageDescription || 'Parcel Delivery',
            }))
          : [
              {
                recipientName: effectiveShipmentData.recipientName,
                recipientPhone: normalizeNigerianPhone(effectiveShipmentData.recipientPhone),
                dropoffAddress: effectiveShipmentData.dropoffAddress,
                dropoffLandmark: effectiveShipmentData.dropoffLandmark,
                dropoffLocation: effectiveShipmentData.dropoffLocation || { lat: 6.4474, lng: 3.4723 },
                packageDescription: effectiveShipmentData.packageDescription || 'Parcel Delivery',
              },
            ];

      const res = await fetch('/api/v1/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          vehicleType: 'bike',
          paymentMethod: apiPaymentMethod,
          pickup: {
            address: effectiveShipmentData.pickupAddress,
            landmark: effectiveShipmentData.pickupLandmark,
            location: effectiveShipmentData.pickupLocation || { lat: 6.5933, lng: 3.3421 },
            contactName: effectiveShipmentData.senderName,
            contactPhone: normalizeNigerianPhone(effectiveShipmentData.senderPhone),
          },
          stops: stopsPayload,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSubmissionError(data.error || 'Failed to dispatch order. Check required fields.');
        setIsSubmitting(false);
        return;
      }

      const createdOrder = data.order;
      let resolvedPaymentStatus: 'unpaid' | 'paid' = 'unpaid';
      let resolvedOrderStatus: string = createdOrder?.status || 'pending';
      let transactionRef = createdOrder?._id || createdOrder?.trackingCode;

      if (paymentMethod === 'wallet_escrow' && createdOrder?._id) {
        const payRes = await fetch('/api/v1/wallet/pay-order', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ orderId: createdOrder._id }),
        });
        if (!payRes.ok) {
          const payErr = await payRes.json().catch(() => ({}));
          setSubmissionError(payErr.error || 'Wallet escrow lock failed');
          setIsSubmitting(false);
          return;
        }
        resolvedPaymentStatus = 'paid';
        resolvedOrderStatus = 'searching_rider';
      } else if (
        (paymentMethod === 'card' || paymentMethod === 'bank_transfer') &&
        createdOrder?._id
      ) {
        const channel = paymentMethod === 'bank_transfer' ? 'bank_transfer' : 'card';
        const callbackUrl =
          typeof window !== 'undefined'
            ? `${window.location.origin}/shipment/success?orderId=${encodeURIComponent(createdOrder._id)}`
            : undefined;
        const initRes = await fetch(`/api/v1/orders/${createdOrder._id}/pay/initialize`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ channel, callbackUrl }),
        });
        const initData = await initRes.json().catch(() => ({}));
        if (!initRes.ok) {
          setSubmissionError(initData.error || 'Failed to initialize Paystack checkout session');
          setIsSubmitting(false);
          return;
        }

        transactionRef = initData.reference || transactionRef;
        const pendingResult = {
          orderId: createdOrder._id,
          waybillId: createdOrder.trackingCode,
          trackingCode: createdOrder.trackingCode,
          handoverPin: createdOrder.stops?.[0]?.deliveryPin || createdOrder.pickup?.pickupPin || '',
          transactionRef,
          pendingReference: initData.reference,
          status: createdOrder.status || 'pending',
          paymentStatus: 'unpaid' as const,
          paymentMethod: 'card_bank' as PaymentMethod,
          courierName: 'Awaiting Payment Verification...',
          courierRating: 5.0,
          courierPlate: 'Pending',
          courierVehicle: 'Express Bike',
          etaMinutes: 10,
          fareKobo: createdOrder.totalFareKobo ?? effectiveShipmentData.totalFareKobo,
          shipmentData: effectiveShipmentData,
        };
        try {
          sessionStorage.setItem('bayniks-last-dispatched-order', JSON.stringify(pendingResult));
        } catch {}

        // If Paystack returned a live hosted checkout URL (non-simulated), redirect immediately
        if (
          channel === 'card' &&
          typeof initData.authorizationUrl === 'string' &&
          !initData.authorizationUrl.includes('checkout.paystack.com/acc_') &&
          typeof window !== 'undefined'
        ) {
          setIsSubmitting(false);
          window.location.assign(initData.authorizationUrl);
          return;
        }

        // Otherwise show dedicated Card / Bank Transfer Paystack verification sheet
        setIsSubmitting(false);
        setPendingPaystackCheckout({
          orderId: createdOrder._id,
          trackingCode: createdOrder.trackingCode,
          handoverPin: createdOrder.stops?.[0]?.deliveryPin || createdOrder.pickup?.pickupPin || '',
          fareKobo: createdOrder.totalFareKobo ?? effectiveShipmentData.totalFareKobo,
          reference: initData.reference,
          authorizationUrl: initData.authorizationUrl || '',
          channel,
          dedicatedAccount: initData.dedicatedAccount,
        });
        return;
      }

      const orderResult = {
        orderId: createdOrder._id,
        waybillId: createdOrder.trackingCode,
        trackingCode: createdOrder.trackingCode,
        handoverPin: createdOrder.pickup?.pickupPin || '',
        transactionRef,
        status: resolvedOrderStatus,
        paymentStatus: resolvedPaymentStatus,
        paymentMethod: apiPaymentMethod,
        courierName: 'Matching Nearest Courier...',
        courierRating: 5.0,
        courierPlate: 'Live Dispatch',
        courierVehicle: 'Express Bike',
        etaMinutes: 10,
        fareKobo: createdOrder.totalFareKobo ?? effectiveShipmentData.totalFareKobo,
        shipmentData: effectiveShipmentData,
      };

      try {
        sessionStorage.setItem('bayniks-last-dispatched-order', JSON.stringify(orderResult));
      } catch {}

      setIsSubmitting(false);
      if (onConfirmSuccess) {
        onConfirmSuccess(orderResult);
      } else {
        router.push('/shipment/success');
      }
    } catch (err: any) {
      setIsSubmitting(false);
      setSubmissionError(err?.message || 'Unable to connect to dispatch server');
    }
  };

  const handleVerifyPaystackCheckout = async () => {
    if (!pendingPaystackCheckout) return;
    setSubmissionError(null);
    setIsVerifyingPaystack(true);

    try {
      const { token } = getStoredAuth();
      const verifyRes = await fetch(
        `/api/v1/orders/${pendingPaystackCheckout.orderId}/pay/verify`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ reference: pendingPaystackCheckout.reference }),
        }
      );
      const verifyData = await verifyRes.json().catch(() => ({}));
      if (!verifyRes.ok || !verifyData.verified) {
        setSubmissionError(
          verifyData.error || 'Payment verification failed or not completed yet.'
        );
        setIsVerifyingPaystack(false);
        return;
      }

      const verifiedOrder = verifyData.order;
      const finalResult = {
        orderId: verifiedOrder?._id || pendingPaystackCheckout.orderId,
        waybillId: verifiedOrder?.trackingCode || pendingPaystackCheckout.trackingCode,
        trackingCode: verifiedOrder?.trackingCode || pendingPaystackCheckout.trackingCode,
        handoverPin:
          verifiedOrder?.stops?.[0]?.deliveryPin ||
          verifiedOrder?.pickup?.pickupPin ||
          pendingPaystackCheckout.handoverPin,
        transactionRef: pendingPaystackCheckout.reference,
        status: verifiedOrder?.status || 'searching_rider',
        paymentStatus: 'paid' as const,
        paymentMethod: 'card_bank' as PaymentMethod,
        courierName: 'Matching Nearest Courier...',
        courierRating: 5.0,
        courierPlate: 'Live Dispatch',
        courierVehicle: 'Express Bike',
        etaMinutes: 10,
        fareKobo: verifiedOrder?.totalFareKobo ?? pendingPaystackCheckout.fareKobo,
        shipmentData: effectiveShipmentData,
      };

      try {
        sessionStorage.setItem('bayniks-last-dispatched-order', JSON.stringify(finalResult));
      } catch {}

      setIsVerifyingPaystack(false);
      setPendingPaystackCheckout(null);
      if (onConfirmSuccess) {
        onConfirmSuccess(finalResult);
      } else {
        router.push(
          `/shipment/success?orderId=${encodeURIComponent(finalResult.orderId)}&reference=${encodeURIComponent(finalResult.transactionRef)}`
        );
      }
    } catch (err: any) {
      setIsVerifyingPaystack(false);
      setSubmissionError(err?.message || 'Unable to verify Paystack transaction');
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col justify-between bg-slate-50 text-slate-900">
      {/* Top Header */}
      <header className="px-6 py-4 flex items-center justify-between max-w-2xl w-full mx-auto shrink-0 border-b border-slate-200 bg-white">
        <button
          type="button"
          onClick={handleBack}
          aria-label="Back to new shipment"
          className="w-10 h-10 rounded-full flex items-center justify-center transition active:scale-95 bg-white text-slate-800 shadow-sm border border-slate-200 hover:bg-slate-100"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <h1 className="text-sm font-extrabold tracking-tight text-slate-900">Review & Confirm Dispatch</h1>

        <div className="w-10" />
      </header>

      {/* Main Review Chassis */}
      <main className="flex-1 w-full max-w-2xl mx-auto px-6 py-6 overflow-y-auto space-y-5">
        {submissionError && (
          <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center justify-between gap-2 font-medium">
            <div className="flex items-center space-x-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
              <span className="font-medium">{submissionError}</span>
            </div>
            {submissionError.toLowerCase().includes('sign in') && (
              <button
                type="button"
                onClick={() => router.push('/auth/signin')}
                className="px-3 py-1.5 rounded-xl bg-[#FF5722] text-white font-bold shrink-0"
              >
                Sign in
              </button>
            )}
          </div>
        )}

        {/* 1. Route Specs Card */}
        <div className="p-5 rounded-3xl border space-y-4 bg-white border-slate-200 shadow-sm">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <span className="text-xs font-mono font-bold uppercase text-slate-500">
              Corridor Route Details
            </span>
            <span className="px-2 py-0.5 rounded-full bg-bayniks-orange/15 text-bayniks-orange text-[10px] font-mono font-bold">
              Lagos Metro SLA ~12m
            </span>
          </div>

          <div className="space-y-4">
            {/* Pickup */}
            <div className="flex items-start space-x-3">
              <span className="w-3 h-3 rounded-full bg-emerald-500 ring-4 ring-emerald-500/20 mt-1 shrink-0" />
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 block">
                  Pickup Location
                </span>
                <p className="text-xs font-extrabold text-slate-900 mt-0.5">
                  {effectiveShipmentData.pickupAddress}
                </p>
                <div className="text-[11px] text-slate-600 font-mono mt-0.5">
                  <span className="text-bayniks-orange font-bold">Landmark:</span>{' '}
                  {effectiveShipmentData.pickupLandmark}
                </div>
                <p className="text-[11px] text-slate-500 font-medium mt-0.5">
                  Sender: {effectiveShipmentData.senderName} ({effectiveShipmentData.senderPhone})
                </p>
              </div>
            </div>

            {/* Drop-off */}
            <div className="flex items-start space-x-3">
              <span className="w-3 h-3 rounded-full bg-bayniks-orange ring-4 ring-bayniks-orange/20 mt-1 shrink-0" />
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 block">
                  Drop-off Destination
                </span>
                <p className="text-xs font-extrabold text-slate-900 mt-0.5">
                  {effectiveShipmentData.dropoffAddress}
                </p>
                <div className="text-[11px] text-slate-600 font-mono mt-0.5">
                  <span className="text-bayniks-orange font-bold">Landmark:</span>{' '}
                  {effectiveShipmentData.dropoffLandmark}
                </div>
                <p className="text-[11px] text-slate-500 font-medium mt-0.5">
                  Recipient: {effectiveShipmentData.recipientName} ({effectiveShipmentData.recipientPhone})
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* 2. Package Specifications Card */}
        <div className="p-4 rounded-3xl border flex items-center justify-between bg-white border-slate-200 shadow-sm">
          <div>
            <span className="text-[10px] font-mono uppercase text-slate-500 block">
              Item & Specifications
            </span>
            <div className="text-xs font-extrabold text-slate-900 mt-0.5">
              {effectiveShipmentData.packageDescription}
            </div>
            <div className="text-[11px] text-slate-500 font-mono mt-0.5 capitalize">
              Size: {effectiveShipmentData.packageSize} •{' '}
              {effectiveShipmentData.isFragile && 'Fragile • '}
              {effectiveShipmentData.isPriority && 'Priority SLA • '}
              {effectiveShipmentData.hasCargoCover && '₦500k Insured'}
            </div>
          </div>

          <div className="w-10 h-10 rounded-2xl bg-bayniks-orange/15 text-bayniks-orange flex items-center justify-center shrink-0">
            <Package className="w-5 h-5" />
          </div>
        </div>

        {/* 3. Payment Method Choice */}
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-mono font-bold uppercase text-slate-500">
              Payment Method & Escrow
            </span>
            <span className="text-[11px] font-mono text-bayniks-orange font-bold">
              Atomic Multi-Doc Hold
            </span>
          </div>

          <div className="space-y-2.5">
            {/* Pay on Pickup Option (Instant Live Dispatch) */}
            <div
              onClick={() => setPaymentMethod('pay_on_pickup')}
              className={`p-4 rounded-2xl border cursor-pointer transition flex items-center justify-between ${
                paymentMethod === 'pay_on_pickup'
                  ? 'border-bayniks-orange bg-orange-50/50 ring-1 ring-bayniks-orange shadow-sm'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-center space-x-3">
                <div className="w-9 h-9 rounded-xl bg-[#18181B] text-[#FF5722] flex items-center justify-center">
                  <Banknote className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-extrabold text-slate-900">
                    Pay on Pickup (Cash / Transfer)
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                    Immediately broadcasts to nearest Bayniks riders
                  </div>
                </div>
              </div>

              <span className="text-[10px] font-mono font-bold text-[#FF5722]">Instant</span>
            </div>

            {/* Wallet Escrow Option */}
            <div
              onClick={() => setPaymentMethod('wallet_escrow')}
              className={`p-4 rounded-2xl border cursor-pointer transition flex items-center justify-between ${
                paymentMethod === 'wallet_escrow'
                  ? 'border-bayniks-orange bg-orange-50/50 ring-1 ring-bayniks-orange shadow-sm'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-center space-x-3">
                <div className="w-9 h-9 rounded-xl bg-bayniks-orange text-white flex items-center justify-center shadow-xs">
                  <Zap className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-extrabold text-slate-900">
                    Bayniks Escrow Wallet
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                    Balance: {formatNaira(effectiveWalletBalance)}
                  </div>
                </div>
              </div>

              <div className="text-right">
                <span
                  className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full ${
                    isWalletSufficient
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-rose-50 text-rose-700 border border-rose-200'
                  }`}
                >
                  {isWalletSufficient ? 'Available' : 'Insufficient'}
                </span>
              </div>
            </div>

            {/* Paystack Card Option */}
            <div
              onClick={() => setPaymentMethod('card')}
              className={`p-4 rounded-2xl border cursor-pointer transition flex items-center justify-between ${
                paymentMethod === 'card'
                  ? 'border-bayniks-orange bg-orange-50/50 ring-1 ring-bayniks-orange shadow-sm'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-center space-x-3">
                <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 border border-sky-200 flex items-center justify-center">
                  <CreditCard className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-extrabold text-slate-900">
                    Paystack Debit Card
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                    Visa, Mastercard, Verve (Instant Tokenization)
                  </div>
                </div>
              </div>

              <span className="text-[10px] font-mono text-slate-400">Direct Pay</span>
            </div>

            {/* Bank Transfer Option */}
            <div
              onClick={() => setPaymentMethod('bank_transfer')}
              className={`p-4 rounded-2xl border cursor-pointer transition flex items-center justify-between ${
                paymentMethod === 'bank_transfer'
                  ? 'border-bayniks-orange bg-orange-50/50 ring-1 ring-bayniks-orange shadow-sm'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-center space-x-3">
                <div className="w-9 h-9 rounded-xl bg-purple-50 text-purple-600 border border-purple-200 flex items-center justify-center">
                  <Landmark className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-extrabold text-slate-900">
                    Direct Bank Transfer
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                    Instant Dedicated Virtual Account
                  </div>
                </div>
              </div>

              <span className="text-[10px] font-mono text-slate-400">Monnify / Paystack</span>
            </div>

            {effectiveShipmentData?.paymentMethod === 'pay_on_delivery' && (
              <div
                onClick={() => setPaymentMethod('pay_on_delivery')}
                className={`p-4 rounded-2xl border cursor-pointer transition flex items-center justify-between ${
                  paymentMethod === 'pay_on_delivery'
                    ? 'border-bayniks-orange bg-orange-50/50 ring-1 ring-bayniks-orange shadow-sm'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center space-x-3">
                  <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center">
                    <Banknote className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-extrabold text-slate-900">
                      Pay on Delivery
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                      Recipient settles dispatch rider at drop-off
                    </div>
                  </div>
                </div>

                <span className="text-[10px] font-mono font-bold text-[#FF5722]">Instant</span>
              </div>
            )}
          </div>
        </div>

        {/* 4. Total Fare Calculation Banner */}
        <div className="p-4 rounded-2xl bg-orange-50/80 border border-orange-200 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-mono uppercase text-slate-500 block font-semibold">
              Total Escrow Fare
            </span>
            <div className="text-2xl font-mono font-black text-slate-900">
              {formatNaira(effectiveShipmentData.totalFareKobo)}
            </div>
          </div>

          <div className="text-right text-[11px] font-mono text-slate-500">
            <div>VAT & Insurance Included</div>
            <div className="text-emerald-700 font-bold">Held safely until 4-digit OTP</div>
          </div>
        </div>

        {/* Submit Dispatch Action */}
        <div className="pt-2">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={handleConfirmAndDispatch}
            className="w-full py-4 px-6 bg-bayniks-orange hover:bg-bayniks-orangeDark text-white font-extrabold text-sm rounded-2xl shadow-bolt-glow active:scale-[0.98] transition flex items-center justify-center space-x-2 disabled:opacity-50"
          >
            <span>
              {isSubmitting
                ? 'Assigning Nearest Bike Courier...'
                : `Confirm & Lock Escrow (${formatNaira(effectiveShipmentData.totalFareKobo)})`}
            </span>
            <span>→</span>
          </button>
        </div>
      </main>

      {/* Footer */}
      <footer className="py-3 text-center text-[11px] font-mono text-slate-500 shrink-0 border-t border-slate-200 bg-white">
        Protected by Bayniks Anti-Fraud 4-Digit Handover PIN System
      </footer>

      {/* Paystack Card / Dedicated Bank Transfer Checkout Modal */}
      {pendingPaystackCheckout && (
        <div
          data-testid="paystack-checkout-modal"
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-6 space-y-5 border border-slate-200 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-orange-50 text-[#FF5722] border border-orange-200 flex items-center justify-center">
                  {pendingPaystackCheckout.channel === 'bank_transfer' ? (
                    <Landmark className="w-5 h-5" />
                  ) : (
                    <CreditCard className="w-5 h-5" />
                  )}
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    {pendingPaystackCheckout.channel === 'bank_transfer'
                      ? 'Transfer to Dedicated Account'
                      : 'Complete Paystack Card Payment'}
                  </h2>
                  <p className="text-[11px] font-mono text-slate-500">
                    Waybill #{pendingPaystackCheckout.trackingCode}
                  </p>
                </div>
              </div>
              <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
            </div>

            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Amount Due</span>
                <span className="text-lg font-mono font-black text-slate-900">
                  {formatNaira(pendingPaystackCheckout.fareKobo)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Paystack Ref</span>
                <span className="font-mono font-bold text-slate-800">
                  {pendingPaystackCheckout.reference}
                </span>
              </div>

              {pendingPaystackCheckout.channel === 'bank_transfer' &&
                pendingPaystackCheckout.dedicatedAccount && (
                  <div className="pt-2 border-t border-slate-200 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Bank</span>
                      <span className="font-bold text-slate-900">
                        {pendingPaystackCheckout.dedicatedAccount.bankName}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Account Number</span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(
                            pendingPaystackCheckout.dedicatedAccount!.accountNumber
                          );
                          setCopiedAccount(true);
                          setTimeout(() => setCopiedAccount(false), 2000);
                        }}
                        className="inline-flex items-center gap-1.5 font-mono font-black text-sm text-[#FF5722]"
                      >
                        <span>{pendingPaystackCheckout.dedicatedAccount.accountNumber}</span>
                        {copiedAccount ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                )}
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={isVerifyingPaystack}
                onClick={handleVerifyPaystackCheckout}
                className="w-full py-3.5 px-5 rounded-2xl bg-[#FF5722] hover:bg-[#EA580C] text-white font-extrabold text-sm shadow-bolt-glow active:scale-[0.99] transition disabled:opacity-50"
              >
                {isVerifyingPaystack
                  ? 'Verifying with Paystack...'
                  : pendingPaystackCheckout.channel === 'bank_transfer'
                  ? "I've Transferred — Verify Payment"
                  : 'Complete & Verify Card Payment'}
              </button>

              {pendingPaystackCheckout.authorizationUrl && (
                <a
                  href={pendingPaystackCheckout.authorizationUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2.5 px-4 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-1.5"
                >
                  <span>Open Hosted Paystack Page</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}

              <button
                type="button"
                onClick={() => {
                  setPendingPaystackCheckout(null);
                  router.push('/shipment/success');
                }}
                className="w-full py-2 text-xs font-semibold text-slate-500 hover:text-slate-800"
              >
                View Pending Receipt (Dispatch waits until paid)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

