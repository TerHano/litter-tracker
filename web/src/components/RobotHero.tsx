import { useEffect, useId, useState } from 'react'
import {
  AlertTriangle,
  Cat,
  CheckCircle2,
  CircleAlert,
  HelpCircle,
  Moon,
  PauseCircle,
  RotateCw,
  WifiOff,
} from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import type { Robot, RobotState, Summary } from '@/lib/api'
import { levelSeverity } from '@/lib/levels'

const FAULT_CODES = new Set([
  'CSF',
  'BR',
  'PD',
  'OTF',
  'HPF',
  'DPF',
  'DHF',
])

const DRAWER_FULL_CODES = new Set(['DFS', 'DF1', 'DF2'])
const CAT_CODES = new Set(['CD', 'CSI', 'CST'])
const CYCLING_CODES = new Set(['CCP', 'EC'])

type VisualState =
  | 'ready'
  | 'cycling'
  | 'cat'
  | 'drawer-full'
  | 'fault'
  | 'paused'
  | 'sleeping'
  | 'offline'
  | 'unknown'

function resolveVisualState(
  statusCode: string | null | undefined,
  isOnline: boolean | null | undefined,
  isSleeping: boolean | null | undefined,
  isWasteDrawerFull: boolean | null | undefined,
): VisualState {
  const code = statusCode?.toUpperCase()
  if (isOnline === false || code === 'OFFLINE' || code === 'OFF') {
    return 'offline'
  }
  if (code && FAULT_CODES.has(code)) return 'fault'
  if (code && CYCLING_CODES.has(code)) return 'cycling'
  if (code && CAT_CODES.has(code)) return 'cat'
  if (code === 'P') return 'paused'
  if (isWasteDrawerFull === true || (code && DRAWER_FULL_CODES.has(code))) {
    return 'drawer-full'
  }
  if (isSleeping === true) return 'sleeping'
  if (code === 'RDY' || isOnline === true) return 'ready'
  return 'unknown'
}

const STATE_META: Record<
  VisualState,
  {
    fallbackLabel: string
    ledColor: string
    ledAnim: '' | 'lt-led-pulse' | 'lt-led-alert'
    icon: typeof CheckCircle2
    iconColor: string
    badgeTone: string
  }
> = {
  ready: {
    fallbackLabel: 'Ready',
    ledColor: 'var(--chart-1)',
    ledAnim: '',
    icon: CheckCircle2,
    iconColor: 'var(--status-good)',
    badgeTone: 'border-border bg-muted/50 text-foreground',
  },
  cycling: {
    fallbackLabel: 'Clean cycle in progress',
    ledColor: 'var(--chart-1)',
    ledAnim: 'lt-led-pulse',
    icon: RotateCw,
    iconColor: 'var(--chart-1)',
    badgeTone: 'border-[var(--chart-1)]/40 bg-[var(--chart-1)]/10 text-foreground',
  },
  cat: {
    fallbackLabel: 'Cat detected',
    ledColor: 'var(--status-warning)',
    ledAnim: 'lt-led-pulse',
    icon: Cat,
    iconColor: 'var(--status-warning)',
    badgeTone:
      'border-[var(--status-warning)]/40 bg-[var(--status-warning)]/10 text-foreground',
  },
  'drawer-full': {
    fallbackLabel: 'Waste drawer full',
    ledColor: 'var(--status-warning)',
    ledAnim: 'lt-led-pulse',
    icon: AlertTriangle,
    iconColor: 'var(--status-warning)',
    badgeTone:
      'border-[var(--status-warning)]/40 bg-[var(--status-warning)]/10 text-foreground',
  },
  fault: {
    fallbackLabel: 'Attention needed',
    ledColor: 'var(--status-critical)',
    ledAnim: 'lt-led-alert',
    icon: CircleAlert,
    iconColor: 'var(--status-critical)',
    badgeTone:
      'border-[var(--status-critical)]/40 bg-[var(--status-critical)]/10 text-foreground',
  },
  paused: {
    fallbackLabel: 'Paused',
    ledColor: 'var(--status-warning)',
    ledAnim: '',
    icon: PauseCircle,
    iconColor: 'var(--status-warning)',
    badgeTone:
      'border-[var(--status-warning)]/40 bg-[var(--status-warning)]/10 text-foreground',
  },
  sleeping: {
    fallbackLabel: 'Sleep mode',
    ledColor: '#7c6ee6',
    ledAnim: '',
    icon: Moon,
    iconColor: '#7c6ee6',
    badgeTone: 'border-border bg-muted/50 text-foreground',
  },
  offline: {
    fallbackLabel: 'Offline',
    ledColor: 'var(--muted-foreground)',
    ledAnim: '',
    icon: WifiOff,
    iconColor: 'var(--status-critical)',
    badgeTone:
      'border-[var(--status-critical)]/40 bg-[var(--status-critical)]/5 text-foreground',
  },
  unknown: {
    fallbackLabel: 'Status unknown',
    ledColor: 'var(--muted-foreground)',
    ledAnim: '',
    icon: HelpCircle,
    iconColor: 'var(--muted-foreground)',
    badgeTone: 'border-border bg-muted/40 text-muted-foreground',
  },
}

interface Props {
  robot: Robot | undefined
  state: RobotState | undefined
  summary: Summary | undefined
  loading: boolean
  isError?: boolean
}

/**
 * Compact top hero strip pairing a live-state Litter-Robot 4 illustration with
 * hardware status details. The illustration stays calm when idle/ready and
 * animates only when the unit is actively cycling, sensing a cat, sleeping, or
 * reporting a fault (plus an optional one-shot click preview when idle).
 */
export function RobotHero({ robot, state, summary, loading, isError }: Props) {
  const [previewing, setPreviewing] = useState(false)

  // Safety fallback in case prefers-reduced-motion suppresses animationend.
  useEffect(() => {
    if (!previewing) return
    const timer = window.setTimeout(() => setPreviewing(false), 3800)
    return () => window.clearTimeout(timer)
  }, [previewing])

  // When the whole status fetch failed, the section directly below renders
  // WidgetError with Retry -- skip rendering a second error card here.
  if (isError && !state && !summary) return null

  if (loading && !state && !summary) {
    return (
      <section
        className="flex flex-col items-center justify-center py-4 sm:py-6"
        aria-label="Litter-Robot status"
      >
        <Skeleton className="size-40 rounded-full sm:size-44" />
        <Skeleton className="mt-4 h-7 w-32 rounded-full" />
        <Skeleton className="mt-1.5 h-3.5 w-24" />
      </section>
    )
  }

  const isOnline = state?.isOnline ?? summary?.isOnline
  const statusCode = state?.statusCode
  const statusText = state?.statusText ?? summary?.statusText
  const litterLevel = state?.litterLevel ?? summary?.litterLevel
  const wasteDrawerLevel = state?.wasteDrawerLevel ?? summary?.wasteDrawerLevel
  const robotName = summary?.robotName ?? robot?.name ?? 'Litter-Robot 4'

  const visualState = resolveVisualState(
    statusCode,
    isOnline,
    state?.isSleeping,
    state?.isWasteDrawerFull,
  )
  const meta = STATE_META[visualState]
  const StatusIcon = meta.icon
  const statusLabel =
    visualState === 'offline'
      ? 'Offline'
      : statusText || meta.fallbackLabel

  const canPreview =
    visualState !== 'cycling' &&
    visualState !== 'offline' &&
    visualState !== 'fault'

  const glowColor = previewing ? 'var(--chart-1)' : meta.ledColor
  const isGlowActive =
    previewing || (visualState !== 'offline' && visualState !== 'unknown')

  return (
    <section
      className="flex flex-col items-center justify-center py-3 sm:py-5"
      aria-label="Litter-Robot status"
    >
      <div className="relative flex items-center justify-center">
        {/* Soft ambient status glow behind the stage disc */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute size-52 rounded-full blur-2xl transition-opacity duration-500 sm:size-60"
          style={{
            background: isGlowActive
              ? `radial-gradient(circle, color-mix(in srgb, ${glowColor} 28%, transparent) 0%, transparent 70%)`
              : 'radial-gradient(circle, color-mix(in srgb, var(--foreground) 8%, transparent) 0%, transparent 70%)',
          }}
        />

        {/* Circular backdrop disc so the light-toned LR4 shell has clear
            contrast against both white (light mode) and near-black (dark mode)
            page backgrounds without wrapping the hero in a rectangular card. */}
        <div
          aria-hidden="true"
          className="bg-muted/85 ring-border/80 dark:bg-muted/50 pointer-events-none absolute size-40 rounded-full ring-1 sm:size-44"
        />

        <button
          type="button"
          onClick={() => {
            if (canPreview && !previewing) setPreviewing(true)
          }}
          disabled={!canPreview}
          title={canPreview ? 'Click to preview clean cycle' : statusLabel}
          aria-label={
            canPreview
              ? `${robotName}, ${statusLabel}. Activate to preview clean cycle animation.`
              : `${robotName}, ${statusLabel}`
          }
          className={`focus-visible:ring-ring relative z-10 rounded-full p-2 outline-none transition-transform focus-visible:ring-2 disabled:cursor-default ${
            canPreview ? 'cursor-pointer hover:scale-[1.03]' : ''
          }`}
        >
          <LitterRobot4Svg
            visualState={visualState}
            previewing={previewing}
            onPreviewEnd={() => setPreviewing(false)}
            litterLevel={litterLevel}
            wasteDrawerLevel={wasteDrawerLevel}
          />
        </button>
      </div>

      <div className="mt-3 flex flex-col items-center gap-1.5 text-center">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-medium shadow-xs ${meta.badgeTone}`}
        >
          <StatusIcon
            className={`size-3.5 shrink-0 ${
              visualState === 'cycling' ? 'animate-spin' : ''
            }`}
            style={{ color: meta.iconColor }}
            aria-hidden
          />
          {statusLabel}
        </span>
        <p className="text-muted-foreground text-xs">{robotName}</p>
      </div>
    </section>
  )
}

function LitterRobot4Svg({
  visualState,
  previewing,
  onPreviewEnd,
  litterLevel,
  wasteDrawerLevel,
}: {
  visualState: VisualState
  previewing: boolean
  onPreviewEnd: () => void
  litterLevel: number | null | undefined
  wasteDrawerLevel: number | null | undefined
}) {
  const id = useId()
  const shellGradId = `${id}-shell`
  const cavityGradId = `${id}-cavity`
  const clipId = `${id}-globe`
  const glowId = `${id}-glow`

  const meta = STATE_META[visualState]
  const isCycling = visualState === 'cycling'
  const isLit = visualState !== 'offline' && visualState !== 'unknown'
  const effectiveLedAnim = previewing ? 'lt-led-pulse' : meta.ledAnim
  const effectiveLedColor = previewing ? 'var(--chart-1)' : meta.ledColor

  const litterPct =
    litterLevel === null || litterLevel === undefined
      ? null
      : Math.max(0, Math.min(100, litterLevel))
  const litterSev = levelSeverity(litterPct, 'low-is-bad')
  const litterFill =
    litterSev === 'critical'
      ? 'var(--status-critical)'
      : litterSev === 'warning'
        ? 'var(--status-warning)'
        : 'var(--muted-foreground)'
  // Globe interior runs from y=29.5 to y=86.5 (center 58, r=28.5).
  const bedY = litterPct === null ? 77 : 84.5 - (litterPct / 100) * 15

  const drawerPct =
    wasteDrawerLevel === null || wasteDrawerLevel === undefined
      ? null
      : Math.max(0, Math.min(100, wasteDrawerLevel))
  const drawerSev = levelSeverity(drawerPct, 'high-is-bad', 50, 80)
  const drawerFill = {
    ok: 'var(--chart-1)',
    warning: 'var(--status-warning)',
    critical: 'var(--status-critical)',
    unknown: 'var(--muted-foreground)',
  }[drawerSev]

  const drumClass = isCycling
    ? 'lt-robot-cycling'
    : previewing
      ? 'lt-robot-preview'
      : undefined

  return (
    <svg
      viewBox="0 0 120 132"
      className={`h-[136px] w-[124px] sm:h-[150px] sm:w-[136px] ${
        visualState === 'offline' ? 'opacity-60' : ''
      }`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={shellGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--card)" />
          <stop offset="100%" stopColor="var(--muted)" />
        </linearGradient>
        <radialGradient id={cavityGradId} cx="50%" cy="42%" r="60%">
          <stop offset="0%" stopColor="var(--muted)" />
          <stop offset="100%" stopColor="var(--background)" />
        </radialGradient>
        <clipPath id={clipId}>
          <circle cx="60" cy="58" r="28" />
        </clipPath>
        <filter id={glowId} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="2.4" />
        </filter>
      </defs>

      {/* Soft ground shadow */}
      <ellipse
        cx="60"
        cy="126"
        rx="37"
        ry="3.8"
        fill="currentColor"
        opacity="0.09"
      />

      {/* Base pedestal housing the waste drawer */}
      <path
        d="M 25 84 L 95 84 L 99 115 Q 99 122 91 122 L 29 122 Q 21 122 21 115 Z"
        fill="var(--muted)"
        stroke="var(--border)"
        strokeWidth="1.5"
      />

      {/* Main LR4 domed bonnet / shell */}
      <path
        d="M 20 87 C 16 58 20 10 60 10 C 100 10 104 58 100 87 Q 99 94 92 94 L 28 94 Q 21 94 20 87 Z"
        fill={`url(#${shellGradId})`}
        stroke="var(--border)"
        strokeWidth="1.5"
      />

      {/* Recessed circular bezel around the globe opening */}
      <circle
        cx="60"
        cy="58"
        r="34"
        fill="var(--background)"
        stroke="var(--border)"
        strokeWidth="1.4"
      />

      {/* Curved top LED light bar track (signature LR4 5-segment arch) */}
      <path
        d="M 33.2 35.5 A 35 35 0 0 1 86.8 35.5"
        fill="none"
        stroke="var(--border)"
        strokeWidth="5"
        strokeLinecap="round"
        opacity="0.85"
      />

      {/* Soft LED glow halo when active */}
      {isLit && (
        <path
          d="M 33.2 35.5 A 35 35 0 0 1 86.8 35.5"
          fill="none"
          stroke={effectiveLedColor}
          strokeWidth="5"
          strokeLinecap="round"
          opacity="0.45"
          filter={`url(#${glowId})`}
          className={effectiveLedAnim}
        />
      )}

      {/* 5-segment LED bar */}
      <path
        d="M 33.2 35.5 A 35 35 0 0 1 86.8 35.5"
        fill="none"
        stroke={isLit ? effectiveLedColor : 'var(--muted-foreground)'}
        strokeWidth="3"
        strokeLinecap="round"
        strokeDasharray="9.5 3.4"
        opacity={isLit ? 1 : 0.28}
        className={isLit ? effectiveLedAnim : undefined}
      />

      {/* Circular globe interior */}
      <g clipPath={`url(#${clipId})`}>
        <circle cx="60" cy="58" r="28" fill={`url(#${cavityGradId})`} />

        {/* Rotating inner drum + sifter ribs + litter bed */}
        <g
          className={drumClass}
          style={{ transformOrigin: '60px 58px' }}
          onAnimationEnd={() => {
            if (previewing) onPreviewEnd()
          }}
        >
          {/* Inner drum liner contour */}
          <circle
            cx="60"
            cy="58"
            r="23.5"
            fill="none"
            stroke="var(--border)"
            strokeWidth="1"
            strokeDasharray="6 4"
            opacity="0.8"
          />

          {/* Internal sifter grate / waste chute accent on the upper-left wall */}
          <path
            d="M 39 46 C 42 40 48 36 55 35"
            fill="none"
            stroke="var(--muted-foreground)"
            strokeWidth="2"
            strokeLinecap="round"
            opacity="0.28"
          />
          <path
            d="M 41 51 C 43 46 47 42 53 40"
            fill="none"
            stroke="var(--muted-foreground)"
            strokeWidth="1.4"
            strokeLinecap="round"
            opacity="0.22"
          />
          {/* Small waste port notch on the opposite side for clear rotation cue */}
          <rect
            x="76"
            y="43"
            width="5"
            height="10"
            rx="2.5"
            transform="rotate(24 78.5 48)"
            fill="var(--muted-foreground)"
            opacity="0.2"
          />

          {/* Litter bed level inside the globe (dashed line if reading is null) */}
          {litterPct === null ? (
            <line
              x1="34"
              y1="77"
              x2="86"
              y2="77"
              stroke="var(--muted-foreground)"
              strokeWidth="1.5"
              strokeDasharray="3 3"
              opacity="0.4"
            />
          ) : (
            <g>
              <path
                d={`M 28 ${bedY} Q 60 ${bedY - 2.6} 92 ${bedY} L 92 90 L 28 90 Z`}
                fill={litterFill}
                opacity={litterSev === 'ok' ? 0.22 : 0.32}
              />
              <path
                d={`M 31 ${bedY} Q 60 ${bedY - 2.6} 89 ${bedY}`}
                fill="none"
                stroke={litterFill}
                strokeWidth="1.5"
                opacity={litterSev === 'ok' ? 0.45 : 0.85}
              />
              {/* Subtle litter granules */}
              <circle cx="48" cy={bedY + 4} r="1" fill={litterFill} opacity="0.35" />
              <circle cx="61" cy={bedY + 3} r="1" fill={litterFill} opacity="0.35" />
              <circle cx="71" cy={bedY + 5} r="1" fill={litterFill} opacity="0.35" />
            </g>
          )}
        </g>

        {/* Minimalist cat silhouette peeking in when cat sensor is active */}
        {visualState === 'cat' && (
          <g className="lt-cat-peek">
            <path
              d="M 46 86 L 47 68 L 45 58 L 53 63 Q 60 61 67 63 L 75 58 L 73 68 L 74 86 Z"
              fill="var(--foreground)"
              opacity="0.82"
            />
            <circle cx="55.5" cy="70.5" r="1.4" fill="var(--background)" />
            <circle cx="64.5" cy="70.5" r="1.4" fill="var(--background)" />
          </g>
        )}
      </g>

      {/* Subtle inner rim shadow ring */}
      <circle
        cx="60"
        cy="58"
        r="28"
        fill="none"
        stroke="var(--border)"
        strokeWidth="1.4"
      />

      {/* Signature LR4 front fence / entry lip */}
      <path
        d="M 36 82.5 Q 60 87.5 84 82.5 L 82 90 Q 60 94 38 90 Z"
        fill="var(--card)"
        stroke="var(--border)"
        strokeWidth="1.3"
      />

      {/* Bottom waste drawer recess + live fill indicator */}
      <rect
        x="34"
        y="100"
        width="52"
        height="15"
        rx="4"
        fill="var(--background)"
        stroke="var(--border)"
        strokeWidth="1.3"
      />
      {/* Drawer pull handle */}
      <line
        x1="53"
        y1="104"
        x2="67"
        y2="104"
        stroke="var(--muted-foreground)"
        strokeWidth="1.6"
        strokeLinecap="round"
        opacity="0.45"
      />
      {/* Live waste drawer fill bar */}
      <rect
        x="40"
        y="108.5"
        width="40"
        height="3.5"
        rx="1.75"
        fill="var(--muted)"
      />
      {drawerPct !== null && drawerPct > 0 && (
        <rect
          x="40"
          y="108.5"
          width={Math.max(3.5, (drawerPct / 100) * 40)}
          height="3.5"
          rx="1.75"
          fill={drawerFill}
        />
      )}

      {/* Sleep-mode floating Zs */}
      {visualState === 'sleeping' && (
        <g fill="#7c6ee6" fontWeight="600" fontFamily="var(--font-sans)">
          <text x="92" y="26" fontSize="10" className="lt-zzz">
            z
          </text>
          <text
            x="99"
            y="18"
            fontSize="8"
            className="lt-zzz"
            style={{ animationDelay: '1.1s' }}
          >
            z
          </text>
        </g>
      )}
    </svg>
  )
}
