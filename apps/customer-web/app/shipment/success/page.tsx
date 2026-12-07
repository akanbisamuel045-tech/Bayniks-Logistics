'use client';

import React, { useState, useEffect } from 'react';
import { PaymentSuccessView, OrderSuccessPayload } from '../../../components/PaymentSuccessView';

export default function PaymentSuccessPage() {
  const [orderResult, setOrderResult] = useState<OrderSuccessPayload | undefined>(undefined);

  useEffect(() => {
    try {
      const stored = sessionStorage.getItem('bayniks-last-dispatched-order');
      if (stored) {
        setOrderResult(JSON.parse(stored));
        return;
      }

      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        const orderId = params.get('orderId');
        const reference = params.get('reference') || params.get('trxref') || '';
        if (orderId) {
          setOrderResult({
            orderId,
            waybillId: orderId,
            trackingCode: orderId,
            handoverPin: '----',
            transactionRef: reference || orderId,
            pendingReference: reference || undefined,
            status: 'pending',
            paymentStatus: 'unpaid',
            paymentMethod: 'card_bank',
            courierName: 'Matching Nearest Courier...',
            courierRating: 5.0,
            courierPlate: 'Pending',
            courierVehicle: 'Express Bike',
            etaMinutes: 12,
            fareKobo: 0,
          });
        }
      }
    } catch {}
  }, []);

  return <PaymentSuccessView orderResult={orderResult} />;
}

