'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  ArrowUpRight,
  Download,
  MapPin,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Truck,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { GodsEyeFleetMap } from './GodsEyeFleetMap';
import { KycApprovalQueue, PendingKycApplicant } from './KycApprovalQueue';
import { RevenueTrendChart } from './AdminCharts';
import { ServiceZoneEditorModal } from './AdminActionModals';
import {
  AdminCustomerItem,
  AdminDashboardSnapshot,
  AdminDeliveryItem,
  AdminRiderItem,
  AdminSectionId,
  AdminServiceAreaItem,
  DateRangePreset,
  exportRowsToCsv,
  formatNairaFromKobo,
  formatWatDateTime,
  statusBadgeStyle,
} from './adminTypes';

function KpiCard({
  label,
  value,
  subtext,
  icon: Icon,
  badge,
  badgeTone = 'neutral',
  onClick,
}: {
  label: string;
  value: string | number;
  subtext: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
  badgeTone?: 'success' | 'warning' | 'danger' | 'neutral';
  onClick?: () => void;
}) {
  const toneClass =
    badgeTone === 'success'
      ? 'bg-[#EAF7F1] text-[#269B68]'
      : badgeTone === 'warning'
      ? 'bg-[#FDF6E9] text-[#B87A14]'
      : badgeTone === 'danger'
      ? 'bg-[#FBECEB] text-[#D45B50]'
      : 'bg-[#F1F4F2] text-[#69756D]';

  const content = (
    <>
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-medium text-[#69756D]">{label}</span>
        <span className="w-9 h-9 rounded-lg bg-[#FDF0EA] text-[#C64B16] flex items-center justify-center shrink-0">
          <Icon className="w-4 h-4" />
        </span>
      </div>
      <div className="mt-3 flex items-baseline gap-2 flex-wrap">
        <span className="text-2xl sm:text-[28px] font-bold text-[#202822] tracking-tight tabular-nums">
          {value}
        </span>
        {badge && (
          <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${toneClass}`}>
            {badge}
          </span>
        )}
      </div>
      <p className="text-[11px] text-[#69756D] mt-2">{subtext}</p>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="w-full text-left bg-white border border-[#E5EAE6] rounded-xl p-5 flex flex-col justify-between transition cursor-pointer hover:border-[#C64B16]/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C64B16]"
      >
        {content}
      </button>
    );
  }

  return (
    <div className="bg-white border border-[#E5EAE6] rounded-xl p-5 flex flex-col justify-between transition">
      {content}
    </div>
  );
}

/* =========================================================================
 * 1. OVERVIEW MODULE (Default Route)
 * ========================================================================= */
export function AdminOverviewSection({
  snapshot,
  dateRange,
  customFrom,
  customTo,
  onChangeDateRange,
  onChangeCustomRange,
  onRefresh,
  isRefreshing,
  onNavigate,
  onInspectDelivery,
  onInspectRider,
  onOpenReassign,
  onOpenReassignDirect,
  globalSearch,
}: {
  snapshot: AdminDashboardSnapshot;
  dateRange: DateRangePreset;
  customFrom: string;
  customTo: string;
  onChangeDateRange: (r: DateRangePreset) => void;
  onChangeCustomRange: (from: string, to: string) => void;
  onRefresh: () => void;
  isRefreshing: boolean;
  onNavigate: (sec: AdminSectionId) => void;
  onInspectDelivery: (d: AdminDeliveryItem) => void;
  onInspectRider?: (r: AdminRiderItem) => void;
  onOpenReassign: (d: AdminDeliveryItem) => void;
  onOpenReassignDirect?: (orderId: string, trackingCode: string, currentRiderId: string) => void;
  globalSearch: string;
}) {
  const [stageFilter, setStageFilter] = useState<string>('all');
  const [revMetric, setRevMetric] = useState<'grossKobo' | 'netKobo' | 'payoutKobo'>('grossKobo');

  const activeDeliveries = useMemo(() => {
    const activeSet = new Set([
      'searching_rider',
      'rider_assigned',
      'arrived_pickup',
      'in_transit',
      'arrived_dropoff',
    ]);
    return snapshot.deliveries.filter((d) => {
      if (!activeSet.has(d.status)) return false;
      if (stageFilter !== 'all' && d.status !== stageFilter) return false;
      if (globalSearch.trim()) {
        const q = globalSearch.toLowerCase();
        return (
          d.trackingCode.toLowerCase().includes(q) ||
          d.customerName.toLowerCase().includes(q) ||
          (d.riderName || '').toLowerCase().includes(q) ||
          d.pickupAddress.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [snapshot.deliveries, stageFilter, globalSearch]);

  const { summary } = snapshot;
  const totalFleet = Math.max(1, summary.totalRiders);
  const availPct = Math.round((summary.availableRiders / totalFleet) * 100);
  const busyPct = Math.round((summary.busyRiders / totalFleet) * 100);
  const offPct = Math.max(0, 100 - availPct - busyPct);

  return (
    <div className="space-y-6" data-testid="admin-overview-section">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-[26px] sm:text-[28px] font-semibold tracking-tight text-[#202822]">
            Operations Overview
          </h1>
          <p className="text-xs text-[#69756D] mt-0.5">
            Live Lagos dispatch telemetry, fleet availability, and reconciled platform revenue • Updated{' '}
            {formatWatDateTime(snapshot.generatedAt)}
          </p>
        </div>

        <div
          data-testid="overview-header-controls"
          className={`flex items-center gap-2 shrink-0 ${
            dateRange === 'custom' ? 'flex-wrap' : 'flex-nowrap'
          }`}
        >
          <select
            id="overview-date-range"
            name="overviewDateRange"
            aria-label="Filter overview by date range"
            value={dateRange}
            onChange={(e) => onChangeDateRange(e.target.value as DateRangePreset)}
            className="h-9 px-3 shrink-0 whitespace-nowrap rounded-lg border border-[#E5EAE6] bg-white text-xs font-medium text-[#202822]"
          >
            <option value="all">All Time</option>
            <option value="today">Today</option>
            <option value="yesterday">Yesterday</option>
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
            <option value="custom">Custom Range</option>
          </select>

          {dateRange === 'custom' && (
            <div className="flex items-center gap-1.5" data-testid="overview-custom-date-inputs">
              <input
                id="overview-custom-from"
                name="overviewCustomFrom"
                type="date"
                aria-label="Custom start date"
                value={customFrom}
                onChange={(e) => onChangeCustomRange(e.target.value, customTo)}
                className="h-9 px-2.5 rounded-lg border border-[#E5EAE6] bg-white text-xs text-[#202822]"
              />
              <span className="text-xs text-[#69756D]">to</span>
              <input
                id="overview-custom-to"
                name="overviewCustomTo"
                type="date"
                aria-label="Custom end date"
                value={customTo}
                onChange={(e) => onChangeCustomRange(customFrom, e.target.value)}
                className="h-9 px-2.5 rounded-lg border border-[#E5EAE6] bg-white text-xs text-[#202822]"
              />
              {(!customFrom || !customTo) && (
                <span className="text-[11px] font-medium text-[#B87A14] whitespace-nowrap">
                  Select both dates
                </span>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            className="h-9 px-3.5 shrink-0 whitespace-nowrap rounded-lg border border-[#E5EAE6] bg-white hover:bg-[#F5F7F5] text-xs font-medium text-[#202822] flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          label="Total Deliveries"
          value={summary.totalDeliveries}
          badge={`${summary.completedDeliveries} delivered`}
          badgeTone="success"
          subtext="All platform orders in selected period"
          icon={Package}
          onClick={() => onNavigate('deliveries')}
        />
        <KpiCard
          label="Active Deliveries"
          value={summary.activeDeliveries}
          badge={summary.unassignedDeliveries > 0 ? `${summary.unassignedDeliveries} unassigned` : 'Matched'}
          badgeTone={summary.unassignedDeliveries > 0 ? 'warning' : 'success'}
          subtext="Searching, picking up & in-transit"
          icon={Truck}
          onClick={() => onNavigate('deliveries')}
        />
        <KpiCard
          label="Available Riders"
          value={summary.availableRiders}
          badge={`${summary.busyRiders} on trip`}
          badgeTone="neutral"
          subtext={`${summary.totalRiders} registered fleet bikes`}
          icon={Users}
          onClick={() => onNavigate('riders')}
        />
        <KpiCard
          label="Gross Delivery Revenue"
          value={formatNairaFromKobo(summary.grossCollectionsKobo)}
          badge={`Net ${formatNairaFromKobo(summary.netPlatformRevenueKobo)}`}
          badgeTone="success"
          subtext="Paid & completed customer collections"
          icon={Wallet}
          onClick={() => onNavigate('finance')}
        />
      </div>

      {/* Live Radar + Needs Attention */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 bg-white border border-[#E5EAE6] rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#202822]">Live Fleet Radar (Redis 5s Stream)</h2>
              <p className="text-xs text-[#69756D]">
                Click any bike marker to inspect telemetry or trigger emergency reassignment
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('deliveries')}
              className="px-3 py-1.5 rounded-lg bg-[#C64B16] hover:bg-[#A83E12] text-white text-xs font-medium flex items-center gap-1 cursor-pointer"
            >
              <span>View All Deliveries</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <GodsEyeFleetMap
            bikes={snapshot.fleet.bikes}
            onInspectRider={
              onInspectRider
                ? (bike) => {
                    const matchedRider = snapshot.riders.find(
                      (r) => r.riderUserId === bike.riderUserId
                    );
                    if (matchedRider) onInspectRider(matchedRider);
                  }
                : undefined
            }
            onInspectOrder={(orderId) => {
              const matched = snapshot.deliveries.find((d) => d.id === orderId);
              if (matched) onInspectDelivery(matched);
            }}
            onReassignOrder={(orderId, trackingCode, currentRiderId) => {
              if (onOpenReassignDirect) {
                onOpenReassignDirect(orderId, trackingCode, currentRiderId);
                return;
              }
              const matched = snapshot.deliveries.find((d) => d.id === orderId);
              if (matched) onOpenReassign(matched);
            }}
          />
        </div>

        {/* Needs Attention + Rider Availability */}
        <div className="space-y-6">
          <div className="bg-white border border-[#E5EAE6] rounded-xl p-5 space-y-3">
            <h2 className="text-base font-semibold text-[#202822]">Needs Attention</h2>
            <div className="space-y-2.5 text-xs">
              <div className="p-3 rounded-lg border border-[#E5EAE6] bg-[#F8FAF8] flex items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-[#202822]">Pending Rider Verifications</p>
                  <p className="text-[#69756D]">{summary.pendingKycCount} awaiting KYC review</p>
                </div>
                {summary.pendingKycCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => onNavigate('riders')}
                    className="px-2.5 py-1.5 rounded-md bg-white border border-[#E5EAE6] hover:border-[#C64B16] font-semibold text-[#C64B16] cursor-pointer shrink-0"
                  >
                    Review Rider
                  </button>
                ) : (
                  <span className="px-2.5 py-1 rounded-md bg-[#EAF7F1] text-[#269B68] font-semibold shrink-0">
                    All Clear
                  </span>
                )}
              </div>

              <div className="p-3 rounded-lg border border-[#E5EAE6] bg-[#F8FAF8] flex items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-[#202822]">Unassigned Deliveries</p>
                  <p className="text-[#69756D]">{summary.unassignedDeliveries} searching for rider</p>
                </div>
                {summary.unassignedDeliveries > 0 ? (
                  <button
                    type="button"
                    onClick={() => onNavigate('deliveries')}
                    className="px-2.5 py-1.5 rounded-md bg-white border border-[#E5EAE6] hover:border-[#C64B16] font-semibold text-[#202822] cursor-pointer shrink-0"
                  >
                    View Queue
                  </button>
                ) : (
                  <span className="px-2.5 py-1 rounded-md bg-[#EAF7F1] text-[#269B68] font-semibold shrink-0">
                    All Clear
                  </span>
                )}
              </div>

              <div className="p-3 rounded-lg border border-[#E5EAE6] bg-[#F8FAF8] flex items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-[#202822]">Open Support &amp; Disputes</p>
                  <p className="text-[#69756D]">{summary.openDisputesCount} active cases</p>
                </div>
                {summary.openDisputesCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => onNavigate('support')}
                    className="px-2.5 py-1.5 rounded-md bg-white border border-[#E5EAE6] hover:border-[#C64B16] font-semibold text-[#202822] cursor-pointer shrink-0"
                  >
                    Resolve Issue
                  </button>
                ) : (
                  <span className="px-2.5 py-1 rounded-md bg-[#EAF7F1] text-[#269B68] font-semibold shrink-0">
                    All Clear
                  </span>
                )}
              </div>

              {summary.mockLocationFlaggedCount > 0 && (
                <div className="p-3 rounded-lg border border-[#D45B50]/30 bg-[#FBECEB] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[#D45B50]">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <div>
                      <p className="font-semibold">Mock GPS Spoof Detected</p>
                      <p>{summary.mockLocationFlaggedCount} flagged riders</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('riders')}
                    className="px-2.5 py-1.5 rounded-md bg-white text-[#D45B50] font-semibold cursor-pointer shrink-0"
                  >
                    Inspect
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="bg-white border border-[#E5EAE6] rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[#202822]">Rider Availability</h2>
              <button
                type="button"
                onClick={() => onNavigate('riders')}
                className="text-xs font-semibold text-[#C64B16] hover:underline cursor-pointer shrink-0"
              >
                Manage Riders →
              </button>
            </div>
            <div className="h-2.5 w-full rounded-full bg-[#F1F4F2] overflow-hidden flex">
              <div style={{ width: `${availPct}%` }} className="bg-[#269B68]" />
              <div style={{ width: `${busyPct}%` }} className="bg-[#C64B16]" />
              <div style={{ width: `${offPct}%` }} className="bg-[#89938C]" />
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs pt-1">
              <div>
                <p className="text-[#69756D]">Available</p>
                <p className="font-bold text-[#269B68]">{summary.availableRiders}</p>
              </div>
              <div>
                <p className="text-[#69756D]">On Delivery</p>
                <p className="font-bold text-[#C64B16]">{summary.busyRiders}</p>
              </div>
              <div>
                <p className="text-[#69756D]">Offline / KYC</p>
                <p className="font-bold text-[#202822]">{summary.offlineRiders}</p>
              </div>
            </div>
            <p className="text-[11px] text-[#69756D] pt-1 border-t border-[#E5EAE6]">
              Dispatch Policy: Max {snapshot.pricing.maxActiveOrdersPerRider} active{' '}
              {snapshot.pricing.maxActiveOrdersPerRider === 1 ? 'delivery' : 'deliveries'} per rider.
            </p>
          </div>
        </div>
      </div>

      {/* Live Operations Table + Revenue Overview */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 bg-white border border-[#E5EAE6] rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#202822]">Live Operations Queue</h2>
              <p className="text-xs text-[#69756D]">Real-time active dispatches across Lagos</p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'all', label: 'All Active' },
                { id: 'searching_rider', label: 'Matching' },
                { id: 'rider_assigned', label: 'Assigned' },
                { id: 'arrived_pickup', label: 'At Pickup' },
                { id: 'in_transit', label: 'In Transit' },
              ].map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setStageFilter(st.id)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                    stageFilter === st.id
                      ? 'bg-[#FDF0EA] text-[#C64B16]'
                      : 'bg-[#F1F4F2] text-[#69756D] hover:text-[#202822]'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAF8] text-[11px] uppercase tracking-wider text-[#556159]">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Tracking ID</th>
                  <th className="py-2.5 px-3 font-semibold">Customer</th>
                  <th className="py-2.5 px-3 font-semibold">Rider</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold">Fare</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5EAE6]">
                {activeDeliveries.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-[#69756D]">
                      No active deliveries matching your filter right now.
                    </td>
                  </tr>
                ) : (
                  activeDeliveries.slice(0, 8).map((d) => (
                    <tr key={d.id} className="hover:bg-[#F8FAF8]">
                      <td className="py-3 px-3 font-semibold text-[#202822] whitespace-nowrap">
                        {d.trackingCode}
                      </td>
                      <td className="py-3 px-3 text-[#354139]">{d.customerName}</td>
                      <td className="py-3 px-3 text-[#354139]">{d.riderName || 'Searching...'}</td>
                      <td className="py-3 px-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border uppercase whitespace-nowrap ${statusBadgeStyle(
                            d.status
                          )}`}
                        >
                          {d.status.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-semibold text-[#202822] tabular-nums">
                        {formatNairaFromKobo(d.totalFareKobo)}
                      </td>
                      <td className="py-3 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => onInspectDelivery(d)}
                          className="px-2.5 py-1 rounded-md border border-[#E5EAE6] hover:border-[#C64B16] text-[#202822] font-medium cursor-pointer"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Revenue Overview Card */}
        <div className="bg-white border border-[#E5EAE6] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[#202822]">Revenue Overview</h2>
            <div className="flex gap-1">
              {(
                [
                  { id: 'grossKobo', label: 'Gross' },
                  { id: 'netKobo', label: 'Net' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setRevMetric(m.id)}
                  className={`px-2 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                    revMetric === m.id ? 'bg-[#FDF0EA] text-[#C64B16]' : 'text-[#69756D]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 text-xs">
            <div className="p-2.5 rounded-lg bg-[#EAF7F1]">
              <p className="text-[10px] text-[#269B68] font-medium">Paid</p>
              <p className="font-bold text-[#202822] tabular-nums mt-0.5">
                {formatNairaFromKobo(summary.grossCollectionsKobo)}
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-[#FDF6E9]">
              <p className="text-[10px] text-[#B87A14] font-medium">Pending</p>
              <p className="font-bold text-[#202822] tabular-nums mt-0.5">
                {formatNairaFromKobo(summary.pendingPaymentsKobo)}
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-[#FBECEB]">
              <p className="text-[10px] text-[#D45B50] font-medium">Refunds</p>
              <p className="font-bold text-[#202822] tabular-nums mt-0.5">
                {formatNairaFromKobo(summary.totalRefundsKobo)}
              </p>
            </div>
          </div>

          <RevenueTrendChart data={snapshot.revenueTrend} metric={revMetric} />
        </div>
      </div>
    </div>
  );
}

/* =========================================================================
 * 2. DELIVERIES MODULE
 * ========================================================================= */
export function AdminDeliveriesSection({
  snapshot,
  globalSearch,
  onInspectDelivery,
  onOpenManualOrder,
}: {
  snapshot: AdminDashboardSnapshot;
  globalSearch: string;
  onInspectDelivery: (d: AdminDeliveryItem) => void;
  onOpenManualOrder?: () => void;
}) {
  const [statusTab, setStatusTab] = useState<string>('all');
  const [paymentFilter, setPaymentFilter] = useState<string>('all');
  const [localSearch, setLocalSearch] = useState<string>('');
  const [sortBy, setSortBy] = useState<'createdAt' | 'totalFareKobo' | 'trackingCode' | 'status'>('createdAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(10);

  const effectiveQuery = (localSearch || globalSearch).trim().toLowerCase();

  const filtered = useMemo(() => {
    const list = snapshot.deliveries.filter((d) => {
      if (statusTab !== 'all' && d.status !== statusTab) return false;
      if (paymentFilter !== 'all' && d.paymentStatus !== paymentFilter) return false;
      if (effectiveQuery) {
        return (
          d.trackingCode.toLowerCase().includes(effectiveQuery) ||
          d.customerName.toLowerCase().includes(effectiveQuery) ||
          (d.riderName || '').toLowerCase().includes(effectiveQuery) ||
          d.pickupAddress.toLowerCase().includes(effectiveQuery) ||
          d.dropoffAddress.toLowerCase().includes(effectiveQuery)
        );
      }
      return true;
    });
    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'totalFareKobo') {
        cmp = a.totalFareKobo - b.totalFareKobo;
      } else if (sortBy === 'trackingCode') {
        cmp = a.trackingCode.localeCompare(b.trackingCode);
      } else if (sortBy === 'status') {
        cmp = a.status.localeCompare(b.status);
      } else {
        cmp = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [snapshot.deliveries, statusTab, paymentFilter, effectiveQuery, sortBy, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedDeliveries = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const toggleSort = (col: typeof sortBy) => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir('asc');
    }
    setPage(1);
  };

  return (
    <div className="space-y-6" data-testid="admin-deliveries-section">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight text-[#202822]">Deliveries</h1>
          <p className="text-xs text-[#69756D]">
            Complete order ledger with live status, escrow payment state, and intervention tools
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onOpenManualOrder && (
            <button
              type="button"
              data-testid="create-manual-order-btn"
              onClick={onOpenManualOrder}
              className="h-9 px-3.5 rounded-lg bg-[#C64B16] hover:bg-[#A83E12] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Manual Order</span>
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              exportRowsToCsv(
                'bayniks-deliveries.csv',
                ['Tracking ID', 'Status', 'Customer', 'Rider', 'Fare (NGN)', 'Payment', 'Created'],
                filtered.map((d) => [
                  d.trackingCode,
                  d.status,
                  d.customerName,
                  d.riderName || 'Unassigned',
                  (d.totalFareKobo / 100).toFixed(2),
                  d.paymentStatus,
                  formatWatDateTime(d.createdAt),
                ])
              )
            }
            className="h-9 px-3.5 rounded-lg border border-[#E5EAE6] bg-white hover:bg-[#F5F7F5] text-xs font-medium text-[#202822] flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard label="Total Deliveries" value={snapshot.summary.totalDeliveries} subtext="Matching active period" icon={Package} />
        <KpiCard label="Active Deliveries" value={snapshot.summary.activeDeliveries} subtext="In dispatch or transit" icon={Truck} />
        <KpiCard label="Completed Deliveries" value={snapshot.summary.completedDeliveries} subtext="Verified with PIN/POD" icon={UserCheck} badgeTone="success" />
        <KpiCard label="Cancelled / Failed" value={snapshot.summary.cancelledDeliveries} subtext="Includes admin & user cancels" icon={AlertTriangle} badgeTone="danger" />
      </div>

      <div className="bg-white border border-[#E5EAE6] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'all', label: `All (${snapshot.deliveries.length})` },
              { id: 'searching_rider', label: 'Searching' },
              { id: 'rider_assigned', label: 'Assigned' },
              { id: 'in_transit', label: 'In Transit' },
              { id: 'delivered', label: 'Delivered' },
              { id: 'cancelled', label: 'Cancelled' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setStatusTab(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                  statusTab === t.id
                    ? 'bg-[#FDF0EA] text-[#C64B16] font-semibold'
                    : 'bg-[#F8FAF8] text-[#69756D] hover:text-[#202822]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              id="deliveries-search-input"
              name="deliveriesSearch"
              type="text"
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              placeholder="Search tracking ID or address..."
              aria-label="Search deliveries"
              className="h-9 px-3 rounded-lg border border-[#E5EAE6] text-xs w-56"
            />
            <select
              id="deliveries-payment-filter"
              name="deliveriesPaymentFilter"
              aria-label="Filter by payment status"
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value)}
              className="h-9 px-3 rounded-lg border border-[#E5EAE6] bg-white text-xs"
            >
              <option value="all">Payment: All</option>
              <option value="paid">Paid</option>
              <option value="pending">Pending</option>
              <option value="refunded">Refunded</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table data-testid="deliveries-ledger-table" className="w-full text-left text-xs">
            <thead className="bg-[#F8FAF8] text-[11px] uppercase tracking-wider text-[#556159]">
              <tr>
                <th
                  className="py-2.5 px-2.5 font-semibold"
                  aria-sort={sortBy === 'trackingCode' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
                >
                  <button
                    type="button"
                    onClick={() => toggleSort('trackingCode')}
                    className="inline-flex items-center gap-1 hover:text-[#202822] cursor-pointer"
                  >
                    <span>Order ID</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-2.5 font-semibold">Route</th>
                <th className="py-2.5 px-2.5 font-semibold">Customer</th>
                <th className="py-2.5 px-2.5 font-semibold">Rider</th>
                <th
                  className="py-2.5 px-2 font-semibold"
                  aria-sort={sortBy === 'status' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
                >
                  <button
                    type="button"
                    onClick={() => toggleSort('status')}
                    className="inline-flex items-center gap-1 hover:text-[#202822] cursor-pointer"
                  >
                    <span>Status</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-2 font-semibold">Payment</th>
                <th
                  className="py-2.5 px-2.5 font-semibold"
                  aria-sort={sortBy === 'totalFareKobo' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
                >
                  <button
                    type="button"
                    onClick={() => toggleSort('totalFareKobo')}
                    className="inline-flex items-center gap-1 hover:text-[#202822] cursor-pointer"
                  >
                    <span>Fare</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th
                  className="py-2.5 px-2.5 font-semibold"
                  aria-sort={sortBy === 'createdAt' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
                >
                  <button
                    type="button"
                    onClick={() => toggleSort('createdAt')}
                    className="inline-flex items-center gap-1 hover:text-[#202822] cursor-pointer"
                  >
                    <span>Created</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-2.5 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5EAE6]">
              {paginatedDeliveries.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-[#69756D]">
                    No deliveries found.
                  </td>
                </tr>
              ) : (
                paginatedDeliveries.map((d) => (
                  <tr key={d.id} className="hover:bg-[#F8FAF8]">
                    <td className="py-2.5 px-2.5 font-semibold text-[#202822] whitespace-nowrap">{d.trackingCode}</td>
                    <td
                      className="py-2.5 px-2.5 max-w-[165px] truncate text-[#354139]"
                      title={`${d.pickupAddress} → ${d.dropoffAddress}`}
                    >
                      {d.pickupAddress} → {d.dropoffAddress}
                    </td>
                    <td className="py-2.5 px-2.5 max-w-[130px] truncate" title={d.customerName}>
                      {d.customerName}
                    </td>
                    <td className="py-2.5 px-2.5 max-w-[130px] truncate" title={d.riderName || 'Unassigned'}>
                      {d.riderName || 'Unassigned'}
                    </td>
                    <td className="py-2.5 px-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border uppercase whitespace-nowrap ${statusBadgeStyle(
                          d.status
                        )}`}
                      >
                        {d.status.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="py-2.5 px-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border uppercase whitespace-nowrap ${statusBadgeStyle(
                          d.paymentStatus
                        )}`}
                      >
                        {d.paymentStatus}
                      </span>
                    </td>
                    <td className="py-2.5 px-2.5 font-semibold tabular-nums whitespace-nowrap">
                      {formatNairaFromKobo(d.totalFareKobo)}
                    </td>
                    <td
                      className="py-2.5 px-2.5 text-[11px] text-[#69756D] max-w-[115px] truncate"
                      title={formatWatDateTime(d.createdAt)}
                    >
                      {formatWatDateTime(d.createdAt)}
                    </td>
                    <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onInspectDelivery(d)}
                        className="px-2.5 py-1 rounded-md border border-[#E5EAE6] hover:border-[#C64B16] font-medium cursor-pointer"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Controls */}
        <div
          data-testid="deliveries-pagination"
          className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E5EAE6] text-xs text-[#69756D]"
        >
          <div className="flex items-center gap-2">
            <span>
              Showing {filtered.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–
              {Math.min(safePage * pageSize, filtered.length)} of {filtered.length}
            </span>
            <select
              aria-label="Deliveries rows per page"
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="h-8 px-2 rounded border border-[#E5EAE6] bg-white text-[#202822]"
            >
              <option value={10}>10 / page</option>
              <option value={25}>25 / page</option>
              <option value={50}>50 / page</option>
            </select>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="h-8 px-3 rounded border border-[#E5EAE6] bg-white text-[#202822] font-medium cursor-pointer disabled:opacity-40"
            >
              Previous
            </button>
            <span className="font-semibold text-[#202822] tabular-nums">
              Page {safePage} of {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="h-8 px-3 rounded border border-[#E5EAE6] bg-white text-[#202822] font-medium cursor-pointer disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* =========================================================================
 * 3. RIDERS MANAGEMENT MODULE (Includes Live KYC Approval Queue)
 * ========================================================================= */
export function AdminRidersSection({
  snapshot,
  pendingKyc,
  isLoadingKyc,
  onRefreshKyc,
  onInspectRider,
  onOpenAddRider,
  globalSearch,
}: {
  snapshot: AdminDashboardSnapshot;
  pendingKyc: PendingKycApplicant[];
  isLoadingKyc: boolean;
  onRefreshKyc: () => void;
  onInspectRider: (r: AdminRiderItem) => void;
  onOpenAddRider?: () => void;
  globalSearch: string;
}) {
  const [tab, setTab] = useState<'all' | 'available' | 'busy' | 'pending_kyc' | 'offline'>('all');
  const [localSearch, setLocalSearch] = useState('');
  const query = (localSearch || globalSearch).trim().toLowerCase();

  const filteredRiders = useMemo(() => {
    return snapshot.riders.filter((r) => {
      if (tab === 'available' && r.status !== 'available') return false;
      if (tab === 'busy' && r.status !== 'busy') return false;
      if (tab === 'offline' && r.status !== 'offline') return false;
      if (query) {
        return (
          r.fullName.toLowerCase().includes(query) ||
          r.plateNumber.toLowerCase().includes(query) ||
          r.phone.toLowerCase().includes(query)
        );
      }
      return true;
    });
  }, [snapshot.riders, tab, query]);

  return (
    <div className="space-y-6" data-testid="admin-riders-section">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight text-[#202822]">
            Riders Management
          </h1>
          <p className="text-xs text-[#69756D]">
            Live fleet directory, availability, wallet balances, and KYC verification queue
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onOpenAddRider && (
            <button
              type="button"
              data-testid="open-add-rider-btn"
              onClick={onOpenAddRider}
              className="h-9 px-3.5 rounded-lg bg-[#C64B16] hover:bg-[#A83E12] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Rider</span>
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              exportRowsToCsv(
                'bayniks-riders.csv',
                ['Name', 'Phone', 'Plate', 'Status', 'KYC', 'Completed Trips', 'Rating'],
                snapshot.riders.map((r) => [
                  r.fullName,
                  r.phone,
                  r.plateNumber,
                  r.status,
                  r.kycStatus,
                  r.completedDeliveries,
                  r.rating.toFixed(2),
                ])
              )
            }
            className="h-9 px-3.5 rounded-lg border border-[#E5EAE6] bg-white hover:bg-[#F5F7F5] text-xs font-medium text-[#202822] flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Fleet</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard label="Total Riders" value={snapshot.summary.totalRiders} subtext="Registered motorcycle couriers" icon={Users} />
        <KpiCard label="Available Riders" value={snapshot.summary.availableRiders} subtext="Ready for auto-dispatch" icon={Truck} badgeTone="success" />
        <KpiCard label="On Delivery" value={snapshot.summary.busyRiders} subtext="Active on assigned order" icon={Package} />
        <KpiCard
          label="Pending Verification"
          value={pendingKyc.length}
          subtext="Awaiting document approval"
          icon={UserCheck}
          badge={pendingKyc.length > 0 ? 'Action needed' : 'Clear'}
          badgeTone={pendingKyc.length > 0 ? 'warning' : 'success'}
          onClick={() => setTab('pending_kyc')}
        />
      </div>

      <div className="bg-white border border-[#E5EAE6] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'all', label: `All Riders (${snapshot.riders.length})` },
              { id: 'available', label: `Available (${snapshot.summary.availableRiders})` },
              { id: 'busy', label: `On Delivery (${snapshot.summary.busyRiders})` },
              { id: 'offline', label: `Offline (${snapshot.summary.offlineRiders})` },
              { id: 'pending_kyc', label: `Pending Verification (${pendingKyc.length})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                data-testid={`riders-tab-${t.id}`}
                onClick={() => setTab(t.id as any)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                  tab === t.id
                    ? 'bg-[#FDF0EA] text-[#C64B16] font-semibold'
                    : 'bg-[#F8FAF8] text-[#69756D] hover:text-[#202822]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab !== 'pending_kyc' && (
            <input
              id="riders-search-input"
              name="ridersSearch"
              type="text"
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              placeholder="Search rider name, phone or plate..."
              aria-label="Search riders"
              className="h-9 px-3 rounded-lg border border-[#E5EAE6] text-xs w-64"
            />
          )}
        </div>

        {tab === 'pending_kyc' ? (
          <KycApprovalQueue
            applicants={pendingKyc}
            isLoading={isLoadingKyc}
            onReviewSuccess={onRefreshKyc}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAF8] text-[11px] uppercase tracking-wider text-[#556159]">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Rider</th>
                  <th className="py-2.5 px-3 font-semibold">Plate</th>
                  <th className="py-2.5 px-3 font-semibold">Availability</th>
                  <th className="py-2.5 px-3 font-semibold">KYC Status</th>
                  <th className="py-2.5 px-3 font-semibold">Trips</th>
                  <th className="py-2.5 px-3 font-semibold">Wallet</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5EAE6]">
                {filteredRiders.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-[#69756D]">
                      No riders match your filter.
                    </td>
                  </tr>
                ) : (
                  filteredRiders.map((r) => (
                    <tr key={r.riderUserId} className="hover:bg-[#F8FAF8]">
                      <td className="py-3 px-3">
                        <p className="font-semibold text-[#202822]">{r.fullName}</p>
                        <p className="text-[11px] text-[#69756D]">{r.phone}</p>
                      </td>
                      <td className="py-3 px-3 font-mono font-semibold whitespace-nowrap">{r.plateNumber}</td>
                      <td className="py-3 px-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border uppercase whitespace-nowrap ${statusBadgeStyle(
                            r.status
                          )}`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border uppercase whitespace-nowrap ${statusBadgeStyle(
                            r.kycStatus
                          )}`}
                        >
                          {r.kycStatus}
                        </span>
                      </td>
                      <td className="py-3 px-3 tabular-nums">{r.completedDeliveries}</td>
                      <td className="py-3 px-3 font-semibold tabular-nums whitespace-nowrap">
                        {formatNairaFromKobo(r.walletBalanceKobo)}
                      </td>
                      <td className="py-3 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => onInspectRider(r)}
                          className="px-2.5 py-1 rounded-md border border-[#E5EAE6] hover:border-[#C64B16] font-medium cursor-pointer whitespace-nowrap"
                        >
                          View Profile
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

/* =========================================================================
 * 4. CUSTOMERS MODULE
 * ========================================================================= */
export function AdminCustomersSection({
  snapshot,
  globalSearch,
  onInspectCustomer,
}: {
  snapshot: AdminDashboardSnapshot;
  globalSearch: string;
  onInspectCustomer: (c: AdminCustomerItem) => void;
}) {
  const [localSearch, setLocalSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'customer' | 'vendor' | 'suspended'>('all');
  const query = (localSearch || globalSearch).trim().toLowerCase();

  const filtered = useMemo(() => {
    return snapshot.customers.filter((c) => {
      if (roleFilter === 'customer' && c.role === 'vendor') return false;
      if (roleFilter === 'vendor' && c.role !== 'vendor') return false;
      if (roleFilter === 'suspended' && !c.isSuspended) return false;
      if (!query) return true;
      return (
        c.fullName.toLowerCase().includes(query) ||
        c.phone.toLowerCase().includes(query) ||
        c.email.toLowerCase().includes(query)
      );
    });
  }, [snapshot.customers, query, roleFilter]);

  const totalCustomerWalletsKobo = snapshot.customers.reduce((s, c) => s + c.walletBalanceKobo, 0);

  return (
    <div className="space-y-6" data-testid="admin-customers-section">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight text-[#202822]">Customers</h1>
          <p className="text-xs text-[#69756D]">
            Registered sender accounts, order volume, and wallet escrow balances
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            exportRowsToCsv(
              'bayniks-customers.csv',
              ['Name', 'Phone', 'Email', 'Orders', 'Total Spent (NGN)', 'Wallet (NGN)'],
              filtered.map((c) => [
                c.fullName,
                c.phone,
                c.email,
                c.totalOrders,
                (c.totalSpentKobo / 100).toFixed(2),
                (c.walletBalanceKobo / 100).toFixed(2),
              ])
            )
          }
          className="h-9 px-3.5 rounded-lg border border-[#E5EAE6] bg-white hover:bg-[#F5F7F5] text-xs font-medium text-[#202822] flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export Customers</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard label="Total Customers" value={snapshot.customers.length} subtext="Live registered accounts" icon={Users} />
        <KpiCard
          label="Verified Accounts"
          value={snapshot.customers.filter((c) => c.isVerified).length}
          subtext="OTP or email verified"
          icon={UserCheck}
          badgeTone="success"
        />
        <KpiCard
          label="Active Senders"
          value={snapshot.customers.filter((c) => c.totalOrders > 0).length}
          subtext="With 1+ placed deliveries"
          icon={Package}
        />
        <KpiCard
          label="Customer Wallets"
          value={formatNairaFromKobo(totalCustomerWalletsKobo)}
          subtext="Aggregate customer wallet funds"
          icon={Wallet}
        />
      </div>

      <div className="bg-white border border-[#E5EAE6] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold text-[#202822] mr-2">Customer Directory</h2>
            {(
              [
                { id: 'all', label: `All (${snapshot.customers.length})` },
                {
                  id: 'customer',
                  label: `Customers (${snapshot.customers.filter((c) => c.role !== 'vendor').length})`,
                },
                {
                  id: 'vendor',
                  label: `Vendors (${snapshot.customers.filter((c) => c.role === 'vendor').length})`,
                },
                {
                  id: 'suspended',
                  label: `Suspended (${snapshot.customers.filter((c) => c.isSuspended).length})`,
                },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                data-testid={`customers-filter-${t.id}`}
                onClick={() => setRoleFilter(t.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                  roleFilter === t.id
                    ? 'bg-[#FDF0EA] text-[#C64B16] font-semibold'
                    : 'bg-[#F8FAF8] text-[#69756D] hover:text-[#202822]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <input
            id="customers-search-input"
            name="customersSearch"
            type="text"
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            placeholder="Search customer name, phone or email..."
            aria-label="Search customers"
            className="h-9 px-3 rounded-lg border border-[#E5EAE6] text-xs w-64"
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAF8] text-[11px] uppercase tracking-wider text-[#556159]">
              <tr>
                <th className="py-2.5 px-3 font-semibold">Customer</th>
                <th className="py-2.5 px-3 font-semibold">Status</th>
                <th className="py-2.5 px-3 font-semibold">Orders</th>
                <th className="py-2.5 px-3 font-semibold">Total Spent</th>
                <th className="py-2.5 px-3 font-semibold">Wallet</th>
                <th className="py-2.5 px-3 font-semibold">Date Joined</th>
                <th className="py-2.5 px-3 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5EAE6]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[#69756D]">
                    No customers found.
                  </td>
                </tr>
              ) : (
                filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-[#F8FAF8]">
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-1.5">
                        <p className="font-semibold text-[#202822]">{c.fullName}</p>
                        {c.role === 'vendor' && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase bg-[#FDF0EA] text-[#C64B16]">
                            Vendor
                          </span>
                        )}
                        {c.isSuspended && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase bg-[#FBECEB] text-[#D45B50]">
                            Suspended
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#69756D]">{c.phone}</p>
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                          c.isVerified
                            ? 'bg-[#EAF7F1] text-[#269B68] border-[#269B68]/20'
                            : 'bg-[#FDF6E9] text-[#B87A14] border-[#E3A33C]/30'
                        }`}
                      >
                        {c.isVerified ? 'Verified' : 'Unverified'}
                      </span>
                    </td>
                    <td className="py-3 px-3 tabular-nums">{c.totalOrders}</td>
                    <td className="py-3 px-3 font-semibold tabular-nums whitespace-nowrap">
                      {formatNairaFromKobo(c.totalSpentKobo)}
                    </td>
                    <td className="py-3 px-3 tabular-nums whitespace-nowrap">
                      {formatNairaFromKobo(c.walletBalanceKobo)}
                    </td>
                    <td className="py-3 px-3 text-[#69756D] whitespace-nowrap">
                      {formatWatDateTime(c.createdAt)}
                    </td>
                    <td className="py-3 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => onInspectCustomer(c)}
                        className="px-2.5 py-1 rounded-md border border-[#E5EAE6] hover:border-[#C64B16] font-medium cursor-pointer"
                      >
                        View
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* =========================================================================
 * 5. SERVICE AREAS MODULE (8 Unified Lagos Zones + Persisted Config)
 * ========================================================================= */
export function AdminServiceAreasSection({
  snapshot,
  onSaveServiceAreas,
  isSaving,
}: {
  snapshot: AdminDashboardSnapshot;
  onSaveServiceAreas: (zones: AdminServiceAreaItem[]) => Promise<void>;
  isSaving: boolean;
}) {
  const [zoneModalOpen, setZoneModalOpen] = useState(false);
  const [editingZone, setEditingZone] = useState<AdminServiceAreaItem | null>(null);

  const zones = snapshot.serviceAreas;
  const activeCount = zones.filter((z) => z.status === 'active').length;
  const pausedCount = zones.filter((z) => z.status === 'paused').length;
  const inactiveCount = zones.filter((z) => z.status === 'inactive').length;

  const toggleZoneStatus = async (zoneId: string) => {
    const updated = zones.map((z) =>
      z.id === zoneId
        ? { ...z, status: z.status === 'active' ? ('paused' as const) : ('active' as const) }
        : z
    );
    await onSaveServiceAreas(updated);
  };

  const handleSaveZone = async (savedZone: AdminServiceAreaItem) => {
    const exists = zones.some((z) => z.id === savedZone.id);
    const updated = exists
      ? zones.map((z) => (z.id === savedZone.id ? savedZone : z))
      : [...zones, savedZone];
    await onSaveServiceAreas(updated);
    setZoneModalOpen(false);
    setEditingZone(null);
  };

  const handleDeleteZone = async (zoneId: string) => {
    const updated = zones.filter((z) => z.id !== zoneId);
    await onSaveServiceAreas(updated);
  };

  return (
    <div className="space-y-6" data-testid="admin-service-areas-section">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight text-[#202822]">Service Areas</h1>
          <p className="text-xs text-[#69756D]">
            Unified Lagos dispatch zones synchronized with Pricing &amp; Promotions
          </p>
        </div>
        <button
          type="button"
          data-testid="create-zone-btn"
          onClick={() => {
            setEditingZone(null);
            setZoneModalOpen(true);
          }}
          className="h-9 px-3.5 rounded-lg bg-[#C64B16] hover:bg-[#A83E12] text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Create New Zone</span>
        </button>
      </div>

      <ServiceZoneEditorModal
        isOpen={zoneModalOpen}
        initialZone={editingZone}
        defaultBaseFareKobo={snapshot.pricing.defaultBaseFareKobo}
        nextZoneIndex={zones.length}
        existingZoneIds={zones.map((z) => z.id)}
        isSaving={isSaving}
        onClose={() => {
          setZoneModalOpen(false);
          setEditingZone(null);
        }}
        onSaveZone={handleSaveZone}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard label="Total Zones" value={zones.length} subtext="Configured dispatch areas" icon={MapPin} />
        <KpiCard label="Active Zones" value={activeCount} subtext="Open for bookings" icon={Truck} badgeTone="success" />
        <KpiCard label="Paused Zones" value={pausedCount} subtext="Temporarily paused" icon={AlertTriangle} badgeTone="warning" />
        <KpiCard label="Inactive Zones" value={inactiveCount} subtext="Scheduled expansion" icon={MapPin} />
      </div>

      {/* Interactive Zone Coverage & Radius Preview */}
      <div
        data-testid="service-areas-coverage-map"
        className="bg-white border border-[#E5EAE6] rounded-xl p-5 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#202822]">Lagos Zone Coverage &amp; Radius Map</h2>
            <p className="text-xs text-[#69756D]">
              Click any zone circle to edit its base fare, surge multiplier, coordinates, or radius
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px]">
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-[#269B68]" /> Active</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-[#E3A33C]" /> Paused</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-[#89938C]" /> Inactive</span>
          </div>
        </div>
        <div className="w-full h-56 rounded-xl bg-[#F8FAF8] border border-[#E5EAE6] overflow-hidden">
          <svg viewBox="0 0 600 220" className="w-full h-full" role="img" aria-label="Lagos service zones coverage map">
            {zones.map((z) => {
              const x = Math.max(40, Math.min(560, 300 + (z.center.lng - 3.39) * 1400));
              const y = Math.max(30, Math.min(190, 110 - (z.center.lat - 6.51) * 1400));
              const r = Math.max(14, Math.min(46, z.radiusKm * 5));
              const stroke = z.status === 'active' ? '#269B68' : z.status === 'paused' ? '#E3A33C' : '#89938C';
              const fill = z.status === 'active' ? 'rgba(38,155,104,0.16)' : z.status === 'paused' ? 'rgba(227,163,60,0.16)' : 'rgba(137,147,140,0.14)';
              return (
                <g
                  key={z.id}
                  onClick={() => {
                    setEditingZone(z);
                    setZoneModalOpen(true);
                  }}
                  className="cursor-pointer"
                >
                  <circle cx={x} cy={y} r={r} fill={fill} stroke={stroke} strokeWidth="2" />
                  <text x={x} y={y - 2} textAnchor="middle" fontSize="10" fontWeight="700" fill="#202822">
                    {z.name}
                  </text>
                  <text x={x} y={y + 10} textAnchor="middle" fontSize="8" fill="#69756D">
                    {z.radiusKm}km • {z.surgeMultiplier.toFixed(1)}x
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      <div className="bg-white border border-[#E5EAE6] rounded-xl p-5 space-y-4">
        <h2 className="text-base font-semibold text-[#202822]">Service Zones Directory</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAF8] text-[11px] uppercase tracking-wider text-[#556159]">
              <tr>
                <th className="py-2.5 px-3 font-semibold">Zone</th>
                <th className="py-2.5 px-3 font-semibold">Type</th>
                <th className="py-2.5 px-3 font-semibold">Status</th>
                <th className="py-2.5 px-3 font-semibold">Base Fare</th>
                <th className="py-2.5 px-3 font-semibold">Surge</th>
                <th className="py-2.5 px-3 font-semibold">Nearby Riders</th>
                <th className="py-2.5 px-3 font-semibold">Orders</th>
                <th className="py-2.5 px-3 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5EAE6]">
              {zones.map((z) => (
                <tr key={z.id} className="hover:bg-[#F8FAF8]">
                  <td className="py-3 px-3">
                    <p className="font-semibold text-[#202822]">{z.name}</p>
                    <p className="text-[11px] text-[#69756D]">
                      {z.id} • {z.operatingHours}
                    </p>
                  </td>
                  <td className="py-3 px-3 text-[#354139]">{z.zoneType}</td>
                  <td className="py-3 px-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border uppercase ${statusBadgeStyle(
                        z.status
                      )}`}
                    >
                      {z.status}
                    </span>
                  </td>
                  <td className="py-3 px-3 font-semibold tabular-nums">
                    {formatNairaFromKobo(z.baseFareKobo)}
                  </td>
                  <td className="py-3 px-3 font-semibold text-[#C64B16] tabular-nums">
                    {z.surgeMultiplier.toFixed(1)}x
                  </td>
                  <td className="py-3 px-3 tabular-nums">
                    {z.activeRidersCount} online / {z.totalRidersCount} total
                  </td>
                  <td className="py-3 px-3 tabular-nums">{z.ordersCount}</td>
                  <td className="py-3 px-3 text-right whitespace-nowrap space-x-1.5">
                    <button
                      type="button"
                      data-testid={`edit-zone-${z.id}`}
                      onClick={() => {
                        setEditingZone(z);
                        setZoneModalOpen(true);
                      }}
                      aria-label={`Edit zone ${z.name}`}
                      className="p-1.5 rounded-md border border-[#E5EAE6] hover:border-[#C64B16] text-[#202822] inline-flex items-center cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => toggleZoneStatus(z.id)}
                      className="px-2.5 py-1 rounded-md border border-[#E5EAE6] hover:border-[#C64B16] font-medium cursor-pointer disabled:opacity-50"
                    >
                      {z.status === 'active' ? 'Pause' : 'Activate'}
                    </button>
                    <button
                      type="button"
                      disabled={isSaving}
                      data-testid={`delete-zone-${z.id}`}
                      aria-label={`Delete zone ${z.name}`}
                      onClick={() => void handleDeleteZone(z.id)}
                      className="p-1.5 rounded-md border border-[#D45B50]/30 text-[#D45B50] hover:bg-[#FBECEB] inline-flex items-center cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
