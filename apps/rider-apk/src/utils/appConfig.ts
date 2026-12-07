export const BAYNIKS_RIDER_APP_VERSION = 'v1.0.0';

export interface LagosZoneInfo {
  cityLabel: string;
  hubName: string;
  corridorDesc: string;
}

/** Resolves accurate Lagos dispatch zone label from live GPS coordinates. */
export function resolveLagosCorridorLabel(coords?: { lat?: number; lng?: number } | null): LagosZoneInfo {
  const lat = typeof coords?.lat === 'number' ? coords.lat : 6.5933;
  const lng = typeof coords?.lng === 'number' ? coords.lng : 3.3421;

  if (lat >= 6.565) {
    return {
      cityLabel: 'Ikeja • Lagos Mainland',
      hubName: 'Ikeja Hub • +₦850/drop',
      corridorDesc: 'High courier demand across Ikeja & Allen corridor',
    };
  }
  if (lat >= 6.485 && lng < 3.405) {
    return {
      cityLabel: 'Yaba • Lagos Mainland',
      hubName: 'Yaba Tech Hub • +₦1,250/drop',
      corridorDesc: 'High courier demand across Yaba & Third Mainland corridor',
    };
  }
  if (lat < 6.485 && lng >= 3.38) {
    return {
      cityLabel: 'Victoria Island / Lekki',
      hubName: 'VI Towers • +₦1,500/drop',
      corridorDesc: 'High courier demand across VI & Lekki Phase 1 corridor',
    };
  }
  return {
    cityLabel: 'Lagos Dispatch Zone',
    hubName: 'Lagos Metro Surge Active',
    corridorDesc: 'High courier demand across nearby Lagos corridors',
  };
}

