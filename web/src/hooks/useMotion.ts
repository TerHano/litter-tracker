import { useEffect, useRef, useState } from 'react'

/**
 * Returns a key that changes only when the displayed value changes, for
 * re-triggering a CSS animation.
 *
 * A poll returning the same number produces no key change and therefore no
 * motion -- the highlight means "this just changed", so firing it on unchanged
 * data would make it meaningless.
 *
 * Deliberately not used for charts: Recharts restarts its reveal whenever the
 * data identity changes, and TanStack Query hands it a fresh array every
 * minute, so animated charts never settle. Charts stay static.
 */
export function useChangeKey(value: unknown): number {
  const previous = useRef(value)
  const [key, setKey] = useState(0)

  useEffect(() => {
    if (previous.current !== value) {
      previous.current = value
      setKey((k) => k + 1)
    }
  }, [value])

  return key
}
