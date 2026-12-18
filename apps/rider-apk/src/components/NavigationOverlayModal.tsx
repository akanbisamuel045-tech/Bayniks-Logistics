import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Compass,
  CornerUpLeft,
  CornerUpRight,
  ExternalLink,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { playKeypadChime } from '../utils/audioChimes';
import { useRiderStore, resolveApiBaseUrl } from '../store/riderStore';
import { BayniksLiveMap } from './map/BayniksLiveMap';
import {
  haversineMeters,
  NavigationRouteData,
  NavigationStep,
} from '../utils/routeGeometry';

export interface NavigationOverlayModalProps {
  isOpen: boolean;
  onClose: () => void;
  destinationAddress?: string;
  distanceText?: string;
  etaMins?: number;
}

function renderManeuverIcon(maneuver?: string) {
  const m = (maneuver || '').toLowerCase();
  if (m.includes('uturn')) return <RotateCcw size={22} strokeWidth={2.75} />;
  if (m.includes('left')) return <CornerUpLeft size={22} strokeWidth={2.75} />;
  if (m.includes('right')) return <CornerUpRight size={22} strokeWidth={2.75} />;
  return <ArrowUp size={22} strokeWidth={3} />;
}

export const NavigationOverlayModal: React.FC<NavigationOverlayModalProps> = ({
  isOpen,
  onClose,
  destinationAddress = '78 Airport Road, Warri 330102',
  distanceText = '170 m',
  etaMins = 1,
}) => {
  const { currentLocation, currentBearing, currentSpeed, activeOrder, tripPhase } = useRiderStore();
  const [navData, setNavData] = useState<NavigationRouteData | null>(null);
  const [isStepsOpen, setIsStepsOpen] = useState(false);
  const [isVoiceMuted, setIsVoiceMuted] = useState(true);
  const lastSpokenRef = useRef<string>('');

  const isDropoff = tripPhase === 'in_transit' || tripPhase === 'at_dropoff';
  const targetCoord = isDropoff
    ? activeOrder?.stops?.[0]?.dropoffLocation || { lat: 6.5655, lng: 3.368 }
    : activeOrder?.pickup?.location || { lat: 6.5882, lng: 3.3489 };

  const activeStepIndex = useMemo(() => {
    const steps = navData?.steps || [];
    if (steps.length === 0) return 0;
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < steps.length; i++) {
      const dist = haversineMeters(currentLocation, steps[i]!.startLocation);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    return bestIdx;
  }, [navData?.steps, currentLocation.lat, currentLocation.lng]);

  const currentStep: NavigationStep | null = navData?.steps?.[activeStepIndex] ?? null;
  const nextStep: NavigationStep | null = navData?.steps?.[activeStepIndex + 1] ?? null;

  useEffect(() => {
    if (!isOpen || isVoiceMuted || !currentStep?.instruction) return;
    if (lastSpokenRef.current === currentStep.instruction) return;
    lastSpokenRef.current = currentStep.instruction;
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(currentStep.instruction);
        utter.rate = 1.0;
        window.speechSynthesis.speak(utter);
      }
    } catch {
      // Ignore WebView speech errors
    }
  }, [isOpen, isVoiceMuted, currentStep?.instruction]);

  if (!isOpen) return null;

  const liveDistanceText = navData?.distanceText || distanceText;
  const liveEtaMins = navData?.durationMinutes ?? etaMins;
  const liveSpeedKmh = Math.max(0, Math.round(currentSpeed || 0));
  const googleMapsExternalUrl = `https://www.google.com/maps/dir/?api=1&origin=${currentLocation.lat},${currentLocation.lng}&destination=${targetCoord.lat},${targetCoord.lng}&travelmode=driving`;

  return (
    <div
      className="absolute inset-0 z-50 bg-[#18181B] text-white flex flex-col justify-between select-none animate-fadeIn"
      data-testid="navigation-overlay-modal"
    >
      {/* Top Turn-by-Turn Header in Black & Atomic Orange */}
      <div className="bg-[#18181B] px-4 py-3.5 shadow-lg border-b border-zinc-800">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#FF5722] text-white flex items-center justify-center shadow-md shrink-0">
              {renderManeuverIcon(currentStep?.maneuver)}
            </div>
            <div className="min-w-0">
              <div
                className="text-[15px] font-bold tracking-tight truncate"
                data-testid="nav-current-instruction"
              >
                {currentStep?.instruction || 'Follow road route'}
              </div>
              <div className="text-[11px] text-zinc-400 truncate max-w-[205px]">
                {currentStep?.distanceText ? `${currentStep.distanceText} • ` : ''}
                {nextStep?.instruction ? `Then: ${nextStep.instruction}` : `Towards ${destinationAddress}`}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsVoiceMuted((v) => !v)}
              className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                isVoiceMuted
                  ? 'bg-zinc-800 hover:bg-zinc-700 text-zinc-300'
                  : 'bg-[#FF5722] text-white'
              }`}
              aria-label={isVoiceMuted ? 'Enable Voice Guidance' : 'Mute Voice Guidance'}
            >
              {isVoiceMuted ? <VolumeX size={17} /> : <Volume2 size={17} />}
            </button>
            <button
              type="button"
              onClick={() => setIsStepsOpen((o) => !o)}
              className="px-2.5 h-9 rounded-full bg-zinc-800 hover:bg-zinc-700 flex items-center gap-1 text-[11px] font-bold text-white transition-colors cursor-pointer"
              aria-label="Toggle route steps"
            >
              <span>Steps</span>
              {isStepsOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
          </div>
        </div>

        {isStepsOpen && navData?.steps && navData.steps.length > 0 && (
          <div
            data-testid="nav-steps-drawer"
            className="mt-3 max-h-44 overflow-y-auto rounded-xl bg-zinc-900 border border-zinc-800 divide-y divide-zinc-800"
          >
            {navData.steps.slice(activeStepIndex).map((step, idx) => (
              <div key={`${idx}-${step.instruction}`} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                <span className="text-zinc-200 font-medium">{step.instruction}</span>
                <span className="text-[#FF5722] font-bold whitespace-nowrap">{step.distanceText}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Center Live Google Road Navigation Map Canvas */}
      <div className="relative flex-1 bg-[#F4F4F5] overflow-hidden">
        <BayniksLiveMap
          riderLocation={currentLocation}
          riderBearing={currentBearing}
          dropoffLocation={targetCoord}
          dropoffLabel={destinationAddress.split(',')[0]}
          routeOrigin={currentLocation}
          routeTarget={targetCoord}
          apiBaseUrl={resolveApiBaseUrl()}
          onNavigationDataChange={setNavData}
          zoom={16}
          pitch={52}
          testId="navigation-live-map"
        />

        {/* Floating Quick-Switch Bayniks Orb */}
        <button
          type="button"
          onClick={() => {
            playKeypadChime();
            onClose();
          }}
          className="absolute top-5 left-4 z-20 w-14 h-14 rounded-full bg-[#18181B] text-white font-bold text-xs flex flex-col items-center justify-center shadow-2xl border-2 border-[#FF5722] hover:scale-105 active:scale-95 transition-transform cursor-pointer"
          aria-label="Return to Bayniks App"
        >
          <span className="text-[11.5px] leading-tight font-black text-[#FF5722]">Bayniks</span>
          <span className="text-[8px] uppercase tracking-wider text-zinc-300">Return</span>
        </button>

        {/* Compass + Google Maps Launch */}
        <div className="absolute top-5 right-4 z-20 flex flex-col items-end gap-2">
          <div className="w-10 h-10 rounded-full bg-white shadow-md border border-zinc-200 text-[#18181B] flex items-center justify-center">
            <Compass size={19} className="text-[#FF5722]" />
          </div>
          <a
            href={googleMapsExternalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 rounded-full bg-[#18181B] text-white border border-zinc-700 shadow-lg text-[11px] font-bold flex items-center gap-1.5 hover:bg-zinc-800"
          >
            <span>Google Maps</span>
            <ExternalLink size={12} className="text-[#FF5722]" />
          </a>
        </div>
      </div>

      {/* Bottom Turn-by-Turn Card */}
      <div className="bg-white text-[#18181B] px-5 py-4 border-t border-zinc-200 flex items-center justify-between shadow-2xl">
        <div className="text-center pr-4 border-r border-zinc-200">
          <span className="block text-[22px] font-black leading-none" data-testid="nav-live-speed">
            {liveSpeedKmh}
          </span>
          <span className="block text-[10px] font-semibold text-zinc-400 uppercase mt-1">
            km/h
          </span>
        </div>

        <div className="flex-1 px-4 text-center">
          <div className="text-[16px] font-bold flex items-center justify-center gap-1.5">
            <span>{liveEtaMins} min</span>
            <span className="text-zinc-300">•</span>
            <span className="text-[#FF5722] font-bold">{liveDistanceText}</span>
          </div>
          <div className="text-[12px] text-zinc-500 truncate max-w-[190px] mx-auto mt-0.5">
            {destinationAddress}
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            playKeypadChime();
            onClose();
          }}
          className="w-10 h-10 rounded-full bg-zinc-100 hover:bg-zinc-200 flex items-center justify-center text-[#18181B] transition-colors cursor-pointer"
          aria-label="Exit Navigation"
        >
          <X size={19} />
        </button>
      </div>
    </div>
  );
};

export default NavigationOverlayModal;
