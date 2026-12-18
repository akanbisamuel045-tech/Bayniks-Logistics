/**
 * Top-down small motorcycle SVG builders for Customer & Admin maps.
 * Designed after crisp 2D overhead bike icons, styled in Bayniks Black + Atomic Orange.
 */

export interface TopDownBikeIconOptions {
  bodyColor?: string;
  accentColor?: string;
  boxColor?: string;
  bearing?: number;
  size?: number;
  haloColor?: string;
}

function escapeXmlAttr(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Returns an inline SVG string depicting a crisp top-down dispatch motorcycle facing north (0°),
 * rotated clockwise by `bearing`.
 */
export function buildTopDownBikeSvg({
  bodyColor = '#18181B',
  accentColor = '#FF5722',
  boxColor,
  bearing = 0,
  size = 34,
  haloColor,
}: TopDownBikeIconOptions = {}): string {
  const rot = Number.isFinite(bearing) ? bearing : 0;
  const resolvedBox = boxColor || accentColor;
  const half = size / 2;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 36 36">
    ${
      haloColor
        ? `<circle cx="18" cy="18" r="16" fill="${haloColor}" fill-opacity="0.16" stroke="${haloColor}" stroke-width="1.5"/>`
        : ''
    }
    <g transform="rotate(${rot} 18 18)">
      <!-- Drop shadow -->
      <ellipse cx="18" cy="19.5" rx="6.5" ry="12" fill="#000000" fill-opacity="0.18"/>
      <!-- Front & rear tires -->
      <rect x="16.2" y="3" width="3.6" height="7" rx="1.8" fill="#09090B"/>
      <rect x="16" y="25.5" width="4" height="7.5" rx="2" fill="#09090B"/>
      <!-- Handlebars & mirrors -->
      <path d="M10.5 11.5 Q18 9.2 25.5 11.5" fill="none" stroke="#18181B" stroke-width="2.4" stroke-linecap="round"/>
      <circle cx="10.2" cy="11.4" r="1.4" fill="${accentColor}"/>
      <circle cx="25.8" cy="11.4" r="1.4" fill="${accentColor}"/>
      <!-- Headlight -->
      <ellipse cx="18" cy="6.8" rx="2.1" ry="1.3" fill="#FEF08A" stroke="#18181B" stroke-width="0.7"/>
      <!-- Main chassis & fuel tank -->
      <rect x="14.2" y="10" width="7.6" height="12.5" rx="3.4" fill="${bodyColor}" stroke="#FFFFFF" stroke-width="1"/>
      <rect x="15.7" y="11.5" width="4.6" height="5" rx="2" fill="${accentColor}"/>
      <!-- Rider helmet -->
      <circle cx="18" cy="17.8" r="3.1" fill="#18181B" stroke="#FFFFFF" stroke-width="1.1"/>
      <path d="M15.8 16.4 Q18 15 20.2 16.4" fill="none" stroke="${accentColor}" stroke-width="1.2" stroke-linecap="round"/>
      <!-- Rear courier delivery box -->
      <rect x="13.5" y="21.5" width="9" height="7.5" rx="2.2" fill="${resolvedBox}" stroke="#FFFFFF" stroke-width="1.1"/>
      <line x1="15.2" y1="25.2" x2="20.8" y2="25.2" stroke="#FFFFFF" stroke-width="1" stroke-linecap="round" stroke-opacity="0.85"/>
    </g>
    <title>Dispatch Motorcycle (${half > 0 ? Math.round(rot) : 0}°)</title>
  </svg>`;
}

/**
 * Returns a Data URL SVG icon suitable for `google.maps.Marker({ icon: { url, scaledSize, anchor } })`.
 */
export function buildTopDownBikeDataUrl(options: TopDownBikeIconOptions = {}): string {
  const svg = buildTopDownBikeSvg(options);
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

/**
 * Admin "God's Eye" composite bike + plate label marker Data URL for Google Maps.
 */
export function buildAdminBikeWithLabelDataUrl(params: {
  plateNumber: string;
  speed: number;
  status: 'available' | 'busy' | 'offline';
  isMockLocation?: boolean;
  bearing?: number;
  isSelected?: boolean;
}): string {
  const accentColor = params.isMockLocation
    ? '#E11D48'
    : params.status === 'available'
    ? '#10B981'
    : params.status === 'busy'
    ? '#FF5722'
    : '#64748B';
  const strokeColor = params.isSelected ? '#0F172A' : '#CBD5E1';
  const rot = Number.isFinite(params.bearing) ? params.bearing! : 0;
  const label = escapeXmlAttr(`${params.plateNumber} (${params.speed}km/h)`);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="60" viewBox="0 0 128 60">
    <circle cx="64" cy="20" r="17" fill="${accentColor}" fill-opacity="0.16" stroke="${accentColor}" stroke-width="${params.isSelected ? 2 : 1.3}"/>
    <g transform="translate(46 2) rotate(${rot} 18 18)">
      <rect x="16.2" y="3" width="3.6" height="7" rx="1.8" fill="#09090B"/>
      <rect x="16" y="25.5" width="4" height="7.5" rx="2" fill="#09090B"/>
      <path d="M10.5 11.5 Q18 9.2 25.5 11.5" fill="none" stroke="#18181B" stroke-width="2.4" stroke-linecap="round"/>
      <ellipse cx="18" cy="6.8" rx="2" ry="1.2" fill="#FEF08A" stroke="#18181B" stroke-width="0.6"/>
      <rect x="14.2" y="10" width="7.6" height="12.5" rx="3.4" fill="#18181B" stroke="#FFFFFF" stroke-width="1"/>
      <rect x="15.7" y="11.5" width="4.6" height="5" rx="2" fill="${accentColor}"/>
      <circle cx="18" cy="17.8" r="3.1" fill="#18181B" stroke="#FFFFFF" stroke-width="1"/>
      <rect x="13.5" y="21.5" width="9" height="7.5" rx="2.2" fill="${accentColor}" stroke="#FFFFFF" stroke-width="1"/>
    </g>
    <rect x="8" y="40" width="112" height="17" rx="5" fill="#FFFFFF" fill-opacity="0.96" stroke="${strokeColor}" stroke-width="1.2"/>
    <text x="64" y="51.5" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace" font-size="9" font-weight="700" fill="#0F172A">${label}</text>
  </svg>`;

  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

