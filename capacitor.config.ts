/**
 * Capacitor configuration for wrapping apklong into a native Android APK.
 * Usage:
 *   npm run build
 *   npx cap add android
 *   npx cap sync android
 *   npx cap open android
 */
const config = {
  appId: 'app.apklong.store',
  appName: 'apklong',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#0B0F14',
  },
};

export default config;
