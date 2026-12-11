'use client';

import React, { useState } from 'react';
import { MobilePhoneSignInView } from './MobilePhoneSignInView';
import { SignInView } from './SignInView';

export function ResponsiveSignInShell() {
  const [forceEmailView, setForceEmailView] = useState(false);

  if (forceEmailView) {
    return <SignInView />;
  }

  return (
    <div className="xl:hidden">
      <MobilePhoneSignInView onUseEmailPassword={() => setForceEmailView(true)} />
    </div>
  );
}

