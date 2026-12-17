'use client';

import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import {
  AdminCustomerItem,
  AdminDeliveryItem,
  AdminDisputeItem,
  AdminPayoutItem,
  AdminRiderItem,
  AdminServiceAreaItem,
  AdminStaffItem,
  formatNairaFromKobo,
  formatWatDateTime,
} from './adminTypes';
import { useDialogAccessibility } from './useDialogAccessibility';

/* -------------------------------------------------------------------------
 * 1. Create Manual Dispatch Order Modal
 * ------------------------------------------------------------------------- */
export function CreateManualOrderModal({
  isOpen,
  riders,
  customers,
  defaultFareKobo,
  isSaving,
  onClose,
  onSubmit,
}: {
  isOpen: boolean;
  riders: AdminRiderItem[];
  customers: AdminCustomerItem[];
  defaultFareKobo: number;
  isSaving: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    customerName: string;
    customerPhone: string;
    pickupAddress: string;
    pickupLandmark: string;
    dropoffAddress: string;
    dropoffLandmark: string;
    recipientName: string;
    recipientPhone: string;
    packageDescription: string;
    totalFareKobo: number;
    paymentMethod: 'wallet' | 'card_bank' | 'pay_on_pickup' | 'pay_on_delivery';
    paymentStatus: 'unpaid' | 'paid';
    riderUserId?: string;
  }) => Promise<void>;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogAccessibility(isOpen, onClose, dialogRef);

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [pickupAddress, setPickupAddress] = useState('');
  const [pickupLandmark, setPickupLandmark] = useState('');
  const [dropoffAddress, setDropoffAddress] = useState('');
  const [dropoffLandmark, setDropoffLandmark] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [packageDescription, setPackageDescription] = useState('');
  const [fareNaira, setFareNaira] = useState(Math.round((defaultFareKobo || 150000) / 100));
  const [paymentMethod, setPaymentMethod] = useState<
    'wallet' | 'card_bank' | 'pay_on_pickup' | 'pay_on_delivery'
  >('pay_on_pickup');
  const [paymentStatus, setPaymentStatus] = useState<'unpaid' | 'paid'>('unpaid');
  const [riderUserId, setRiderUserId] = useState('');

  if (!isOpen) return null;

  const availableRiders = riders.filter((r) => r.status === 'available' && r.kycStatus === 'approved');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSubmit({
      customerName,
      customerPhone,
      pickupAddress,
      pickupLandmark,
      dropoffAddress,
      dropoffLandmark,
      recipientName,
      recipientPhone,
      packageDescription,
      totalFareKobo: Math.max(100, Math.round(Number(fareNaira || 0) * 100)),
      paymentMethod,
      paymentStatus,
      riderUserId: riderUserId || undefined,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="manual-order-modal-title"
        tabIndex={-1}
        data-testid="create-manual-order-modal"
        className="bg-white border border-[#E5EAE6] rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl space-y-4"
      >
        <div className="flex items-center justify-between border-b border-[#E5EAE6] pb-3">
          <div>
            <h2 id="manual-order-modal-title" className="text-base font-bold text-[#202822]">
              Create Manual Dispatch Order
            </h2>
            <p className="text-xs text-[#69756D]">
              Book phone or WhatsApp customer dispatches directly into live fleet radar
            </p>
          </div>
          <button
            type="button"
            aria-label="Close manual order modal"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#69756D] hover:bg-[#F5F7F5] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          {customers.length > 0 && (
            <div>
              <label htmlFor="manual-existing-customer" className="block font-semibold text-[#202822] mb-1">
                Quick-Fill Existing Customer (Optional)
              </label>
              <select
                id="manual-existing-customer"
                name="existingCustomerId"
                defaultValue=""
                onChange={(e) => {
                  const found = customers.find((c) => c.id === e.target.value);
                  if (found) {
                    setCustomerName(found.fullName);
                    setCustomerPhone(found.phone);
                  }
                }}
                className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6] bg-white"
              >
                <option value="">— Enter new sender details below —</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName} ({c.phone})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="manual-customer-name" className="block font-semibold text-[#202822] mb-1">
                Sender Name
              </label>
              <input
                id="manual-customer-name"
                name="customerName"
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="e.g. Chidi Okafor"
                className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6]"
              />
            </div>
            <div>
              <label htmlFor="manual-customer-phone" className="block font-semibold text-[#202822] mb-1">
                Sender Phone
              </label>
              <input
                id="manual-customer-phone"
                name="customerPhone"
                type="tel"
                required
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="+2348012345678"
                className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6]"
              />
            </div>
            <div>
              <label htmlFor="manual-pickup-addr" className="block font-semibold text-[#202822] mb-1">
                Pickup Address
              </label>
              <input
                id="manual-pickup-addr"
                name="pickupAddress"
                type="text"
                required
                value={pickupAddress}
                onChange={(e) => setPickupAddress(e.target.value)}
                placeholder="Ikeja City Mall"
                className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6]"
              />
            </div>
            <div>
              <label htmlFor="manual-pickup-landmark" className="block font-semibold text-[#202822] mb-1">
                Pickup Landmark
              </label>
              <input
                id="manual-pickup-landmark"
                name="pickupLandmark"
                type="text"
                required
                value={pickupLandmark}
                onChange={(e) => setPickupLandmark(e.target.value)}
                placeholder="Alausa Gate"
                className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6]"
              />
            </div>
            <div>
              <label htmlFor="manual-dropoff-addr" className="block font-semibold text-[#202822] mb-1">
                Drop-off Address
              </label>
              <input
                id="manual-dropoff-addr"
                name="dropoffAddress"
                type="text"
                required
                value={dropoffAddress}
                onChange={(e) => setDropoffAddress(e.target.value)}
                placeholder="Adeola Odeku, Victoria Island"
                className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6]"
              />
            </div>
            <div>
              <label htmlFor="manual-dropoff-landmark" className="block font-semibold text-[#202822] mb-1">
                Drop-off Landmark
              </label>
              <input
                id="manual-dropoff-landmark"
                name="dropoffLandmark"
                type="text"
                required
                value={dropoffLandmark}
                onChange={(e) => setDropoffLandmark(e.target.value)}
                placeholder="Near Eko Hotel"
                className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6]"
              />
            </div>
            <div>
              <label htmlFor="manual-recipient-name" className="block font-semibold text-[#202822] mb-1">
                Recipient Name
              </label>
              <input
                id="manual-recipient-name"
                name="recipientName"
                type="text"
                required
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                placeholder="Ngozi Eze"
                className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6]"
              />
            </div>
            <div>
              <label htmlFor="manual-recipient-phone" className="block font-semibold text-[#202822] mb-1">
                Recipient Phone
              </label>
              <input
                id="manual-recipient-phone"
                name="recipientPhone"
                type="tel"
                required
                value={recipientPhone}
                onChange={(e) => setRecipientPhone(e.target.value)}
                placeholder="+2348098765432"
                className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="manual-package-desc" className="block font-semibold text-[#202822] mb-1">
                Package Description
              </label>
              <input
                id="manual-package-desc"
                name="packageDescription"
                type="text"
                value={packageDescription}
                onChange={(e) => setPackageDescription(e.target.value)}
                placeholder="Documents / Parcel"
                className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6]"
              />
            </div>
            <div>
              <label htmlFor="manual-fare-naira" className="block font-semibold text-[#202822] mb-1">
                Total Fare (₦)
              </label>
              <input
                id="manual-fare-naira"
                name="fareNaira"
                type="number"
                min={100}
                required
                value={fareNaira}
                onChange={(e) => setFareNaira(Number(e.target.value))}
                className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6] font-semibold"
              />
            </div>
            <div>
              <label htmlFor="manual-assign-rider" className="block font-semibold text-[#202822] mb-1">
                Assign Rider (Optional)
              </label>
              <select
                id="manual-assign-rider"
                name="riderUserId"
                value={riderUserId}
                onChange={(e) => setRiderUserId(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6] bg-white"
              >
                <option value="">Auto-dispatch / Searching</option>
                {availableRiders.map((r) => (
                  <option key={r.riderUserId} value={r.riderUserId}>
                    {r.fullName} ({r.plateNumber})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="manual-payment-method" className="block font-semibold text-[#202822] mb-1">
                Payment Method
              </label>
              <select
                id="manual-payment-method"
                name="paymentMethod"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as any)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6] bg-white"
              >
                <option value="pay_on_pickup">Pay on Pickup</option>
                <option value="pay_on_delivery">Pay on Delivery</option>
                <option value="card_bank">Card / Bank Transfer</option>
                <option value="wallet">Wallet Escrow</option>
              </select>
            </div>
            <div>
              <label htmlFor="manual-payment-status" className="block font-semibold text-[#202822] mb-1">
                Payment Status
              </label>
              <select
                id="manual-payment-status"
                name="paymentStatus"
                value={paymentStatus}
                onChange={(e) => setPaymentStatus(e.target.value as any)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6] bg-white"
              >
                <option value="unpaid">Unpaid</option>
                <option value="paid">Paid</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5EAE6]">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg border border-[#E5EAE6] text-[#202822] font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              data-testid="submit-manual-order-btn"
              className="h-9 px-4 rounded-lg bg-[#C64B16] hover:bg-[#A83E12] text-white font-semibold cursor-pointer disabled:opacity-50"
            >
              {isSaving ? 'Creating...' : 'Create Order'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------
 * 2. Onboard / Add Rider Modal
 * ------------------------------------------------------------------------- */
export function OnboardRiderModal({
  isOpen,
  isSaving,
  onClose,
  onSubmit,
}: {
  isOpen: boolean;
  isSaving: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    fullName: string;
    phone: string;
    email?: string;
    plateNumber: string;
    ridersCardNumber: string;
    homeDepot?: string;
    kycStatus: 'approved' | 'pending_review';
  }) => Promise<void>;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogAccessibility(isOpen, onClose, dialogRef);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [plateNumber, setPlateNumber] = useState('');
  const [ridersCardNumber, setRidersCardNumber] = useState('');
  const [homeDepot, setHomeDepot] = useState('Ikeja Hub');
  const [kycStatus, setKycStatus] = useState<'approved' | 'pending_review'>('approved');

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSubmit({
      fullName,
      phone,
      email: email.trim() || undefined,
      plateNumber,
      ridersCardNumber,
      homeDepot,
      kycStatus,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="onboard-rider-modal-title"
        tabIndex={-1}
        data-testid="onboard-rider-modal"
        className="bg-white border border-[#E5EAE6] rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4"
      >
        <div className="flex items-center justify-between border-b border-[#E5EAE6] pb-3">
          <h2 id="onboard-rider-modal-title" className="text-base font-bold text-[#202822]">
            Onboard New Dispatch Rider
          </h2>
          <button
            type="button"
            aria-label="Close onboard rider modal"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#69756D] hover:bg-[#F5F7F5] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="rider-onboard-name" className="block font-semibold text-[#202822] mb-1">
                Full Name
              </label>
              <input
                id="rider-onboard-name"
                name="riderFullName"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Babatunde Balogun"
                className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6]"
              />
            </div>
            <div>
              <label htmlFor="rider-onboard-phone" className="block font-semibold text-[#202822] mb-1">
                Phone Number
              </label>
              <input
                id="rider-onboard-phone"
                name="riderPhone"
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+2348012345678"
                className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6]"
              />
            </div>
            <div>
              <label htmlFor="rider-onboard-email" className="block font-semibold text-[#202822] mb-1">
                Email (Optional)
              </label>
              <input
                id="rider-onboard-email"
                name="riderEmail"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="rider@bayniks.com"
                className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6]"
              />
            </div>
            <div>
              <label htmlFor="rider-onboard-plate" className="block font-semibold text-[#202822] mb-1">
                Plate Number
              </label>
              <input
                id="rider-onboard-plate"
                name="plateNumber"
                type="text"
                required
                value={plateNumber}
                onChange={(e) => setPlateNumber(e.target.value.toUpperCase())}
                placeholder="KJA-450-NG"
                className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6] font-mono"
              />
            </div>
            <div>
              <label htmlFor="rider-onboard-card" className="block font-semibold text-[#202822] mb-1">
                LASR / Riders Card No.
              </label>
              <input
                id="rider-onboard-card"
                name="ridersCardNumber"
                type="text"
                required
                value={ridersCardNumber}
                onChange={(e) => setRidersCardNumber(e.target.value)}
                placeholder="LAG-RC-8821"
                className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6]"
              />
            </div>
            <div>
              <label htmlFor="rider-onboard-depot" className="block font-semibold text-[#202822] mb-1">
                Home Depot
              </label>
              <input
                id="rider-onboard-depot"
                name="homeDepot"
                type="text"
                value={homeDepot}
                onChange={(e) => setHomeDepot(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="rider-onboard-kyc" className="block font-semibold text-[#202822] mb-1">
              Initial KYC Status
            </label>
            <select
              id="rider-onboard-kyc"
              name="kycStatus"
              value={kycStatus}
              onChange={(e) => setKycStatus(e.target.value as any)}
              className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6] bg-white"
            >
              <option value="approved">Approved (Active immediately)</option>
              <option value="pending_review">Pending Verification</option>
            </select>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5EAE6]">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg border border-[#E5EAE6] text-[#202822] font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              data-testid="submit-onboard-rider-btn"
              className="h-9 px-4 rounded-lg bg-[#C64B16] hover:bg-[#A83E12] text-white font-semibold cursor-pointer disabled:opacity-50"
            >
              {isSaving ? 'Onboarding...' : 'Add Rider'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------
 * 3. Service Zone Create / Edit Modal
 * ------------------------------------------------------------------------- */
export function ServiceZoneEditorModal({
  isOpen,
  initialZone,
  defaultBaseFareKobo,
  nextZoneIndex,
  existingZoneIds = [],
  isSaving,
  onClose,
  onSaveZone,
}: {
  isOpen: boolean;
  initialZone: AdminServiceAreaItem | null;
  defaultBaseFareKobo: number;
  nextZoneIndex: number;
  existingZoneIds?: string[];
  isSaving: boolean;
  onClose: () => void;
  onSaveZone: (zone: AdminServiceAreaItem) => Promise<void>;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogAccessibility(isOpen, onClose, dialogRef);

  const [name, setName] = useState('');
  const [city, setCity] = useState('Lagos');
  const [zoneType, setZoneType] = useState<AdminServiceAreaItem['zoneType']>('Core Metro');
  const [status, setStatus] = useState<AdminServiceAreaItem['status']>('active');
  const [baseFareNaira, setBaseFareNaira] = useState(Math.round(defaultBaseFareKobo / 100));
  const [surgeMultiplier, setSurgeMultiplier] = useState(1.0);
  const [operatingHours, setOperatingHours] = useState('06:00 - 22:00 WAT');
  const [lat, setLat] = useState(6.5244);
  const [lng, setLng] = useState(3.3792);
  const [radiusKm, setRadiusKm] = useState(5);

  useEffect(() => {
    if (initialZone) {
      setName(initialZone.name);
      setCity(initialZone.city || 'Lagos');
      setZoneType(initialZone.zoneType);
      setStatus(initialZone.status);
      setBaseFareNaira(Math.round(initialZone.baseFareKobo / 100));
      setSurgeMultiplier(initialZone.surgeMultiplier);
      setOperatingHours(initialZone.operatingHours);
      setLat(initialZone.center.lat);
      setLng(initialZone.center.lng);
      setRadiusKm(initialZone.radiusKm);
    } else {
      setName('');
      setCity('Lagos');
      setZoneType('Core Metro');
      setStatus('active');
      setBaseFareNaira(Math.round(defaultBaseFareKobo / 100));
      setSurgeMultiplier(1.0);
      setOperatingHours('06:00 - 22:00 WAT');
      setLat(6.5244);
      setLng(3.3792);
      setRadiusKm(5);
    }
  }, [initialZone, defaultBaseFareKobo, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const maxNumericSuffix = existingZoneIds.reduce((max, rawId) => {
      const m = /^ZN-(\d+)$/i.exec(rawId);
      const n = m ? Number(m[1]) : 0;
      return n > max ? n : max;
    }, 100);
    const nextUniqueId = `ZN-${Math.max(maxNumericSuffix + 1, 101 + nextZoneIndex)}`;
    await onSaveZone({
      id: initialZone?.id || nextUniqueId,
      name: name.trim(),
      city: city.trim() || 'Lagos',
      zoneType,
      status,
      baseFareKobo: Math.max(100, Math.round(Number(baseFareNaira || 100) * 100)),
      surgeMultiplier: Math.max(1, Math.min(3, Number(surgeMultiplier || 1))),
      operatingHours: operatingHours.trim() || '06:00 - 22:00 WAT',
      center: { lat: Number(lat || 6.5244), lng: Number(lng || 3.3792) },
      radiusKm: Math.max(1, Math.min(30, Number(radiusKm || 5))),
      activeRidersCount: initialZone?.activeRidersCount || 0,
      totalRidersCount: initialZone?.totalRidersCount || 0,
      ordersCount: initialZone?.ordersCount || 0,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="zone-editor-modal-title"
        tabIndex={-1}
        data-testid="service-zone-editor-modal"
        className="bg-white border border-[#E5EAE6] rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4"
      >
        <div className="flex items-center justify-between border-b border-[#E5EAE6] pb-3">
          <h2 id="zone-editor-modal-title" className="text-base font-bold text-[#202822]">
            {initialZone ? `Edit Zone: ${initialZone.name}` : 'Create Service Zone'}
          </h2>
          <button
            type="button"
            aria-label="Close service zone modal"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#69756D] hover:bg-[#F5F7F5] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="zone-edit-name" className="block font-semibold text-[#202822] mb-1">
                Zone Name
              </label>
              <input
                id="zone-edit-name"
                name="zoneName"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Maryland / Anthony"
                className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6]"
              />
            </div>
            <div>
              <label htmlFor="zone-edit-type" className="block font-semibold text-[#202822] mb-1">
                Zone Category
              </label>
              <select
                id="zone-edit-type"
                name="zoneType"
                value={zoneType}
                onChange={(e) => setZoneType(e.target.value as any)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6] bg-white"
              >
                <option value="Core Metro">Core Metro</option>
                <option value="Commercial Hub">Commercial Hub</option>
                <option value="Island Hub">Island Hub</option>
                <option value="Outskirt Corridor">Outskirt Corridor</option>
              </select>
            </div>
            <div>
              <label htmlFor="zone-edit-basefare" className="block font-semibold text-[#202822] mb-1">
                Base Fare (₦)
              </label>
              <input
                id="zone-edit-basefare"
                name="zoneBaseFare"
                type="number"
                min={100}
                value={baseFareNaira}
                onChange={(e) => setBaseFareNaira(Number(e.target.value))}
                className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6]"
              />
            </div>
            <div>
              <label htmlFor="zone-edit-surge" className="block font-semibold text-[#202822] mb-1">
                Surge Multiplier
              </label>
              <input
                id="zone-edit-surge"
                name="zoneSurge"
                type="number"
                step="0.1"
                min={1}
                max={3}
                value={surgeMultiplier}
                onChange={(e) => setSurgeMultiplier(Number(e.target.value))}
                className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6]"
              />
            </div>
            <div>
              <label htmlFor="zone-edit-status" className="block font-semibold text-[#202822] mb-1">
                Status
              </label>
              <select
                id="zone-edit-status"
                name="zoneStatus"
                value={status}
                onChange={(e) => setStatus(e.target.value as any)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6] bg-white"
              >
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
            <div>
              <label htmlFor="zone-edit-hours" className="block font-semibold text-[#202822] mb-1">
                Operating Hours
              </label>
              <input
                id="zone-edit-hours"
                name="operatingHours"
                type="text"
                value={operatingHours}
                onChange={(e) => setOperatingHours(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6]"
              />
            </div>
            <div>
              <label htmlFor="zone-edit-lat" className="block font-semibold text-[#202822] mb-1">
                Center Latitude
              </label>
              <input
                id="zone-edit-lat"
                name="zoneLat"
                type="number"
                step="0.0001"
                value={lat}
                onChange={(e) => setLat(Number(e.target.value))}
                className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6]"
              />
            </div>
            <div>
              <label htmlFor="zone-edit-lng" className="block font-semibold text-[#202822] mb-1">
                Center Longitude
              </label>
              <input
                id="zone-edit-lng"
                name="zoneLng"
                type="number"
                step="0.0001"
                value={lng}
                onChange={(e) => setLng(Number(e.target.value))}
                className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6]"
              />
            </div>
            <div>
              <label htmlFor="zone-edit-radius" className="block font-semibold text-[#202822] mb-1">
                Coverage Radius (KM)
              </label>
              <input
                id="zone-edit-radius"
                name="zoneRadiusKm"
                type="number"
                min={1}
                max={30}
                step="0.5"
                value={radiusKm}
                onChange={(e) => setRadiusKm(Number(e.target.value))}
                className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6]"
              />
            </div>
            <div>
              <label htmlFor="zone-edit-city" className="block font-semibold text-[#202822] mb-1">
                City
              </label>
              <input
                id="zone-edit-city"
                name="zoneCity"
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6]"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5EAE6]">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg border border-[#E5EAE6] text-[#202822] font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              data-testid="save-zone-modal-btn"
              className="h-9 px-4 rounded-lg bg-[#C64B16] hover:bg-[#A83E12] text-white font-semibold cursor-pointer disabled:opacity-50"
            >
              {isSaving ? 'Saving...' : 'Save Zone'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------
 * 4. Initiate Rider Payout Modal + Payout Receipt Modal
 * ------------------------------------------------------------------------- */
export function InitiatePayoutModal({
  isOpen,
  riders,
  isSaving,
  onClose,
  onSubmit,
}: {
  isOpen: boolean;
  riders: AdminRiderItem[];
  isSaving: boolean;
  onClose: () => void;
  onSubmit: (payload: { riderUserId: string; amountKobo: number }) => Promise<void>;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogAccessibility(isOpen, onClose, dialogRef);

  const [riderUserId, setRiderUserId] = useState('');
  const [amountNaira, setAmountNaira] = useState(1000);

  if (!isOpen) return null;

  const eligibleRiders = riders.filter((r) => r.walletBalanceKobo > 0);
  const selectedRider = eligibleRiders.find((r) => r.riderUserId === riderUserId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!riderUserId) return;
    await onSubmit({
      riderUserId,
      amountKobo: Math.max(100, Math.round(Number(amountNaira || 0) * 100)),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="initiate-payout-title"
        tabIndex={-1}
        data-testid="initiate-payout-modal"
        className="bg-white border border-[#E5EAE6] rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4"
      >
        <div className="flex items-center justify-between border-b border-[#E5EAE6] pb-3">
          <h2 id="initiate-payout-title" className="text-base font-bold text-[#202822]">
            Initiate Rider Payout
          </h2>
          <button
            type="button"
            aria-label="Close initiate payout modal"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#69756D] hover:bg-[#F5F7F5] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div>
            <label htmlFor="payout-rider-select" className="block font-semibold text-[#202822] mb-1">
              Select Rider
            </label>
            <select
              id="payout-rider-select"
              name="payoutRiderUserId"
              required
              value={riderUserId}
              onChange={(e) => setRiderUserId(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6] bg-white"
            >
              <option value="">Choose courier with available balance...</option>
              {eligibleRiders.map((r) => (
                <option key={r.riderUserId} value={r.riderUserId}>
                  {r.fullName} ({r.plateNumber}) — {formatNairaFromKobo(r.walletBalanceKobo)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="payout-amount-naira" className="block font-semibold text-[#202822] mb-1">
              Payout Amount (₦)
            </label>
            <input
              id="payout-amount-naira"
              name="payoutAmountNaira"
              type="number"
              min={1}
              max={selectedRider ? Math.floor(selectedRider.walletBalanceKobo / 100) : 5000000}
              required
              value={amountNaira}
              onChange={(e) => setAmountNaira(Number(e.target.value))}
              className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6] font-semibold"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5EAE6]">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg border border-[#E5EAE6] text-[#202822] font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving || !riderUserId}
              data-testid="submit-initiate-payout-btn"
              className="h-9 px-4 rounded-lg bg-[#C64B16] hover:bg-[#A83E12] text-white font-semibold cursor-pointer disabled:opacity-50"
            >
              {isSaving ? 'Processing...' : 'Initiate Payout'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function PayoutReceiptModal({
  payout,
  onClose,
}: {
  payout: AdminPayoutItem | null;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogAccessibility(Boolean(payout), onClose, dialogRef);
  if (!payout) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="payout-receipt-title"
        tabIndex={-1}
        data-testid="payout-receipt-modal"
        className="bg-white border border-[#E5EAE6] rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 text-xs"
      >
        <div className="flex items-center justify-between border-b border-[#E5EAE6] pb-3">
          <h2 id="payout-receipt-title" className="text-base font-bold text-[#202822]">
            Transfer Receipt • {payout.payoutId}
          </h2>
          <button
            type="button"
            aria-label="Close payout receipt"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#69756D] hover:bg-[#F5F7F5] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2 rounded-xl bg-[#F8FAF8] border border-[#E5EAE6] p-4">
          <div className="flex justify-between">
            <span className="text-[#69756D]">Recipient</span>
            <span className="font-semibold text-[#202822]">{payout.riderName}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#69756D]">Bank Account</span>
            <span className="font-semibold text-[#202822]">
              {payout.bankName} • {payout.accountNumber}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#69756D]">Amount</span>
            <span className="font-bold text-[#202822] tabular-nums">
              {formatNairaFromKobo(payout.amountKobo)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#69756D]">Transfer Reference</span>
            <span className="font-mono text-[#202822]">
              {payout.paystackTransferReference || 'Pending Paystack Ref'}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#69756D]">Status</span>
            <span className="uppercase font-semibold text-[#C64B16]">{payout.status}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#69756D]">Created</span>
            <span className="text-[#202822]">{formatWatDateTime(payout.createdAt)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------
 * 5. Support Ticket Log Modal + Support Case Notes/Resolve Modal
 * ------------------------------------------------------------------------- */
export function LogSupportTicketModal({
  isOpen,
  deliveries,
  isSaving,
  onClose,
  onSubmit,
}: {
  isOpen: boolean;
  deliveries: AdminDeliveryItem[];
  isSaving: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    orderId: string;
    kind: 'dispute' | 'incident';
    topic: string;
    details: string;
  }) => Promise<void>;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogAccessibility(isOpen, onClose, dialogRef);

  const [orderId, setOrderId] = useState('');
  const [kind, setKind] = useState<'dispute' | 'incident'>('dispute');
  const [topic, setTopic] = useState('');
  const [details, setDetails] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orderId || !topic.trim()) return;
    await onSubmit({ orderId, kind, topic: topic.trim(), details: details.trim() });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="log-ticket-modal-title"
        tabIndex={-1}
        data-testid="log-support-ticket-modal"
        className="bg-white border border-[#E5EAE6] rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4"
      >
        <div className="flex items-center justify-between border-b border-[#E5EAE6] pb-3">
          <h2 id="log-ticket-modal-title" className="text-base font-bold text-[#202822]">
            Log Support Dispute / Road Incident
          </h2>
          <button
            type="button"
            aria-label="Close log ticket modal"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#69756D] hover:bg-[#F5F7F5] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div>
            <label htmlFor="ticket-order-select" className="block font-semibold text-[#202822] mb-1">
              Linked Delivery Order
            </label>
            <select
              id="ticket-order-select"
              name="ticketOrderId"
              required
              value={orderId}
              onChange={(e) => setOrderId(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6] bg-white"
            >
              <option value="">Select waybill...</option>
              {deliveries.slice(0, 60).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.trackingCode} — {d.customerName} ({d.status.replace(/_/g, ' ')})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="ticket-kind-select" className="block font-semibold text-[#202822] mb-1">
              Case Type
            </label>
            <select
              id="ticket-kind-select"
              name="ticketKind"
              value={kind}
              onChange={(e) => setKind(e.target.value as any)}
              className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6] bg-white"
            >
              <option value="dispute">Order Dispute</option>
              <option value="incident">Rider Road Incident</option>
            </select>
          </div>
          <div>
            <label htmlFor="ticket-topic-input" className="block font-semibold text-[#202822] mb-1">
              Topic / Incident Type
            </label>
            <input
              id="ticket-topic-input"
              name="ticketTopic"
              type="text"
              required
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder={kind === 'incident' ? 'breakdown / traffic_gridlock / other' : 'e.g. Missing item or delay'}
              className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6]"
            />
          </div>
          <div>
            <label htmlFor="ticket-details-input" className="block font-semibold text-[#202822] mb-1">
              Details
            </label>
            <textarea
              id="ticket-details-input"
              name="ticketDetails"
              rows={3}
              required
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Describe the customer complaint or rider incident..."
              className="w-full px-3 py-2 rounded-lg border border-[#E5EAE6]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5EAE6]">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg border border-[#E5EAE6] text-[#202822] font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              data-testid="submit-support-ticket-btn"
              className="h-9 px-4 rounded-lg bg-[#C64B16] hover:bg-[#A83E12] text-white font-semibold cursor-pointer disabled:opacity-50"
            >
              {isSaving ? 'Logging...' : 'Log Case'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function SupportCaseDetailModal({
  item,
  isSaving,
  onClose,
  onAddNote,
}: {
  item: AdminDisputeItem | null;
  isSaving: boolean;
  onClose: () => void;
  onAddNote: (orderId: string, caseId: string, text: string, resolve: boolean) => Promise<void>;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogAccessibility(Boolean(item), onClose, dialogRef);
  const [noteText, setNoteText] = useState('');

  if (!item) return null;

  const submit = async (resolve: boolean) => {
    const text = noteText.trim() || (resolve ? 'Resolved by Admin' : '');
    if (!text) return;
    await onAddNote(item.orderId, item.id, text, resolve);
    setNoteText('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="case-detail-modal-title"
        tabIndex={-1}
        data-testid="support-case-detail-modal"
        className="bg-white border border-[#E5EAE6] rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4 text-xs"
      >
        <div className="flex items-center justify-between border-b border-[#E5EAE6] pb-3">
          <div>
            <h2 id="case-detail-modal-title" className="text-base font-bold text-[#202822]">
              {item.trackingCode} • {item.topic}
            </h2>
            <p className="text-[#69756D]">
              {item.customerName} • Rider: {item.riderName}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close case details"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#69756D] hover:bg-[#F5F7F5] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 rounded-xl bg-[#F8FAF8] border border-[#E5EAE6]">
          <p className="font-semibold text-[#202822]">Initial Report</p>
          <p className="text-[#354139] mt-1">{item.details || 'No description provided.'}</p>
        </div>

        <div className="space-y-2 max-h-40 overflow-y-auto">
          <p className="font-semibold text-[#202822]">Resolution &amp; Investigation Notes ({item.notes?.length || 0})</p>
          {(!item.notes || item.notes.length === 0) ? (
            <p className="text-[#69756D]">No admin notes yet.</p>
          ) : (
            item.notes.map((n, idx) => (
              <div key={idx} className="p-2.5 rounded-lg border border-[#E5EAE6] bg-white">
                <div className="flex justify-between text-[11px] text-[#69756D]">
                  <span className="font-semibold text-[#202822]">{n.authorName}</span>
                  <span>{formatWatDateTime(n.createdAt)}</span>
                </div>
                <p className="mt-1 text-[#354139]">{n.text}</p>
              </div>
            ))
          )}
        </div>

        <div className="space-y-2 pt-2 border-t border-[#E5EAE6]">
          <label htmlFor="case-note-input" className="block font-semibold text-[#202822]">
            Add Reply / Resolution Note
          </label>
          <textarea
            id="case-note-input"
            name="caseNoteText"
            rows={2}
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder="Write investigation update or resolution summary..."
            className="w-full px-3 py-2 rounded-lg border border-[#E5EAE6]"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={isSaving || !noteText.trim()}
              data-testid="add-case-note-btn"
              onClick={() => void submit(false)}
              className="h-9 px-3.5 rounded-lg border border-[#E5EAE6] text-[#202822] font-semibold cursor-pointer disabled:opacity-50"
            >
              Add Note
            </button>
            {item.status === 'open' && (
              <button
                type="button"
                disabled={isSaving}
                data-testid="resolve-case-modal-btn"
                onClick={() => void submit(true)}
                className="h-9 px-3.5 rounded-lg bg-[#269B68] hover:bg-[#1E8255] text-white font-semibold cursor-pointer disabled:opacity-50"
              >
                Mark Resolved
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------
 * 6. Invite Staff Modal
 * ------------------------------------------------------------------------- */
export function InviteStaffModal({
  isOpen,
  isSaving,
  onClose,
  onSubmit,
}: {
  isOpen: boolean;
  isSaving: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    fullName: string;
    email: string;
    phone: string;
    role: AdminStaffItem['role'];
    password: string;
  }) => Promise<void>;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogAccessibility(isOpen, onClose, dialogRef);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<AdminStaffItem['role']>('dispatcher');
  const [password, setPassword] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSubmit({ fullName, email, phone, role, password });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="invite-staff-modal-title"
        tabIndex={-1}
        data-testid="invite-staff-modal"
        className="bg-white border border-[#E5EAE6] rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4"
      >
        <div className="flex items-center justify-between border-b border-[#E5EAE6] pb-3">
          <h2 id="invite-staff-modal-title" className="text-base font-bold text-[#202822]">
            Invite Operations Staff Member
          </h2>
          <button
            type="button"
            aria-label="Close invite staff modal"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#69756D] hover:bg-[#F5F7F5] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div>
            <label htmlFor="staff-invite-name" className="block font-semibold text-[#202822] mb-1">
              Full Name
            </label>
            <input
              id="staff-invite-name"
              name="staffFullName"
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Amaka Nwosu"
              className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6]"
            />
          </div>
          <div>
            <label htmlFor="staff-invite-email" className="block font-semibold text-[#202822] mb-1">
              Work Email
            </label>
            <input
              id="staff-invite-email"
              name="staffEmail"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="amaka@bayniks.com"
              className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6]"
            />
          </div>
          <div>
            <label htmlFor="staff-invite-phone" className="block font-semibold text-[#202822] mb-1">
              Phone Number
            </label>
            <input
              id="staff-invite-phone"
              name="staffPhone"
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+2348011223344"
              className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6]"
            />
          </div>
          <div>
            <label htmlFor="staff-invite-role" className="block font-semibold text-[#202822] mb-1">
              Operational Role
            </label>
            <select
              id="staff-invite-role"
              name="staffRole"
              value={role}
              onChange={(e) => setRole(e.target.value as any)}
              className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6] bg-white"
            >
              <option value="dispatcher">Dispatcher</option>
              <option value="finance_officer">Finance Officer</option>
              <option value="support_agent">Support Agent</option>
              <option value="fleet_owner">Fleet Owner</option>
              <option value="admin">Super Admin</option>
            </select>
          </div>
          <div>
            <label htmlFor="staff-invite-password" className="block font-semibold text-[#202822] mb-1">
              Temporary Password (min 8 chars)
            </label>
            <input
              id="staff-invite-password"
              name="staffPassword"
              type="password"
              minLength={8}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-[#E5EAE6]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5EAE6]">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg border border-[#E5EAE6] text-[#202822] font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              data-testid="submit-invite-staff-btn"
              className="h-9 px-4 rounded-lg bg-[#C64B16] hover:bg-[#A83E12] text-white font-semibold cursor-pointer disabled:opacity-50"
            >
              {isSaving ? 'Inviting...' : 'Create Staff Account'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

