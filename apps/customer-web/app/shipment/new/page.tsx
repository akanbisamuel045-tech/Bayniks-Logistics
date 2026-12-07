'use client';

import React, { useState, useEffect } from 'react';
import { NewShipmentForm, NewShipmentData } from '../../../components/NewShipmentForm';
import { AddressPickerModal, PinnedAddress } from '../../../components/AddressPickerModal';

export default function NewShipmentPage() {
  const [pickerTarget, setPickerTarget] = useState<'pickup' | 'dropoff' | null>(null);
  const [formData, setFormData] = useState<Partial<NewShipmentData>>({
    pickupAddress: '12 Commercial Avenue, Sabo, Yaba, Lagos',
    pickupLandmark: 'Opposite Ozone Cinemas, Yaba',
    pickupLocation: { lat: 6.5186, lng: 3.3712 },
    dropoffAddress: 'Victoria Island Towers, Plot 4, Adeola Odeku, Lagos',
    dropoffLandmark: 'Beside Zenith Bank Head Office',
    dropoffLocation: { lat: 6.4294, lng: 3.4167 },
  });

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem('bayniks-picked-address');
      if (!raw) return;
      sessionStorage.removeItem('bayniks-picked-address');
      const parsed = JSON.parse(raw) as {
        target?: 'pickup' | 'dropoff';
        pinned?: PinnedAddress;
      };
      if (!parsed?.pinned?.address) return;
      if (parsed.target === 'dropoff') {
        setFormData((prev) => ({
          ...prev,
          dropoffAddress: parsed.pinned!.address,
          dropoffLandmark: parsed.pinned!.landmark,
          dropoffLocation: parsed.pinned!.location,
        }));
      } else {
        setFormData((prev) => ({
          ...prev,
          pickupAddress: parsed.pinned!.address,
          pickupLandmark: parsed.pinned!.landmark,
          pickupLocation: parsed.pinned!.location,
        }));
      }
    } catch {}
  }, []);

  const handleOpenMapPicker = (target: 'pickup' | 'dropoff') => {
    setPickerTarget(target);
  };

  const handleAddressConfirmed = (pinned: PinnedAddress) => {
    if (pickerTarget === 'pickup') {
      setFormData((prev) => ({
        ...prev,
        pickupAddress: pinned.address,
        pickupLandmark: pinned.landmark,
        pickupLocation: pinned.location,
      }));
    } else if (pickerTarget === 'dropoff') {
      setFormData((prev) => ({
        ...prev,
        dropoffAddress: pinned.address,
        dropoffLandmark: pinned.landmark,
        dropoffLocation: pinned.location,
      }));
    }
    setPickerTarget(null);
  };

  return (
    <>
      <NewShipmentForm
        initialData={formData}
        onOpenMapPicker={handleOpenMapPicker}
      />

      <AddressPickerModal
        isOpen={pickerTarget !== null}
        target={pickerTarget || 'pickup'}
        initialLocation={
          pickerTarget === 'dropoff' ? formData.dropoffLocation : formData.pickupLocation
        }
        onClose={() => setPickerTarget(null)}
        onConfirm={handleAddressConfirmed}
      />
    </>
  );
}
