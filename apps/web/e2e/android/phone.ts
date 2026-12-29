import { execFileSync } from 'node:child_process'
import { _android as android, expect, type AndroidDevice, type Page } from '@playwright/test'

const APP_ID = 'cl.swipezen.app'

export function adb(...args: string[]): string {
  return execFileSync('adb', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
}

export async function connect(): Promise<AndroidDevice> {
  const [device] = await android.devices()
  if (!device) throw new Error('No hay ningún emulador: revisa `adb devices`')
  return device
}

function appPid(): number | null {
  try {
    return Number(adb('shell', 'pidof', APP_ID).trim()) || null
  } catch {
    // pidof fails when the process does not exist.
    return null
  }
}

export async function openApp(device: AndroidDevice): Promise<Page> {
  adb('shell', 'am', 'start', '-W', '-n', `${APP_ID}/.MainActivity`)
  // By process: right after closing the app, Playwright can still list the WebView of the old one.
  const findWebView = () => device.webViews().find((view) => view.pid() === appPid())
  await expect.poll(() => findWebView() !== undefined, { timeout: 60_000 }).toBe(true)
  const page = await findWebView()!.page()
  page.setDefaultTimeout(30_000)
  return page
}

// As when the system kills it: nothing in memory survives.
export async function killApp(): Promise<void> {
  adb('shell', 'am', 'force-stop', APP_ID)
  await expect.poll(appPid).toBeNull()
}

export function pressBack(): void {
  adb('shell', 'input', 'keyevent', 'KEYCODE_BACK')
}

// The activity on top, with the name of its package.
export function currentActivity(): string {
  const dump = adb('shell', 'dumpsys', 'activity', 'activities')
  return dump.match(/(?:topResumedActivity|mResumedActivity)[^\n]*/)?.[0] ?? ''
}

// Taps in what does not belong to the page, such as the file picker of the system.
export async function tapNative(description: string, matches: (node: string) => boolean) {
  await expect
    .poll(
      () => {
        const node = readScreen().find(matches)
        const bounds = node?.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/)
        if (!bounds) return `${description} no está en pantalla`
        const [left, top, right, bottom] = bounds.slice(1).map(Number) as [
          number,
          number,
          number,
          number,
        ]
        const [x, y] = [(left + right) / 2, (top + bottom) / 2]
        adb('shell', 'input', 'tap', String(Math.round(x)), String(Math.round(y)))
        return 'tocado'
      },
      { timeout: 60_000, intervals: [1_000] },
    )
    .toBe('tocado')
}

function readScreen(): string[] {
  try {
    adb('shell', 'uiautomator', 'dump', '/sdcard/screen.xml')
    return adb('shell', 'cat', '/sdcard/screen.xml').match(/<node [^>]*>/g) ?? []
  } catch {
    // It fails while something moves: the next attempt reads it again.
    return []
  }
}
