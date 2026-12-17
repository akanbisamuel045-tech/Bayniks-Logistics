'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useDialogAccessibility } from './useDialogAccessibility';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  KeyRound,
  Lock,
  MapPin,
  Package,
  Phone,
  PowerOff,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Truck,
  Unlock,
  User,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import {
  AdminCustomerItem,
  AdminDeliveryItem,
  AdminRiderItem,
  AdminTransactionItem,
  formatNairaFromKobo,
  formatWatDateTime,
  statusBadgeStyle,
} from './adminTypes';

export function DeliveryDetailDrawer({
  delivery,
  onClose,
  onOpenReassign,
  onCancelOrder,
  onRefundOrder,
  isActionPending,
}: {
  delivery: AdminDeliveryItem | null;
  onClose: () => void;
  onOpenReassign: (d: AdminDeliveryItem) => void;
  onCancelOrder: (d: AdminDeliveryItem) => void;
  onRefundOrder?: (d: AdminDeliveryItem, reason: string) => Promise<void>;
  isActionPending: boolean;
}) {
  const drawerRef = useRef<HTMLDivElement>(null);
  const [showRefundForm, setShowRefundForm] = useState(false);
  const [refundReason, setRefundReason] = useState('Customer requested refund via Admin');
  const [copiedPin, setCopiedPin] = useState(false);
  const [podImgFailed, setPodImgFailed] = useState(false);

  useEffect(() => {
    setShowRefundForm(false);
    setCopiedPin(false);
    setPodImgFailed(false);
  }, [delivery?.id]);

  useDialogAccessibility(Boolean(delivery), onClose, drawerRef);
  if (!delivery) return null;
  const canIntervene = ['searching_rider', 'rider_assigned', 'arrived_pickup', 'in_transit', 'arrived_dropoff'].includes(
    delivery.status
  );

  const stageOrder = ['pending', 'searching_rider', 'rider_assigned', 'arrived_pickup', 'in_transit', 'arrived_dropoff', 'delivered'];
  const currentStageIdx = stageOrder.indexOf(delivery.status);
  const timelineSteps = [
    { label: 'Order Booked', done: true, ts: formatWatDateTime(delivery.createdAt) },
    { label: 'Rider Assigned', done: Boolean(delivery.riderId) || currentStageIdx >= 2, ts: delivery.riderName || 'Searching...' },
    { label: 'In Transit', done: currentStageIdx >= 4, ts: currentStageIdx >= 4 ? 'On active route' : 'Pending' },
    {
      label: delivery.status === 'cancelled' ? 'Cancelled' : 'Delivered',
      done: delivery.status === 'delivered' || delivery.status === 'cancelled',
      ts: delivery.deliveredAt
        ? formatWatDateTime(delivery.deliveredAt)
        : delivery.cancelledAt
          ? formatWatDateTime(delivery.cancelledAt)
          : 'Pending',
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex justify-end" data-testid="delivery-detail-drawer">
      <div className="fixed inset-0 bg-black/40" onClick={onClose} aria-hidden="true" />
      <div
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="delivery-drawer-title"
        tabIndex={-1}
        className="relative w-full max-w-lg bg-white h-full border-l border-[#E5EAE6] shadow-2xl flex flex-col z-10 overflow-hidden"
      >
        <div className="px-6 py-5 border-b border-[#E5EAE6] flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h2 id="delivery-drawer-title" className="text-lg font-semibold text-[#202822]">
                {delivery.trackingCode}
              </h2>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border uppercase ${statusBadgeStyle(
                  delivery.status
                )}`}
              >
                {delivery.status.replace(/_/g, ' ')}
              </span>
            </div>
            <p className="text-xs text-[#69756D] mt-0.5">{formatWatDateTime(delivery.createdAt)}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close delivery drawer"
            className="p-2 rounded-lg border border-[#E5EAE6] text-[#69756D] hover:bg-[#F5F7F5] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Route Block */}
          <div className="rounded-xl border border-[#E5EAE6] p-4 space-y-3 bg-[#F8FAF8]">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#69756D]">
              Route &amp; Stops ({delivery.stopsCount})
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex items-start gap-2">
                <MapPin className="w-4 h-4 text-[#269B68] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-[#202822]">Pickup: {delivery.pickupAddress}</p>
                  {delivery.pickupLandmark && (
                    <p className="text-[#69756D]">Landmark: {delivery.pickupLandmark}</p>
                  )}
                </div>
              </div>
              <div className="flex items-start gap-2">
                <Package className="w-4 h-4 text-[#C64B16] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-[#202822]">Drop-off: {delivery.dropoffAddress}</p>
                  {delivery.dropoffLandmark && (
                    <p className="text-[#69756D]">Landmark: {delivery.dropoffLandmark}</p>
                  )}
                  {delivery.recipientName && (
                    <p className="text-[#69756D]">
                      Recipient: {delivery.recipientName} ({delivery.recipientPhone})
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Financials */}
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl border border-[#E5EAE6] p-3">
              <p className="text-[11px] text-[#69756D] font-medium">Total Fare</p>
              <p className="text-base font-bold text-[#202822] mt-1 tabular-nums">
                {formatNairaFromKobo(delivery.totalFareKobo)}
              </p>
            </div>
            <div className="rounded-xl border border-[#E5EAE6] p-3">
              <p className="text-[11px] text-[#69756D] font-medium">Platform Share</p>
              <p className="text-base font-bold text-[#269B68] mt-1 tabular-nums">
                {formatNairaFromKobo(delivery.platformCommissionKobo)}
              </p>
            </div>
            <div className="rounded-xl border border-[#E5EAE6] p-3">
              <p className="text-[11px] text-[#69756D] font-medium">Rider Earning</p>
              <p className="text-base font-bold text-[#202822] mt-1 tabular-nums">
                {formatNairaFromKobo(delivery.riderEarningKobo)}
              </p>
            </div>
          </div>

          {/* Parties */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl border border-[#E5EAE6] p-4 space-y-1">
              <p className="text-[11px] font-semibold uppercase text-[#69756D]">Customer</p>
              <p className="font-semibold text-[#202822] flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-[#69756D]" /> {delivery.customerName}
              </p>
              <p className="text-[#69756D] flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-[#69756D]" /> {delivery.customerPhone || 'N/A'}
              </p>
            </div>
            <div className="rounded-xl border border-[#E5EAE6] p-4 space-y-1">
              <p className="text-[11px] font-semibold uppercase text-[#69756D]">Assigned Rider</p>
              <p className="font-semibold text-[#202822] flex items-center gap-1.5">
                <Truck className="w-3.5 h-3.5 text-[#C64B16]" />{' '}
                {delivery.riderName || 'Unassigned'}
              </p>
              <p className="text-[#69756D]">
                {delivery.riderPlate ? `${delivery.riderPlate} • ${delivery.riderPhone || ''}` : 'Awaiting rider match'}
              </p>
            </div>
          </div>

          {delivery.cancellationReason && (
            <div className="rounded-xl border border-[#D45B50]/30 bg-[#FBECEB] p-3 text-xs text-[#D45B50]">
              <strong>Cancelled ({delivery.cancelledBy || 'system'}):</strong>{' '}
              {delivery.cancellationReason}
            </div>
          )}

          {/* Order Status Timeline */}
          <div className="rounded-xl border border-[#E5EAE6] p-4 space-y-2.5 text-xs" data-testid="delivery-timeline">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#69756D]">
              Order Status Timeline
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {timelineSteps.map((step) => (
                <div
                  key={step.label}
                  className={`p-2 rounded-lg border ${
                    step.done ? 'bg-[#EAF7F1] border-[#269B68]/30' : 'bg-[#F8FAF8] border-[#E5EAE6]'
                  }`}
                >
                  <p className={`font-semibold ${step.done ? 'text-[#269B68]' : 'text-[#69756D]'}`}>
                    {step.label}
                  </p>
                  <p className="text-[10px] text-[#69756D] truncate mt-0.5">{step.ts}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Delivery PIN, Payment & Proof-of-Delivery Photo */}
          <div className="rounded-xl border border-[#E5EAE6] p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-[#69756D] uppercase text-[11px] font-semibold">Payment:</span>
                <span className="font-semibold text-[#202822] uppercase">{delivery.paymentMethod.replace(/_/g, ' ')}</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border uppercase ${statusBadgeStyle(
                    delivery.paymentStatus
                  )}`}
                >
                  {delivery.paymentStatus}
                </span>
              </div>
              {delivery.paymentStatus === 'paid' && onRefundOrder && (
                <button
                  type="button"
                  data-testid="drawer-refund-order-btn"
                  disabled={isActionPending}
                  onClick={() => setShowRefundForm((s) => !s)}
                  className="px-2.5 py-1 rounded-lg bg-[#FDF6E9] border border-[#E3A33C]/40 text-[#B87A14] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Issue Refund</span>
                </button>
              )}
            </div>

            {showRefundForm && onRefundOrder && (
              <div className="p-3 rounded-lg bg-[#F8FAF8] border border-[#E5EAE6] space-y-2">
                <label htmlFor="drawer-refund-reason" className="block font-semibold text-[#202822]">
                  Refund Reason ({formatNairaFromKobo(delivery.totalFareKobo)})
                </label>
                <input
                  id="drawer-refund-reason"
                  name="refundReason"
                  type="text"
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  className="w-full h-8 px-2.5 rounded border border-[#E5EAE6] bg-white"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowRefundForm(false)}
                    className="px-2.5 py-1 rounded border border-[#E5EAE6] bg-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isActionPending}
                    data-testid="confirm-drawer-refund-btn"
                    onClick={async () => {
                      await onRefundOrder(delivery, refundReason);
                      setShowRefundForm(false);
                    }}
                    className="px-2.5 py-1 rounded bg-[#D45B50] text-white font-semibold cursor-pointer disabled:opacity-50"
                  >
                    Confirm Wallet Refund
                  </button>
                </div>
              </div>
            )}

            {(delivery.deliveryPin || delivery.pickupPin) && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E5EAE6]">
                <div className="flex items-center gap-3">
                  <KeyRound className="w-4 h-4 text-[#C64B16]" />
                  {delivery.deliveryPin && (
                    <span>
                      Receiver PIN: <strong className="font-mono text-[#202822]">{delivery.deliveryPin}</strong>
                    </span>
                  )}
                  {delivery.pickupPin && (
                    <span className="text-[#69756D]">
                      Pickup PIN: <strong className="font-mono">{delivery.pickupPin}</strong>
                    </span>
                  )}
                </div>
                {delivery.deliveryPin && (
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(delivery.deliveryPin!);
                      setCopiedPin(true);
                    }}
                    className="px-2 py-1 rounded border border-[#E5EAE6] text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    <span>{copiedPin ? 'Copied' : 'Copy PIN'}</span>
                  </button>
                )}
              </div>
            )}

            {delivery.proofOfDeliveryPhotoUrl && (
              <div className="pt-2 border-t border-[#E5EAE6] space-y-1.5">
                <p className="text-[11px] font-semibold text-[#69756D] uppercase">Proof of Delivery Photo</p>
                {podImgFailed ? (
                  <div className="p-3 rounded-lg bg-[#F8FAF8] border border-[#E5EAE6] text-[#69756D]">
                    POD image unavailable ({delivery.proofOfDeliveryPhotoUrl})
                  </div>
                ) : (
                  <img
                    src={delivery.proofOfDeliveryPhotoUrl}
                    alt={`Proof of delivery for ${delivery.trackingCode}`}
                    onError={() => setPodImgFailed(true)}
                    className="w-full max-h-44 object-cover rounded-lg border border-[#E5EAE6]"
                  />
                )}
              </div>
            )}
          </div>

          {/* Emergency Administrative Intervention */}
          {canIntervene && (
            <div className="rounded-xl border border-[#E5EAE6] p-4 space-y-3">
              <p className="text-xs font-semibold text-[#202822] flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-[#C64B16]" />
                Administrative Dispatch Intervention
              </p>
              <div className="flex flex-wrap gap-2">
                {delivery.status === 'searching_rider' || !delivery.riderId ? (
                  <button
                    type="button"
                    data-testid="drawer-assign-rider-btn"
                    disabled={isActionPending}
                    onClick={() => onOpenReassign(delivery)}
                    className="px-3.5 py-2 rounded-lg bg-[#C64B16] hover:bg-[#A83E12] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Truck className="w-3.5 h-3.5" />
                    <span>Assign Available Rider</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid="drawer-reassign-rider-btn"
                    disabled={isActionPending}
                    onClick={() => onOpenReassign(delivery)}
                    className="px-3.5 py-2 rounded-lg bg-[#C64B16] hover:bg-[#A83E12] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Emergency Reassign Rider</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={isActionPending}
                  onClick={() => onCancelOrder(delivery)}
                  className="px-3.5 py-2 rounded-lg bg-[#FBECEB] hover:bg-[#D45B50] hover:text-white text-[#D45B50] text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span>Cancel Order</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function DocumentPreviewTile({
  url,
  title,
  alt,
}: {
  url: string;
  title: string;
  alt: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [url]);

  const isSeedPlaceholder = /cdn\.bayniks\.com/i.test(url);
  const isPdf = /\.(pdf)(\?|$)/i.test(url);
  const fileName = url.split('/').pop()?.split('?')[0] || 'document';

  if (isSeedPlaceholder) {
    return (
      <div
        data-testid="rider-doc-seed-fallback"
        className="rounded-xl border border-[#E5EAE6] bg-[#F8FAF8] overflow-hidden flex flex-col justify-between"
      >
        <div className="h-28 flex flex-col items-center justify-center p-3 text-center gap-1.5">
          <FileText className="w-6 h-6 text-[#C64B16]" />
          <span className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded bg-[#FDF0EA] text-[#C64B16]">
            Demo Seed Document
          </span>
          <span className="text-[10px] font-mono text-[#69756D] truncate max-w-full">
            {fileName}
          </span>
        </div>
        <div className="p-2 border-t border-[#E5EAE6] bg-white text-[11px] font-semibold text-[#202822]">
          {title} (No Live Upload)
        </div>
      </div>
    );
  }

  if (isPdf) {
    return (
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        data-testid="rider-doc-pdf-card"
        className="block rounded-xl border border-[#E5EAE6] bg-[#F8FAF8] overflow-hidden hover:border-[#C64B16] transition"
      >
        <div className="h-28 flex flex-col items-center justify-center p-3 text-center gap-1.5">
          <FileText className="w-6 h-6 text-[#C64B16]" />
          <span className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded bg-[#FDF0EA] text-[#C64B16]">
            PDF Document
          </span>
          <span className="text-[10px] font-mono text-[#69756D] truncate max-w-full">
            {fileName}
          </span>
        </div>
        <div className="p-2 border-t border-[#E5EAE6] bg-white text-[11px] font-semibold text-[#202822] flex items-center justify-between">
          <span>{title}</span>
          <ExternalLink className="w-3 h-3 text-[#C64B16]" />
        </div>
      </a>
    );
  }

  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="block rounded-xl border border-[#E5EAE6] overflow-hidden hover:border-[#C64B16]"
    >
      {imgFailed ? (
        <div className="w-full h-28 bg-[#F8FAF8] flex flex-col items-center justify-center p-3 text-center gap-1">
          <FileText className="w-5 h-5 text-[#69756D]" />
          <span className="text-[10px] text-[#69756D]">Preview unavailable</span>
        </div>
      ) : (
        <img
          src={url}
          alt={alt}
          onError={() => setImgFailed(true)}
          className="w-full h-28 object-cover"
        />
      )}
      <div className="p-2 text-[11px] font-semibold text-[#202822] flex items-center justify-between">
        <span>{title}</span>
        <ExternalLink className="w-3 h-3 text-[#69756D]" />
      </div>
    </a>
  );
}

export function RiderProfileDrawer({
  rider,
  deliveries = [],
  transactions = [],
  onClose,
  onToggleStatus,
  onForceOffline,
  onToggleDebtLock,
  onAdjustWallet,
  onSelectOrder,
  isActionPending,
}: {
  rider: AdminRiderItem | null;
  deliveries?: AdminDeliveryItem[];
  transactions?: AdminTransactionItem[];
  onClose: () => void;
  onToggleStatus: (rider: AdminRiderItem, action: 'activate' | 'suspend') => void;
  onForceOffline?: (rider: AdminRiderItem) => void;
  onToggleDebtLock?: (rider: AdminRiderItem, nextLocked: boolean) => void;
  onAdjustWallet?: (
    userId: string,
    direction: 'credit' | 'debit',
    amountKobo: number,
    reason: string
  ) => Promise<void>;
  onSelectOrder?: (d: AdminDeliveryItem) => void;
  isActionPending: boolean;
}) {
  const drawerRef = useRef<HTMLDivElement>(null);
  const [adjDirection, setAdjDirection] = useState<'credit' | 'debit'>('credit');
  const [adjAmountNaira, setAdjAmountNaira] = useState(500);
  const [adjReason, setAdjReason] = useState('');
  const [lightboxDoc, setLightboxDoc] = useState<{ title: string; url: string } | null>(null);

  useDialogAccessibility(Boolean(rider) && !lightboxDoc, onClose, drawerRef);
  if (!rider) return null;

  const riderDocs = [
    { title: "Rider's License / Card", url: rider.ridersCardDocumentUrl },
    { title: 'Vehicle Photo', url: rider.vehiclePhotoUrl },
    { title: 'NIN / National ID', url: rider.kycDocuments?.ninDocumentUrl || '' },
    { title: 'Selfie / Portrait', url: rider.kycDocuments?.profilePhotoUrl || '' },
    { title: 'Vehicle Insurance', url: rider.kycDocuments?.insuranceDocumentUrl || '' },
    { title: 'LASDRI Certificate', url: rider.kycDocuments?.lasdriDocumentUrl || '' },
    { title: 'Hackney Permit', url: rider.kycDocuments?.hackneyPermitUrl || '' },
  ].filter((d) => Boolean(d.url));

  const riderTrips = deliveries.filter((d) => d.riderId === rider.riderUserId);
  const riderLedger = transactions.filter((t) => t.userId === rider.riderUserId);

  return (
    <div className="fixed inset-0 z-50 flex justify-end" data-testid="rider-profile-drawer">
      <div className="fixed inset-0 bg-black/40" onClick={onClose} aria-hidden="true" />
      <div
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="rider-drawer-title"
        tabIndex={-1}
        className="relative w-full max-w-lg bg-white h-full border-l border-[#E5EAE6] shadow-2xl flex flex-col z-10 overflow-hidden"
      >
        <div className="px-6 py-5 border-b border-[#E5EAE6] flex items-center justify-between">
          <div>
            <h2 id="rider-drawer-title" className="text-lg font-semibold text-[#202822]">
              {rider.fullName}
            </h2>
            <p className="text-xs text-[#69756D]">
              {rider.plateNumber} • {rider.phone}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close rider drawer"
            className="p-2 rounded-lg border border-[#E5EAE6] text-[#69756D] hover:bg-[#F5F7F5] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl border border-[#E5EAE6] p-3">
              <p className="text-[#69756D]">Completed Trips</p>
              <p className="text-base font-bold text-[#202822] mt-1">{rider.completedDeliveries}</p>
            </div>
            <div className="rounded-xl border border-[#E5EAE6] p-3">
              <p className="text-[#69756D]">Rating</p>
              <p className="text-base font-bold text-[#202822] mt-1">{rider.rating.toFixed(2)} ★</p>
            </div>
            <div className="rounded-xl border border-[#E5EAE6] p-3">
              <p className="text-[#69756D]">Wallet Balance</p>
              <p className="text-base font-bold text-[#202822] mt-1 tabular-nums">
                {formatNairaFromKobo(rider.walletBalanceKobo)}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-[#E5EAE6] p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[#202822]">Verification &amp; Availability</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border uppercase ${statusBadgeStyle(
                  rider.kycStatus
                )}`}
              >
                KYC: {rider.kycStatus}
              </span>
            </div>
            <p className="text-[#69756D]">
              Live Status: <strong className="text-[#202822] uppercase">{rider.status}</strong> •{' '}
              GPS: {rider.lat.toFixed(4)}, {rider.lng.toFixed(4)}
            </p>
            {rider.ridersCardNumber && (
              <p className="text-[#69756D]">
                Rider&apos;s Card ID: <strong className="text-[#202822]">{rider.ridersCardNumber}</strong>
              </p>
            )}
            {rider.kycDocuments?.nin && (
              <p className="text-[#69756D]">
                NIN: <strong className="text-[#202822]">{rider.kycDocuments.nin}</strong>
              </p>
            )}
            {rider.kycDocuments?.residentialAddress && (
              <p className="text-[#69756D]">
                Address: <strong className="text-[#202822]">{rider.kycDocuments.residentialAddress}</strong>
              </p>
            )}
          </div>

          {/* KYC Photos & Safe Document Preview */}
          {riderDocs.length > 0 && (
            <div className="space-y-2">
              <p className="font-semibold text-[#202822]">
                Uploaded Verification Documents ({riderDocs.length})
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {riderDocs.map((doc) => (
                  <div key={doc.title} className="space-y-1">
                    <DocumentPreviewTile url={doc.url} title={doc.title} alt={doc.title} />
                    {!/cdn\.bayniks\.com/i.test(doc.url) && !/\.(pdf)(\?|$)/i.test(doc.url) && (
                      <button
                        type="button"
                        onClick={() => setLightboxDoc({ title: doc.title, url: doc.url })}
                        className="text-[11px] font-semibold text-[#C64B16] hover:underline cursor-pointer"
                      >
                        Inspect full screen
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {lightboxDoc && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label={lightboxDoc.title}
              className="fixed inset-0 z-[60] bg-black/85 flex flex-col items-center justify-center p-4"
              onClick={() => setLightboxDoc(null)}
            >
              <div className="w-full max-w-3xl flex items-center justify-between text-white mb-3">
                <span className="text-sm font-bold">{lightboxDoc.title}</span>
                <button
                  type="button"
                  aria-label="Close document lightbox"
                  onClick={() => setLightboxDoc(null)}
                  className="p-2 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <img
                src={lightboxDoc.url}
                alt={lightboxDoc.title}
                className="max-w-full max-h-[82vh] rounded-xl object-contain bg-white"
                onClick={(e) => e.stopPropagation()}
              />
            </div>
          )}

          <div className="flex flex-wrap gap-2 pt-2">
            {rider.kycStatus === 'approved' ? (
              <button
                type="button"
                disabled={isActionPending}
                onClick={() => onToggleStatus(rider, 'suspend')}
                className="px-4 py-2 rounded-lg bg-[#FBECEB] hover:bg-[#D45B50] hover:text-white text-[#D45B50] font-semibold cursor-pointer disabled:opacity-50"
              >
                Suspend Rider
              </button>
            ) : (
              <button
                type="button"
                disabled={isActionPending}
                onClick={() => onToggleStatus(rider, 'activate')}
                className="px-4 py-2 rounded-lg bg-[#EAF7F1] hover:bg-[#269B68] hover:text-white text-[#269B68] font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Approve &amp; Activate Rider</span>
              </button>
            )}

            {onForceOffline && rider.status !== 'offline' && (
              <button
                type="button"
                data-testid="rider-force-offline-btn"
                disabled={isActionPending}
                onClick={() => onForceOffline(rider)}
                className="px-3.5 py-2 rounded-lg border border-[#E5EAE6] hover:border-[#C64B16] text-[#202822] font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <PowerOff className="w-3.5 h-3.5 text-[#69756D]" />
                <span>Force Offline</span>
              </button>
            )}

            {onToggleDebtLock && (
              <button
                type="button"
                data-testid="rider-debt-lock-btn"
                disabled={isActionPending}
                onClick={() => onToggleDebtLock(rider, !rider.isDebtLocked)}
                className={`px-3.5 py-2 rounded-lg font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                  rider.isDebtLocked
                    ? 'bg-[#EAF7F1] text-[#269B68]'
                    : 'bg-[#FDF6E9] text-[#B87A14]'
                }`}
              >
                {rider.isDebtLocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                <span>{rider.isDebtLocked ? 'Clear Debt Lock' : 'Set Debt Lock'}</span>
              </button>
            )}
          </div>

          {onAdjustWallet && (
            <div className="rounded-xl border border-[#E5EAE6] p-4 space-y-2.5 bg-[#F8FAF8]">
              <p className="font-semibold text-[#202822]">Wallet Credit / Debit Adjustment</p>
              <div className="grid grid-cols-3 gap-2">
                <select
                  aria-label="Rider wallet adjustment type"
                  value={adjDirection}
                  onChange={(e) => setAdjDirection(e.target.value as any)}
                  className="h-8 px-2 rounded border border-[#E5EAE6] bg-white"
                >
                  <option value="credit">Credit (+)</option>
                  <option value="debit">Debit (-)</option>
                </select>
                <input
                  aria-label="Rider wallet adjustment amount in Naira"
                  type="number"
                  min={1}
                  value={adjAmountNaira}
                  onChange={(e) => setAdjAmountNaira(Number(e.target.value))}
                  className="h-8 px-2 rounded border border-[#E5EAE6] bg-white font-semibold"
                />
                <button
                  type="button"
                  disabled={isActionPending || !adjReason.trim()}
                  data-testid="rider-wallet-adjust-submit"
                  onClick={async () => {
                    await onAdjustWallet(
                      rider.riderUserId,
                      adjDirection,
                      Math.round(adjAmountNaira * 100),
                      adjReason.trim()
                    );
                    setAdjReason('');
                  }}
                  className="h-8 px-3 rounded bg-[#C64B16] text-white font-semibold cursor-pointer disabled:opacity-50"
                >
                  Apply
                </button>
              </div>
              <input
                aria-label="Rider wallet adjustment reason"
                type="text"
                value={adjReason}
                onChange={(e) => setAdjReason(e.target.value)}
                placeholder="Audit reason (e.g. Fuel bonus / COD reconciliation)"
                className="w-full h-8 px-2.5 rounded border border-[#E5EAE6] bg-white"
              />
            </div>
          )}

          {/* Rider Trip History & Ledger */}
          <div className="rounded-xl border border-[#E5EAE6] p-4 space-y-2">
            <p className="font-semibold text-[#202822]">Trip History ({riderTrips.length})</p>
            {riderTrips.length === 0 ? (
              <p className="text-[#69756D]">No recorded trips in current range.</p>
            ) : (
              riderTrips.slice(0, 6).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onSelectOrder?.(t)}
                  className="w-full text-left flex items-center justify-between py-2 border-b border-[#E5EAE6] last:border-b-0 hover:bg-[#F8FAF8] px-1 rounded cursor-pointer"
                >
                  <div>
                    <p className="font-semibold text-[#202822]">{t.trackingCode}</p>
                    <p className="text-[11px] text-[#69756D] truncate max-w-[240px]">{t.dropoffAddress}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold text-[#269B68] tabular-nums">
                      +{formatNairaFromKobo(t.riderEarningKobo)}
                    </p>
                    <span className="text-[10px] uppercase text-[#69756D]">{t.status.replace(/_/g, ' ')}</span>
                  </div>
                </button>
              ))
            )}
          </div>

          {riderLedger.length > 0 && (
            <div className="rounded-xl border border-[#E5EAE6] p-4 space-y-2">
              <p className="font-semibold text-[#202822]">Wallet Ledger ({riderLedger.length})</p>
              {riderLedger.slice(0, 5).map((tx) => (
                <div key={tx.id} className="flex items-center justify-between py-1.5 border-b border-[#E5EAE6] last:border-b-0">
                  <div>
                    <p className="font-mono font-semibold text-[#202822]">{tx.reference}</p>
                    <p className="text-[10px] uppercase text-[#69756D]">{tx.type.replace(/_/g, ' ')}</p>
                  </div>
                  <span className="font-semibold tabular-nums">{formatNairaFromKobo(tx.amountKobo)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function CustomerDetailDrawer({
  customer,
  deliveries,
  onClose,
  isActionPending = false,
  onUpdateStatus,
  onAdjustWallet,
  onSelectOrder,
}: {
  customer: AdminCustomerItem | null;
  deliveries: AdminDeliveryItem[];
  onClose: () => void;
  isActionPending?: boolean;
  onUpdateStatus?: (userId: string, patch: { isVerified?: boolean; isSuspended?: boolean }) => Promise<void>;
  onAdjustWallet?: (
    userId: string,
    direction: 'credit' | 'debit',
    amountKobo: number,
    reason: string
  ) => Promise<void>;
  onSelectOrder?: (d: AdminDeliveryItem) => void;
}) {
  const drawerRef = useRef<HTMLDivElement>(null);
  const [showAllOrders, setShowAllOrders] = useState(false);
  const [adjDirection, setAdjDirection] = useState<'credit' | 'debit'>('credit');
  const [adjAmountNaira, setAdjAmountNaira] = useState(500);
  const [adjReason, setAdjReason] = useState('');

  useEffect(() => {
    setShowAllOrders(false);
  }, [customer?.id]);

  useDialogAccessibility(Boolean(customer), onClose, drawerRef);
  if (!customer) return null;
  const customerOrders = deliveries.filter((d) => d.customerId === customer.id);
  const visibleOrders = showAllOrders ? customerOrders : customerOrders.slice(0, 8);

  return (
    <div className="fixed inset-0 z-50 flex justify-end" data-testid="customer-detail-drawer">
      <div className="fixed inset-0 bg-black/40" onClick={onClose} aria-hidden="true" />
      <div
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="customer-drawer-title"
        tabIndex={-1}
        className="relative w-full max-w-lg bg-white h-full border-l border-[#E5EAE6] shadow-2xl flex flex-col z-10 overflow-hidden"
      >
        <div className="px-6 py-5 border-b border-[#E5EAE6] flex items-center justify-between">
          <div>
            <h2 id="customer-drawer-title" className="text-lg font-semibold text-[#202822]">
              {customer.fullName}
            </h2>
            <p className="text-xs text-[#69756D]">
              {customer.phone} {customer.email ? `• ${customer.email}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close customer drawer"
            className="p-2 rounded-lg border border-[#E5EAE6] text-[#69756D] hover:bg-[#F5F7F5] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl border border-[#E5EAE6] p-3">
              <p className="text-[#69756D]">Total Orders</p>
              <p className="text-base font-bold text-[#202822] mt-1">{customer.totalOrders}</p>
            </div>
            <div className="rounded-xl border border-[#E5EAE6] p-3">
              <p className="text-[#69756D]">Total Spent</p>
              <p className="text-base font-bold text-[#202822] mt-1 tabular-nums">
                {formatNairaFromKobo(customer.totalSpentKobo)}
              </p>
            </div>
            <div className="rounded-xl border border-[#E5EAE6] p-3">
              <p className="text-[#69756D] flex items-center gap-1">
                <Wallet className="w-3 h-3" /> Wallet
              </p>
              <p className="text-base font-bold text-[#269B68] mt-1 tabular-nums">
                {formatNairaFromKobo(customer.walletBalanceKobo)}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-[#E5EAE6] p-4 space-y-2">
            <p className="font-semibold text-[#202822]">
              Saved Addresses ({customer.savedAddresses.length})
            </p>
            {customer.savedAddresses.length === 0 ? (
              <p className="text-[#69756D]">No saved addresses yet.</p>
            ) : (
              customer.savedAddresses.map((addr, idx) => (
                <div key={addr._id || idx} className="p-2.5 rounded-lg bg-[#F8FAF8] border border-[#E5EAE6]">
                  <p className="font-semibold text-[#202822]">
                    {addr.label} ({addr.category})
                  </p>
                  <p className="text-[#69756D]">{addr.address}</p>
                </div>
              ))
            )}
          </div>

          {(onUpdateStatus || onAdjustWallet) && (
            <div className="space-y-3">
              {onUpdateStatus && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    data-testid="customer-verify-toggle-btn"
                    disabled={isActionPending}
                    onClick={() => onUpdateStatus(customer.id, { isVerified: !customer.isVerified })}
                    className="px-3 py-1.5 rounded-lg border border-[#E5EAE6] hover:border-[#269B68] font-semibold text-[#202822] cursor-pointer"
                  >
                    {customer.isVerified ? 'Mark Unverified' : 'Verify Account'}
                  </button>
                  <button
                    type="button"
                    data-testid="customer-suspend-toggle-btn"
                    disabled={isActionPending}
                    onClick={() => onUpdateStatus(customer.id, { isSuspended: !customer.isSuspended })}
                    className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                      customer.isSuspended
                        ? 'bg-[#EAF7F1] text-[#269B68]'
                        : 'bg-[#FBECEB] text-[#D45B50]'
                    }`}
                  >
                    {customer.isSuspended ? 'Reactivate Account' : 'Suspend Account'}
                  </button>
                </div>
              )}

              {onAdjustWallet && (
                <div className="rounded-xl border border-[#E5EAE6] p-4 space-y-2 bg-[#F8FAF8]">
                  <p className="font-semibold text-[#202822]">Customer Wallet Adjustment</p>
                  <div className="grid grid-cols-3 gap-2">
                    <select
                      aria-label="Customer wallet adjustment type"
                      value={adjDirection}
                      onChange={(e) => setAdjDirection(e.target.value as any)}
                      className="h-8 px-2 rounded border border-[#E5EAE6] bg-white"
                    >
                      <option value="credit">Credit (+)</option>
                      <option value="debit">Debit (-)</option>
                    </select>
                    <input
                      aria-label="Customer wallet adjustment amount in Naira"
                      type="number"
                      min={1}
                      value={adjAmountNaira}
                      onChange={(e) => setAdjAmountNaira(Number(e.target.value))}
                      className="h-8 px-2 rounded border border-[#E5EAE6] bg-white font-semibold"
                    />
                    <button
                      type="button"
                      disabled={isActionPending || !adjReason.trim()}
                      data-testid="customer-wallet-adjust-submit"
                      onClick={async () => {
                        await onAdjustWallet(
                          customer.id,
                          adjDirection,
                          Math.round(adjAmountNaira * 100),
                          adjReason.trim()
                        );
                        setAdjReason('');
                      }}
                      className="h-8 px-3 rounded bg-[#C64B16] text-white font-semibold cursor-pointer disabled:opacity-50"
                    >
                      Apply
                    </button>
                  </div>
                  <input
                    aria-label="Customer wallet adjustment reason"
                    type="text"
                    value={adjReason}
                    onChange={(e) => setAdjReason(e.target.value)}
                    placeholder="Reason (e.g. Service credit / Dispute refund)"
                    className="w-full h-8 px-2.5 rounded border border-[#E5EAE6] bg-white"
                  />
                </div>
              )}
            </div>
          )}

          <div className="rounded-xl border border-[#E5EAE6] p-4 space-y-2">
            <div className="flex items-center justify-between">
              <p className="font-semibold text-[#202822]">Order History ({customerOrders.length})</p>
              {customerOrders.length > 8 && (
                <button
                  type="button"
                  onClick={() => setShowAllOrders((s) => !s)}
                  className="text-[11px] font-semibold text-[#C64B16] hover:underline cursor-pointer"
                >
                  {showAllOrders ? 'Show recent 8' : `Show all ${customerOrders.length} orders`}
                </button>
              )}
            </div>
            {visibleOrders.map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => onSelectOrder?.(o)}
                className="w-full text-left flex items-center justify-between py-2 border-b border-[#E5EAE6] last:border-b-0 hover:bg-[#F8FAF8] px-1 rounded cursor-pointer"
              >
                <div>
                  <p className="font-semibold text-[#202822]">{o.trackingCode}</p>
                  <p className="text-[11px] text-[#69756D] truncate max-w-[260px]">{o.dropoffAddress}</p>
                </div>
                <div className="text-right">
                  <p className="font-semibold text-[#202822] tabular-nums">
                    {formatNairaFromKobo(o.totalFareKobo)}
                  </p>
                  <span className="text-[10px] uppercase text-[#69756D]">{o.status.replace(/_/g, ' ')}</span>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

