'use client';

import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Bell,
  Building2,
  CheckCircle2,
  Download,
  Lock,
  MessageSquareWarning,
  Plug,
  Plus,
  Save,
  Settings,
  ShieldCheck,
  Sliders,
  Tag,
  Trash2,
  Wallet,
} from 'lucide-react';
import { BreakdownDonutChart, CashflowGroupedBarChart, RevenueTrendChart } from './AdminCharts';
import {
  AdminDashboardSnapshot,
  AdminServiceAreaItem,
  exportRowsToCsv,
  formatNairaFromKobo,
  formatWatDateTime,
  statusBadgeStyle,
} from './adminTypes';

/* =========================================================================
 * 6. FINANCE MODULE (Single Clean Header, Naira Icons, 100% Reconciled)
 * ========================================================================= */
export function AdminFinanceSection({
  snapshot,
  subTab,
  onChangeSubTab,
  onUpdatePayoutStatus,
  isSaving,
}: {
  snapshot: AdminDashboardSnapshot;
  subTab: 'overview' | 'transactions' | 'payouts' | 'refunds';
  onChangeSubTab: (t: 'overview' | 'transactions' | 'payouts' | 'refunds') => void;
  onUpdatePayoutStatus: (payoutId: string, status: 'processing' | 'success' | 'failed') => Promise<void>;
  isSaving: boolean;
}) {
  const { summary, finance } = snapshot;

  return (
    <div className="space-y-6" data-testid="admin-finance-section">
      {/* Single Clean Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight text-[#202822]">Finance</h1>
          <p className="text-xs text-[#69756D]">
            Reconciled collections, platform commission, rider payouts, and refunds (₦ NGN)
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            exportRowsToCsv(
              `bayniks-finance-${subTab}.csv`,
              ['Reference', 'User', 'Type', 'Amount (NGN)', 'Status', 'Date'],
              finance.transactions.map((tx) => [
                tx.reference,
                tx.userName,
                tx.type,
                (tx.amountKobo / 100).toFixed(2),
                tx.status,
                formatWatDateTime(tx.createdAt),
              ])
            )
          }
          className="h-9 px-3.5 rounded-lg border border-[#E5EAE6] bg-white hover:bg-[#F5F7F5] text-xs font-medium text-[#202822] flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export CSV</span>
        </button>
      </div>

      {/* Unified Sub-Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#E5EAE6] pb-3">
        {(
          [
            { id: 'overview', label: 'Overview' },
            { id: 'transactions', label: `Transactions (${finance.transactions.length})` },
            { id: 'payouts', label: `Rider Payouts (${finance.payouts.length})` },
            { id: 'refunds', label: `Refunds (${finance.refunds.length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChangeSubTab(tab.id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
              subTab === tab.id
                ? 'bg-[#FDF0EA] text-[#C64B16]'
                : 'bg-white border border-[#E5EAE6] text-[#354139] hover:bg-[#F5F7F5]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Reconciled KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        {[
          { label: 'Gross Collections', val: formatNairaFromKobo(summary.grossCollectionsKobo), sub: 'Paid customer orders' },
          { label: 'Net Platform Revenue', val: formatNairaFromKobo(summary.netPlatformRevenueKobo), sub: 'Platform commission earned' },
          { label: 'Pending Payments', val: formatNairaFromKobo(summary.pendingPaymentsKobo), sub: 'Customer orders awaiting payment' },
          { label: 'Rider Payouts Due', val: formatNairaFromKobo(summary.riderPayoutsDueKobo), sub: 'Pending & processing payouts' },
          { label: 'Total Refunds', val: formatNairaFromKobo(summary.totalRefundsKobo), sub: `${finance.refunds.length} refunded orders` },
        ].map((k) => (
          <div key={k.label} className="bg-white border border-[#E5EAE6] rounded-xl p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#69756D]">{k.label}</span>
              <span className="w-7 h-7 rounded-md bg-[#FDF0EA] text-[#C64B16] text-xs font-bold flex items-center justify-center">
                ₦
              </span>
            </div>
            <p className="text-xl font-bold text-[#202822] mt-2 tabular-nums">{k.val}</p>
            <p className="text-[11px] text-[#69756D] mt-1">{k.sub}</p>
          </div>
        ))}
      </div>

      {subTab === 'overview' && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <div className="xl:col-span-2 bg-white border border-[#E5EAE6] rounded-xl p-5 space-y-4">
            <h2 className="text-base font-semibold text-[#202822]">Revenue &amp; Collections Trend</h2>
            <RevenueTrendChart data={snapshot.revenueTrend} metric="grossKobo" />
          </div>

          <div className="bg-white border border-[#E5EAE6] rounded-xl p-5 space-y-3">
            <h2 className="text-base font-semibold text-[#202822]">Settlement Summary</h2>
            <div className="space-y-2.5 text-xs">
              <div className="p-3 rounded-lg bg-[#EAF7F1] flex items-center justify-between">
                <span className="font-medium text-[#269B68]">Payouts Settled</span>
                <span className="font-bold text-[#202822] tabular-nums">
                  {formatNairaFromKobo(summary.totalPayoutsPaidKobo)}
                </span>
              </div>
              <div className="p-3 rounded-lg bg-[#FDF6E9] flex items-center justify-between">
                <span className="font-medium text-[#B87A14]">Payouts Pending</span>
                <span className="font-bold text-[#202822] tabular-nums">
                  {formatNairaFromKobo(summary.riderPayoutsDueKobo)}
                </span>
              </div>
              <div className="p-3 rounded-lg bg-[#F8FAF8] border border-[#E5EAE6] text-[#69756D]">
                All wallet deductions, escrow holds, and rider payouts use integer Kobo MongoDB ACID
                transactions.
              </div>
              <div className="pt-2 grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={() => onChangeSubTab('transactions')}
                  className="w-full py-2 px-3 rounded-lg border border-[#E5EAE6] hover:border-[#C64B16] text-left font-semibold text-[#202822] flex items-center justify-between cursor-pointer"
                >
                  <span>Inspect Transactions ({finance.transactions.length})</span>
                  <span className="text-[#C64B16]">→</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeSubTab('payouts')}
                  className="w-full py-2 px-3 rounded-lg border border-[#E5EAE6] hover:border-[#C64B16] text-left font-semibold text-[#202822] flex items-center justify-between cursor-pointer"
                >
                  <span>Review Rider Payouts ({finance.payouts.length})</span>
                  <span className="text-[#C64B16]">→</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeSubTab('refunds')}
                  className="w-full py-2 px-3 rounded-lg border border-[#E5EAE6] hover:border-[#C64B16] text-left font-semibold text-[#202822] flex items-center justify-between cursor-pointer"
                >
                  <span>Audit Refunded Orders ({finance.refunds.length})</span>
                  <span className="text-[#C64B16]">→</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {subTab === 'transactions' && (
        <div className="bg-white border border-[#E5EAE6] rounded-xl p-5">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAF8] text-[11px] uppercase tracking-wider text-[#556159]">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Reference</th>
                  <th className="py-2.5 px-3 font-semibold">Account</th>
                  <th className="py-2.5 px-3 font-semibold">Type</th>
                  <th className="py-2.5 px-3 font-semibold">Amount</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5EAE6]">
                {finance.transactions.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-[#69756D]">
                      No wallet transactions recorded in this period.
                    </td>
                  </tr>
                ) : (
                  finance.transactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-[#F8FAF8]">
                      <td className="py-3 px-3 font-mono font-semibold text-[#202822]">{tx.reference}</td>
                      <td className="py-3 px-3">
                        <span className="font-medium text-[#202822]">{tx.userName}</span>{' '}
                        <span className="text-[11px] text-[#69756D]">({tx.userRole})</span>
                      </td>
                      <td className="py-3 px-3 uppercase text-[11px]">{tx.type.replace(/_/g, ' ')}</td>
                      <td className="py-3 px-3 font-semibold tabular-nums">{formatNairaFromKobo(tx.amountKobo)}</td>
                      <td className="py-3 px-3">
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border uppercase ${statusBadgeStyle(tx.status)}`}>
                          {tx.status}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-[#69756D] whitespace-nowrap">{formatWatDateTime(tx.createdAt)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'payouts' && (
        <div className="bg-white border border-[#E5EAE6] rounded-xl p-5">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAF8] text-[11px] uppercase tracking-wider text-[#556159]">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Payout ID</th>
                  <th className="py-2.5 px-3 font-semibold">Courier</th>
                  <th className="py-2.5 px-3 font-semibold">Bank Account</th>
                  <th className="py-2.5 px-3 font-semibold">Amount</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5EAE6]">
                {finance.payouts.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-[#69756D]">
                      No rider payout requests yet.
                    </td>
                  </tr>
                ) : (
                  finance.payouts.map((p) => (
                    <tr key={p.id} className="hover:bg-[#F8FAF8]">
                      <td className="py-3 px-3 font-mono font-semibold text-[#202822]">{p.payoutId}</td>
                      <td className="py-3 px-3">
                        <p className="font-semibold text-[#202822]">{p.riderName}</p>
                        <p className="text-[11px] text-[#69756D]">{p.riderPhone}</p>
                      </td>
                      <td className="py-3 px-3">
                        {p.bankName} • {p.accountNumber}
                      </td>
                      <td className="py-3 px-3 font-semibold tabular-nums">{formatNairaFromKobo(p.amountKobo)}</td>
                      <td className="py-3 px-3">
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border uppercase ${statusBadgeStyle(p.status)}`}>
                          {p.status}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right space-x-1.5 whitespace-nowrap">
                        {(p.status === 'pending' || p.status === 'processing') && (
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => onUpdatePayoutStatus(p.id, 'success')}
                            className="px-2.5 py-1 rounded-md bg-[#269B68] hover:bg-[#1E8255] text-white font-semibold cursor-pointer disabled:opacity-50"
                          >
                            Mark Paid
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'refunds' && (
        <div className="bg-white border border-[#E5EAE6] rounded-xl p-5">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAF8] text-[11px] uppercase tracking-wider text-[#556159]">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Order</th>
                  <th className="py-2.5 px-3 font-semibold">Customer</th>
                  <th className="py-2.5 px-3 font-semibold">Amount</th>
                  <th className="py-2.5 px-3 font-semibold">Reason</th>
                  <th className="py-2.5 px-3 font-semibold">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5EAE6]">
                {finance.refunds.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-[#69756D]">
                      Zero refunded orders in selected period.
                    </td>
                  </tr>
                ) : (
                  finance.refunds.map((r) => (
                    <tr key={r.id} className="hover:bg-[#F8FAF8]">
                      <td className="py-3 px-3 font-semibold text-[#202822]">{r.trackingCode}</td>
                      <td className="py-3 px-3">{r.customerName}</td>
                      <td className="py-3 px-3 font-semibold tabular-nums text-[#D45B50]">
                        {formatNairaFromKobo(r.totalFareKobo)}
                      </td>
                      <td className="py-3 px-3 text-[#69756D]">{r.cancellationReason || 'Refund processed'}</td>
                      <td className="py-3 px-3 text-[#69756D]">{formatWatDateTime(r.createdAt)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

/* =========================================================================
 * 7. PRICING & PROMOTIONS MODULE (Synced with All 8 Service Areas)
 * ========================================================================= */
export function AdminPricingSection({
  snapshot,
  onSavePricingAndZones,
  isSaving,
}: {
  snapshot: AdminDashboardSnapshot;
  onSavePricingAndZones: (
    pricing: AdminDashboardSnapshot['pricing'],
    zones: AdminServiceAreaItem[]
  ) => Promise<void>;
  isSaving: boolean;
}) {
  const [baseFareNaira, setBaseFareNaira] = useState(
    Math.round(snapshot.pricing.defaultBaseFareKobo / 100)
  );
  const [perKmNaira, setPerKmNaira] = useState(Math.round(snapshot.pricing.perKmRateKobo / 100));
  const [commissionPct, setCommissionPct] = useState(snapshot.pricing.commissionPercent);
  const [zonesDraft, setZonesDraft] = useState<AdminServiceAreaItem[]>(snapshot.serviceAreas);
  const [promotionsDraft, setPromotionsDraft] = useState<
    AdminDashboardSnapshot['pricing']['promotions']
  >(snapshot.pricing.promotions || []);
  const [newPromoCode, setNewPromoCode] = useState('');
  const [newPromoDesc, setNewPromoDesc] = useState('');
  const [newPromoDiscount, setNewPromoDiscount] = useState(15);
  const [newPromoMaxCapNaira, setNewPromoMaxCapNaira] = useState(1000);

  useEffect(() => {
    setBaseFareNaira(Math.round(snapshot.pricing.defaultBaseFareKobo / 100));
    setPerKmNaira(Math.round(snapshot.pricing.perKmRateKobo / 100));
    setCommissionPct(snapshot.pricing.commissionPercent);
    setZonesDraft(snapshot.serviceAreas);
    setPromotionsDraft(snapshot.pricing.promotions || []);
  }, [snapshot.pricing, snapshot.serviceAreas]);

  const handleAddPromo = () => {
    const cleanCode = newPromoCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (!cleanCode) return;
    const pct = Math.max(1, Math.min(90, Math.round(Number(newPromoDiscount) || 10)));
    const capKobo = Math.max(0, Math.round((Number(newPromoMaxCapNaira) || 0) * 100));
    setPromotionsDraft((prev) => [
      {
        id: `${cleanCode.toLowerCase()}-${Date.now()}`,
        code: cleanCode,
        description: newPromoDesc.trim() || `${pct}% dispatch discount`,
        discountPercent: pct,
        maxDiscountKobo: capKobo,
        status: 'active',
        usageCount: 0,
      },
      ...prev.filter((p) => p.code !== cleanCode),
    ]);
    setNewPromoCode('');
    setNewPromoDesc('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSavePricingAndZones(
      {
        ...snapshot.pricing,
        defaultBaseFareKobo: Math.max(100, Math.round(baseFareNaira * 100)),
        perKmRateKobo: Math.max(50, Math.round(perKmNaira * 100)),
        commissionPercent: Math.max(5, Math.min(50, commissionPct)),
        promotions: promotionsDraft,
      },
      zonesDraft
    );
  };

  return (
    <form onSubmit={handleSave} className="space-y-6" data-testid="admin-pricing-section">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight text-[#202822]">
            Pricing &amp; Promotions
          </h1>
          <p className="text-xs text-[#69756D]">
            Configure base fares, commission split, zone surge multipliers, and active promos
          </p>
        </div>
        <button
          type="submit"
          disabled={isSaving}
          className="h-9 px-4 rounded-lg bg-[#C64B16] hover:bg-[#A83E12] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <Save className="w-3.5 h-3.5" />
          <span>{isSaving ? 'Saving...' : 'Save Pricing Rules'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#E5EAE6] rounded-xl p-5 flex items-start justify-between">
          <div>
            <p className="text-xs font-medium text-[#69756D]">Default Base Delivery Fee</p>
            <p className="text-2xl font-bold text-[#202822] mt-2 tabular-nums">
              ₦{baseFareNaira.toLocaleString('en-NG')}
            </p>
          </div>
          <span className="w-9 h-9 rounded-lg bg-[#FDF0EA] text-[#C64B16] flex items-center justify-center">
            <Tag className="w-4 h-4" />
          </span>
        </div>
        <div className="bg-white border border-[#E5EAE6] rounded-xl p-5 flex items-start justify-between">
          <div>
            <p className="text-xs font-medium text-[#69756D]">Platform Commission</p>
            <p className="text-2xl font-bold text-[#202822] mt-2 tabular-nums">{commissionPct}%</p>
          </div>
          <span className="w-9 h-9 rounded-lg bg-[#FDF0EA] text-[#C64B16] flex items-center justify-center">
            <Wallet className="w-4 h-4" />
          </span>
        </div>
        <div className="bg-white border border-[#E5EAE6] rounded-xl p-5 flex items-start justify-between">
          <div>
            <p className="text-xs font-medium text-[#69756D]">Active Promotions</p>
            <p className="text-2xl font-bold text-[#202822] mt-2 tabular-nums">
              {promotionsDraft.filter((p) => p.status === 'active').length}
            </p>
          </div>
          <span className="w-9 h-9 rounded-lg bg-[#FDF0EA] text-[#C64B16] flex items-center justify-center">
            <CheckCircle2 className="w-4 h-4" />
          </span>
        </div>
      </div>

      <div className="bg-white border border-[#E5EAE6] rounded-xl p-5 grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <label htmlFor="pricing-base-fare" className="block text-xs font-semibold text-[#202822] mb-1.5">
            Default Base Fare (₦)
          </label>
          <input
            id="pricing-base-fare"
            name="defaultBaseFareNaira"
            type="number"
            min={100}
            max={50000}
            value={baseFareNaira}
            onChange={(e) => setBaseFareNaira(Number(e.target.value))}
            className="w-full h-10 px-3 rounded-lg border border-[#E5EAE6] text-xs font-semibold"
          />
        </div>
        <div>
          <label htmlFor="pricing-per-km" className="block text-xs font-semibold text-[#202822] mb-1.5">
            Per-Kilometer Rate (₦)
          </label>
          <input
            id="pricing-per-km"
            name="perKmRateNaira"
            type="number"
            min={50}
            max={10000}
            value={perKmNaira}
            onChange={(e) => setPerKmNaira(Number(e.target.value))}
            className="w-full h-10 px-3 rounded-lg border border-[#E5EAE6] text-xs font-semibold"
          />
        </div>
        <div>
          <label htmlFor="pricing-commission" className="block text-xs font-semibold text-[#202822] mb-1.5">
            Platform Commission (%)
          </label>
          <input
            id="pricing-commission"
            name="commissionPercent"
            type="number"
            min={5}
            max={50}
            value={commissionPct}
            onChange={(e) => setCommissionPct(Number(e.target.value))}
            className="w-full h-10 px-3 rounded-lg border border-[#E5EAE6] text-xs font-semibold"
          />
        </div>
      </div>

      <div className="bg-white border border-[#E5EAE6] rounded-xl p-5 space-y-3">
        <h2 className="text-base font-semibold text-[#202822]">
          Zone Surge Multipliers (All {zonesDraft.length} Service Areas)
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {zonesDraft.map((z) => (
            <div key={z.id} className="p-3 rounded-lg border border-[#E5EAE6] bg-[#F8FAF8] space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#202822]">{z.name}</span>
                <span className="text-[10px] uppercase text-[#69756D]">{z.status}</span>
              </div>
              <label htmlFor={`surge-${z.id}`} className="block text-[11px] text-[#69756D]">
                Surge Multiplier ({z.name})
              </label>
              <input
                id={`surge-${z.id}`}
                name={`surgeMultiplier-${z.id}`}
                aria-label={`Surge Multiplier (${z.name})`}
                type="number"
                step="0.1"
                min="1"
                max="3"
                value={z.surgeMultiplier}
                onChange={(e) => {
                  const val = Number(e.target.value) || 1.0;
                  setZonesDraft((prev) =>
                    prev.map((item) => (item.id === z.id ? { ...item, surgeMultiplier: val } : item))
                  );
                }}
                className="w-full h-8 px-2.5 rounded border border-[#E5EAE6] bg-white text-xs font-semibold"
              />
            </div>
          ))}
        </div>
      </div>

      {/* Promotions & Discount Codes CRUD */}
      <div
        className="bg-white border border-[#E5EAE6] rounded-xl p-5 space-y-4"
        data-testid="admin-promotions-section"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#202822]">Promotions &amp; Discount Codes</h2>
            <p className="text-xs text-[#69756D]">
              Create, pause, or delete promotional codes — click Save Pricing Rules above to publish changes
            </p>
          </div>
          <span className="text-xs font-semibold text-[#C64B16]">
            {promotionsDraft.length} configured
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 p-3.5 rounded-lg border border-[#E5EAE6] bg-[#F8FAF8]">
          <div>
            <label htmlFor="promo-code-input" className="block text-[11px] font-semibold text-[#202822] mb-1">
              Promo Code
            </label>
            <input
              id="promo-code-input"
              name="promoCode"
              type="text"
              placeholder="e.g. LAGOS20"
              value={newPromoCode}
              onChange={(e) => setNewPromoCode(e.target.value.toUpperCase())}
              className="w-full h-9 px-2.5 rounded border border-[#E5EAE6] bg-white text-xs font-mono font-semibold"
            />
          </div>
          <div>
            <label htmlFor="promo-desc-input" className="block text-[11px] font-semibold text-[#202822] mb-1">
              Description
            </label>
            <input
              id="promo-desc-input"
              name="promoDescription"
              type="text"
              placeholder="Weekend express promo"
              value={newPromoDesc}
              onChange={(e) => setNewPromoDesc(e.target.value)}
              className="w-full h-9 px-2.5 rounded border border-[#E5EAE6] bg-white text-xs"
            />
          </div>
          <div>
            <label htmlFor="promo-discount-input" className="block text-[11px] font-semibold text-[#202822] mb-1">
              Discount (%)
            </label>
            <input
              id="promo-discount-input"
              name="promoDiscountPercent"
              type="number"
              min={1}
              max={90}
              value={newPromoDiscount}
              onChange={(e) => setNewPromoDiscount(Number(e.target.value))}
              className="w-full h-9 px-2.5 rounded border border-[#E5EAE6] bg-white text-xs font-semibold"
            />
          </div>
          <div>
            <label htmlFor="promo-maxcap-input" className="block text-[11px] font-semibold text-[#202822] mb-1">
              Max Cap (₦)
            </label>
            <input
              id="promo-maxcap-input"
              name="promoMaxCapNaira"
              type="number"
              min={0}
              max={100000}
              value={newPromoMaxCapNaira}
              onChange={(e) => setNewPromoMaxCapNaira(Number(e.target.value))}
              className="w-full h-9 px-2.5 rounded border border-[#E5EAE6] bg-white text-xs font-semibold"
            />
          </div>
          <div className="flex items-end">
            <button
              type="button"
              data-testid="add-promo-btn"
              onClick={handleAddPromo}
              className="w-full h-9 px-3 rounded-lg bg-[#202822] hover:bg-black text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Promo</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAF8] text-[11px] uppercase tracking-wider text-[#556159]">
              <tr>
                <th className="py-2.5 px-3 font-semibold">Code</th>
                <th className="py-2.5 px-3 font-semibold">Description</th>
                <th className="py-2.5 px-3 font-semibold">Discount</th>
                <th className="py-2.5 px-3 font-semibold">Max Cap</th>
                <th className="py-2.5 px-3 font-semibold">Status</th>
                <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5EAE6]">
              {promotionsDraft.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-[#69756D]">
                    No promotions configured yet. Use the form above to add a discount code.
                  </td>
                </tr>
              ) : (
                promotionsDraft.map((promo) => (
                  <tr key={promo.id} className="hover:bg-[#F8FAF8]">
                    <td className="py-3 px-3 font-mono font-bold text-[#C64B16]">{promo.code}</td>
                    <td className="py-3 px-3 text-[#202822]">{promo.description}</td>
                    <td className="py-3 px-3 font-semibold tabular-nums">{promo.discountPercent}%</td>
                    <td className="py-3 px-3 font-semibold tabular-nums">
                      {formatNairaFromKobo(promo.maxDiscountKobo)}
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border uppercase ${statusBadgeStyle(
                          promo.status
                        )}`}
                      >
                        {promo.status}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() =>
                          setPromotionsDraft((prev) =>
                            prev.map((item) =>
                              item.id === promo.id
                                ? { ...item, status: item.status === 'active' ? 'paused' : 'active' }
                                : item
                            )
                          )
                        }
                        className="px-2.5 py-1 rounded border border-[#E5EAE6] bg-white hover:bg-[#F5F7F5] text-xs font-semibold text-[#202822] cursor-pointer"
                      >
                        {promo.status === 'active' ? 'Pause' : 'Activate'}
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete promo ${promo.code}`}
                        onClick={() =>
                          setPromotionsDraft((prev) => prev.filter((item) => item.id !== promo.id))
                        }
                        className="p-1.5 rounded border border-[#D45B50]/30 text-[#D45B50] hover:bg-[#FBECEB] cursor-pointer inline-flex items-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </form>
  );
}

/* =========================================================================
 * 8. ANALYTICS & REPORTS MODULE
 * ========================================================================= */
export function AdminAnalyticsSection({ snapshot }: { snapshot: AdminDashboardSnapshot }) {
  const { summary } = snapshot;
  const completionRate =
    summary.totalDeliveries > 0
      ? Math.round((summary.completedDeliveries / summary.totalDeliveries) * 100)
      : 100;

  return (
    <div className="space-y-6" data-testid="admin-analytics-section">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight text-[#202822]">
            Analytics &amp; Reports
          </h1>
          <p className="text-xs text-[#69756D]">
            Operational fulfillment performance &amp; cashflow distribution across Lagos
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            exportRowsToCsv(
              'bayniks-analytics-report.csv',
              ['Period', 'Deliveries', 'Gross Revenue (NGN)', 'Platform Net (NGN)', 'Rider Payouts (NGN)'],
              snapshot.revenueTrend.map((r) => [
                r.label,
                r.count,
                (r.grossKobo / 100).toFixed(2),
                (r.netKobo / 100).toFixed(2),
                (r.payoutKobo / 100).toFixed(2),
              ])
            )
          }
          className="h-9 px-3.5 rounded-lg border border-[#E5EAE6] bg-white hover:bg-[#F5F7F5] text-xs font-medium text-[#202822] flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export Report</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E5EAE6] rounded-xl p-5">
          <p className="text-xs font-medium text-[#69756D]">Money Received</p>
          <p className="text-2xl font-bold text-[#202822] mt-2 tabular-nums">
            {formatNairaFromKobo(summary.grossCollectionsKobo)}
          </p>
        </div>
        <div className="bg-white border border-[#E5EAE6] rounded-xl p-5">
          <p className="text-xs font-medium text-[#69756D]">Money Paid Out</p>
          <p className="text-2xl font-bold text-[#202822] mt-2 tabular-nums">
            {formatNairaFromKobo(summary.totalPayoutsPaidKobo)}
          </p>
        </div>
        <div className="bg-white border border-[#E5EAE6] rounded-xl p-5">
          <p className="text-xs font-medium text-[#69756D]">Completion Rate</p>
          <p className="text-2xl font-bold text-[#269B68] mt-2 tabular-nums">{completionRate}%</p>
        </div>
        <div className="bg-white border border-[#E5EAE6] rounded-xl p-5">
          <p className="text-xs font-medium text-[#69756D]">Net Platform Commission</p>
          <p className="text-2xl font-bold text-[#C64B16] mt-2 tabular-nums">
            {formatNairaFromKobo(summary.netPlatformRevenueKobo)}
          </p>
          <p className="text-[11px] text-[#69756D] mt-1 tabular-nums">
            Net Cash Retained: {formatNairaFromKobo(Math.max(0, summary.grossCollectionsKobo - summary.totalPayoutsPaidKobo))}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 bg-white border border-[#E5EAE6] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#202822]">Money In vs Rider Payouts</h2>
            <BarChart3 className="w-4 h-4 text-[#C64B16]" />
          </div>
          <CashflowGroupedBarChart data={snapshot.revenueTrend} />
        </div>

        <div className="bg-white border border-[#E5EAE6] rounded-xl p-5 space-y-4">
          <h2 className="text-base font-semibold text-[#202822]">Paid Revenue Split</h2>
          <BreakdownDonutChart
            centerLabel="Gross Volume"
            centerValue={formatNairaFromKobo(summary.grossCollectionsKobo)}
            segments={[
              {
                label: 'Rider Share (Paid)',
                value: Math.max(0, summary.grossCollectionsKobo - summary.netPlatformRevenueKobo),
                color: '#202822',
              },
              {
                label: 'Platform Commission',
                value: summary.netPlatformRevenueKobo,
                color: '#C64B16',
              },
            ]}
          />
          <div className="pt-3 border-t border-[#E5EAE6] text-[11px] text-[#69756D] flex items-center justify-between">
            <span>Refunds (excluded from Paid Volume)</span>
            <span className="font-semibold text-[#D45B50] tabular-nums">
              {formatNairaFromKobo(summary.totalRefundsKobo)} ({snapshot.finance.refunds.length})
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

/* =========================================================================
 * 9. SUPPORT & DISPUTES MODULE (Unique Sub-Tabs + Live Resolution)
 * ========================================================================= */
export function AdminSupportSection({
  snapshot,
  subTab,
  onChangeSubTab,
  onResolveDispute,
  isSaving,
}: {
  snapshot: AdminDashboardSnapshot;
  subTab: 'overview' | 'disputes' | 'incidents';
  onChangeSubTab: (t: 'overview' | 'disputes' | 'incidents') => void;
  onResolveDispute: (orderId: string, disputeId: string) => Promise<void>;
  isSaving: boolean;
}) {
  const rows = snapshot.disputes.filter((d) => {
    if (subTab === 'disputes') return d.kind === 'dispute';
    if (subTab === 'incidents') return d.kind === 'incident';
    return true;
  });

  const openCount = snapshot.disputes.filter((d) => d.status === 'open').length;
  const resolvedCount = snapshot.disputes.filter((d) => d.status === 'resolved').length;

  return (
    <div className="space-y-6" data-testid="admin-support-section">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight text-[#202822]">
            Support &amp; Disputes
          </h1>
          <p className="text-xs text-[#69756D]">
            Live delivery disputes and rider road incidents linked directly to orders
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'overview', label: `All Cases (${snapshot.disputes.length})` },
            { id: 'disputes', label: 'Order Disputes' },
            { id: 'incidents', label: 'Rider Incidents' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onChangeSubTab(t.id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
              subTab === t.id
                ? 'bg-[#FDF0EA] text-[#C64B16]'
                : 'bg-white border border-[#E5EAE6] text-[#354139]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#E5EAE6] rounded-xl p-5">
          <p className="text-xs text-[#69756D]">Open Cases</p>
          <p className="text-2xl font-bold text-[#D45B50] mt-2">{openCount}</p>
        </div>
        <div className="bg-white border border-[#E5EAE6] rounded-xl p-5">
          <p className="text-xs text-[#69756D]">Resolved Cases</p>
          <p className="text-2xl font-bold text-[#269B68] mt-2">{resolvedCount}</p>
        </div>
        <div className="bg-white border border-[#E5EAE6] rounded-xl p-5">
          <p className="text-xs text-[#69756D]">Total Logged</p>
          <p className="text-2xl font-bold text-[#202822] mt-2">{snapshot.disputes.length}</p>
        </div>
      </div>

      <div className="bg-white border border-[#E5EAE6] rounded-xl p-5">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAF8] text-[11px] uppercase tracking-wider text-[#556159]">
              <tr>
                <th className="py-2.5 px-3 font-semibold">Order</th>
                <th className="py-2.5 px-3 font-semibold">Type</th>
                <th className="py-2.5 px-3 font-semibold">Topic &amp; Details</th>
                <th className="py-2.5 px-3 font-semibold">Parties</th>
                <th className="py-2.5 px-3 font-semibold">Status</th>
                <th className="py-2.5 px-3 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5EAE6]">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[#69756D]">
                    <MessageSquareWarning className="w-5 h-5 mx-auto mb-1 text-[#89938C]" />
                    No open disputes or incidents in this queue.
                  </td>
                </tr>
              ) : (
                rows.map((item) => (
                  <tr key={item.id} className="hover:bg-[#F8FAF8]">
                    <td className="py-3 px-3">
                      <p className="font-semibold text-[#202822]">{item.trackingCode}</p>
                      <p className="text-[11px] text-[#69756D] uppercase">
                        {item.orderStatus.replace(/_/g, ' ')}
                      </p>
                    </td>
                    <td className="py-3 px-3 uppercase text-[11px] font-semibold">{item.kind}</td>
                    <td className="py-3 px-3 max-w-xs">
                      <p className="font-semibold text-[#202822]">{item.topic}</p>
                      <p className="text-[#69756D] truncate">{item.details || 'No extra notes'}</p>
                    </td>
                    <td className="py-3 px-3">
                      <p>{item.customerName}</p>
                      <p className="text-[11px] text-[#69756D]">Rider: {item.riderName}</p>
                    </td>
                    <td className="py-3 px-3">
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border uppercase ${statusBadgeStyle(item.status)}`}>
                        {item.status}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right">
                      {item.kind === 'dispute' && item.status === 'open' && (
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => onResolveDispute(item.orderId, item.id)}
                          className="px-2.5 py-1 rounded-md bg-[#269B68] hover:bg-[#1E8255] text-white font-semibold cursor-pointer disabled:opacity-50"
                        >
                          Resolve
                        </button>
                      )}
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
 * 10. STAFF & PERMISSIONS MODULE
 * ========================================================================= */
export function AdminStaffSection({
  snapshot,
  subTab,
  onChangeSubTab,
}: {
  snapshot: AdminDashboardSnapshot;
  subTab: 'overview' | 'directory' | 'roles';
  onChangeSubTab: (t: 'overview' | 'directory' | 'roles') => void;
}) {
  return (
    <div className="space-y-6" data-testid="admin-staff-section">
      <div>
        <h1 className="text-[26px] font-semibold tracking-tight text-[#202822]">
          Staff &amp; Permissions
        </h1>
        <p className="text-xs text-[#69756D]">
          Live Admin &amp; Fleet Owner accounts and role-based access control matrix
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'overview', label: 'Overview' },
            { id: 'directory', label: `Staff Directory (${snapshot.staff.length})` },
            { id: 'roles', label: 'Roles & Permissions' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onChangeSubTab(t.id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
              subTab === t.id
                ? 'bg-[#FDF0EA] text-[#C64B16]'
                : 'bg-white border border-[#E5EAE6] text-[#354139]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {subTab === 'overview' && (
        <div className="space-y-4" data-testid="staff-overview-panel">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="bg-white border border-[#E5EAE6] rounded-xl p-5">
              <p className="text-xs font-medium text-[#69756D]">Total Staff Accounts</p>
              <p className="text-2xl font-bold text-[#202822] mt-2 tabular-nums">
                {snapshot.staff.length}
              </p>
            </div>
            <div className="bg-white border border-[#E5EAE6] rounded-xl p-5">
              <p className="text-xs font-medium text-[#69756D]">Super Admins</p>
              <p className="text-2xl font-bold text-[#C64B16] mt-2 tabular-nums">
                {snapshot.staff.filter((s) => s.role === 'admin').length}
              </p>
            </div>
            <div className="bg-white border border-[#E5EAE6] rounded-xl p-5">
              <p className="text-xs font-medium text-[#69756D]">Fleet Owners</p>
              <p className="text-2xl font-bold text-[#202822] mt-2 tabular-nums">
                {snapshot.staff.filter((s) => s.role === 'fleet_owner').length}
              </p>
            </div>
            <div className="bg-white border border-[#E5EAE6] rounded-xl p-5">
              <p className="text-xs font-medium text-[#69756D]">Verified Accounts</p>
              <p className="text-2xl font-bold text-[#269B68] mt-2 tabular-nums">
                {snapshot.staff.filter((s) => s.isVerified).length}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white border border-[#E5EAE6] rounded-xl p-5 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-[#202822]">Staff Accounts Directory</h2>
                <p className="text-xs text-[#69756D] mt-1">
                  Inspect contact details, verification status, and account creation timestamps.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onChangeSubTab('directory')}
                className="px-3.5 py-2 rounded-lg bg-[#FDF0EA] text-[#C64B16] text-xs font-semibold shrink-0 cursor-pointer"
              >
                Open Directory →
              </button>
            </div>
            <div className="bg-white border border-[#E5EAE6] rounded-xl p-5 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-[#202822]">RBAC Access Policies</h2>
                <p className="text-xs text-[#69756D] mt-1">
                  Compare Super Admin vs Fleet Owner module permissions and route isolation.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onChangeSubTab('roles')}
                className="px-3.5 py-2 rounded-lg border border-[#E5EAE6] bg-white hover:bg-[#F5F7F5] text-[#202822] text-xs font-semibold shrink-0 cursor-pointer"
              >
                View Matrix →
              </button>
            </div>
          </div>
        </div>
      )}

      {subTab === 'directory' && (
        <div className="bg-white border border-[#E5EAE6] rounded-xl p-5" data-testid="staff-directory-panel">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAF8] text-[11px] uppercase tracking-wider text-[#556159]">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Staff Member</th>
                  <th className="py-2.5 px-3 font-semibold">Role</th>
                  <th className="py-2.5 px-3 font-semibold">Contact</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold">Joined</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5EAE6]">
                {snapshot.staff.map((st) => (
                  <tr key={st.id} className="hover:bg-[#F8FAF8]">
                    <td className="py-3 px-3 font-semibold text-[#202822]">{st.fullName}</td>
                    <td className="py-3 px-3">
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#FDF0EA] text-[#C64B16] uppercase">
                        {st.role.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-[#69756D]">{st.email || st.phone}</td>
                    <td className="py-3 px-3">
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#EAF7F1] text-[#269B68]">
                        Active
                      </span>
                    </td>
                    <td className="py-3 px-3 text-[#69756D]">{formatWatDateTime(st.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'roles' && (
        <div className="bg-white border border-[#E5EAE6] rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#C64B16]" />
            <h2 className="text-base font-semibold text-[#202822]">Platform RBAC Permission Matrix</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAF8] text-[11px] uppercase tracking-wider text-[#556159]">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Module</th>
                  <th className="py-2.5 px-3 font-semibold">Super Admin</th>
                  <th className="py-2.5 px-3 font-semibold">Fleet Owner</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5EAE6]">
                {[
                  ['Fleet Radar & Telemetry', 'Full Access', 'Scoped to Owned Bikes'],
                  ['KYC Approval & Rider Suspension', 'Approve / Reject / Suspend', 'View Only'],
                  ['Emergency Order Reassignment', 'Full Access', 'Denied'],
                  ['Finance, Payouts & Config', 'Full Edit', 'View Scoped Summary'],
                ].map(([mod, adminPerm, fleetPerm]) => (
                  <tr key={mod}>
                    <td className="py-3 px-3 font-semibold text-[#202822]">{mod}</td>
                    <td className="py-3 px-3 text-[#269B68] font-medium">{adminPerm}</td>
                    <td className="py-3 px-3 text-[#69756D]">{fleetPerm}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

/* =========================================================================
 * 11. SETTINGS & INTEGRATIONS MODULE (Deep-linkable + Live Persistence)
 * ========================================================================= */
export function AdminSettingsSection({
  snapshot,
  panel,
  onChangePanel,
  onSaveSettings,
  isSaving,
}: {
  snapshot: AdminDashboardSnapshot;
  panel: 'overview' | 'general' | 'business' | 'operations' | 'notifications' | 'security' | 'integrations';
  onChangePanel: (
    p: 'overview' | 'general' | 'business' | 'operations' | 'notifications' | 'security' | 'integrations'
  ) => void;
  onSaveSettings: (
    settings: AdminDashboardSnapshot['settings'],
    maxActiveOrdersPerRider?: number
  ) => Promise<void>;
  isSaving: boolean;
}) {
  const [draft, setDraft] = useState(snapshot.settings);
  const [maxActiveOrdersDraft, setMaxActiveOrdersDraft] = useState(
    snapshot.pricing.maxActiveOrdersPerRider || 3
  );

  useEffect(() => {
    setDraft(snapshot.settings);
    setMaxActiveOrdersDraft(snapshot.pricing.maxActiveOrdersPerRider || 3);
  }, [snapshot.settings, snapshot.pricing.maxActiveOrdersPerRider]);

  const cards = [
    { id: 'general' as const, title: 'General', desc: 'Platform name, support contacts & timezone', icon: Settings },
    { id: 'business' as const, title: 'Business Profile', desc: 'Legal entity, currency (₦ NGN) & payout cadence', icon: Building2 },
    { id: 'operations' as const, title: 'Operations', desc: 'Auto-dispatch radius, PIN & POD requirements', icon: Sliders },
    { id: 'notifications' as const, title: 'Notifications', desc: 'SOS alerts, KYC queue & dispute notifications', icon: Bell },
    { id: 'security' as const, title: 'Security', desc: 'Admin 2FA policy, password length & session timeout', icon: Lock },
    { id: 'integrations' as const, title: 'Integrations', desc: 'Live status of MongoDB, Redis, Google Maps, Paystack & Resend', icon: Plug },
  ];

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveSettings(
      draft,
      Math.max(1, Math.min(10, Math.round(Number(maxActiveOrdersDraft) || 3)))
    );
  };

  return (
    <div className="space-y-6" data-testid="admin-settings-section">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight text-[#202822]">Settings</h1>
          <p className="text-xs text-[#69756D]">
            Platform configuration &amp; live third-party infrastructure integrations
          </p>
        </div>
        {panel !== 'overview' && (
          <button
            type="button"
            onClick={() => onChangePanel('overview')}
            className="h-9 px-3.5 rounded-lg border border-[#E5EAE6] bg-white hover:bg-[#F5F7F5] text-xs font-medium text-[#202822] flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Settings Overview</span>
          </button>
        )}
      </div>

      {panel === 'overview' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {cards.map((c) => {
            const Icon = c.icon;
            return (
              <div
                key={c.id}
                className="bg-white border border-[#E5EAE6] rounded-xl p-5 flex flex-col justify-between space-y-4"
              >
                <div className="flex items-start gap-3">
                  <span className="w-10 h-10 rounded-lg bg-[#FDF0EA] text-[#C64B16] flex items-center justify-center shrink-0">
                    <Icon className="w-5 h-5" />
                  </span>
                  <div>
                    <h2 className="text-sm font-semibold text-[#202822]">{c.title}</h2>
                    <p className="text-xs text-[#69756D] mt-1">{c.desc}</p>
                  </div>
                </div>
                <button
                  type="button"
                  data-testid={`settings-card-${c.id}`}
                  onClick={() => onChangePanel(c.id)}
                  className="text-xs font-semibold text-[#C64B16] hover:underline text-left cursor-pointer"
                >
                  Review {c.title} →
                </button>
              </div>
            );
          })}
        </div>
      )}

      {panel === 'integrations' && (
        <div
          className="bg-white border border-[#E5EAE6] rounded-xl p-5 space-y-4"
          data-testid="settings-integrations-panel"
        >
          <h2 className="text-base font-semibold text-[#202822]">Live Infrastructure Integrations</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {snapshot.integrations.map((intg) => (
              <div
                key={intg.id}
                className="p-4 rounded-xl border border-[#E5EAE6] bg-[#F8FAF8] flex items-center justify-between gap-3"
              >
                <div>
                  <p className="text-xs font-semibold text-[#202822]">{intg.name}</p>
                  <p className="text-[11px] text-[#69756D]">
                    {intg.category} • {intg.details}
                  </p>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                    intg.configured
                      ? 'bg-[#EAF7F1] text-[#269B68]'
                      : 'bg-[#FDF6E9] text-[#B87A14]'
                  }`}
                >
                  {intg.configured ? 'Connected' : 'Fallback'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {panel !== 'overview' && panel !== 'integrations' && (
        <form
          onSubmit={handleSave}
          className="bg-white border border-[#E5EAE6] rounded-xl p-6 space-y-5"
          data-testid={`settings-panel-${panel}`}
        >
          {panel === 'general' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="cfg-platform-name" className="block text-xs font-semibold text-[#202822] mb-1">
                  Platform Name
                </label>
                <input
                  id="cfg-platform-name"
                  name="platformName"
                  type="text"
                  value={draft.general.platformName}
                  onChange={(e) =>
                    setDraft({ ...draft, general: { ...draft.general, platformName: e.target.value } })
                  }
                  className="w-full h-10 px-3 rounded-lg border border-[#E5EAE6] text-xs"
                />
              </div>
              <div>
                <label htmlFor="cfg-support-email" className="block text-xs font-semibold text-[#202822] mb-1">
                  Support Email
                </label>
                <input
                  id="cfg-support-email"
                  name="supportEmail"
                  type="email"
                  value={draft.general.supportEmail}
                  onChange={(e) =>
                    setDraft({ ...draft, general: { ...draft.general, supportEmail: e.target.value } })
                  }
                  className="w-full h-10 px-3 rounded-lg border border-[#E5EAE6] text-xs"
                />
              </div>
              <div>
                <label htmlFor="cfg-support-phone" className="block text-xs font-semibold text-[#202822] mb-1">
                  Support Phone
                </label>
                <input
                  id="cfg-support-phone"
                  name="supportPhone"
                  type="tel"
                  value={draft.general.supportPhone}
                  onChange={(e) =>
                    setDraft({ ...draft, general: { ...draft.general, supportPhone: e.target.value } })
                  }
                  className="w-full h-10 px-3 rounded-lg border border-[#E5EAE6] text-xs"
                />
              </div>
              <div>
                <label htmlFor="cfg-timezone" className="block text-xs font-semibold text-[#202822] mb-1">
                  Timezone
                </label>
                <select
                  id="cfg-timezone"
                  name="timezone"
                  value={draft.general.timezone}
                  onChange={(e) =>
                    setDraft({ ...draft, general: { ...draft.general, timezone: e.target.value } })
                  }
                  className="w-full h-10 px-3 rounded-lg border border-[#E5EAE6] bg-white text-xs"
                >
                  {Array.from(
                    new Set([
                      draft.general.timezone,
                      'Africa/Lagos (WAT)',
                      'UTC',
                      'Africa/Accra (GMT)',
                      'Africa/Nairobi (EAT)',
                    ])
                  )
                    .filter(Boolean)
                    .map((tz) => (
                      <option key={tz} value={tz}>
                        {tz}
                      </option>
                    ))}
                </select>
              </div>
            </div>
          )}

          {panel === 'business' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="cfg-entity-name" className="block text-xs font-semibold text-[#202822] mb-1">
                  Legal Entity Name
                </label>
                <input
                  id="cfg-entity-name"
                  name="legalEntityName"
                  type="text"
                  value={draft.business.legalEntityName}
                  onChange={(e) =>
                    setDraft({ ...draft, business: { ...draft.business, legalEntityName: e.target.value } })
                  }
                  className="w-full h-10 px-3 rounded-lg border border-[#E5EAE6] text-xs"
                />
              </div>
              <div>
                <label htmlFor="cfg-currency" className="block text-xs font-semibold text-[#202822] mb-1">
                  Settlement Currency
                </label>
                <select
                  id="cfg-currency"
                  name="settlementCurrency"
                  value={draft.business.currency}
                  onChange={(e) =>
                    setDraft({ ...draft, business: { ...draft.business, currency: e.target.value } })
                  }
                  className="w-full h-10 px-3 rounded-lg border border-[#E5EAE6] bg-white text-xs"
                >
                  {Array.from(new Set([draft.business.currency, 'NGN (₦)', 'USD ($)', 'GBP (£)']))
                    .filter(Boolean)
                    .map((curr) => (
                      <option key={curr} value={curr}>
                        {curr}
                      </option>
                    ))}
                </select>
              </div>
              <div className="md:col-span-2">
                <label htmlFor="cfg-payout-cadence" className="block text-xs font-semibold text-[#202822] mb-1">
                  Payout Cadence
                </label>
                <select
                  id="cfg-payout-cadence"
                  name="payoutCadence"
                  value={draft.business.payoutCadence}
                  onChange={(e) =>
                    setDraft({ ...draft, business: { ...draft.business, payoutCadence: e.target.value } })
                  }
                  className="w-full h-10 px-3 rounded-lg border border-[#E5EAE6] bg-white text-xs"
                >
                  {Array.from(
                    new Set([
                      draft.business.payoutCadence,
                      'Instant & Weekly Monday Settlement',
                      'Daily @ 18:00 WAT',
                      'Instant (Paystack Transfer)',
                      'Weekly (Fridays)',
                      'Manual Admin Approval',
                    ])
                  )
                    .filter(Boolean)
                    .map((cadence) => (
                      <option key={cadence} value={cadence}>
                        {cadence}
                      </option>
                    ))}
                </select>
              </div>
            </div>
          )}

          {panel === 'operations' && (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="cfg-dispatch-radius" className="block font-semibold text-[#202822] mb-1">
                    Max Dispatch Radius (KM)
                  </label>
                  <input
                    id="cfg-dispatch-radius"
                    name="maxDispatchRadiusKm"
                    type="number"
                    min={1}
                    max={50}
                    value={draft.operations.maxDispatchRadiusKm}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        operations: { ...draft.operations, maxDispatchRadiusKm: Number(e.target.value) },
                      })
                    }
                    className="w-full h-10 px-3 rounded-lg border border-[#E5EAE6]"
                  />
                </div>
                <div>
                  <label htmlFor="cfg-max-active-orders" className="block font-semibold text-[#202822] mb-1">
                    Max Active Deliveries per Rider
                  </label>
                  <input
                    id="cfg-max-active-orders"
                    name="maxActiveOrdersPerRider"
                    type="number"
                    min={1}
                    max={10}
                    value={maxActiveOrdersDraft}
                    onChange={(e) => setMaxActiveOrdersDraft(Number(e.target.value))}
                    className="w-full h-10 px-3 rounded-lg border border-[#E5EAE6]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
                <label htmlFor="cfg-auto-assign" className="flex items-center gap-2 font-medium text-[#202822]">
                  <input
                    id="cfg-auto-assign"
                    name="autoAssignEnabled"
                    type="checkbox"
                    checked={draft.operations.autoAssignEnabled}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        operations: { ...draft.operations, autoAssignEnabled: e.target.checked },
                      })
                    }
                  />
                  <span>Auto-Assign Nearest Courier</span>
                </label>
                <label htmlFor="cfg-require-pin" className="flex items-center gap-2 font-medium text-[#202822]">
                  <input
                    id="cfg-require-pin"
                    name="requireDeliveryPin"
                    type="checkbox"
                    checked={draft.operations.requireDeliveryPin}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        operations: { ...draft.operations, requireDeliveryPin: e.target.checked },
                      })
                    }
                  />
                  <span>Require 4-digit Delivery PIN</span>
                </label>
                <label htmlFor="cfg-require-pod" className="flex items-center gap-2 font-medium text-[#202822]">
                  <input
                    id="cfg-require-pod"
                    name="requirePodPhoto"
                    type="checkbox"
                    checked={draft.operations.requirePodPhoto}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        operations: { ...draft.operations, requirePodPhoto: e.target.checked },
                      })
                    }
                  />
                  <span>Require Proof-of-Delivery Photo</span>
                </label>
              </div>
            </div>
          )}

          {panel === 'notifications' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <label htmlFor="cfg-sos-alerts" className="flex items-center gap-2 font-medium text-[#202822]">
                <input
                  id="cfg-sos-alerts"
                  name="sosAlertsEnabled"
                  type="checkbox"
                  checked={draft.notifications.sosAlertsEnabled}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      notifications: { ...draft.notifications, sosAlertsEnabled: e.target.checked },
                    })
                  }
                />
                <span>Real-time Rider SOS Alert Banner</span>
              </label>
              <label htmlFor="cfg-kyc-alerts" className="flex items-center gap-2 font-medium text-[#202822]">
                <input
                  id="cfg-kyc-alerts"
                  name="kycAlertsEnabled"
                  type="checkbox"
                  checked={draft.notifications.kycAlertsEnabled}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      notifications: { ...draft.notifications, kycAlertsEnabled: e.target.checked },
                    })
                  }
                />
                <span>Pending KYC Verification Alerts</span>
              </label>
              <label htmlFor="cfg-dispute-alerts" className="flex items-center gap-2 font-medium text-[#202822]">
                <input
                  id="cfg-dispute-alerts"
                  name="disputeAlertsEnabled"
                  type="checkbox"
                  checked={draft.notifications.disputeAlertsEnabled}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      notifications: { ...draft.notifications, disputeAlertsEnabled: e.target.checked },
                    })
                  }
                />
                <span>Order Dispute &amp; Incident Alerts</span>
              </label>
              <label htmlFor="cfg-email-digest" className="flex items-center gap-2 font-medium text-[#202822]">
                <input
                  id="cfg-email-digest"
                  name="emailDigestEnabled"
                  type="checkbox"
                  checked={draft.notifications.emailDigestEnabled}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      notifications: { ...draft.notifications, emailDigestEnabled: e.target.checked },
                    })
                  }
                />
                <span>Daily Operations Email Digest</span>
              </label>
            </div>
          )}

          {panel === 'security' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div>
                <label htmlFor="cfg-min-password-length" className="block font-semibold text-[#202822] mb-1">
                  Minimum Password Length
                </label>
                <input
                  id="cfg-min-password-length"
                  name="minPasswordLength"
                  type="number"
                  min={6}
                  max={32}
                  value={draft.security.minPasswordLength}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      security: { ...draft.security, minPasswordLength: Number(e.target.value) },
                    })
                  }
                  className="w-full h-10 px-3 rounded-lg border border-[#E5EAE6]"
                />
              </div>
              <div>
                <label htmlFor="cfg-session-timeout" className="block font-semibold text-[#202822] mb-1">
                  Session Timeout (Minutes)
                </label>
                <input
                  id="cfg-session-timeout"
                  name="sessionTimeoutMinutes"
                  type="number"
                  min={15}
                  max={1440}
                  value={draft.security.sessionTimeoutMinutes}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      security: { ...draft.security, sessionTimeoutMinutes: Number(e.target.value) },
                    })
                  }
                  className="w-full h-10 px-3 rounded-lg border border-[#E5EAE6]"
                />
              </div>
              <label htmlFor="cfg-require-2fa" className="flex items-center gap-2 pt-6 font-medium text-[#202822]">
                <input
                  id="cfg-require-2fa"
                  name="require2FAForAdmins"
                  type="checkbox"
                  checked={draft.security.require2FAForAdmins}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      security: { ...draft.security, require2FAForAdmins: e.target.checked },
                    })
                  }
                />
                <span>Enforce 2FA for Admin Accounts</span>
              </label>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-[#E5EAE6]">
            <button
              type="button"
              onClick={() => setDraft(snapshot.settings)}
              className="h-9 px-4 rounded-lg border border-[#E5EAE6] text-xs font-medium text-[#202822] cursor-pointer"
            >
              Discard changes
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="h-9 px-4 rounded-lg bg-[#C64B16] hover:bg-[#A83E12] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {isSaving ? 'Saving...' : 'Save changes'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

