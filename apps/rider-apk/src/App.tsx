import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRiderStore, resolveWsUrl, RiderTab } from './store/riderStore';
import { nativeLifecycleService } from './services/nativeLifecycle.service';
import { registerDispatchPushNotifications } from './services/nativeDevice.service';
import { offlineTelemetryQueue } from './services/offlineTelemetryQueue.service';
import { io } from 'socket.io-client';
import { SOCKET_EVENTS, JobNewOffer, getOrderRoom } from '@logistics/shared-types';
import { MobileAppShell } from './components/MobileAppShell';
import { HeroEspressoCard } from './components/HeroEspressoCard';
import { AvailabilityBar } from './components/AvailabilityBar';
import { CenterMissionCard } from './components/CenterMissionCard';
import { NearbySurgeRadar } from './components/NearbySurgeRadar';
import { FullMapScreen } from './components/FullMapScreen';
import { DispatchOfferSheet } from './components/sheets/DispatchOfferSheet';
import { HandoverVerifySheet } from './components/sheets/HandoverVerifySheet';
import { RiderProfileScreen } from './components/RiderProfileScreen';
import { EditProfileModal } from './components/sheets/EditProfileModal';
import { DynamicDetailSheet, DynamicDetailSheetType } from './components/sheets/DynamicDetailSheet';
import { RiderLandingScreen } from './components/RiderLandingScreen';
import { RiderAuthModal } from './components/RiderAuthModal';
import { RiderKycScreen } from './components/RiderKycScreen';
import { RiderPendingReviewScreen } from './components/RiderPendingReviewScreen';
import { DeliveryHistoryScreen } from './components/DeliveryHistoryScreen';
import { RiderNavigationDrawer, DrawerNavTarget } from './components/RiderNavigationDrawer';
import { RiderCockpitMapHome } from './components/RiderCockpitMapHome';
import { RiderInboxScreen } from './components/RiderInboxScreen';
import { RiderSettingsScreen } from './components/RiderSettingsScreen';
import { DriverScoreActivityScreen } from './components/DriverScoreActivityScreen';
import { RiderEarningsDualScreen } from './components/RiderEarningsDualScreen';
import { RiderEarningsSheet } from './components/RiderEarningsSheet';
import { RiderSupportSheet } from './components/RiderSupportSheet';
import { VirtualDebtTopUpModal } from './components/sheets/VirtualDebtTopUpModal';
import { ScheduledOrdersSheet } from './components/sheets/ScheduledOrdersSheet';
import { RiderPortalPrivacyModal, InfoSheetMode } from './components/sheets/RiderPortalPrivacyModal';
import { DebtLockNoticeModal } from './components/sheets/DebtLockNoticeModal';
import { AccountStatusNoticeModal } from './components/sheets/AccountStatusNoticeModal';
import { MockLocationWarningModal } from './components/MockLocationWarningModal';
import { batteryOptimizationService } from './services/batteryOptimization.service';
import { backgroundLocationService } from './services/backgroundLocation.service';

export function App() {
  const {
    isLoggedIn,
    riderStatus,
    tripPhase,
    activeOrder,
    authToken,
    incomingOffer,
    acceptOffer,
    receiveJobOffer,
    declineOffer,
    triggerDemoOffer,
    simulationMode,
    isLowBatteryThrottled,
    activeTab,
    setActiveTab,
    showToast,
    isDrawerOpen,
    setDrawerOpen,
    isAuthModalOpen,
    setAuthModalOpen,
    walletBalanceKobo,
    isDebtLocked,
    topUpWallet,
    setBatteryStatus,
    isMockLocationDetected,
    mockLocationReason,
    setMockLocation,
    hydrateRiderData,
    kycStatus,
    isHydratingProfile,
    isAccountSuspended,
    debtLockNotice,
    dismissDebtLockNotice,
    accountStatusNotice,
    dismissAccountStatusNotice,
  } = useRiderStore();

  // Navigation and Sheet state
  const [isFullMapOpen, setIsFullMapOpen] = useState(false);
  const [isDebtTopUpOpen, setIsDebtTopUpOpen] = useState(false);
  const [isScheduledOrdersOpen, setIsScheduledOrdersOpen] = useState(false);
  const [infoSheetMode, setInfoSheetMode] = useState<InfoSheetMode>(null);
  const [isHandoverVerifyOpen, setIsHandoverVerifyOpen] = useState(false);
  const [handoverVerifyMode, setHandoverVerifyMode] = useState<'qr' | 'otp'>('qr');
  const [isEditProfileOpen, setIsEditProfileOpen] = useState(false);
  const [isDetailSheetOpen, setIsDetailSheetOpen] = useState(false);
  const [isEarningsSheetOpen, setIsEarningsSheetOpen] = useState(false);
  const [isSupportSheetOpen, setIsSupportSheetOpen] = useState(false);
  const [detailSheetType, setDetailSheetType] = useState<DynamicDetailSheetType>('personal');
  const [scoreActivityInitialTab, setScoreActivityInitialTab] = useState<'score' | 'activity'>('activity');
  const [authModalMode, setAuthModalMode] = useState<'welcome' | 'login_options' | 'login' | 'register' | 'otp_method' | 'otp'>('login');
  const [forceLandingView, setForceLandingView] = useState(false);

  const tabHistoryRef = useRef<RiderTab[]>([]);
  const navigateTab = useCallback(
    (next: RiderTab) => {
      const current = useRiderStore.getState().activeTab;
      if (current !== next) {
        tabHistoryRef.current = [...tabHistoryRef.current.slice(-19), current];
      }
      setActiveTab(next);
    },
    [setActiveTab]
  );

  // Restore saved rider session from localStorage on app boot (ignoring dummy fallback tokens)
  useEffect(() => {
    try {
      const isTestMode = (import.meta as any).env?.MODE === 'test';
      if (typeof window !== 'undefined' && window.localStorage) {
        const savedAuth = window.localStorage.getItem('bayniks_rider_auth');
        if (savedAuth) {
          const parsed = JSON.parse(savedAuth);
          const token = String(parsed?.authToken || '');
          const isDummy =
            !token ||
            token === 'jwt-rider-live' ||
            token === 'jwt-verified-token' ||
            token.startsWith('jwt-mock-rider-session-') ||
            token.startsWith('jwt-rider-session-');
          if (parsed && parsed.riderUser && (isTestMode || !isDummy)) {
            if (parsed.riderUser.role && parsed.riderUser.role !== 'rider') {
              window.localStorage.removeItem('bayniks_rider_auth');
              return;
            }
            const validKyc = ['not_submitted', 'pending_review', 'approved', 'rejected'];
            const cachedKyc = validKyc.includes(parsed.kycStatus)
              ? parsed.kycStatus
              : validKyc.includes(parsed.riderUser?.kycStatus)
              ? parsed.riderUser.kycStatus
              : 'not_submitted';
            useRiderStore.setState({
              isLoggedIn: true,
              authToken: parsed.authToken,
              riderUser: parsed.riderUser,
              riderName: parsed.riderUser.fullName || 'Rider',
              plateNumber: parsed.riderUser.plateNumber || '',
              kycStatus: cachedKyc,
              isHydratingProfile: !isTestMode && cachedKyc !== 'approved',
              simulationMode: false,
            });
            useRiderStore.getState().hydrateRiderData().catch(() => {});
          }
        }
      }
    } catch {}
  }, []);

  // URL query parameter support for view deep-linking (unauthenticated auth screens always allowed;
  // QA mock cockpit overrides require explicit ?qa=1 in development/test only — never active in production).
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const viewParam = params.get('view');
    const phaseParam = params.get('phase');
    const allowQaMockShortcut =
      ((import.meta as any).env?.MODE === 'test' || Boolean((import.meta as any).env?.DEV)) &&
      params.get('qa') === '1';

    if (viewParam === 'landing' || viewParam === 'welcome') {
      setForceLandingView(true);
    } else if (viewParam === 'login') {
      setAuthModalMode('login');
      setAuthModalOpen(true);
    } else if (viewParam === 'register') {
      setAuthModalMode('register');
      setAuthModalOpen(true);
    } else if (viewParam === 'otp_method' || viewParam === 'method') {
      setAuthModalMode('otp_method');
      setAuthModalOpen(true);
    } else if (viewParam === 'otp') {
      setAuthModalMode('otp');
      setAuthModalOpen(true);
    } else if (allowQaMockShortcut) {
      if (viewParam === 'drawer') {
        useRiderStore.setState({ isLoggedIn: true });
        setForceLandingView(false);
        setActiveTab('home');
        setDrawerOpen(true);
      } else if (viewParam === 'home' || viewParam === 'cockpit') {
        useRiderStore.setState({ isLoggedIn: true });
        setForceLandingView(false);
        setActiveTab('home');
      } else if (viewParam === 'history') {
        setActiveTab('history');
      } else if (viewParam === 'inbox') {
        setActiveTab('inbox');
      } else if (viewParam === 'settings') {
        setActiveTab('settings');
      } else if (viewParam === 'score') {
        useRiderStore.setState({ isLoggedIn: true });
        setForceLandingView(false);
        const tabQ = params.get('tab');
        setScoreActivityInitialTab(tabQ === 'activity' ? 'activity' : 'score');
        setActiveTab('score');
      } else if (viewParam === 'activity' || viewParam === 'confirm_rate') {
        useRiderStore.setState({ isLoggedIn: true });
        setForceLandingView(false);
        setScoreActivityInitialTab('activity');
        setActiveTab('score');
      } else if (viewParam === 'earnings' || viewParam === 'earnings_dual' || viewParam === 'balances') {
        useRiderStore.setState({ isLoggedIn: true });
        setForceLandingView(false);
        setActiveTab('earnings_dual');
      } else if (viewParam === 'kyc') {
        setActiveTab('kyc');
      } else if (viewParam === 'profile') {
        setActiveTab('profile');
      } else if (viewParam === 'chat' || viewParam === 'support') {
        setActiveTab('profile');
        setDetailSheetType('support_sos');
        setIsDetailSheetOpen(true);
      } else if (viewParam === 'map') {
        setIsFullMapOpen(true);
      } else if (viewParam === 'verify') {
        const modeQ = params.get('verifyMode');
        setHandoverVerifyMode(modeQ === 'otp' ? 'otp' : 'qr');
        setIsHandoverVerifyOpen(true);
      } else if (viewParam === 'offer') {
        useRiderStore.setState({ isLoggedIn: true });
        setForceLandingView(false);
        setActiveTab('home');
        triggerDemoOffer();
      } else if (viewParam === 'confirm_price') {
        useRiderStore.setState({
          isLoggedIn: true,
          tripPriceConfirmation: {
            cashKobo: 40000,
            subsidyKobo: 10000,
            totalKobo: 50000,
            customerName: 'Ebi',
            tripId: 'TRIP-884920',
          },
        });
        setActiveTab('home');
      } else if (viewParam === 'debt') {
        setIsDebtTopUpOpen(true);
      } else if (viewParam === 'mock') {
        setMockLocation(true, 'Android Fake GPS provider detected');
      }

      if (phaseParam) {
        useRiderStore.setState({
          isLoggedIn: true,
          tripPhase: phaseParam as any,
          riderStatus: 'busy',
          activeOrder: {
            _id: 'ord-preview-473215090',
            trackingCode: '#473215090',
            status:
              phaseParam === 'arriving_pickup'
                ? 'rider_assigned'
                : phaseParam === 'at_pickup'
                ? 'arrived_pickup'
                : phaseParam === 'in_transit'
                ? 'in_transit'
                : 'at_dropoff',
            vehicleType: 'bike',
            paymentMethod: 'wallet',
            totalFareKobo: 250000,
            riderEarningKobo: 200000,
            estimatedDistanceKm: 4.2,
            pickup: {
              address: 'Otigba Street, Computer Village, Ikeja, Lagos',
              landmark: 'Beside slot main building, Yellow canopy',
              location: { lat: 6.5933, lng: 3.3421 },
              contactName: 'Sarah Johnson (Sender)',
              contactPhone: '+2348021112233',
            },
            stops: [
              {
                sequenceNumber: 1,
                recipientName: 'Michael Chen (Recipient)',
                recipientPhone: '+2348034445566',
                dropoffAddress: 'Victoria Island Towers, Plot 4, Lagos',
                dropoffLandmark: 'Beside Civic Centre, Waterfront Gate',
                dropoffLocation: { lat: 6.4312, lng: 3.4256 },
                packageDescription: 'Business documents • Express Bike',
                status: 'pending',
              },
            ],
          },
        });
      }
    }
  }, [setActiveTab, setDrawerOpen, setAuthModalOpen, triggerDemoOffer]);

  const isProfileLoadingGate =
    isLoggedIn && !simulationMode && isHydratingProfile && kycStatus !== 'approved';
  const isKycGateActive =
    isLoggedIn &&
    !simulationMode &&
    !isProfileLoadingGate &&
    (isAccountSuspended || kycStatus !== 'approved');
  const showLanding = forceLandingView || (!isLoggedIn && activeTab === 'home');

  const handleHardwareBackRef = useRef<() => boolean>(() => false);
  const lastBrowserBackAtRef = useRef<number>(0);
  handleHardwareBackRef.current = () => {
    if (debtLockNotice) {
      dismissDebtLockNotice();
      return true;
    }
    if (accountStatusNotice) {
      dismissAccountStatusNotice();
      return true;
    }
    if (incomingOffer) {
      declineOffer(incomingOffer.orderId);
      return true;
    }
    if (isHandoverVerifyOpen) {
      setIsHandoverVerifyOpen(false);
      return true;
    }
    if (isDebtTopUpOpen) {
      setIsDebtTopUpOpen(false);
      return true;
    }
    if (isScheduledOrdersOpen) {
      setIsScheduledOrdersOpen(false);
      return true;
    }
    if (infoSheetMode) {
      setInfoSheetMode(null);
      return true;
    }
    if (isEditProfileOpen) {
      setIsEditProfileOpen(false);
      return true;
    }
    if (isDetailSheetOpen) {
      setIsDetailSheetOpen(false);
      return true;
    }
    if (isEarningsSheetOpen) {
      setIsEarningsSheetOpen(false);
      return true;
    }
    if (isSupportSheetOpen) {
      setIsSupportSheetOpen(false);
      return true;
    }
    if (isAuthModalOpen) {
      setAuthModalOpen(false);
      return true;
    }
    if (isDrawerOpen) {
      setDrawerOpen(false);
      return true;
    }
    if (isFullMapOpen) {
      setIsFullMapOpen(false);
      return true;
    }
    if (showLanding || isKycGateActive) {
      return false;
    }
    if (tabHistoryRef.current.length > 0) {
      const prev = tabHistoryRef.current.pop()!;
      setActiveTab(prev);
      return true;
    }
    if (activeTab !== 'home') {
      setActiveTab('home');
      return true;
    }
    return false;
  };

  // Initialize native Android lifecycle: light status bar, hide splash screen, and hardware back button
  useEffect(() => {
    nativeLifecycleService.initNativeLifecycle({
      isOfferModalOpen: () => Boolean(useRiderStore.getState().incomingOffer),
      onDismissOffer: () => {
        const offer = useRiderStore.getState().incomingOffer;
        if (offer) {
          useRiderStore.getState().declineOffer(offer.orderId);
        }
      },
      onHardwareBack: () => handleHardwareBackRef.current(),
      onRootBackWarning: () => {
        useRiderStore.getState().showToast('Press back again to minimize Bayniks Rider');
      },
      onResume: () => {
        const st = useRiderStore.getState();
        void st.syncOfflinePings();
        if (st.isLoggedIn && !st.simulationMode) {
          void st.fetchRiderProfile();
          void st.fetchShiftSummary();
          void st.fetchScheduledOrders();
        }
      },
    });
  }, []);

  // Browser / WebView popstate guard so phone/browser Back never jumps to login or exits on first press
  useEffect(() => {
    if (typeof window === 'undefined' || showLanding) return;
    try {
      window.history.pushState({ bayniksRiderApp: true }, '', window.location.href);
    } catch {
      // Ignore restricted history environments
    }
    const handlePopState = () => {
      const handled = handleHardwareBackRef.current();
      if (handled) {
        lastBrowserBackAtRef.current = 0;
        try {
          window.history.pushState({ bayniksRiderApp: true }, '', window.location.href);
        } catch {
          // Ignore
        }
        return;
      }

      const now = Date.now();
      if (now - lastBrowserBackAtRef.current > 2000) {
        lastBrowserBackAtRef.current = now;
        useRiderStore.getState().showToast('Press back again to exit Bayniks Rider');
        try {
          window.history.pushState({ bayniksRiderApp: true }, '', window.location.href);
        } catch {
          // Ignore
        }
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [showLanding]);

  // Initialize hardware battery monitoring and auto-throttling (Feature 7)
  useEffect(() => {
    batteryOptimizationService.initBatteryMonitoring().then((status) => {
      setBatteryStatus(status.levelPercent, status.isCharging);
    });
    const unsubscribe = batteryOptimizationService.addListener((status) => {
      setBatteryStatus(status.levelPercent, status.isCharging);
      if (status.isLowBatteryThrottled) {
        showToast('⚠️ Battery ≤ 15%: GPS tracking auto-throttled to 15s to conserve power');
      }
    });
    return () => {
      unsubscribe();
    };
  }, [setBatteryStatus, showToast]);

  // Socket.io real-time dispatch, offline queue recovery, & FCM Push Notifications listener
  useEffect(() => {
    if (!authToken || simulationMode) return;

    const socketUrl = resolveWsUrl();
    const socket = io(socketUrl, {
      auth: { token: authToken },
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 10,
    });

    useRiderStore.getState().setActiveSocket(socket);

    socket.on('connect', () => {
      useRiderStore.getState().setSocketConnected(true);
      useRiderStore.getState().setNetworkConnected(true);
      void useRiderStore.getState().syncOfflinePings();
      const currOrder = useRiderStore.getState().activeOrder;
      if (currOrder?._id) {
        socket.emit(SOCKET_EVENTS.ROOM_JOIN_PRIVATE, { room: getOrderRoom(currOrder._id) });
      }
    });

    socket.on(SOCKET_EVENTS.CHAT_MESSAGE_RECEIVED, (incoming: any) => {
      if (!incoming || !incoming.text) return;
      useRiderStore.getState().receiveChatMessage({
        id: incoming._id || `sock-msg-${Date.now()}`,
        sender: incoming.senderRole === 'rider' ? 'rider' : 'customer',
        text: String(incoming.text),
        time: incoming.createdAt
          ? new Date(incoming.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          : new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      });
    });

    socket.on('disconnect', () => {
      useRiderStore.getState().setSocketConnected(false);
    });

    socket.on(SOCKET_EVENTS.JOB_NEW_OFFER, (offer: JobNewOffer) => {
      receiveJobOffer(offer);
    });

    socket.on(SOCKET_EVENTS.ORDER_STATUS_UPDATE, (update: { orderId?: string; status?: string }) => {
      const currOrder = useRiderStore.getState().activeOrder;
      if (
        update?.status === 'cancelled' &&
        currOrder &&
        (!update.orderId || update.orderId === currOrder._id)
      ) {
        backgroundLocationService.stopForegroundDeliveryTracking();
        useRiderStore.setState({
          activeOrder: null,
          tripPhase: 'idle',
          riderStatus: useRiderStore.getState().isDebtLocked ? 'offline' : 'available',
          isProximityArrivalPromptOpen: false,
          tripPriceConfirmation: null,
        });
        showToast('Active order was cancelled. Returning to dispatch standby.');
      }
    });

    socket.on('rider:debt_lock_updated', (payload: any) => {
      const locked = Boolean(payload?.isDebtLocked);
      const st = useRiderStore.getState();
      useRiderStore.setState({
        isDebtLocked: locked,
        walletBalanceKobo:
          typeof payload?.balanceKobo === 'number' ? payload.balanceKobo : st.walletBalanceKobo,
        riderStatus: locked ? 'offline' : st.riderStatus,
        debtLockNotice: {
          type: locked ? 'locked' : 'cleared',
          title:
            typeof payload?.title === 'string' && payload.title
              ? payload.title
              : locked
              ? 'Dispatch Paused — Debt Lock Active'
              : 'Debt Lock Cleared!',
          message:
            typeof payload?.message === 'string' && payload.message
              ? payload.message
              : locked
              ? 'Your COD commission balance has reached the ₦5,000 limit or an admin debt hold was placed. Clear your balance to resume receiving dispatch orders.'
              : 'Your debt lock has been cleared by Bayniks Admin. You can now go online and accept deliveries.',
          balanceKobo:
            typeof payload?.balanceKobo === 'number' ? payload.balanceKobo : st.walletBalanceKobo,
        },
      });
      void st.fetchShiftSummary();
    });

    socket.on('rider:status_updated', (payload: any) => {
      const st = useRiderStore.getState();
      const suspended = Boolean(payload?.suspended);
      if (suspended) {
        useRiderStore.setState({
          isAccountSuspended: true,
          suspensionReason:
            typeof payload?.reason === 'string' && payload.reason
              ? payload.reason
              : 'Your rider account has been temporarily deactivated by Bayniks Admin.',
          riderStatus: 'offline',
        });
      } else if (payload?.reactivated || payload?.kycStatus === 'approved') {
        useRiderStore.setState({
          isAccountSuspended: false,
          suspensionReason: null,
          kycStatus: 'approved',
          activeTab: 'home',
          accountStatusNotice: {
            type: 'reactivated',
            title: 'Account Reactivated!',
            message:
              typeof payload?.message === 'string' && payload.message
                ? payload.message
                : 'Your Bayniks Courier account has been reactivated by Admin. You can now go online and accept deliveries.',
          },
        });
        void st.fetchRiderProfile();
        void st.fetchShiftSummary();
        void st.fetchScheduledOrders();
      } else {
        void st.fetchRiderProfile();
      }
    });

    socket.on('scheduled_orders:updated', () => {
      void useRiderStore.getState().fetchScheduledOrders();
    });

    const handleOnline = () => {
      useRiderStore.getState().setNetworkConnected(true);
      void useRiderStore.getState().syncOfflinePings();
    };
    const handleOffline = () => {
      useRiderStore.getState().setNetworkConnected(false);
    };
    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        void useRiderStore.getState().syncOfflinePings();
        const st = useRiderStore.getState();
        if (st.isLoggedIn && !st.simulationMode) {
          void st.fetchRiderProfile();
          void st.fetchShiftSummary();
          void st.fetchScheduledOrders();
        }
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    void offlineTelemetryQueue.startNetworkMonitoring((connected) => {
      useRiderStore.getState().setNetworkConnected(connected);
      if (connected) {
        void useRiderStore.getState().syncOfflinePings();
      }
    });

    registerDispatchPushNotifications({
      onToken: (token, platform) => {
        void useRiderStore.getState().registerPushToken(token, platform);
      },
      onJobOfferPush: (offer) => {
        receiveJobOffer(offer);
      },
      onPushError: (msg) => {
        console.warn('[PushNotifications]', msg);
      },
    }).catch(() => {});

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      void offlineTelemetryQueue.stopNetworkMonitoring();
      useRiderStore.getState().setActiveSocket(null);
      useRiderStore.getState().setSocketConnected(false);
      socket.disconnect();
    };
  }, [authToken, simulationMode, receiveJobOffer]);

  // 15-second auto-poll while account is suspended or KYC pending so reactivation syncs automatically
  useEffect(() => {
    if (!isLoggedIn || simulationMode || (!isAccountSuspended && kycStatus === 'approved')) {
      return;
    }
    const intervalId = setInterval(() => {
      const st = useRiderStore.getState();
      if (st.isLoggedIn && !st.simulationMode) {
        void st.fetchRiderProfile();
      }
    }, 15000);
    return () => clearInterval(intervalId);
  }, [isLoggedIn, simulationMode, isAccountSuspended, kycStatus]);

  // Periodic online-idle GPS heartbeat so Redis GEO remains fresh while waiting for orders
  useEffect(() => {
    if (!authToken || simulationMode || riderStatus !== 'available' || activeOrder !== null) {
      return;
    }

    const intervalMs = isLowBatteryThrottled ? 15000 : 10000;
    void useRiderStore.getState().emitIdleHeartbeatPing();
    const timer = setInterval(() => {
      void useRiderStore.getState().emitIdleHeartbeatPing();
    }, intervalMs);

    return () => clearInterval(timer);
  }, [authToken, simulationMode, riderStatus, activeOrder, isLowBatteryThrottled]);

  const handleDrawerNavigate = (target: DrawerNavTarget) => {
    if (target === 'home') {
      navigateTab('home');
    } else if (target === 'history') {
      navigateTab('history');
    } else if (target === 'kyc') {
      navigateTab('kyc');
    } else if (target === 'earnings') {
      navigateTab('earnings_dual');
    } else if (target === 'bank') {
      navigateTab('profile');
      setDetailSheetType('bank');
      setIsDetailSheetOpen(true);
    } else if (target === 'vehicle') {
      navigateTab('profile');
      setDetailSheetType('vehicle');
      setIsDetailSheetOpen(true);
    } else if (target === 'support_sos') {
      setIsSupportSheetOpen(true);
    } else if (target === 'chat') {
      setIsSupportSheetOpen(true);
    } else if (target === 'auth') {
      setAuthModalMode('login');
      setAuthModalOpen(true);
    } else if (target === 'scheduled') {
      setIsScheduledOrdersOpen(true);
    } else if (target === 'portal') {
      setInfoSheetMode('portal');
    } else if (target === 'privacy') {
      setInfoSheetMode('privacy');
    } else if ((target as any) === 'settings') {
      navigateTab('settings');
    }
  };

  // A signed-in rider must never be stuck on the landing screen (e.g. after "Continue later" or a stale deep link)
  useEffect(() => {
    if (isLoggedIn) setForceLandingView(false);
  }, [isLoggedIn]);

  return (
    <MobileAppShell
      hideNav={isFullMapOpen || isProfileLoadingGate || isKycGateActive || activeTab === 'kyc' || activeTab === 'kyc_pending' || activeTab === 'earnings_dual' || activeTab === 'earnings' || activeTab === 'score' || showLanding}
      onOpenQr={() => {
        setHandoverVerifyMode('qr');
        setIsHandoverVerifyOpen(true);
      }}
      onSelectTab={(tab) => {
        navigateTab(tab);
      }}
    >
      {/* Scrollable Mobile Viewport Stage: Landing, Cockpit, Inbox, Rides, Settings, Score, Earnings Dual or KYC */}
      <main className={`mobile-scroll-stage ${isProfileLoadingGate || isKycGateActive || activeTab === 'kyc' || activeTab === 'kyc_pending' || activeTab === 'home' || activeTab === 'history' || activeTab === 'settings' || activeTab === 'profile' || activeTab === 'earnings_dual' || activeTab === 'earnings' || activeTab === 'score' || showLanding ? '!p-0' : ''}`}>
        {showLanding ? (
          <RiderLandingScreen
            onSignIn={() => {
              setForceLandingView(false);
              setAuthModalMode('login');
              setAuthModalOpen(true);
            }}
            onRegister={() => {
              setForceLandingView(false);
              setAuthModalMode('register');
              setAuthModalOpen(true);
            }}
          />
        ) : isProfileLoadingGate ? (
          <div
            data-testid="rider-session-hydrating"
            className="min-h-full w-full bg-[#18181B] text-white flex flex-col items-center justify-center px-6 text-center select-none"
          >
            <div className="w-12 h-12 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center mb-4">
              <div className="w-6 h-6 rounded-full border-2 border-zinc-700 border-t-[#FF5722] animate-spin" />
            </div>
            <p className="text-[15px] font-bold tracking-tight text-white">Bayniks Courier</p>
            <p className="text-[12px] text-zinc-400 mt-1">
              Loading your courier workspace...
            </p>
          </div>
        ) : isKycGateActive ? (
          kycStatus === 'not_submitted' || activeTab === 'kyc' ? (
            <RiderKycScreen
              onBack={() => {
                if (kycStatus === 'pending_review' || kycStatus === 'rejected') {
                  setActiveTab('kyc_pending');
                } else {
                  // Unverified rider leaving onboarding: sign out cleanly so the next sign-in works
                  useRiderStore.getState().logoutRider();
                  setAuthModalOpen(false);
                }
              }}
              onComplete={() => {
                setForceLandingView(false);
                setActiveTab('kyc_pending');
              }}
            />
          ) : (
            <RiderPendingReviewScreen
              onEditDocuments={() => setActiveTab('kyc')}
            />
          )
        ) : (
          <>
            <section
              id="screen-home"
              className={`tab-screen h-full flex flex-col ${activeTab === 'home' ? 'active' : 'hidden'}`}
              aria-hidden={activeTab !== 'home'}
            >
              <RiderCockpitMapHome
                onOpenDrawer={() => setDrawerOpen(true)}
                onOpenSafety={() => {
                  setIsSupportSheetOpen(true);
                }}
                onOpenFullMap={() => setIsFullMapOpen(true)}
                onOpenEarnings={() => {
                  navigateTab('earnings_dual');
                }}
                onOpenDriverScore={(subTab) => {
                  setScoreActivityInitialTab(subTab === 'score' ? 'score' : 'activity');
                  navigateTab('score');
                }}
                onOpenScheduledOrders={() => {
                  setIsScheduledOrdersOpen(true);
                }}
                onOpenVerification={(mode) => {
                  setHandoverVerifyMode(mode || 'qr');
                  setIsHandoverVerifyOpen(true);
                }}
              />
            </section>

            {activeTab === 'inbox' && (
              <RiderInboxScreen
                onOpenEarnings={() => navigateTab('earnings_dual')}
              />
            )}

            {activeTab === 'history' && (
              <DeliveryHistoryScreen onBack={() => setActiveTab('home')} />
            )}

            {activeTab === 'profile' && (
              <RiderSettingsScreen
                onOpenKyc={() => navigateTab('kyc')}
                onOpenSupport={() => {
                  setIsSupportSheetOpen(true);
                }}
                onOpenDrawer={() => setDrawerOpen(true)}
              />
            )}

            {activeTab === 'settings' && (
              <RiderSettingsScreen
                onOpenKyc={() => navigateTab('kyc')}
                onOpenSupport={() => {
                  setIsSupportSheetOpen(true);
                }}
                onOpenDrawer={() => setDrawerOpen(true)}
              />
            )}

            {activeTab === 'score' && (
              <DriverScoreActivityScreen
                initialTab={scoreActivityInitialTab}
                onBack={() => setActiveTab('home')}
              />
            )}

            {(activeTab === 'earnings_dual' || activeTab === 'earnings') && (
              <RiderEarningsDualScreen
                onBack={() => setActiveTab('home')}
                onOpenCashout={() => {
                  setIsEarningsSheetOpen(true);
                }}
                onOpenHistory={() => navigateTab('history')}
                onOpenDebtTopUp={() => setIsDebtTopUpOpen(true)}
              />
            )}

            {activeTab === 'kyc' && (
              <RiderKycScreen
                onBack={() => {
                  setForceLandingView(false);
                  setActiveTab('home');
                }}
                onComplete={() => {
                  setForceLandingView(false);
                  setActiveTab('kyc_pending');
                }}
              />
            )}

            {activeTab === 'kyc_pending' && (
              <RiderPendingReviewScreen
                onEditDocuments={() => setActiveTab('kyc')}
              />
            )}
          </>
        )}
      </main>

      {/* Left Navigation Sidebar Drawer */}
      <RiderNavigationDrawer
        isOpen={isDrawerOpen}
        onClose={() => setDrawerOpen(false)}
        onNavigate={handleDrawerNavigate}
      />

      {/* Dispatch Rider Login & Account Creation Modal */}
      <RiderAuthModal
        isOpen={isAuthModalOpen}
        initialMode={authModalMode}
        onClose={() => setAuthModalOpen(false)}
        onCompleteRegistration={() => {
          setAuthModalOpen(false);
          setForceLandingView(false);
          setActiveTab('kyc');
        }}
      />

      {/* Edge-to-Edge Full-View Lagos Map Overlay (#fullMapScreen, z-index: 95) */}
      <FullMapScreen
        isOpen={isFullMapOpen}
        onClose={() => setIsFullMapOpen(false)}
        onOpenVerification={(mode) => {
          setHandoverVerifyMode(mode || 'qr');
          setIsHandoverVerifyOpen(true);
        }}
      />

      {/* 30-Second Incoming Offer Modal (shown only when away from Home Cockpit) */}
      <DispatchOfferSheet
        isOpen={Boolean(incomingOffer) && activeTab !== 'home'}
        onAccept={() => {
          if (incomingOffer) {
            acceptOffer(incomingOffer.orderId);
          }
        }}
        onDecline={() => {
          if (incomingOffer) {
            declineOffer(incomingOffer.orderId);
          }
        }}
      />

      {/* Proof of Delivery Handover Verification (QR Scanner & 4-Digit OTP) */}
      <HandoverVerifySheet
        isOpen={isHandoverVerifyOpen}
        initialMode={handoverVerifyMode}
        onClose={() => setIsHandoverVerifyOpen(false)}
        onVerified={(proof) => {
          showToast(`Handover Verified: ${proof}`);
          setIsHandoverVerifyOpen(false);
        }}
      />

      {/* Edit Profile & Settlement Bank Modal */}
      <EditProfileModal
        isOpen={isEditProfileOpen}
        onClose={() => setIsEditProfileOpen(false)}
      />

      {/* Modular Dynamic Detail Sheet */}
      <DynamicDetailSheet
        isOpen={isDetailSheetOpen}
        viewType={detailSheetType}
        onClose={() => setIsDetailSheetOpen(false)}
        onOpenEditProfile={() => {
          setIsDetailSheetOpen(false);
          setIsEditProfileOpen(true);
        }}
        onOpenCashout={() => {
          setIsDetailSheetOpen(false);
          setIsEarningsSheetOpen(true);
        }}
        onOpenDebtTopUp={() => {
          setIsDebtTopUpOpen(true);
        }}
      />

      <RiderEarningsSheet
        isOpen={isEarningsSheetOpen}
        onClose={() => setIsEarningsSheetOpen(false)}
      />

      <RiderSupportSheet
        isOpen={isSupportSheetOpen}
        onClose={() => setIsSupportSheetOpen(false)}
      />

      {/* Feature 2: In-App Paystack Virtual Debt Clearance Modal */}
      <VirtualDebtTopUpModal
        isOpen={isDebtTopUpOpen}
        onClose={() => setIsDebtTopUpOpen(false)}
        currentBalanceKobo={walletBalanceKobo}
        onTopUpSuccess={async (amountKobo, paymentRef) => {
          await topUpWallet(amountKobo, paymentRef);
        }}
      />

      {/* Live Scheduled Deliveries Sheet */}
      <ScheduledOrdersSheet
        isOpen={isScheduledOrdersOpen}
        onClose={() => setIsScheduledOrdersOpen(false)}
      />

      {/* Courier Portal & NDPR Privacy Information Sheet */}
      <RiderPortalPrivacyModal
        mode={infoSheetMode}
        onClose={() => setInfoSheetMode(null)}
        onOpenKyc={() => {
          setInfoSheetMode(null);
          setActiveTab('kyc');
        }}
      />

      {/* Feature 7: Anti-Cheat Mock Location (Fake GPS) Warning Modal */}
      <MockLocationWarningModal
        isOpen={isMockLocationDetected}
        reason={mockLocationReason || undefined}
        onDismiss={() => setMockLocation(false)}
        onRecheckLocation={() => {
          setMockLocation(false);
          showToast('Rechecking GPS sensor telemetry...');
        }}
      />

      {/* Debt Lock / Clear Debt Lock Explanation Modal */}
      <DebtLockNoticeModal
        notice={debtLockNotice}
        onClose={dismissDebtLockNotice}
        onOpenDebtTopUp={() => {
          dismissDebtLockNotice();
          setIsDebtTopUpOpen(true);
        }}
      />

      {/* Account Reactivation / Status Modal */}
      <AccountStatusNoticeModal
        notice={accountStatusNotice}
        onClose={dismissAccountStatusNotice}
      />
    </MobileAppShell>
  );
}

export default App;
