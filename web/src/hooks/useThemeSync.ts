import { useEffect } from 'react'

/**
 * shadcn's dark tokens live under a `.dark` class, so the OS preference has to
 * be mirrored onto <html> for the chart palette's dark steps to apply. Dark
 * mode here is a selected set of colors, not an automatic inversion.
 *
 * `?theme=dark` / `?theme=light` pins the mode regardless of the OS setting,
 * which is how the palette gets checked in both modes without changing system
 * preferences.
 */
export function useThemeSync() {
  useEffect(() => {
    const forced = new URLSearchParams(window.location.search).get('theme')
    if (forced === 'dark' || forced === 'light') {
      document.documentElement.classList.toggle('dark', forced === 'dark')
      return
    }

    const query = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () =>
      document.documentElement.classList.toggle('dark', query.matches)
    apply()
    query.addEventListener('change', apply)
    return () => query.removeEventListener('change', apply)
  }, [])
}
