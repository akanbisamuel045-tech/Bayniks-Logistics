'use client';

import React, { useState } from 'react';
import { MobilePhoneSignInView } from './MobilePhoneSignInView';
import { SignInView } from './SignInView';

export function ResponsiveSignInShell() {
  const [forceEmailView, setForceEmailView] = useState(false);
  const isAdminPortalMode = process.env.NEXT_PUBLIC_PORTAL_MODE === 'admin';

  if (isAdminPortalMode || forceEmailView) {
    return <SignInView />;
  }

  return (
    <div className="xl:hidden">
      <MobilePhoneSignInView onUseEmailPassword={() => setForceEmailView(true)} />
    </div>
  );
}

