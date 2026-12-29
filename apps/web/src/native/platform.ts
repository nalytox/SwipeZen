import { Capacitor } from '@capacitor/core'

// The plugins load only where this is true, so the browser never downloads them.
export function isNative(): boolean {
  return Capacitor.isNativePlatform()
}
