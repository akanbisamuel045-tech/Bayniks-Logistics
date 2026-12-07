import React from 'react';
import type { Metadata } from 'next';
import { PaymentSetupView } from '../../../components/auth/PaymentSetupView';

export const metadata: Metadata = {
  title: 'Payment Method Setup — Bayniks',
  description: 'Select your preferred Bayniks Logistics payment method.',
};

export default function PaymentSetupPage() {
  return <PaymentSetupView />;
}

