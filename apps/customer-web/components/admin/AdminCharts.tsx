'use client';

import React from 'react';
import { formatCompactNaira, formatNairaFromKobo } from './adminTypes';

export interface TrendPoint {
  label: string;
  grossKobo: number;
  netKobo: number;
  payoutKobo: number;
  count: number;
}

function niceAxisMax(maxValue: number): number {
  if (maxValue <= 0) return 100000;
  const mag = Math.pow(10, Math.floor(Math.log10(maxValue)));
  const norm = maxValue / mag;
  const nice = norm <= 1.5 ? 1.5 : norm <= 2 ? 2 : norm <= 3 ? 3 : norm <= 5 ? 5 : 10;
  return Math.ceil(nice * mag);
}

/**
 * Responsive SVG Area/Line Chart with proper aspect ratio (never distorts labels or points).
 */
export function RevenueTrendChart({
  data,
  metric = 'grossKobo',
}: {
  data: TrendPoint[];
  metric?: 'grossKobo' | 'netKobo' | 'payoutKobo';
}) {
  const safeData = data.length > 0 ? data : [{ label: 'Today', grossKobo: 0, netKobo: 0, payoutKobo: 0, count: 0 }];
  const values = safeData.map((d) => d[metric]);
  const rawMax = Math.max(...values, 0);
  const maxVal = niceAxisMax(rawMax);
  const ticks = [0, Math.round(maxVal / 3), Math.round((maxVal * 2) / 3), maxVal];

  const width = 560;
  const height = 210;
  const padL = 56;
  const padR = 18;
  const padT = 18;
  const padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const points = safeData.map((d, idx) => {
    const x =
      safeData.length === 1 ? padL + plotW / 2 : padL + (idx / (safeData.length - 1)) * plotW;
    const y = padT + plotH - (d[metric] / maxVal) * plotH;
    return { x, y, ...d };
  });

  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L ${points[points.length - 1]!.x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${points[0]!.x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;

  return (
    <div className="w-full" data-testid="admin-revenue-trend-chart">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="xMidYMid meet"
        className="w-full h-auto overflow-visible"
        role="img"
        aria-label="Revenue trend chart"
      >
        <defs>
          <linearGradient id="bayniksAdminArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#C64B16" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#C64B16" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {ticks.map((tick) => {
          const y = padT + plotH - (tick / maxVal) * plotH;
          return (
            <g key={tick}>
              <line x1={padL} x2={width - padR} y1={y} y2={y} stroke="#E5EAE6" strokeDasharray="3 3" />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                fontSize="10"
                fontWeight="500"
                fill="#69756D"
              >
                {formatCompactNaira(tick)}
              </text>
            </g>
          );
        })}

        <path d={areaPath} fill="url(#bayniksAdminArea)" />
        <path d={linePath} fill="none" stroke="#C64B16" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />

        {points.map((pt, i) => (
          <g key={i}>
            <circle cx={pt.x} cy={pt.y} r="4" fill="#FFFFFF" stroke="#C64B16" strokeWidth="2.2" />
            <title>{`${pt.label}: ${formatNairaFromKobo(pt[metric])}`}</title>
            <text
              x={pt.x}
              y={height - 8}
              textAnchor="middle"
              fontSize="10"
              fontWeight="500"
              fill="#69756D"
            >
              {pt.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

/**
 * Grouped Cashflow Bar Chart (Money In vs Rider Payouts) with clean rounded ticks.
 */
export function CashflowGroupedBarChart({ data }: { data: TrendPoint[] }) {
  const safeData = data.length > 0 ? data : [{ label: 'Today', grossKobo: 0, netKobo: 0, payoutKobo: 0, count: 0 }];
  const rawMax = Math.max(...safeData.flatMap((d) => [d.grossKobo, d.payoutKobo]), 0);
  const maxVal = niceAxisMax(rawMax);
  const ticks = [0, Math.round(maxVal / 2), maxVal];

  const width = 560;
  const height = 210;
  const padL = 56;
  const padR = 16;
  const padT = 18;
  const padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const groupW = plotW / safeData.length;
  const barW = Math.min(18, Math.max(8, groupW * 0.28));

  return (
    <div className="w-full space-y-2.5" data-testid="admin-cashflow-bar-chart">
      <div
        data-testid="cashflow-chart-legend"
        className="flex flex-wrap items-center gap-4 text-[11px] font-medium text-[#354139]"
      >
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-[#269B68]" />
          <span>Money Received (Paid Orders)</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-[#C64B16]" />
          <span>Rider Payouts Disbursed</span>
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="xMidYMid meet"
        className="w-full h-auto"
        role="img"
        aria-label="Money in versus money out chart"
      >
        {ticks.map((tick) => {
          const y = padT + plotH - (tick / maxVal) * plotH;
          return (
            <g key={tick}>
              <line x1={padL} x2={width - padR} y1={y} y2={y} stroke="#E5EAE6" strokeDasharray="3 3" />
              <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="10" fill="#69756D">
                {formatCompactNaira(tick)}
              </text>
            </g>
          );
        })}

        {safeData.map((d, idx) => {
          const cx = padL + groupW * idx + groupW / 2;
          const hIn = (d.grossKobo / maxVal) * plotH;
          const hOut = (d.payoutKobo / maxVal) * plotH;
          return (
            <g key={d.label}>
              <rect
                x={cx - barW - 2}
                y={padT + plotH - hIn}
                width={barW}
                height={Math.max(2, hIn)}
                rx="4"
                fill="#269B68"
              >
                <title>{`Money In (${d.label}): ${formatNairaFromKobo(d.grossKobo)}`}</title>
              </rect>
              <rect
                x={cx + 2}
                y={padT + plotH - hOut}
                width={barW}
                height={Math.max(2, hOut)}
                rx="4"
                fill="#C64B16"
              >
                <title>{`Rider Payouts (${d.label}): ${formatNairaFromKobo(d.payoutKobo)}`}</title>
              </rect>
              <text x={cx} y={height - 8} textAnchor="middle" fontSize="10" fill="#69756D">
                {d.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/**
 * Clean Donut Chart with generous inner radius so the center total never touches the ring.
 */
export function BreakdownDonutChart({
  segments,
  centerLabel,
  centerValue,
}: {
  segments: Array<{ label: string; value: number; color: string }>;
  centerLabel: string;
  centerValue: string;
}) {
  const total = segments.reduce((s, seg) => s + Math.max(0, seg.value), 0);
  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6">
      <div className="relative w-40 h-40 shrink-0 flex items-center justify-center">
        <svg viewBox="0 0 156 156" className="w-full h-full -rotate-90" role="img" aria-label={centerLabel}>
          <circle cx="78" cy="78" r={radius} fill="none" stroke="#F1F4F2" strokeWidth="14" />
          {total > 0 &&
            segments.map((seg) => {
              const pct = Math.max(0, seg.value) / total;
              const dash = pct * circumference;
              const el = (
                <circle
                  key={seg.label}
                  cx="78"
                  cy="78"
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth="14"
                  strokeDasharray={`${dash} ${circumference - dash}`}
                  strokeDashoffset={-offset}
                />
              );
              offset += dash;
              return el;
            })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-5 pointer-events-none">
          <span className="text-[10px] font-medium text-[#69756D] leading-tight">{centerLabel}</span>
          <span className="text-sm font-bold text-[#202822] tabular-nums mt-0.5">{centerValue}</span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-2.5">
        {segments.map((seg) => {
          const pct = total > 0 ? Math.round((seg.value / total) * 100) : 0;
          return (
            <div key={seg.label} className="flex items-center justify-between text-xs gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: seg.color }} />
                <span className="text-[#354139] font-medium truncate">{seg.label}</span>
              </div>
              <span className="font-semibold text-[#202822] tabular-nums shrink-0">{pct}%</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

