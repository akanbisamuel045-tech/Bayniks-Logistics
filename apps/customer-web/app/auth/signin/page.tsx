import React from 'react';
import type { Metadata } from 'next';
import { ResponsiveSignInShell } from '../../../components/auth/ResponsiveSignInShell';

export const metadata: Metadata = {
  title: 'Sign In — Bayniks Express Logistics',
  description: 'Sign in with your phone number to access Bayniks Express Logistics.',
};

export default function SignInPage() {
  return <ResponsiveSignInShell />;
}
