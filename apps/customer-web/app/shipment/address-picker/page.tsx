'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { AddressPickerModal, PinnedAddress } from '../../../components/AddressPickerModal';

export default function StandaloneAddressPickerPage() {
  const router = useRouter();
  const [target, setTarget] = useState<'pickup' | 'dropoff'>('pickup');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('target') === 'dropoff') {
      setTarget('dropoff');
    }
  }, []);

  const handleConfirm = (pinned: PinnedAddress) => {
    try {
      sessionStorage.setItem(
        'bayniks-picked-address',
        JSON.stringify({ target, pinned })
      );
    } catch {}
    router.push('/shipment/new');
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col items-center justify-center p-6">
      <AddressPickerModal
        isOpen={true}
        target={target}
        onClose={() => router.push('/shipment/new')}
        onConfirm={handleConfirm}
      />
    </div>
  );
}

