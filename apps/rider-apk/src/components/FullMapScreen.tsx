import React, { useState, useEffect, useCallback } from 'react';
import {
  ChevronLeft,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Navigation,
  Phone,
} from 'lucide-react';
import { useRiderStore } from '../store/riderStore';
import { openGoogleMapsNavigation } from '../utils/navigationDeepLink';
import { requestRealDeviceLocationWithDiagnostics } from '../utils/locationSearch';
import { BayniksLiveMap } from './map/BayniksLiveMap';
import { PinVerificationModal } from './PinVerificationModal';

export interface FullMapScreenProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenVerification?: (mode?: 'qr' | 'otp') => void;
}

export const FullMapScreen: React.FC<FullMapScreenProps> = ({
  isOpen,
  onClose,
  onOpenVerification,
}) => {
  const {
    riderStatus,
    tripPhase,
    activeOrder,
    riderName,
    plateNumber,
    advanceTripPhase,
    verifyPickupPin,
    verifyDeliveryPin,
    showToast,
    riderUser,
    simulationMode,
    currentLocation,
    currentBearing,
    setCurrentLocation,
    dispatchRadiusKm,
  } = useRiderStore();
  const [recenterNonce, setRecenterNonce] = useState(0);
  const [mapStyleMode, setMapStyleMode] = useState<'street' | 'satellite'>('street');
  const [zoomAction, setZoomAction] = useState<{ delta: number; nonce: number }>({ delta: 0, nonce: 0 });
  const [isPinModalOpen, setIsPinModalOpen] = useState(false);
  const [pinModalMode, setPinModalMode] = useState<'pickup' | 'dropoff'>('pickup');
  const [pinModalError, setPinModalError] = useState<string | null>(null);
  const [isPinSubmitting, setIsPinSubmitting] = useState(false);

  const displayName = riderName || riderUser?.fullName || (simulationMode ? 'Joseph Okon' : 'Active Courier');
  const displayPlate = plateNumber || riderUser?.plateNumber || (simulationMode ? 'BLT-4912' : '');

  const hasActiveDelivery = Boolean(activeOrder && tripPhase !== 'idle');
  const isOnline = riderStatus === 'available' || riderStatus === 'busy';

  const [isMinimized, setIsMinimized] = useState(false);

  const recenter = useCallback(
    (silent = false) => {
      setRecenterNonce((n) => n + 1);

      if (!silent) {
        void requestRealDeviceLocationWithDiagnostics().then((res) => {
          if (res.fix) {
            setCurrentLocation(
              { lat: res.fix.lat, lng: res.fix.lng },
              res.fix.heading,
              res.fix.speed,
              res.fix.accuracy
            );
            setRecenterNonce((n) => n + 1);
            showToast(
              res.fix.source === 'ip_approx'
                ? res.errorMessage || 'Approximate network location centered'
                : `GPS locked (±${Math.round(res.fix.accuracy ?? 20)}m)`
            );
          } else {
            showToast(
              res.errorMessage || `GPS centered on ${displayName}${displayPlate ? ` (${displayPlate})` : ''}`
            );
          }
        });
      }
    },
    [showToast, setCurrentLocation, displayName, displayPlate]
  );

  useEffect(() => {
    if (isOpen) {
      recenter(true);
    }
  }, [isOpen, recenter]);

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    const onHardwareBack = (e: Event) => {
      e.preventDefault();
      if (isPinModalOpen) {
        setPinModalError(null);
        setIsPinModalOpen(false);
      } else {
        onClose();
      }
    };
    window.addEventListener('bayniks:hardware-back', onHardwareBack);
    return () => window.removeEventListener('bayniks:hardware-back', onHardwareBack);
  }, [isOpen, isPinModalOpen, onClose]);

  const handleZoom = (delta: number) => {
    setZoomAction((prev) => ({ delta, nonce: prev.nonce + 1 }));
  };

  const handleMissionCta = async () => {
    if (!hasActiveDelivery) return;
    if (tripPhase === 'arriving_pickup') {
      await advanceTripPhase();
      showToast('Arrived at Pickup Location');
    } else if (tripPhase === 'at_pickup') {
      const ok = await advanceTripPhase();
      if (ok) {
        showToast('Package collected! In transit to receiver.');
      }
    } else if (tripPhase === 'in_transit') {
      await advanceTripPhase();
      showToast('Arrived at Drop-off Destination');
    } else if (tripPhase === 'at_dropoff') {
      setPinModalError(null);
      setPinModalMode('dropoff');
      setIsPinModalOpen(true);
      void onOpenVerification;
    }
  };

  const handleExternalNavigation = () => {
    const isPickupPhase = tripPhase === 'arriving_pickup' || tripPhase === 'at_pickup';
    const target = isPickupPhase
      ? {
          lat: activeOrder?.pickup?.location?.lat || 6.5158,
          lng: activeOrder?.pickup?.location?.lng || 3.3718,
          address: activeOrder?.pickup?.address || 'Pickup Location',
        }
      : {
          lat: activeOrder?.stops?.[0]?.dropoffLocation?.lat || 6.4281,
          lng: activeOrder?.stops?.[0]?.dropoffLocation?.lng || 3.4219,
          address: activeOrder?.stops?.[0]?.dropoffAddress || 'Drop-off Destination',
        };
    openGoogleMapsNavigation(target.lat, target.lng, target.address);
    showToast('Handing off turn-by-turn navigation to Google Maps...');
  };

  const handleCallParty = () => {
    const phone =
      tripPhase === 'in_transit' || tripPhase === 'at_dropoff'
        ? activeOrder?.stops[0]?.recipientPhone || ''
        : activeOrder?.pickup.contactPhone || '';
    if (!phone) {
      showToast('Contact phone unavailable for this trip');
      return;
    }
    showToast(`Calling ${phone}...`);
    if (typeof window !== 'undefined') {
      window.location.href = `tel:${phone}`;
    }
  };

  if (!isOpen) return null;

  const pickupShort =
    activeOrder?.pickup?.address?.split(',')[0] ||
    (simulationMode ? 'Kuchi Empire' : 'Pickup Point');
  const dropoffShort =
    activeOrder?.stops?.[0]?.dropoffAddress?.split(',')[0] ||
    (simulationMode ? 'Victoria Island Towers' : 'Drop-off Destination');
  const contactPartyName =
    tripPhase === 'in_transit' || tripPhase === 'at_dropoff'
      ? activeOrder?.stops?.[0]?.recipientName || 'Recipient'
      : activeOrder?.pickup?.contactName || 'Sender';

  // Compute active puck coordinate on map based on mission step
  let puckLeft = '336px';
  let puckTop = '378px';
  let stepLabel = 'STEP 1 OF 4 • EN ROUTE TO PICKUP';
  let etaText = '1.1 km • 6 min';
  let ctaText = 'Arrived at Pickup →';

  if (hasActiveDelivery) {
    if (tripPhase === 'arriving_pickup') {
      puckLeft = '336px';
      puckTop = '378px';
      stepLabel = 'STEP 1 OF 4 • EN ROUTE TO PICKUP';
      etaText = '1.1 km • 6 min';
      ctaText = 'Arrived at Pickup →';
    } else if (tripPhase === 'at_pickup') {
      puckLeft = '322px';
      puckTop = '355px';
      stepLabel = `STEP 2 OF 4 • AT ${pickupShort.toUpperCase()} PICKUP`;
      etaText = 'At Pickup';
      ctaText = 'Start Delivery →';
    } else if (tripPhase === 'in_transit') {
      puckLeft = '432px';
      puckTop = '485px';
      stepLabel = 'STEP 3 OF 4 • IN TRANSIT TO DROP-OFF';
      etaText = `${activeOrder?.estimatedDistanceKm || 3.2} km`;
      ctaText = 'Arrived at Drop-off →';
    } else if (tripPhase === 'at_dropoff') {
      puckLeft = '495px';
      puckTop = '698px';
      stepLabel = 'STEP 4 OF 4 • HANDOVER VERIFICATION';
      etaText = 'At Drop-off';
      ctaText = 'Verify PIN & POD →';
    }
  }

  return (
    <div
      id="fullMapScreen"
      className="full-map-screen"
      role="dialog"
      aria-modal="true"
      aria-label="Full View Lagos Radar Map"
      data-testid="full-map-screen"
    >
      {/* Clean Minimal Floating Top Controls: Back + Live Map / Satellite Switcher */}
      <div className="absolute top-3 left-3 right-3 z-20 flex items-center justify-between pointer-events-none">
        <button
          type="button"
          className="full-map-back-btn pointer-events-auto shadow-md"
          style={{ backgroundColor: '#FFFFFF', color: '#18181B', borderColor: '#E4E4E7' }}
          onClick={onClose}
          data-testid="full-map-back-btn"
          aria-label="Back to cockpit"
        >
          <ChevronLeft size={16} strokeWidth={2.5} />
          <span>Back</span>
        </button>

        <div
          className="pointer-events-auto inline-flex items-center p-1 rounded-full bg-white/95 backdrop-blur-md border border-zinc-200 shadow-md"
          data-testid="full-map-style-toggle"
          role="group"
          aria-label="Map style switcher"
        >
          <button
            type="button"
            onClick={() => setMapStyleMode('street')}
            data-testid="full-map-style-street"
            className={`px-3 py-1.5 rounded-full text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
              mapStyleMode === 'street'
                ? 'bg-[#18181B] text-white'
                : 'text-zinc-600 hover:text-[#18181B]'
            }`}
          >
            {mapStyleMode === 'street' && <span className="w-1.5 h-1.5 rounded-full bg-[#FF5722]" />}
            <span>Live Map</span>
          </button>
          <button
            type="button"
            onClick={() => setMapStyleMode('satellite')}
            data-testid="full-map-style-satellite"
            className={`px-3 py-1.5 rounded-full text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
              mapStyleMode === 'satellite'
                ? 'bg-[#18181B] text-white'
                : 'text-zinc-600 hover:text-[#18181B]'
            }`}
          >
            {mapStyleMode === 'satellite' && <span className="w-1.5 h-1.5 rounded-full bg-[#FF5722]" />}
            <span>Satellite</span>
          </button>
        </div>
      </div>

      {/* Floating Right-Side Interactive Map Controls (+, -, GPS Lock) */}
      <div className="full-map-controls" aria-label="Map Controls">
        <button
          type="button"
          className="full-map-fab"
          onClick={() => handleZoom(1)}
          title="Zoom In"
          aria-label="Zoom In"
          data-testid="full-map-zoom-in"
        >
          +
        </button>
        <button
          type="button"
          className="full-map-fab"
          onClick={() => handleZoom(-1)}
          title="Zoom Out"
          aria-label="Zoom Out"
          data-testid="full-map-zoom-out"
        >
          −
        </button>
        <button
          type="button"
          className="full-map-fab"
          onClick={() => recenter(false)}
          title="GPS Lock & Recenter"
          aria-label="GPS Lock"
          data-testid="full-map-recenter-btn"
        >
          <Crosshair size={18} strokeWidth={2.3} />
        </button>
      </div>

      {/* Interactive Real Dual-Engine Map (Pan & Pinch-Zoom Directly Handled by Map Engine) */}
      <div id="fullMapViewport" className="full-map-viewport">
        <BayniksLiveMap
          riderLocation={currentLocation}
          riderBearing={currentBearing}
          riderLabel={`${displayName}${displayPlate ? ` • ${displayPlate}` : ''}`}
          pickupLocation={hasActiveDelivery ? activeOrder?.pickup?.location || { lat: 6.5165, lng: 3.3855 } : undefined}
          pickupLabel={hasActiveDelivery ? `Pickup: ${pickupShort}` : undefined}
          dropoffLocation={hasActiveDelivery ? activeOrder?.stops?.[0]?.dropoffLocation || { lat: 6.4281, lng: 3.4219 } : undefined}
          dropoffLabel={hasActiveDelivery ? `Drop-off: ${dropoffShort}` : undefined}
          routeOrigin={hasActiveDelivery ? activeOrder?.pickup?.location || { lat: 6.5165, lng: 3.3855 } : undefined}
          routeTarget={hasActiveDelivery ? activeOrder?.stops?.[0]?.dropoffLocation || { lat: 6.4281, lng: 3.4219 } : undefined}
          showRadar={isOnline && !hasActiveDelivery}
          radarRadiusKm={dispatchRadiusKm || 4}
          showSurgeZones={false}
          zoom={hasActiveDelivery ? 13.5 : 14}
          recenterNonce={recenterNonce}
          mapStyleMode={mapStyleMode}
          zoomAction={zoomAction}
          testId="full-map-live-canvas"
          className="absolute inset-0"
        />

        {/* Screen-reader / DOM status badge for active rider */}
        <div
          id="fullMapRiderPuck"
          className="full-map-rider-puck opacity-0 pointer-events-none"
          style={{ left: puckLeft, top: puckTop }}
          data-testid="full-map-rider-puck"
        >
          <div className="rider-puck-tag">
            {displayName}{displayPlate ? ` • ${displayPlate}` : ''}
          </div>
        </div>
      </div>

      {/* Active Delivery Bottom Card (Shown ONLY during an active trip) */}
      {hasActiveDelivery && (
        <div
          id="fullMapBottomCard"
          className={`full-map-bottom-card ${isMinimized ? 'minimized' : ''}`}
          data-testid="full-map-bottom-card"
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
              <span id="fmStatusChip" className="live-chip">
                <span className="live-chip-dot" /> {activeOrder?.trackingCode || '#BF-48291'} Live
              </span>
              <span
                id="fmSummaryHeadline"
                style={{
                  fontSize: '12px',
                  fontWeight: 800,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                Active Delivery Corridor
              </span>
            </div>

            <button
              type="button"
              id="fmCollapseBtn"
              className="chevron-pill-btn"
              onClick={() => setIsMinimized(!isMinimized)}
              title={isMinimized ? 'Expand card' : 'Minimize card'}
              aria-label="Toggle Bottom Card"
              data-testid="full-map-collapse-btn"
            >
              {isMinimized ? <ChevronUp size={15} strokeWidth={2.5} /> : <ChevronDown size={15} strokeWidth={2.5} />}
            </button>
          </div>

          {!isMinimized && (
            <div id="fmCardExpandedBody" style={{ marginTop: '10px' }}>
              <div id="fmActiveMissionBody">
                <div
                  className="sub-card"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                    padding: '9px 11px',
                    marginBottom: '10px',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <span className="micro-label" id="fmMissionStepLabel">
                      {stepLabel}
                    </span>
                    <div
                      style={{
                        fontSize: '12px',
                        fontWeight: 800,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                      id="fmMissionRouteLabel"
                    >
                      {pickupShort} → {dropoffShort}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <span
                      className="tabular-num"
                      style={{ fontSize: '13px', color: '#FF5722' }}
                      id="fmMissionEta"
                    >
                      {etaText}
                    </span>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr', gap: '6px' }}>
                  <button
                    type="button"
                    className="btn-orange-xl"
                    style={{ height: '46px', fontSize: '11px', padding: '0 6px' }}
                    onClick={handleMissionCta}
                    data-testid="full-map-mission-cta"
                  >
                    <span id="fmMissionCtaText">{ctaText}</span>
                  </button>
                  <button
                    type="button"
                    className="btn-neutral-xl"
                    style={{ height: '46px', fontSize: '11px', padding: '0 6px' }}
                    onClick={handleExternalNavigation}
                    data-testid="full-map-external-nav-btn"
                  >
                    <Navigation size={13} className="inline mr-1" />
                    <span>Navigate</span>
                  </button>
                  <button
                    type="button"
                    className="btn-neutral-xl"
                    style={{ height: '46px', fontSize: '11px', padding: '0 6px' }}
                    onClick={handleCallParty}
                    data-testid="full-map-call-btn"
                  >
                    <Phone size={13} className="inline mr-1" />
                    <span>Call</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      <PinVerificationModal
        isOpen={isPinModalOpen}
        mode={pinModalMode}
        stopSequenceNumber={1}
        recipientName={contactPartyName}
        isSubmitting={isPinSubmitting}
        errorMessage={pinModalError}
        onClearError={() => setPinModalError(null)}
        onClose={() => {
          setPinModalError(null);
          setIsPinModalOpen(false);
        }}
        onSubmitPickupPin={async (pin) => {
          setPinModalError(null);
          setIsPinSubmitting(true);
          try {
            const res = await verifyPickupPin(pin);
            if (res.success) {
              setIsPinModalOpen(false);
              showToast('Pickup PIN verified. Trip started toward drop-off.');
              return true;
            }
            setPinModalError(res.error || 'Invalid sender pickup PIN.');
            return false;
          } finally {
            setIsPinSubmitting(false);
          }
        }}
        onSubmitDeliveryPinAndPod={async (pin, photoDataUrl, byteSize) => {
          setPinModalError(null);
          setIsPinSubmitting(true);
          try {
            const res = await verifyDeliveryPin(pin, photoDataUrl, byteSize, 1);
            if (res.success) {
              setIsPinModalOpen(false);
              showToast('Delivery PIN & POD verified.');
              return true;
            }
            setPinModalError(res.error || 'Delivery verification failed.');
            return false;
          } finally {
            setIsPinSubmitting(false);
          }
        }}
      />
    </div>
  );
};
