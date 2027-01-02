import type { CapacitorConfig } from '@capacitor/cli'
import { loadEnv } from 'vite'

// The same value that Vite puts in the bundle.
const { VITE_API_URL } = loadEnv('production', '../../', 'VITE_')
const apiIsHttps = VITE_API_URL?.startsWith('https://') ?? false

const config: CapacitorConfig = {
  appId: 'cl.swipezen.app',
  appName: 'SwipeZen',
  webDir: 'dist',
  // The bridge logs what goes through it, and that includes the refresh token.
  loggingBehavior: 'none',
  // The app lives in https://localhost, so the WebView would block an API in http. It only opens
  // that door for the WebView: Android still rejects http outside the debug variant.
  android: { allowMixedContent: !apiIsHttps },
  plugins: {
    // The app is always light: the icons of the bars stay dark even if the phone is in dark mode.
    SystemBars: { style: 'LIGHT' },
  },
}

export default config
