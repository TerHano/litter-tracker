import { useEffect, useState } from 'react'

export type ThemePreference = 'system' | 'light' | 'dark'

const STORAGE_KEY = 'lt-theme'
const THEME_EVENT = 'lt-theme-change'

function readStoredPreference(): ThemePreference {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY)
    if (saved === 'light' || saved === 'dark') return saved
  } catch {
    /* Storage can be unavailable in restricted contexts; fall back to system. */
  }
  return 'system'
}

function readForcedPreference(): 'light' | 'dark' | null {
  const forced = new URLSearchParams(window.location.search).get('theme')
  return forced === 'dark' || forced === 'light' ? forced : null
}

function applyTheme(preference: ThemePreference) {
  const forced = readForcedPreference()
  const effective = forced ?? preference
  const dark =
    effective === 'dark' ||
    (effective === 'system' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', dark)
}

export function setThemePreference(next: ThemePreference) {
  try {
    if (next === 'system') {
      window.localStorage.removeItem(STORAGE_KEY)
    } else {
      window.localStorage.setItem(STORAGE_KEY, next)
    }
  } catch {
    /* Still apply for the current session even if storage is unavailable. */
  }
  applyTheme(next)
  window.dispatchEvent(new CustomEvent<ThemePreference>(THEME_EVENT, { detail: next }))
}

export function useThemePreference(): [ThemePreference, (next: ThemePreference) => void] {
  const [preference, setPreference] = useState<ThemePreference>(() => readStoredPreference())

  useEffect(() => {
    const onCustom = (e: Event) => {
      const detail = (e as CustomEvent<ThemePreference>).detail
      setPreference(detail ?? readStoredPreference())
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) setPreference(readStoredPreference())
    }
    window.addEventListener(THEME_EVENT, onCustom)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(THEME_EVENT, onCustom)
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  return [preference, setThemePreference]
}

/**
 * shadcn's dark tokens live under a `.dark` class, so the user's preference
 * (or OS preference when set to 'system') has to be mirrored onto <html> for
 * the chart palette's dark steps to apply. Dark mode here is a selected set of
 * colors, not an automatic inversion.
 *
 * `?theme=dark` / `?theme=light` pins the mode regardless of saved or OS
 * settings, which is how the palette gets checked in both modes.
 */
export function useThemeSync() {
  const [preference] = useThemePreference()

  useEffect(() => {
    applyTheme(preference)

    if (readForcedPreference() || preference !== 'system') return

    const query = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => applyTheme('system')
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [preference])
}
