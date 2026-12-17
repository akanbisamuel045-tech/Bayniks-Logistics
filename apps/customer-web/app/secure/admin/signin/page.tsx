'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { SignInView } from '../../../../components/auth/SignInView';

export default function SecureAdminSignInPage() {
  const router = useRouter();

  return (
    <SignInView
      defaultMethod="email"
      redirectTo="/secure/admin"
      portalVariant="admin"
      onBackClick={() => router.push('/secure/admin')}
    />
  );
}
