'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useDialogAccessibility } from './useDialogAccessibility';
import {
  CheckCircle2,
  ExternalLink,
  FileText,
  MapPin,
  Package,
  Phone,
  RefreshCw,
  ShieldAlert,
  Truck,
  User,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import {
  AdminCustomerItem,
  AdminDeliveryItem,
  AdminRiderItem,
  formatNairaFromKobo,
  formatWatDateTime,
  statusBadgeStyle,
} from './adminTypes';

export function DeliveryDetailDrawer({
  delivery,
  onClose,
  onOpenReassign,
  onCancelOrder,
  isActionPending,
}: {
  delivery: AdminDeliveryItem | null;
  onClose: () => void;
  onOpenReassign: (d: AdminDeliveryItem) => void;
  onCancelOrder: (d: AdminDeliveryItem) => void;
  isActionPending: boolean;
}) {
  const drawerRef = useRef<HTMLDivElement>(null);
  useDialogAccessibility(Boolean(delivery), onClose, drawerRef);
  if (!delivery) return null;
  const canIntervene = ['searching_rider', 'rider_assigned', 'arrived_pickup', 'in_transit', 'arrived_dropoff'].includes(
    delivery.status
  );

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
  onClose,
  onToggleStatus,
  isActionPending,
}: {
  rider: AdminRiderItem | null;
  onClose: () => void;
  onToggleStatus: (rider: AdminRiderItem, action: 'activate' | 'suspend') => void;
  isActionPending: boolean;
}) {
  const drawerRef = useRef<HTMLDivElement>(null);
  useDialogAccessibility(Boolean(rider), onClose, drawerRef);
  if (!rider) return null;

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
          </div>

          {/* KYC Photos & Safe Document Preview */}
          {(rider.ridersCardDocumentUrl || rider.vehiclePhotoUrl) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {rider.ridersCardDocumentUrl && (
                <DocumentPreviewTile
                  url={rider.ridersCardDocumentUrl}
                  title="Rider's License / Card"
                  alt="Rider KYC Card"
                />
              )}
              {rider.vehiclePhotoUrl && (
                <DocumentPreviewTile
                  url={rider.vehiclePhotoUrl}
                  title="Vehicle Photo"
                  alt="Motorcycle Photo"
                />
              )}
            </div>
          )}

          <div className="flex gap-2 pt-2">
            {rider.kycStatus === 'approved' ? (
              <button
                type="button"
                disabled={isActionPending}
                onClick={() => onToggleStatus(rider, 'suspend')}
                className="px-4 py-2.5 rounded-lg bg-[#FBECEB] hover:bg-[#D45B50] hover:text-white text-[#D45B50] font-semibold cursor-pointer disabled:opacity-50"
              >
                Suspend Rider
              </button>
            ) : (
              <button
                type="button"
                disabled={isActionPending}
                onClick={() => onToggleStatus(rider, 'activate')}
                className="px-4 py-2.5 rounded-lg bg-[#EAF7F1] hover:bg-[#269B68] hover:text-white text-[#269B68] font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Approve &amp; Activate Rider</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function CustomerDetailDrawer({
  customer,
  deliveries,
  onClose,
}: {
  customer: AdminCustomerItem | null;
  deliveries: AdminDeliveryItem[];
  onClose: () => void;
}) {
  const drawerRef = useRef<HTMLDivElement>(null);
  useDialogAccessibility(Boolean(customer), onClose, drawerRef);
  if (!customer) return null;
  const customerOrders = deliveries.filter((d) => d.customerId === customer.id);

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

          <div className="rounded-xl border border-[#E5EAE6] p-4 space-y-2">
            <p className="font-semibold text-[#202822]">Recent Orders ({customerOrders.length})</p>
            {customerOrders.slice(0, 8).map((o) => (
              <div key={o.id} className="flex items-center justify-between py-2 border-b border-[#E5EAE6] last:border-b-0">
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
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

