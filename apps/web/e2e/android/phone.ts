import { execFileSync } from 'node:child_process'
import { _android as android, expect, type AndroidDevice, type Page } from '@playwright/test'

const APP_ID = 'cl.swipezen.app'

// Every process of the app during the run, because closing it is part of the tests.
const pids = new Set<number>()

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
  const webView = findWebView()!
  pids.add(webView.pid())
  const page = await webView.page()
  page.setDefaultTimeout(30_000)
  return page
}

// As when the system kills it: nothing in memory survives.
export async function killApp(): Promise<void> {
  adb('shell', 'am', 'force-stop', APP_ID)
  await expect.poll(appPid).toBeNull()
}

// What the system does when another app needs the memory. It only closes one that is not in use.
export async function killInBackground(): Promise<void> {
  adb('shell', 'input', 'keyevent', 'KEYCODE_HOME')
  await expect.poll(currentActivity).not.toContain(APP_ID)
  // The WebView can take five seconds to write what the page saved.
  await new Promise((resolve) => setTimeout(resolve, 6_000))
  await expect
    .poll(
      () => {
        adb('shell', 'am', 'kill', APP_ID)
        return appPid()
      },
      { timeout: 30_000 },
    )
    .toBeNull()
}

const LOG_TOPICS =
  /chromium|capacitor|cleartext|cors|keystore|securestorage|androidruntime|exception|fatal/i

// What the system wrote about the app and says something about a failure.
export function appLog(): string[] {
  const pid = appPid()
  if (pid) pids.add(pid)
  return adb('logcat', '-d', '-v', 'threadtime')
    .split('\n')
    .filter((line) => LOG_TOPICS.test(line))
    .filter((line) => line.includes(APP_ID) || pids.has(Number(line.trim().split(/\s+/)[2])))
}

// A slow emulator can hang the launcher, and its «isn't responding» window stays on top of the app and
// takes every key and touch. When it is SwipeZen the one that hangs, the test has to fail.
async function closeHungApps(): Promise<void> {
  await expect
    .poll(() => {
      const hung = currentFocus().match(/Application Not Responding: ([\w.]+)/)?.[1]
      if (!hung || hung === APP_ID) return true
      console.log(`${hung} no responde: se cierra`)
      adb('shell', 'am', 'force-stop', hung)
      return false
    })
    .toBe(true)
}

function currentFocus(): string {
  return adb('shell', 'dumpsys', 'window').match(/mCurrentFocus=[^\n]*/)?.[0] ?? ''
}

export async function pressBack(): Promise<void> {
  await closeHungApps()
  adb('shell', 'input', 'keyevent', 'KEYCODE_BACK')
}

// The activity on top, with the name of its package.
export function currentActivity(): string {
  const dump = adb('shell', 'dumpsys', 'activity', 'activities')
  return dump.match(/(?:topResumedActivity|mResumedActivity)[^\n]*/)?.[0] ?? ''
}

// Back goes to the window with the focus, and an open keyboard takes the first one.
export function inputState(): string {
  const keyboard = adb('shell', 'dumpsys', 'input_method').match(/mInputShown=\w+/)?.[0]
  return [keyboard, currentFocus(), currentActivity()].join('\n')
}

// Taps in what does not belong to the page, such as the file picker of the system.
export async function tapNative(description: string, matches: (node: string) => boolean) {
  await closeHungApps()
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
