import type { CapacitorConfig } from '@capacitor/cli';

const isDebugCleartext = process.env.CAPACITOR_DEBUG_CLEARTEXT === 'true';

const config: CapacitorConfig = {
  appId: 'com.bayniks.rider',
  appName: 'Bayniks Rider',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    cleartext: isDebugCleartext,
  },
  android: {
    useLegacyBridge: true,
    allowMixedContent: isDebugCleartext,
  },
  plugins: {
    SystemBars: {
      insetsHandling: 'native',
      style: 'LIGHT',
    },
    SplashScreen: {
      launchShowDuration: 500,
      launchAutoHide: true,
      backgroundColor: '#FFFFFF',
      showSpinner: false,
      androidScaleType: 'CENTER_CROP',
      splashFullScreen: false,
      splashImmersive: false,
    },
    StatusBar: {
      overlaysWebView: false,
      style: 'LIGHT',
      backgroundColor: '#FFFFFF',
    },
  },
};

export default config;
