# REMEDIATION_STAGES.md — Bayniks Logistics Platform Stage-Gate Remediation Plan

This document converts every gap, contract mismatch, security bypass, stubbed workflow, UI bug, and missing feature identified across **`apps/customer-web`**, **`apps/rider-apk`**, **`apps/api`**, and **`packages/shared-types`** into strict, testable **Stage-Gate execution units**.

Per [GEMINI.md](file:///c:/Users/USER/Desktop/logistics/GEMINI.md) and [ARCHITECTURE.md](file:///c:/Users/USER/Desktop/logistics/ARCHITECTURE.md), every stage MUST strictly complete:
**`BUILD` -> `TEST` -> `DEBUG` -> `VERIFY`** (`typecheck`, `test`, `build` all 100% green) before moving to the next stage.

---

## Stage Overview & Progress Tracker

| Stage | Priority | Focus Area | Primary Workspaces | Status |
|---|---|---|---|---|
| **Stage R1** | `P0` | Auth, JWT Contract, Server OTP & Role Guards | `api`, `rider-apk`, `customer-web` | `[x] Verified` |
| **Stage R2** | `P0` | Rider Live GPS Telemetry, Socket.io & Offline Sync | `api`, `rider-apk` | `[x] Verified` |
| **Stage R3** | `P0` | Customer Booking UI Parity, Checkout & Live Tracking | `customer-web`, `api` | `[x] Verified` |
| **Stage R4** | `P0` | Order Cancel Endpoint, PIN Enforcement & Trip Recovery | `api`, `rider-apk` | `[x] Verified` |
| **Stage R5** | `P1` | Object Storage Uploads (KYC Docs & `<300KB` POD Photos) | `api`, `rider-apk`, `customer-web` | `[x] Verified` |
| **Stage R6** | `P1` | Wallets, Virtual Accounts, Rider Payouts & Cash Debt | `api`, `customer-web`, `rider-apk` | `[x] Verified` |
| **Stage R7** | `P1` | Real-Time Chat, Ratings, Disputes & Push Notifications | `api`, `customer-web`, `rider-apk` | `[x] Verified` |
| **Stage R8** | `P1` | Customer Deliveries, Schedule, Repeat, Addresses & Profile | `api`, `customer-web` | `[x] Verified` |
| **Stage R9** | `P1` | Mobile Map UX, QR Scanner & Complete Brand Unification | `customer-web`, `rider-apk` | `[x] Verified` |
| **Stage R10** | `P2` | Vendor Live Map & Admin God's-Eye Command Center | `customer-web`, `api` | `[x] Verified` |
| **Stage R11** | `P2` | BullMQ Queues, Durable Offer Timers & Termii WhatsApp | `api` | `[x] Verified` |
| **Stage R12** | `P2` | Android Native APK Packaging, FCM & Release Verification | `rider-apk`, Monorepo | `[x] Verified` |

---

## Stage R1 (`P0`): Auth, JWT Token Extraction, Server OTP & Portal Role Guards

### Why This Stage Exists
Real end-to-end testing between Customer and Rider currently fails at authentication because `rider-apk` reads the wrong JWT field (`data.tokens?.accessToken` instead of `data.accessToken`), ships `VITE_TERMII_API_KEY` client-side to generate mismatched OTPs, accepts any 6-digit OTP on API errors, and leaves `/vendor`, `/admin`, and `?view=offer` unguarded. Meanwhile `customer-web` desktop OTP verification is a fake `setTimeout` stub and email login sends emails as phone numbers.

### Target Files
- `apps/rider-apk/src/store/riderStore.ts`, `apps/rider-apk/src/components/RiderAuthModal.tsx`, `apps/rider-apk/src/App.tsx`, `apps/rider-apk/.env`
- `apps/customer-web/components/auth/VerifyOtpView.tsx`, `SignInView.tsx`, `SignUpView.tsx`, `apps/customer-web/components/ProfileSettingsView.tsx`, `apps/customer-web/lib/runtime.ts`, `apps/customer-web/app/vendor/page.tsx`, `apps/customer-web/app/admin/page.tsx`
- `apps/api/src/routes/auth.routes.ts`, `apps/api/src/app.ts`, `apps/api/.env.example`

### [BUILD] Deliverables
1. **Fix Rider JWT Extraction & Remove Offline Auth Bypasses (`apps/rider-apk`):**
   - Extract `data.accessToken` & `data.refreshToken` at the top level in `loginRider`, `registerRider`, and `verifyRiderOtp`; fail explicitly on non-OK HTTP responses instead of logging in with dummy tokens or accepting any 6-digit OTP locally.
   - Remove client-side Termii SMS calls (`VITE_TERMII_API_KEY` from `.env` and `RiderAuthModal`/`riderStore`); trigger OTP registration/resend exclusively via `POST /api/v1/auth/register` and `POST /api/v1/auth/request-otp`.
   - Disable `?view=offer` / `?mock=` auto-login shortcuts when `import.meta.env.PROD` or outside explicit test mode.
2. **Fix Customer Auth Flows (`apps/customer-web` & `apps/api`):**
   - Wire desktop `VerifyOtpView.tsx` to real **6-digit OTP** verification (`POST /api/v1/auth/verify-otp` & `/request-otp`) and token persistence instead of hardcoded `['4','8','2','9']`.
   - Fix `SignInView.tsx` email login (add `email` lookup support in `POST /api/v1/auth/login` or clearly separate phone vs email login paths) and replace fake `handleBiometricAuth` / `Forgot?` / social stubs cleanly.
   - Fix `SignUpView.tsx` to send `role: 'vendor'` when `accountType === 'business'`.
   - Persist `refreshToken` in `lib/runtime.ts`, add transparent token refresh helper (`/api/v1/auth/refresh`), and call `POST /api/v1/auth/logout` in `ProfileSettingsView.tsx`.
3. **Portal Guards & Backend Hardening:**
   - Guard `/vendor` (`vendor`/`admin`) and `/admin` (`admin`/`fleet_owner`) pages against unauthenticated/wrong-role access.
   - Mount `express-mongo-sanitize` in `apps/api/src/app.ts` and align `JWT_ACCESS_SECRET` in `apps/api/.env.example`.

### [TEST] & [VERIFY]
- Unit tests for rider login/OTP failing on invalid credentials/OTP and saving real `accessToken`/`refreshToken`.
- Unit tests for desktop `VerifyOtpView` (6-digit submit -> API call), `SignUpView` (`vendor` role), `/vendor` & `/admin` auth redirects.
- Terminal verification:
  - `npm run typecheck --prefix apps/api && npm test --prefix apps/api -- --run`
  - `npm run typecheck --prefix apps/rider-apk && npm test --prefix apps/rider-apk -- --run`
  - `npm run typecheck --prefix apps/customer-web && npm test --prefix apps/customer-web -- --run`

---

## Stage R2 (`P0`): Rider Live GPS Telemetry, Socket.io Attachment & Offline Sync

### Why This Stage Exists
`App.tsx` connects Socket.io locally in a `useEffect` and never passes the socket or `VITE_API_BASE_URL` into `riderStore` / `backgroundLocationService`, causing active trip telemetry pings to hit relative `http://localhost:5173/api/v1/telemetry/ping` (`404`) and preventing online-idle riders from populating Redis `riders:available:locations`. Furthermore, `socket.gateway.ts` omits `telemetry` from `tracking:snapshot`, has no handler for `rider:incident_report`, and points `.env` to unreachable `192.168.1.212:4000`.

### Target Files
- `apps/rider-apk/src/App.tsx`, `apps/rider-apk/src/store/riderStore.ts`, `apps/rider-apk/src/services/backgroundLocation.service.ts`, `apps/rider-apk/src/services/offlineTelemetryQueue.service.ts`, `apps/rider-apk/src/services/batteryOptimization.service.ts`, `apps/rider-apk/.env`
- `apps/api/src/socket/socket.gateway.ts`, `packages/shared-types/src/socket.ts`

### [BUILD] Deliverables
1. Expose shared authenticated `socket` reference (or bridge helper) and `VITE_API_BASE_URL` to `backgroundLocationService.startForegroundDeliveryTracking` and `riderStore`.
2. Start background/periodic idle telemetry pings (`rider:location_ping` without `orderId` at safe intervals) whenever `riderStatus === 'available'` so Redis `GEOADD` stays current for nearest-rider matching.
3. Add online network-recovery listener (`window` `online` event + app resume) to auto-trigger `flushOfflineQueue` using explicit `VITE_API_BASE_URL`.
4. Respect `isLowBatteryThrottled` (`15s` throttle) inside location ping emission.
5. Enforce real error handling in `toggleOnlineStatus` (`401`/`403`/network failure must not flip offline rider to `available`).
6. In `socket.gateway.ts`: include `telemetry` in `tracking:snapshot` payload matching `PublicTrackingResponse`, and implement `SOCKET_EVENTS.RIDER_INCIDENT_REPORT` handler.
7. Clean `apps/rider-apk/.env` / API URL helper so local dev defaults cleanly without failing against a stale colleague LAN IP.

### [TEST] & [VERIFY]
- Tests verifying Socket emission of `rider:location_ping`, full API URL fallback on HTTP ping, auto-flush on `online` event, battery throttling, and `tracking:snapshot` telemetry field.
- Terminal verification: `typecheck` + `test` + `build` across `packages/shared-types`, `apps/api`, and `apps/rider-apk`.

---

## Stage R3 (`P0`): Customer Mobile Booking Parity, Paystack Order Checkout & Live Tracking Fixes

### Why This Stage Exists
On mobile (`390×844` / `412×915`), `BookingForm` hides Package Size, Payment Method, and Fare Estimate inside `hidden lg:block` and drops `paymentMethod` when writing the checkout draft. In `CheckoutConfirmationView`, `bank_transfer` maps to `pay_on_pickup`, and `card_bank` jumps to `/shipment/success` (`Payment Confirmed!`) without charging Paystack, leaving orders stuck in `pending`/`unpaid`. `/shipment/new` & `/shipment/address-picker` drop coordinates or do nothing on confirm, and `/track/[code]` has a hydration mismatch and mislabels `500` errors as `"Waybill Not Found"`.

### Target Files
- `apps/customer-web/components/BookingForm.tsx`, `NewShipmentForm.tsx`, `CheckoutConfirmationView.tsx`, `PaymentSuccessView.tsx`
- `apps/customer-web/app/shipment/new/page.tsx`, `apps/customer-web/app/shipment/address-picker/page.tsx`, `apps/customer-web/app/track/[trackingCode]/page.tsx`
- `apps/api/src/routes/order.routes.ts`, `apps/api/src/routes/wallet.routes.ts`

### [BUILD] Deliverables
1. **Mobile Booking Parity (`BookingForm.tsx`):** Render compact mobile-friendly Parcel Size (`Document`, `Standard`, `Bulky`) & Payment Method controls + live estimated fare summary cleanly on `< lg`; remove redundant mobile header crowding and awkward wrapping on `Exact Pinpoint` badge; include selected `paymentMethod` and `packageSize` in `bayniks-active-draft-shipment` (`sessionStorage`); remove dead `showConfirmation` modal.
2. **Real Paystack Order Checkout (`api` + `CheckoutConfirmationView.tsx` + `PaymentSuccessView.tsx`):**
   - Expose order Paystack initialization (`POST /api/v1/orders/:orderId/pay/initialize` or `/wallet/topup/initialize` with `metadata.orderId`), redirect/open Paystack for `card_bank` and dedicated transfer flow for `bank_transfer`, and transition order -> `'searching_rider'` via verified callback/webhook.
   - Never display `"Payment Confirmed!"` for `unpaid` `pending` orders; subscribe `/shipment/success` to `order:status_update` (for live rider match state).
3. **Fix Secondary Shipment Routes:** Wire `NewShipmentForm.tsx` to `POST /api/v1/pricing/estimate` & `searchCustomerLocations`; fix `/shipment/new` preserving `pinned.location`; make `/shipment/address-picker` persist/return the pinned address to `/shipment/new`.
4. **Fix Public Tracking (`/track/[trackingCode]/page.tsx`):** Fix SSR vs client WhatsApp `href` hydration warning, standardize `NEXT_PUBLIC_API_ORIGIN`, display explicit server/connection error state on `500` instead of `"Waybill Not Found"`, and subscribe to `order:status_update`.

### [TEST] & [VERIFY]
- Tests covering mobile visibility of Package Size & Payment Method, draft `paymentMethod` preservation, Paystack checkout initiation on `card_bank`, `/track/[trackingCode]` SSR/CSR hydration parity & `500` error display.
- Terminal verification: `typecheck` + `test` + `build` across `apps/api` and `apps/customer-web`.

---

## Stage R4 (`P0`): Order Cancel Endpoint, Strict Pickup/Dropoff PIN Enforcement & Active Trip Recovery

### Why This Stage Exists
`RiderCockpitMapHome.tsx` calls `completeCurrentTrip()` when tapping **Cancel trip** (crediting earnings for a cancelled delivery), and `apps/api` lacks a cancel route despite `walletService.refundOrderEscrowToSender` existing. Furthermore, `FullMapScreen` & `HandoverVerifySheet` bypass server-side 4-digit Pickup/Delivery PIN checks, and restarting `rider-apk` loses the active trip because `GET /api/v1/dispatch/active-order` is never called on boot.

### Target Files
- `apps/api/src/routes/order.routes.ts`, `apps/api/src/services/dispatch.service.ts`
- `apps/rider-apk/src/store/riderStore.ts`, `apps/rider-apk/src/components/RiderCockpitMapHome.tsx`, `FullMapScreen.tsx`, `HandoverVerifySheet.tsx`, `DispatchOfferSheet.tsx`, `apps/rider-apk/src/App.tsx`

### [BUILD] Deliverables
1. **Backend Order Cancellation (`apps/api`):** Add `POST /api/v1/orders/:orderId/cancel` (authorized for sender before `in_transit`, assigned rider with reason, or admin), atomically transitioning status to `'cancelled'`, refunding wallet escrow (`refundOrderEscrowToSender`), releasing rider status to `'available'`, and emitting `order:status_update`.
2. **Fix Rider Cancel Bug:** Replace `completeCurrentTrip()` on **Cancel trip** in `RiderCockpitMapHome.tsx` with a real cancel confirmation modal calling `POST /api/v1/orders/:orderId/cancel` (zero earnings/fare modal shown).
3. **Eliminate Client-Side PIN Bypasses:** Route all pickup and delivery completions through `PinVerificationModal` -> `POST /api/v1/dispatch/orders/:id/verify-pickup` & `/verify-delivery`; remove local 4-digit bypass from `HandoverVerifySheet` and `FullMapScreen`.
4. **Boot Recovery & Accurate Contact Roles:** Call `GET /api/v1/dispatch/active-order` on rider boot/login; fix `DispatchOfferSheet` countdown using server `expiresAt`; show **Sender** name/details at pickup & **Recipient** at drop-off; remove Warri/Sarah Jenkins demo fallbacks in live mode; make POD camera/upload trigger an accessible `<button>`.

### [TEST] & [VERIFY]
- Integration tests for `/orders/:id/cancel` escrow refund + rider release; rider tests verifying Cancel never calls complete/earnings, PIN failure rejects transition, and active-order recovery on reload.
- Terminal verification: `typecheck` + `test` + `build` across `apps/api` and `apps/rider-apk`.

---

## Stage R5 (`P1`): Object Storage Uploads (KYC Docs & `<300KB` POD Photos) & KYC Hydration

### Why This Stage Exists
`storage.provider.ts` only builds fake URLs and has no upload endpoint. `RiderKycScreen` sends base64 Data URLs (rejected by `RiderOnboardingSchema` `z.string().url()`) or hardcoded `demo-*.jpg` URLs and swallows submission errors. `verifyDeliveryPin` stores raw base64 strings directly inside MongoDB `Order.stops`, and neither `/track/[trackingCode]` nor `my-orders` returns or renders POD photos. Meanwhile `GET /api/v1/riders/me` is never called on rider boot, leaving `kycStatus` stale.

### Target Files
- `apps/api/src/providers/storage.provider.ts`, `apps/api/src/routes/upload.routes.ts` (new), `apps/api/src/routes/order.routes.ts`, `apps/api/src/app.ts`
- `apps/rider-apk/src/components/RiderKycScreen.tsx`, `PinVerificationModal.tsx`, `apps/rider-apk/src/store/riderStore.ts`
- `apps/customer-web/app/track/[trackingCode]/page.tsx`, `apps/customer-web/components/MobileRidesView.tsx`

### [BUILD] Deliverables
1. **Real Upload Service & Endpoint (`apps/api`):** Implement multipart/JSON compressed image upload endpoint (`POST /api/v1/uploads/image`, max `<500KB`, authenticated) backed by configurable S3 / Cloudflare R2 / Cloudinary SDK in `storage.provider.ts` (plus clean local disk/static `/uploads` fallback only in local development).
2. **Wire Rider KYC Docs & Hydration (`apps/rider-apk`):** Upload compressed license, selfie, vehicle photo, LASDRI/insurance images via `/api/v1/uploads/image` cleanly; surface validation/API errors in `RiderKycScreen` instead of swallowing them; hydrate `kycStatus` & profile from `GET /api/v1/riders/me` on login/boot; remove fake `demo-*.jpg` URLs.
3. **Wire Rider POD Photo Upload & Customer POD Display:** Upload compressed `<300KB` POD photo to `/api/v1/uploads/image` before calling `/verify-delivery`; return `proofOfDeliveryPhotoUrl` in `GET /api/v1/orders/track/:trackingCode` and `/orders/my-orders`; render verified POD photo thumbnails cleanly in `customer-web`.

### [TEST] & [VERIFY]
- API tests for authenticated upload + POD URL persistence; Rider tests for KYC error display + `GET /riders/me` hydration; Customer tests for POD photo rendering.
- Terminal verification: `typecheck` + `test` + `build` across `apps/api`, `apps/rider-apk`, and `apps/customer-web`.

---

## Stage R6 (`P1`): Wallets, Dedicated Accounts, Rider Payouts & Cash Debt Reconciliation

### Why This Stage Exists
Customer top-ups in `WalletLedgerView` mutate local React state without Paystack, live API transactions never display due to a missing `group` field, `WalletPayoutCard` is orphaned, and fake Wema/Monnify placeholders remain. In `rider-apk`, `Cashout` opens a fake modal (`GTBank 0148298291`), `requestInstantCashout` returns success even on failure, `VirtualDebtTopUpModal` ignores `authorizationUrl` and fakes wallet credit, `recordCashCollection` is local-only, and `ConfirmPriceModal` hardcodes `₦400/₦100/₦500`.

### Target Files
- `apps/api/src/providers/paystack.provider.ts`, `apps/api/src/routes/wallet.routes.ts`, `payout.routes.ts`, `apps/api/src/app.ts`
- `apps/customer-web/components/WalletLedgerView.tsx`, `WalletPayoutCard.tsx`, `PaymentSetupView.tsx`, `apps/customer-web/app/wallet/page.tsx`
- `apps/rider-apk/src/components/DynamicDetailSheet.tsx`, `RiderEarningsDualScreen.tsx`, `VirtualDebtTopUpModal.tsx`, `CashCollectionModal.tsx`, `ConfirmPriceModal.tsx`, `riderStore.ts`, `App.tsx`

### [BUILD] Deliverables
1. **Customer Wallet & Payouts (`customer-web`):**
   - Fix transaction mapper in `WalletLedgerView` (`group`, `route`, `method`, `time`, `ref`) so live API transactions render; wire Quick Top-Up & Deposit to `POST /api/v1/wallet/topup/initialize` + Paystack checkout; mount `WalletPayoutCard` cleanly on `/wallet`; replace hardcoded `"Wema 8291049281"` & `"Kainul Stevano"` and defer/remove unimplemented Monnify copy unless configured; save default method in `PaymentSetupView`.
2. **Real Paystack DVA & Route Alignment (`apps/api`):**
   - Wire real Paystack DVA API (`POST /dedicated_account`) when live key is present + match DVA bank transfers inside `charge.success` webhook (`wallet.routes.ts`); fix `/fleet/split-rules` route mounting in `app.ts`.
3. **Rider Earnings, Debt & Real Cashout (`rider-apk`):**
   - Route Cashout to real `requestInstantCashout` (`POST /api/v1/riders/cashout`) & `RiderEarningsSheet` instead of `DynamicDetailSheet` fake state; stop returning `{ success: true }` when `/cashout` returns non-2xx.
   - Make `VirtualDebtTopUpModal` open real `authorizationUrl` from `/api/v1/wallet/topup/initialize` and refresh `/api/v1/riders/shift-summary` instead of locally adding balance; wire `CashCollectionModal` (`pay_on_pickup`/`pay_on_delivery`) cleanly; populate `RiderEarningsDualScreen` Daily/Monthly/Balances & `ConfirmPriceModal` from real shift/order ledger data.

### [TEST] & [VERIFY]
- API webhook & DVA tests; Customer Wallet transaction rendering + top-up init test; Rider cashout error handling + Paystack redirect flow tests.
- Terminal verification: `typecheck` + `test` + `build` across all apps.

---

## Stage R7 (`P1`): Real-Time Chat, Ratings, Disputes & Push Notifications

### Why This Stage Exists
`CourierChatView` in `customer-web` is 100% mocked, `RiderChatSheet` doesn't fetch history or receive live messages, `socket.gateway.ts` forbids joining `order:<id>` and skips auth on `chat:send_message`, customers cannot rate riders (`rate-rider` missing), `SupportDeskView` never calls `/disputes`, `DynamicDetailSheet` SOS buttons are stubs, and Web Push (`public/sw.js`) is unimplemented.

### Target Files
- `apps/api/src/socket/socket.gateway.ts`, `apps/api/src/routes/order.routes.ts`, `apps/api/src/routes/notification.routes.ts` (or `order.routes.ts`)
- `apps/customer-web/components/CourierChatView.tsx`, `SupportDeskView.tsx`, `NotificationsCenterView.tsx`, `public/sw.js`, `app/track/[trackingCode]/page.tsx`
- `apps/rider-apk/src/components/RiderChatSheet.tsx`, `RiderSupportSheet.tsx`, `DynamicDetailSheet.tsx`, `RatePassengerModal.tsx`, `App.tsx`, `riderStore.ts`

### [BUILD] Deliverables
1. **Socket & API Upgrades (`apps/api`):** Authenticate `chat:send_message`, auto-join authorized users to `order:<orderId>` rooms, add `POST /api/v1/orders/:orderId/rate-rider` (`1..5` + comment, updating `RiderProfile.rating`), add customer persistent notification feed (`GET /api/v1/notifications`) & Web Push token registration.
2. **Live Bidirectional Chat:** Wire `CourierChatView.tsx` and `RiderChatSheet.tsx` + `rider-apk/App.tsx` to `GET/POST /api/v1/orders/:orderId/messages` and Socket `chat:message_received`; populate real `tel:` phone numbers from active order/rider data.
3. **Disputes, SOS & Ratings:** Wire `SupportDeskView` & tracking page dispute modal to `POST /api/v1/orders/:orderId/disputes`; build post-delivery **Rate Rider** modal on `customer-web`; fix `RiderSupportSheet` payload enums (`severe_weather`, `traffic_gridlock`) and mount it in `App.tsx` instead of `DynamicDetailSheet` toast stubs.
4. **Web Push (`customer-web`):** Add `push` & `notificationclick` listeners in `public/sw.js` and permission opt-in on authenticated `NotificationsCenterView`.

### [TEST] & [VERIFY]
- Socket/REST integration tests for chat room isolation, customer rating rider, dispute filing; frontend tests for live chat rendering & rating submission.
- Terminal verification: `typecheck` + `test` + `build` across all apps.

---

## Stage R8 (`P1`): Customer Live Deliveries Parity, History, Schedule, Repeat, Addresses & Profile

### Why This Stage Exists
`ActiveDeliveriesView` (`>=lg`), `ShipmentHistoryView`, `ScheduleDeliveryView`, `RepeatDeliveryView`, and `SavedAddressesView` run on mock data (including `"Jakarta"`/`"Surabaya"` and `Oct 2026` dates); `Account` shows hardcoded fake numbers while signed out (`2 Live`, `Mastercard •••• 4022`, `14 completed`, `3 New`) + non-semantic clickable `<div>` rows; `Schedule` CTA on `390×844` is covered by `MobileBottomNav`; desktop `Saved Addresses` routes to `New Delivery`; and `ProfileSettingsView` edits never persist.

### Target Files
- `apps/api/src/routes/order.routes.ts`, `auth.routes.ts`, `user.routes.ts` (or `auth.routes.ts`), `apps/api/src/models/User.ts`, `packages/shared-types/src/order.ts`
- `apps/customer-web/app/page.tsx`, `components/ActiveDeliveriesView.tsx`, `ActiveDeliveriesDrawer.tsx`, `ShipmentHistoryView.tsx`, `ScheduleDeliveryView.tsx`, `RepeatDeliveryView.tsx`, `SavedAddressesView.tsx`, `ProfileSettingsView.tsx`, `CustomerDashboard.tsx`, `DesktopHeader.tsx`, `DesktopSidebar.tsx`, `MobileSidebarDrawer.tsx`, `MobileBottomNav.tsx`

### [BUILD] Deliverables
1. **Backend Schemas & Endpoints:** Add `scheduledFor` support to `CreateOrderRequestSchema` and `POST /api/v1/orders`; add `PATCH /api/v1/auth/me` (profile update) and Saved Addresses CRUD endpoints (`GET/POST/DELETE /api/v1/users/addresses`).
2. **Real Deliveries, History & Schedule (`customer-web`):**
   - Replace `Jakarta`/`Surabaya` fixtures in `ActiveDeliveriesView` & `ShipmentHistoryView` with live `GET /api/v1/orders/my-orders` + Socket `order:status_update`; fix `ActiveDeliveriesDrawer` hardcoded `'4921'` PIN & empty phone.
   - Fix `ScheduleDeliveryView` bottom padding so `Confirm & Lock Schedule Slot →` clears `MobileBottomNav` on `390×844`; generate real current/upcoming calendar dates and submit real scheduled orders via `POST /api/v1/orders`.
   - Wire `RepeatDeliveryView` (from delivered orders -> `BookingForm` prefill), `SavedAddressesView` (real CRUD + direct prefill into `BookingForm`), and `activeTab === 'saved_addresses'` branch in `app/page.tsx`.
3. **Profile, Header & Accessible Navigation:** Fix `ProfileSettingsView` initial state race & persist edits via `PATCH /api/v1/auth/me`; remove fake badges (`2 Live`, `4022`, `14 completed`, `3 New`) when empty/signed out; use semantic `<button>` elements for Account menu rows; wire `DesktopHeader` omni-search & user initial and `MobileBottomNav` `onOpenCreate`.

### [TEST] & [VERIFY]
- Tests for scheduled order creation, address CRUD, profile persistence, `SavedAddresses` tab switching, zero `"Jakarta"` strings, and bottom-nav CTA clearance on mobile.
- Terminal verification: `typecheck` + `test` + `build` across `packages/shared-types`, `apps/api`, and `apps/customer-web`.

---

## Stage R9 (`P1`): Mobile Map Polish, Real QR Scanning & Complete Brand/Copy Unification

### Why This Stage Exists
Chrome DevTools (`390×844`) caught visual overlaps on `MobileCustomerMap`, incomplete `Adjust pin` UX (collapses without confirm-pin banner and resets `Dark` map style), slow/blank `Dark` vector tiles, dead camera QR scanning in `HandoverQrView`, hidden `Quick QR` button in rider `MobileBottomNav`, overlapping toasts covering rider top bar, clipped surge pills in `FullMapScreen`, and pervasive leftover taxi/Bolt copy (`Bayniks Driver`, `Passenger is waiting`, `Toyota Corolla 2004`, `DA.44.1`, `IBAN`, `BIC/SWIFT`, `regstep4_bank_account_holder_name_person_be`, `"Choose your adventure."`).

### Target Files
- `apps/customer-web/components/MobileCustomerMap.tsx`, `MobileCustomerHome.tsx`, `HandoverQrView.tsx`
- `apps/rider-apk/src/components/MobileBottomNav.tsx`, `MobileToast.tsx`, `RiderCockpitMapHome.tsx`, `FullMapScreen.tsx`, `RiderLandingScreen.tsx`, `RiderAuthModal.tsx`, `RiderNavigationDrawer.tsx`, `RiderKycScreen.tsx`, `DeliveryHistoryScreen.tsx`, `DriverScoreActivityScreen.tsx`, `RiderSettingsScreen.tsx`, `TripReceiptModal.tsx`, `ConfirmPriceModal.tsx`, `RatePassengerModal.tsx`, `DestinationModeSheet.tsx`

### [BUILD] Deliverables
1. **Customer Mobile Map & Search Polish:**
   - Lift bottom-left attribution/pin pill and bottom-right stacked controls (`bottom-7`) above the collapsed `-mt-5` sheet curve so nothing clips.
   - Add genuine `isAdjustingPin` crosshair mode for **Adjust pin** (`Confirm Pickup Pin` button + preserve selected `Dark`/`Satellite`/`Standard` style).
   - Switch `Dark` primary MapLibre style to fast Carto DarkMatter raster (with OpenFreeMap Dark fallback) so Dark mode renders crisply without blank flashes or missing `wood-pattern` console errors.
   - Replace `"Choose your adventure."` & airport passenger copy with dispatch/parcel copy, and wire `BarcodeDetector` / camera QR decode (with manual tracking code fallback calling real `/api/v1/orders/track/:code`) in `HandoverQrView`.
2. **Rider UI Visual Fixes & Complete Delivery Terminology Purge:**
   - Remove hidden `sr-only pointer-events-none` QR button (or render a clean visible action) in `MobileBottomNav`; position toasts cleanly below top bar (`top-16`) so they never block `Menu`/`Go offline`/`Search`.
   - Fix `FullMapScreen` surge badge positioning, stop mocking `"Yaba"` when map centers in Ikeja, and dynamically reconcile real plate/vehicle/app version across Drawer, Settings, Support SOS, and Portal modal.
   - Replace ALL taxi/driver/passenger/EU copy across Rider components (`Courier`/`Dispatch Rider`, `Customer`/`Recipient`, `Deliveries`, `Confirm Delivery Price`, NUBAN fields instead of `IBAN`/`BIC/SWIFT`, remove raw `regstep4_bank_account_holder_name_person_be` key).

### [TEST] & [VERIFY]
- Grep & test assertions confirming zero leftover `passenger`/`driver` taxi strings, bottom map control clearance, dark style immediate render, and toast placement.
- Terminal verification: `typecheck` + `test` + `build` across `apps/customer-web` and `apps/rider-apk`.

---

## Stage R10 (`P2`): Vendor Multi-Bike Portal & Admin God's-Eye Command Center

### Why This Stage Exists
`/vendor` hardcodes `₦50,000` escrow balance, lacks Socket.io `vendor:<id>` live updates, and plots bikes on a synthetic circle rather than real coordinates. `/admin` polls every 10s instead of listening to `admin:fleet`, uses `window.prompt()` for KYC rejection, and draws a CSS transform radar instead of a real clustered MapLibre map.

### Target Files
- `apps/customer-web/app/vendor/page.tsx`, `apps/customer-web/components/vendor/VendorMultiBikeMap.tsx`
- `apps/customer-web/app/admin/page.tsx`, `apps/customer-web/components/admin/GodsEyeFleetMap.tsx`, `KycApprovalQueue.tsx`

### [BUILD] Deliverables
1. **Vendor Live Portal:** Fetch real `/api/v1/wallet/me`, subscribe to Socket.io `vendor:<id>` (`order:status_update`, `tracking:update`), plot active bikes using real `[lat, lng]` telemetry via MapLibre (or calibrated coordinate projection).
2. **Admin God's-Eye Map & KYC UX:** Connect `/admin` to `admin:fleet` Socket room (`tracking:update`, `rider:emergency_sos`, `admin:order_reassigned`), upgrade `GodsEyeFleetMap` to clustered MapLibre markers (`[lng, lat]`), and replace `window.prompt()` in `KycApprovalQueue` with an accessible structured Rejection Reason modal.

### [TEST] & [VERIFY]
- Update `vendor-portal.test.tsx` & `admin-command.test.tsx` verifying live wallet fetch, real coordinate rendering, socket updates, and rejection modal.
- Terminal verification: `typecheck` + `test` + `build` in `apps/customer-web`.

---

## Stage R11 (`P2`): Durable BullMQ Workers & Termii WhatsApp Notification Pipeline

### Why This Stage Exists
`ARCHITECTURE.md` Stage 16 specifies BullMQ workers for SMS/WhatsApp alerts and reliable background dispatch timers. Currently `bullmq` is not installed, `dispatch.service.ts` uses volatile in-process `setTimeout` Maps for 30s offer expiry, and Termii WhatsApp alerts (`pickupPin`, `deliveryPin`) are unused.

### Target Files
- `apps/api/package.json`, `apps/api/src/queues/` (new BullMQ queue & worker modules), `apps/api/src/services/dispatch.service.ts`, `apps/api/src/services/notification.service.ts`, `apps/api/src/providers/termii.provider.ts`, `apps/api/src/index.ts`

### [BUILD] Deliverables
1. Install `bullmq` cleanly in `apps/api` sharing the Redis connection.
2. Replace `dispatch.service.ts` in-process `setTimeout` expiry with BullMQ delayed jobs (`job-offer-timeout`, idempotent against already-accepted orders).
3. Wire BullMQ `notifications` queue with exponential backoff retries calling Termii DND SMS and Termii WhatsApp template/message delivery (with graceful non-Redis inline fallback only under unit tests).

### [TEST] & [VERIFY]
- Integration tests verifying queued notification jobs, retry/idempotency behavior, and BullMQ offer cascade timeout.
- Terminal verification: `npm run typecheck --prefix apps/api && npm test --prefix apps/api -- --run && npm run build --prefix apps/api`.

---

## Stage R12 (`P2`): Native Android `.apk` Release Hardening & Full-Stack E2E Smoke QA

### Why This Stage Exists
Before shipping `.apk` builds to dispatch riders: `google-services.json` is missing (disabling FCM), `@capacitor/network` is missing, `AndroidManifest.xml` permits cleartext HTTP, bundle ID & IndexedDB still carry legacy `com.lagosexpress.rider` / `lagosexpress_db` identifiers, and `android/app/build.gradle` sets `minifyEnabled false` with no release signing config.

### Target Files
- `apps/rider-apk/package.json`, `apps/rider-apk/capacitor.config.ts`, `apps/rider-apk/android/app/build.gradle`, `AndroidManifest.xml`, `strings.xml`, `MainActivity.java`, `apps/rider-apk/src/services/offlineTelemetryQueue.service.ts`
- `scripts/deploy-verify.mjs`

### [BUILD] Deliverables
1. Install `@capacitor/network` cleanly and wire native online/offline transitions into `offlineTelemetryQueue`.
2. Unify Bayniks Android package/app identity (`com.bayniks.rider` / `Bayniks Rider`, `bayniks_rider_db` with safe migration fallback).
3. Harden release build: document/integrate Firebase `google-services.json` wiring for FCM, disable cleartext HTTP in release builds (`usesCleartextTraffic` false outside debug flavor), configure release signing env hooks + R8 (`minifyEnabled true`), and run `./gradlew assembleDebug` / Capacitor sync check.
4. Full-Stack E2E Walkthrough: Run customer signup -> booking -> Paystack/escrow -> rider online -> offer accept -> live GPS telemetry -> pickup PIN -> POD upload + delivery PIN -> payout & receipt across both apps.

### [TEST] & [VERIFY]
- Run full monorepo `npm run typecheck`, `npm run test`, and `npm run build` across `packages/shared-types`, `apps/api`, `apps/customer-web`, and `apps/rider-apk`, plus live browser mobile QA (`390×844` / `412×915`) verifying zero console/network errors.

