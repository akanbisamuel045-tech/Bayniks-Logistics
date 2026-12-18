import React, { useState } from 'react';
import { Check, Compass, Globe, Layers, Map as MapIcon, Moon } from 'lucide-react';
import {
  RIDER_MAP_STYLE_OPTIONS,
  RiderMapStyleId,
} from '../../utils/routeGeometry';
import { playKeypadChime } from '../../utils/audioChimes';

export interface RiderMapStyleSwitcherProps {
  value: RiderMapStyleId;
  onChange: (nextStyle: RiderMapStyleId) => void;
  buttonTestId?: string;
  menuTestId?: string;
  itemTestIdPrefix?: string;
  popoverPlacement?: 'up-left' | 'down-right';
  className?: string;
}

export const RiderMapStyleSwitcher: React.FC<RiderMapStyleSwitcherProps> = ({
  value,
  onChange,
  buttonTestId = 'map-switcher-button',
  menuTestId = 'map-style-menu',
  itemTestIdPrefix = 'rider-map-style',
  popoverPlacement = 'up-left',
  className = '',
}) => {
  const [isOpen, setIsOpen] = useState(false);

  const activeOption =
    RIDER_MAP_STYLE_OPTIONS.find((o) => o.id === value) || RIDER_MAP_STYLE_OPTIONS[0]!;

  const popoverPositionClass =
    popoverPlacement === 'down-right'
      ? 'top-full right-0 mt-2'
      : 'bottom-full left-0 mb-2';

  return (
    <div className={`relative flex flex-col ${popoverPlacement === 'down-right' ? 'items-end' : 'items-start'} ${className}`}>
      {isOpen && (
        <div
          role="menu"
          aria-label="Map styles"
          data-testid={menuTestId}
          className={`absolute ${popoverPositionClass} w-52 rounded-2xl bg-white border border-zinc-200 shadow-[0_12px_32px_rgba(0,0,0,0.18)] p-2 space-y-1 z-40`}
        >
          <div className="px-2.5 py-1 flex items-center justify-between border-b border-zinc-100 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
              Map Style
            </span>
            <span className="text-[10px] font-bold text-[#FF5722]">
              {activeOption.label}
            </span>
          </div>

          {RIDER_MAP_STYLE_OPTIONS.map((option) => {
            const isSelected = value === option.id;
            return (
              <button
                key={option.id}
                type="button"
                role="menuitemradio"
                aria-checked={isSelected}
                data-testid={`${itemTestIdPrefix}-${option.id}`}
                onClick={() => {
                  playKeypadChime();
                  onChange(option.id);
                  setIsOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left transition cursor-pointer ${
                  isSelected
                    ? 'bg-[#FF5722]/10 border border-[#FF5722] text-[#18181B]'
                    : 'border border-transparent hover:bg-zinc-50 text-[#18181B]'
                }`}
              >
                <span
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border border-zinc-200 ${option.swatchBg} ${
                    option.id === 'dark' || option.id === 'satellite'
                      ? 'text-white'
                      : 'text-[#18181B]'
                  }`}
                >
                  {option.id === 'osm' ? (
                    <Compass className="w-4 h-4" />
                  ) : option.id === 'satellite' ? (
                    <Globe className="w-4 h-4" />
                  ) : option.id === 'dark' ? (
                    <Moon className="w-4 h-4" />
                  ) : (
                    <MapIcon className="w-4 h-4" />
                  )}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold leading-tight">{option.label}</p>
                  <p className="text-[10px] text-zinc-500 truncate">{option.subtitle}</p>
                </div>
                {isSelected && <Check className="w-4 h-4 text-[#FF5722] shrink-0" />}
              </button>
            );
          })}
        </div>
      )}

      <button
        type="button"
        onClick={() => {
          playKeypadChime();
          setIsOpen((prev) => !prev);
        }}
        aria-label="Switch map style"
        aria-expanded={isOpen}
        data-testid={buttonTestId}
        className={`w-10 h-10 rounded-full shadow-md border flex items-center justify-center active:scale-95 transition cursor-pointer ${
          isOpen
            ? 'bg-[#18181B] text-white border-[#18181B]'
            : 'bg-white text-[#18181B] border-zinc-200 hover:border-[#FF5722]'
        }`}
      >
        <Layers className="w-4 h-4 stroke-[2.2]" />
      </button>
    </div>
  );
};

export default RiderMapStyleSwitcher;

