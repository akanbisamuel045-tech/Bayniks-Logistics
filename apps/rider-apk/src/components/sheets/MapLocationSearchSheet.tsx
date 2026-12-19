import React, { useEffect, useState } from 'react';
import {
  BedDouble,
  Building2,
  Crosshair,
  Fuel,
  GraduationCap,
  Home,
  Landmark,
  MapPin,
  Pill,
  Plane,
  PlusSquare,
  Search,
  ShoppingBag,
  Star,
  Store,
  Utensils,
  X,
} from 'lucide-react';
import {
  CURATED_NIGERIA_PLACES,
  MapSearchPlace,
  RIDER_POI_CATEGORIES,
  RiderPlaceCategory,
  searchMapLocations,
} from '../../utils/locationSearch';
import type { LatLng } from '../../utils/routeGeometry';
import { playKeypadChime } from '../../utils/audioChimes';

export interface MapLocationSearchSheetProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectPlace: (place: MapSearchPlace) => void;
  onUseRealLocation: () => void;
  currentLocation?: LatLng;
}

function getRiderCategoryBadge(category?: RiderPlaceCategory): string | null {
  switch (category) {
    case 'office':
      return 'Office';
    case 'store':
      return 'Store';
    case 'hospital':
      return 'Hospital';
    case 'hotel':
      return 'Hotel';
    case 'fuel':
      return 'Fuel';
    case 'bank':
      return 'Bank';
    case 'restaurant':
      return 'Restaurant';
    case 'pharmacy':
      return 'Pharmacy';
    case 'mall':
      return 'Mall';
    case 'school':
      return 'School';
    case 'airport':
      return 'Airport';
    default:
      return null;
  }
}

function renderRiderCategoryIcon(category?: RiderPlaceCategory) {
  switch (category) {
    case 'home':
      return <Home size={16} className="text-[#FF5722]" />;
    case 'favourite':
      return <Star size={16} className="text-[#FF5722]" />;
    case 'office':
      return <Building2 size={16} className="text-[#FF5722]" />;
    case 'store':
      return <Store size={16} className="text-[#FF5722]" />;
    case 'hospital':
      return <PlusSquare size={16} className="text-[#FF5722]" />;
    case 'hotel':
      return <BedDouble size={16} className="text-[#FF5722]" />;
    case 'fuel':
      return <Fuel size={16} className="text-[#FF5722]" />;
    case 'bank':
      return <Landmark size={16} className="text-[#FF5722]" />;
    case 'restaurant':
      return <Utensils size={16} className="text-[#FF5722]" />;
    case 'pharmacy':
      return <Pill size={16} className="text-[#FF5722]" />;
    case 'mall':
      return <ShoppingBag size={16} className="text-[#FF5722]" />;
    case 'school':
      return <GraduationCap size={16} className="text-[#FF5722]" />;
    case 'airport':
      return <Plane size={16} className="text-[#FF5722]" />;
    default:
      return <MapPin size={16} className="text-[#18181B]" />;
  }
}

export const MapLocationSearchSheet: React.FC<MapLocationSearchSheetProps> = ({
  isOpen,
  onClose,
  onSelectPlace,
  onUseRealLocation,
  currentLocation,
}) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<MapSearchPlace[]>(CURATED_NIGERIA_PLACES);
  const [isSearching, setIsSearching] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setIsSearching(true);
    const timer = setTimeout(async () => {
      const hits = await searchMapLocations(query, currentLocation);
      if (!cancelled) {
        setResults(hits);
        setIsSearching(false);
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, isOpen, currentLocation]);

  if (!isOpen) return null;

  return (
    <div
      className="absolute inset-0 z-50 bg-white flex flex-col select-none animate-fadeIn text-[#18181B]"
      data-testid="map-location-search-sheet"
    >
      {/* Top Search Header */}
      <header className="px-4 pt-4 pb-3 border-b border-zinc-100 flex items-center gap-3 shrink-0 bg-white">
        <div className="flex-1 flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-[#F4F4F5] border border-zinc-200 focus-within:border-[#18181B]">
          <Search size={17} className="text-[#FF5722] shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search offices, stores, hospitals, hotels, streets..."
            data-testid="map-search-input"
            className="w-full bg-transparent text-[14px] font-medium text-[#18181B] placeholder:text-zinc-400 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="text-zinc-400 hover:text-[#18181B]"
            >
              <X size={15} />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close search"
          data-testid="map-search-close-btn"
          className="w-9 h-9 rounded-full bg-zinc-100 hover:bg-zinc-200 flex items-center justify-center text-[#18181B] shrink-0"
        >
          <X size={18} />
        </button>
      </header>

      {/* Quick POI Category Filter Chips */}
      <div
        data-testid="rider-poi-category-chips"
        className="px-4 py-2.5 border-b border-zinc-100 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0 bg-white"
      >
        {RIDER_POI_CATEGORIES.map((cat) => {
          const isActive =
            query.trim().toLowerCase() === cat.query.toLowerCase() ||
            query.trim().toLowerCase() === cat.label.toLowerCase();
          return (
            <button
              key={cat.id}
              type="button"
              data-testid={`rider-poi-chip-${cat.id}`}
              onClick={() => {
                playKeypadChime();
                setQuery(isActive ? '' : cat.query);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11.5px] font-bold whitespace-nowrap shrink-0 border transition cursor-pointer ${
                isActive
                  ? 'bg-[#18181B] text-white border-[#18181B]'
                  : 'bg-zinc-50 hover:bg-zinc-100 text-[#18181B] border-zinc-200'
              }`}
            >
              <span>{cat.label}</span>
            </button>
          );
        })}
      </div>

      {/* Current GPS Location Action */}
      <button
        type="button"
        onClick={() => {
          playKeypadChime();
          onUseRealLocation();
          onClose();
        }}
        data-testid="map-search-real-gps-btn"
        className="w-full px-5 py-3.5 border-b border-zinc-100 flex items-center gap-3.5 text-left hover:bg-zinc-50 active:bg-zinc-100 transition-colors"
      >
        <span className="w-9 h-9 rounded-full bg-[#18181B] text-[#FF5722] flex items-center justify-center shrink-0">
          <Crosshair size={17} />
        </span>
        <div>
          <p className="text-[14.5px] font-bold text-[#18181B]">Use my real current location</p>
          <p className="text-[12px] text-zinc-500">Sync map directly to live device GPS</p>
        </div>
      </button>

      {/* Search Results & Saved Home/Favourite Places */}
      <div className="flex-1 overflow-y-auto divide-y divide-zinc-100">
        {isSearching && query.trim().length >= 2 && (
          <div className="px-5 py-3 text-[12px] text-zinc-400 font-medium">
            Searching offices, stores, hospitals, hotels &amp; streets...
          </div>
        )}

        {results.length === 0 ? (
          <div className="px-5 py-10 text-center text-[13.5px] text-zinc-400">
            No matching locations found for "{query}"
          </div>
        ) : (
          results.map((place) => {
            const badge = getRiderCategoryBadge(place.category);
            return (
              <button
                key={place.id}
                type="button"
                onClick={() => {
                  playKeypadChime();
                  onSelectPlace(place);
                  onClose();
                }}
                data-testid={`map-search-result-${place.id}`}
                className="w-full px-5 py-3.5 flex items-center gap-3.5 text-left hover:bg-zinc-50 active:bg-zinc-100 transition-colors"
              >
                <span className="w-9 h-9 rounded-full bg-[#F4F4F5] text-[#18181B] flex items-center justify-center shrink-0">
                  {renderRiderCategoryIcon(place.category)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <p className="text-[14.5px] font-semibold text-[#18181B] truncate">
                      {place.label}
                    </p>
                    {badge && (
                      <span className="px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-700 text-[10px] font-bold shrink-0">
                        {badge}
                      </span>
                    )}
                  </div>
                  <p className="text-[12.5px] text-zinc-500 truncate mt-0.5">{place.address}</p>
                </div>
                {typeof place.distanceKm === 'number' && Number.isFinite(place.distanceKm) && (
                  <span className="text-[11px] font-bold text-zinc-500 whitespace-nowrap shrink-0">
                    {place.distanceKm < 1 ? '<1 km' : `${place.distanceKm.toFixed(1)} km`}
                  </span>
                )}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
};

export default MapLocationSearchSheet;
