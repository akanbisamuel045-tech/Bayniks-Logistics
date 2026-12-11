'use client';

import React from 'react';
import { Home, Package, CircleUserRound } from 'lucide-react';

export interface MobileBottomNavProps {
  activeTab: string;
  onSelectTab: (tab: string) => void;
  onOpenDeliveries?: () => void;
  onOpenCreate?: () => void;
}

export function MobileBottomNav({
  activeTab,
  onSelectTab,
  onOpenDeliveries,
  onOpenCreate,
}: MobileBottomNavProps) {
  const isHomeActive = activeTab === 'dashboard' || activeTab === 'new_delivery';
  const isDeliveriesActive =
    activeTab === 'active_deliveries' ||
    activeTab === 'schedule' ||
    activeTab === 'repeat' ||
    activeTab === 'archive';
  const isAccountActive =
    activeTab === 'profile' ||
    activeTab === 'settings' ||
    activeTab === 'support' ||
    activeTab === 'notifications' ||
    activeTab === 'rider_chat' ||
    activeTab === 'saved_addresses';

  return (
    <nav
      aria-label="Mobile Primary Navigation"
      className="fixed bottom-0 inset-x-0 z-50 xl:hidden bg-white border-t border-zinc-200 px-6 h-[64px] flex items-center justify-around md:justify-center md:gap-16"
    >
      {/* Tab 1: Home */}
        <button
          type="button"
          onClick={() => {
            if (isHomeActive && onOpenCreate) {
              onOpenCreate();
            } else {
              onSelectTab('dashboard');
            }
          }}
        aria-current={isHomeActive ? 'page' : undefined}
        className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-5 transition-colors ${
          isHomeActive ? 'text-[#18181B] font-bold' : 'text-zinc-500 font-medium hover:text-[#18181B]'
        }`}
      >
        <Home
          className={`w-[22px] h-[22px] ${
            isHomeActive ? 'fill-[#18181B] text-[#18181B] stroke-[2]' : 'stroke-[1.9]'
          }`}
        />
        <span className="text-[11px] tracking-tight leading-tight">Home</span>
      </button>

      {/* Tab 2: Deliveries */}
      <button
        type="button"
        onClick={() => {
          onSelectTab('active_deliveries');
          onOpenDeliveries?.();
        }}
        aria-current={isDeliveriesActive ? 'page' : undefined}
        className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-5 transition-colors ${
          isDeliveriesActive ? 'text-[#18181B] font-bold' : 'text-zinc-500 font-medium hover:text-[#18181B]'
        }`}
      >
        <Package
          className={`w-[22px] h-[22px] ${
            isDeliveriesActive ? 'text-[#FF5722] stroke-[2.3]' : 'stroke-[1.9]'
          }`}
        />
        <span className="text-[11px] tracking-tight leading-tight">Deliveries</span>
      </button>

      {/* Tab 3: Account */}
      <button
        type="button"
        onClick={() => onSelectTab('profile')}
        aria-current={isAccountActive ? 'page' : undefined}
        className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-5 transition-colors ${
          isAccountActive ? 'text-[#18181B] font-bold' : 'text-zinc-500 font-medium hover:text-[#18181B]'
        }`}
      >
        <CircleUserRound
          className={`w-[22px] h-[22px] ${
            isAccountActive ? 'text-[#FF5722] stroke-[2.3]' : 'stroke-[1.9]'
          }`}
        />
        <span className="text-[11px] tracking-tight leading-tight">Account</span>
      </button>
    </nav>
  );
}
