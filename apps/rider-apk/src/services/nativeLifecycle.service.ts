import { App } from '@capacitor/app';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { Capacitor } from '@capacitor/core';

export interface NativeLifecycleOptions {
  isOfferModalOpen: () => boolean;
  onDismissOffer: () => void;
  onHardwareBack?: () => boolean;
}

export class NativeLifecycleService {
  private isInitialized = false;
  private currentOptions: NativeLifecycleOptions | null = null;

  /**
   * Dispatches a cancellable hardware-back event so active modals/subscreens
   * can step back before falling through to app-level tab history or minimizeApp().
   */
  public dispatchHardwareBack(): boolean {
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      const ev = new CustomEvent('bayniks:hardware-back', { cancelable: true });
      window.dispatchEvent(ev);
      if (ev.defaultPrevented) {
        return true;
      }
    }

    if (this.currentOptions?.onHardwareBack?.()) {
      return true;
    }

    if (this.currentOptions?.isOfferModalOpen()) {
      this.currentOptions.onDismissOffer();
      return true;
    }

    return false;
  }

  /**
   * Initializes native Android lifecycle handlers:
   * 1. Hides splash screen smoothly without white flash.
   * 2. Sets high-contrast dark status bar.
   * 3. Intercepts hardware back button: navigates back within app history or closes modals,
   *    and minimizes app only when on the root screen.
   */
  public async initNativeLifecycle(options: NativeLifecycleOptions): Promise<void> {
    this.currentOptions = options;
    if (this.isInitialized) return;
    this.isInitialized = true;

    if (!Capacitor.isNativePlatform()) {
      return;
    }

    try {
      // 1. Reserve dedicated top status bar space with readable dark icons on white background
      await StatusBar.setOverlaysWebView({ overlay: false });
      await StatusBar.setStyle({ style: Style.Light });
      await StatusBar.setBackgroundColor({ color: '#FFFFFF' });
    } catch {
      // Ignore if not supported on platform
    }

    try {
      // 2. Hide Splash Screen after React has rendered
      await SplashScreen.hide();
    } catch {
      // Ignore if not supported
    }

    try {
      // 3. Android Hardware Back Button Interception
      await App.addListener('backButton', async () => {
        const handled = this.dispatchHardwareBack();
        if (handled) {
          return;
        }

        // On root dashboard/landing with no open overlays or history, minimize the APK
        await App.minimizeApp();
      });
    } catch {
      // Ignore in non-native environments
    }
  }
}

export const nativeLifecycleService = new NativeLifecycleService();

