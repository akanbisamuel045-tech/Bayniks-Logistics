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
    SplashScreen: {
      launchShowDuration: 2000,
      launchAutoHide: false,
      backgroundColor: '#090D16',
      showSpinner: false,
      androidScaleType: 'CENTER_CROP',
      splashFullScreen: true,
      splashImmersive: true,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#090D16',
    },
  },
};

export default config;
