import { Cat } from 'lucide-react'

/**
 * The gap between React mounting and knowing whether there is a session.
 *
 * Deliberately identical to the pre-bundle splash in index.html -- same
 * classes, same markup -- so the handover from static HTML to React is
 * invisible: the icon keeps breathing, the bar keeps sliding, nothing blinks.
 * The styles live in index.html because they have to paint before this bundle
 * exists; edit the two together.
 */
export function AppLoading({ label = 'Loading your litter box…' }) {
  // The splash fades in 240ms after navigation so a fast load flashes nothing.
  // This element is a brand new node, so its animation would restart that
  // countdown and blink the screen mid-load. Resuming the original timeline
  // instead makes the handover continuous: already past 240ms, it is simply
  // already visible.
  const delay = Math.max(0, 240 - performance.now())

  return (
    <div
      className="lt-splash"
      style={{ animationDelay: `${delay}ms` }}
      role="status"
      aria-live="polite"
    >
      <div className="lt-splash-mark">
        <Cat aria-hidden />
      </div>
      <p className="lt-splash-text">{label}</p>
      <div className="lt-splash-bar">
        <span />
      </div>
    </div>
  )
}
