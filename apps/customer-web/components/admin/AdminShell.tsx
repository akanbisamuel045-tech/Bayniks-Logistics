'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useDialogAccessibility } from './useDialogAccessibility';
import {
  Activity,
  BarChart3,
  Bell,
  ChevronDown,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  MessageSquareWarning,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  ShieldCheck,
  Tag,
  Truck,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  ADMIN_SECTION_LABELS,
  AdminCustomerItem,
  AdminDeliveryItem,
  AdminRiderItem,
  AdminSectionId,
} from './adminTypes';

export interface AdminNotificationItem {
  id: string;
  title: string;
  subtitle: string;
  tone: 'danger' | 'warning' | 'info';
  targetSection: AdminSectionId;
}

export interface AdminShellProps {
  activeSection: AdminSectionId;
  subTabLabel?: string | null;
  onSelectSection: (section: AdminSectionId) => void;
  activeDeliveriesCount: number;
  globalSearch: string;
  onGlobalSearchChange: (val: string) => void;
  searchResults?: {
    deliveries: AdminDeliveryItem[];
    riders: AdminRiderItem[];
    customers: AdminCustomerItem[];
  };
  onSelectSearchDelivery?: (d: AdminDeliveryItem) => void;
  onSelectSearchRider?: (r: AdminRiderItem) => void;
  onSelectSearchCustomer?: (c: AdminCustomerItem) => void;
  isSocketLive: boolean;
  hasApiError?: boolean;
  notifications: AdminNotificationItem[];
  adminName: string;
  adminRoleLabel: string;
  onSignOut: () => void;
  children: React.ReactNode;
}

interface NavGroup {
  label: string;
  items: Array<{
    id: AdminSectionId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badgeCount?: number;
  }>;
}

export function AdminShell({
  activeSection,
  subTabLabel,
  onSelectSection,
  activeDeliveriesCount,
  globalSearch,
  onGlobalSearchChange,
  searchResults,
  onSelectSearchDelivery,
  onSelectSearchRider,
  onSelectSearchCustomer,
  isSocketLive,
  hasApiError = false,
  notifications,
  adminName,
  adminRoleLabel,
  onSignOut,
  children,
}: AdminShellProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [searchDropdownOpen, setSearchDropdownOpen] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const mobileDrawerRef = useRef<HTMLElement>(null);

  useDialogAccessibility(mobileDrawerOpen, () => setMobileDrawerOpen(false), mobileDrawerRef);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setProfileMenuOpen(false);
        setNotificationsOpen(false);
        setSearchDropdownOpen(true);
        searchInputRef.current?.focus();
      } else if (e.key === 'Escape') {
        setSearchDropdownOpen(false);
        setProfileMenuOpen(false);
        setNotificationsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotificationsOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const navGroups: NavGroup[] = [
    {
      label: 'Operations',
      items: [
        { id: 'overview', label: 'Overview', icon: LayoutDashboard },
        {
          id: 'deliveries',
          label: 'Deliveries',
          icon: Package,
          badgeCount: activeDeliveriesCount,
        },
        { id: 'riders', label: 'Riders Management', icon: Truck },
        { id: 'customers', label: 'Customers', icon: Users },
        { id: 'service-areas', label: 'Service Areas', icon: MapPin },
      ],
    },
    {
      label: 'Business Management',
      items: [
        { id: 'finance', label: 'Finance', icon: Wallet },
        { id: 'pricing', label: 'Pricing & Promotions', icon: Tag },
        { id: 'analytics', label: 'Analytics & Reports', icon: BarChart3 },
      ],
    },
    {
      label: 'Customer Experience',
      items: [{ id: 'support', label: 'Support & Disputes', icon: MessageSquareWarning }],
    },
    {
      label: 'System Management',
      items: [
        { id: 'staff', label: 'Staff & Permissions', icon: ShieldCheck },
        { id: 'settings', label: 'Settings', icon: Settings },
      ],
    },
  ];

  const initials = adminName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'AD';

  const handleNavClick = (section: AdminSectionId) => {
    onSelectSection(section);
    setMobileDrawerOpen(false);
  };

  const renderSidebarContent = (isCompact: boolean) => (
    <div className="flex flex-col h-full min-h-0 overflow-hidden bg-white text-[#354139]">
      {/* Brand Lockup */}
      <div className="h-[76px] px-4 border-b border-[#E8ECE9] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            data-testid="admin-brand-home-btn"
            onClick={() => (isCompact ? setSidebarCollapsed(false) : handleNavClick('overview'))}
            aria-label={isCompact ? 'Expand sidebar' : 'BAYNIKS Admin Home'}
            title={isCompact ? 'Expand sidebar' : 'Go to Overview'}
            className="w-9 h-9 rounded-lg bg-[#C64B16] hover:bg-[#A83E12] text-white flex items-center justify-center shrink-0 transition cursor-pointer"
          >
            {isCompact ? <PanelLeftOpen className="w-4 h-4" /> : <Truck className="w-4 h-4" />}
          </button>
          {!isCompact && (
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-bold text-[15px] tracking-tight text-[#202822]">BAYNIKS</span>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide bg-[#FDF0EA] text-[#C64B16]">
                Admin
              </span>
            </div>
          )}
        </div>
        {!isCompact && (
          <button
            type="button"
            onClick={() => setSidebarCollapsed(true)}
            aria-label="Collapse navigation"
            className="hidden lg:inline-flex p-1.5 rounded-md text-[#68736C] hover:bg-[#F5F7F5] cursor-pointer"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Navigation Groups */}
      <nav aria-label="Primary Navigation" className="flex-1 min-h-0 overflow-y-auto px-3 py-2.5 pb-4 space-y-3">
        {navGroups.map((group) => (
          <div key={group.label}>
            {!isCompact && (
              <div className="px-3 mb-1 text-[11px] font-semibold uppercase tracking-wider text-[#89938C]">
                {group.label}
              </div>
            )}
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`admin-nav-${item.id}`}
                    onClick={() => handleNavClick(item.id)}
                    title={item.label}
                    aria-current={isActive ? 'page' : undefined}
                    className={`relative w-full flex items-center ${
                      isCompact ? 'justify-center px-2' : 'justify-between px-3'
                    } py-2 rounded-lg text-[13px] transition cursor-pointer ${
                      isActive
                        ? 'bg-[#FDF0EA] text-[#C64B16] font-semibold'
                        : 'text-[#354139] hover:bg-[#F5F7F5] font-medium'
                    }`}
                  >
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-[#C64B16]"
                      />
                    )}
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          isActive ? 'text-[#C64B16]' : 'text-[#68736C]'
                        }`}
                      />
                      {!isCompact && <span className="truncate">{item.label}</span>}
                    </span>
                    {!isCompact && typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                      <span
                        data-testid="sidebar-deliveries-badge"
                        className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#FDF0EA] text-[#C64B16] tabular-nums"
                      >
                        {item.badgeCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Sticky Admin Profile Footer */}
      <div className="p-2.5 border-t border-[#E8ECE9] bg-white shrink-0 relative z-10">
        <div
          className={`flex items-center ${isCompact ? 'justify-center' : 'gap-2.5 px-2'} py-1.5`}
          title={`${adminName} — ${adminRoleLabel}`}
        >
          <div className="w-8 h-8 rounded-full bg-[#202822] text-white text-xs font-semibold flex items-center justify-center shrink-0">
            {initials}
          </div>
          {!isCompact && (
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#202822] truncate">{adminName}</p>
              <p className="text-[11px] text-[#69756D] truncate">{adminRoleLabel}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div
      className="min-h-screen w-full flex bg-[#F4F6F4] text-[#202822] overflow-x-hidden"
      style={{ fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif" }}
      data-testid="bayniks-admin-shell"
    >
      {/* Desktop Collapsible Sidebar (>= lg / 1024px) */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 min-h-0 overflow-hidden border-r border-[#E8ECE9] bg-white transition-all duration-200 sticky top-0 h-screen ${
          sidebarCollapsed ? 'w-[76px]' : 'w-[228px] xl:w-[248px]'
        }`}
      >
        {renderSidebarContent(sidebarCollapsed)}
      </aside>

      {/* Tablet/Mobile Slide-Over Sidebar Drawer (< 1024px) */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setMobileDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside
            ref={mobileDrawerRef}
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
            tabIndex={-1}
            className="relative w-[260px] max-w-[85vw] h-full flex flex-col overflow-hidden bg-white border-r border-[#E8ECE9] z-10 shadow-xl"
          >
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(false)}
              aria-label="Close navigation menu"
              className="absolute top-5 right-3 p-1.5 rounded-lg text-[#69756D] hover:bg-[#F5F7F5]"
            >
              <X className="w-4 h-4" />
            </button>
            {renderSidebarContent(false)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Header Bar (76px) */}
        <header className="h-[76px] bg-white border-b border-[#E5EAE6] px-4 lg:px-5 xl:px-8 flex items-center justify-between gap-2 xl:gap-3 sticky top-0 z-30 shrink-0">
          <div className="flex items-center gap-2 lg:gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Open navigation menu"
              data-testid="admin-mobile-menu-btn"
              className="lg:hidden p-2 rounded-lg border border-[#E5EAE6] text-[#202822] hover:bg-[#F5F7F5]"
            >
              <Menu className="w-4 h-4" />
            </button>

            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs min-w-0">
              <button
                type="button"
                onClick={() => onSelectSection('overview')}
                className="text-[#69756D] hover:text-[#202822] font-medium cursor-pointer shrink-0"
              >
                Home
              </button>
              <span className="text-[#89938C]">/</span>
              <span
                data-testid="admin-breadcrumb-current"
                className="font-semibold text-[#202822] truncate"
              >
                {ADMIN_SECTION_LABELS[activeSection]}
              </span>
              {subTabLabel && (
                <>
                  <span className="text-[#89938C]">/</span>
                  <span className="font-medium text-[#69756D] truncate">{subTabLabel}</span>
                </>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Global Cross-Module Search & Command Palette */}
            <div className="relative hidden md:flex items-center w-44 md:w-52 lg:w-52 xl:w-80" ref={searchBoxRef}>
              <Search className="w-3.5 h-3.5 text-[#69756D] absolute left-3 pointer-events-none" />
              <input
                ref={searchInputRef}
                id="admin-global-search"
                name="adminGlobalSearch"
                type="text"
                value={globalSearch}
                onFocus={() => {
                  setProfileMenuOpen(false);
                  setNotificationsOpen(false);
                  setSearchDropdownOpen(true);
                }}
                onClick={() => {
                  setProfileMenuOpen(false);
                  setNotificationsOpen(false);
                  setSearchDropdownOpen(true);
                }}
                onChange={(e) => {
                  onGlobalSearchChange(e.target.value);
                  setSearchDropdownOpen(true);
                }}
                placeholder="Search ID, rider, customer..."
                aria-label="Global admin search"
                data-testid="admin-global-search-input"
                className="w-full h-9 pl-8 pr-14 rounded-lg border border-[#E5EAE6] bg-[#F8FAF8] text-xs text-[#202822] placeholder:text-[#89938C] focus:outline-none focus:border-[#C64B16] focus:bg-white transition"
              />
              {globalSearch ? (
                <button
                  type="button"
                  onClick={() => {
                    onGlobalSearchChange('');
                    setSearchDropdownOpen(false);
                  }}
                  aria-label="Clear search"
                  data-testid="admin-global-search-clear"
                  className="absolute right-2 p-1 rounded text-[#69756D] hover:text-[#202822] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              ) : (
                <kbd className="absolute right-2.5 px-1.5 py-0.5 rounded bg-white border border-[#E5EAE6] text-[10px] font-medium text-[#69756D] pointer-events-none">
                  ⌘K
                </kbd>
              )}

              {searchDropdownOpen && globalSearch.trim().length > 0 && searchResults && (
                <div
                  data-testid="admin-global-search-results"
                  className="absolute top-11 left-0 right-0 max-h-96 overflow-y-auto rounded-xl bg-white border border-[#E5EAE6] shadow-xl p-2 z-50 space-y-2"
                >
                  {searchResults.deliveries.length === 0 &&
                  searchResults.riders.length === 0 &&
                  searchResults.customers.length === 0 ? (
                    <p className="text-xs text-[#69756D] py-4 text-center">
                      No matching deliveries, riders, or customers.
                    </p>
                  ) : (
                    <>
                      {searchResults.deliveries.length > 0 && (
                        <div>
                          <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#89938C]">
                            Deliveries ({searchResults.deliveries.length})
                          </p>
                          {searchResults.deliveries.slice(0, 4).map((d) => (
                            <button
                              key={d.id}
                              type="button"
                              onClick={() => {
                                setSearchDropdownOpen(false);
                                onSelectSearchDelivery?.(d);
                              }}
                              className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-[#F5F7F5] flex items-center justify-between gap-2 text-xs cursor-pointer"
                            >
                              <span className="font-mono font-semibold text-[#C64B16]">
                                {d.trackingCode}
                              </span>
                              <span className="truncate text-[#69756D] flex-1">
                                {d.customerName}
                              </span>
                              <span className="text-[10px] uppercase font-semibold text-[#202822]">
                                {d.status.replace(/_/g, ' ')}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}

                      {searchResults.riders.length > 0 && (
                        <div>
                          <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#89938C]">
                            Riders ({searchResults.riders.length})
                          </p>
                          {searchResults.riders.slice(0, 4).map((r) => (
                            <button
                              key={r.riderUserId}
                              type="button"
                              onClick={() => {
                                setSearchDropdownOpen(false);
                                onSelectSearchRider?.(r);
                              }}
                              className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-[#F5F7F5] flex items-center justify-between gap-2 text-xs cursor-pointer"
                            >
                              <span className="font-semibold text-[#202822] truncate">
                                {r.fullName}
                              </span>
                              <span className="font-mono text-[11px] text-[#69756D]">
                                {r.plateNumber}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}

                      {searchResults.customers.length > 0 && (
                        <div>
                          <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#89938C]">
                            Customers ({searchResults.customers.length})
                          </p>
                          {searchResults.customers.slice(0, 4).map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => {
                                setSearchDropdownOpen(false);
                                onSelectSearchCustomer?.(c);
                              }}
                              className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-[#F5F7F5] flex items-center justify-between gap-2 text-xs cursor-pointer"
                            >
                              <span className="font-semibold text-[#202822] truncate">
                                {c.fullName}
                              </span>
                              <span className="text-[11px] text-[#69756D] truncate">
                                {c.phone || c.email}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Live Systems Status Pill */}
            <div
              data-testid="admin-live-status-pill"
              className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border whitespace-nowrap ${
                hasApiError
                  ? 'bg-[#FBECEB] text-[#D45B50] border-[#D45B50]/30'
                  : isSocketLive
                    ? 'bg-[#EAF7F1] text-[#269B68] border-[#269B68]/20'
                    : 'bg-[#FDF6E9] text-[#B87A14] border-[#E3A33C]/30'
              }`}
              title={
                hasApiError
                  ? 'Backend API snapshot request failed'
                  : isSocketLive
                    ? 'Socket.io admin:fleet connected'
                    : 'REST snapshot sync active (Socket connecting)'
              }
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  hasApiError
                    ? 'bg-[#D45B50]'
                    : isSocketLive
                      ? 'bg-[#269B68] animate-pulse'
                      : 'bg-[#E3A33C]'
                }`}
              />
              <span className="xl:hidden">
                {hasApiError ? 'Degraded' : isSocketLive ? 'Live' : 'REST Sync'}
              </span>
              <span className="hidden xl:inline">
                {hasApiError
                  ? 'API Degraded'
                  : isSocketLive
                    ? 'Live Socket Connected'
                    : 'REST Sync Active'}
              </span>
            </div>

            {/* Notifications Bell + Popover */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => {
                  setNotificationsOpen((o) => !o);
                  setProfileMenuOpen(false);
                }}
                aria-label="Open notifications"
                aria-expanded={notificationsOpen}
                data-testid="admin-notifications-btn"
                className="relative w-9 h-9 rounded-lg border border-[#E5EAE6] bg-white hover:bg-[#F5F7F5] flex items-center justify-center text-[#354139] cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {notifications.length > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#C64B16] text-white text-[10px] font-bold flex items-center justify-center">
                    {notifications.length}
                  </span>
                )}
              </button>

              {notificationsOpen && (
                <div
                  data-testid="admin-notifications-popover"
                  className="absolute right-0 mt-2 w-80 max-w-[90vw] rounded-xl bg-white border border-[#E5EAE6] shadow-lg p-3 z-50 space-y-2"
                >
                  <div className="flex items-center justify-between pb-2 border-b border-[#E5EAE6]">
                    <span className="text-xs font-semibold text-[#202822]">
                      Operational Alerts ({notifications.length})
                    </span>
                    <Activity className="w-3.5 h-3.5 text-[#C64B16]" />
                  </div>
                  {notifications.length === 0 ? (
                    <p className="text-xs text-[#69756D] py-3 text-center">
                      All systems clear. No pending alerts.
                    </p>
                  ) : (
                    <div className="max-h-64 overflow-y-auto space-y-1.5">
                      {notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            onSelectSection(n.targetSection);
                            setNotificationsOpen(false);
                          }}
                          className="w-full text-left p-2 rounded-lg hover:bg-[#F5F7F5] transition cursor-pointer"
                        >
                          <p className="text-xs font-semibold text-[#202822]">{n.title}</p>
                          <p className="text-[11px] text-[#69756D] mt-0.5">{n.subtitle}</p>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Admin Profile Dropdown */}
            <div className="relative" ref={profileRef}>
              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen((o) => !o);
                  setNotificationsOpen(false);
                }}
                aria-label="Admin profile menu"
                aria-expanded={profileMenuOpen}
                data-testid="admin-profile-menu-btn"
                className="h-9 px-2.5 rounded-lg border border-[#E5EAE6] bg-white hover:bg-[#F5F7F5] flex items-center gap-2 text-xs font-medium text-[#202822] cursor-pointer"
              >
                <span className="w-6 h-6 rounded-full bg-[#202822] text-white text-[10px] font-bold flex items-center justify-center">
                  {initials}
                </span>
                <span className="hidden sm:inline">Admin</span>
                <ChevronDown className="w-3.5 h-3.5 text-[#69756D]" />
              </button>

              {profileMenuOpen && (
                <div
                  data-testid="admin-profile-dropdown"
                  className="absolute right-0 mt-2 w-56 rounded-xl bg-white border border-[#E5EAE6] shadow-lg p-2 z-50 space-y-1"
                >
                  <div className="px-2.5 py-2 border-b border-[#E5EAE6]">
                    <p className="text-xs font-semibold text-[#202822] truncate">{adminName}</p>
                    <p className="text-[11px] text-[#69756D]">{adminRoleLabel}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectSection('riders');
                      setProfileMenuOpen(false);
                    }}
                    className="w-full px-2.5 py-2 rounded-lg text-left text-xs font-medium text-[#354139] hover:bg-[#F5F7F5] flex items-center gap-2 cursor-pointer"
                  >
                    <UserCheck className="w-3.5 h-3.5 text-[#68736C]" />
                    <span>Rider Verification Queue</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectSection('settings');
                      setProfileMenuOpen(false);
                    }}
                    className="w-full px-2.5 py-2 rounded-lg text-left text-xs font-medium text-[#354139] hover:bg-[#F5F7F5] flex items-center gap-2 cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5 text-[#68736C]" />
                    <span>Platform Settings</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      onSignOut();
                    }}
                    className="w-full px-2.5 py-2 rounded-lg text-left text-xs font-semibold text-[#D45B50] hover:bg-[#FBECEB] flex items-center gap-2 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Workspace Canvas */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 space-y-6 max-w-[1600px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}

