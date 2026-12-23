import { useState } from 'react'
import {
  ArrowLeft,
  BellOff,
  CircleAlert,
  Info,
  LogOut,
  Monitor,
  Moon,
  Sun,
  TriangleAlert,
  X,
} from 'lucide-react'
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { WidgetError } from '@/components/WidgetError'
import { useSession, useSignOut } from '@/hooks/useAuth'
import {
  useNotificationAlerts,
  useNotificationSettings,
  useUpdateNotificationSettings,
} from '@/hooks/useNotificationSettings'
import { useThemePreference, type ThemePreference } from '@/hooks/useThemeSync'
import type { NotificationSeverity } from '@/lib/api'
import { dateTime } from '@/lib/format'

/** Same reservation as the health panel: color never carries meaning alone,
 *  so every severity ships with an icon and a word. */
const SEVERITY = {
  critical: { icon: CircleAlert, color: 'var(--status-critical)', word: 'Urgent' },
  warning: { icon: TriangleAlert, color: 'var(--status-warning)', word: 'Heads-up' },
  info: { icon: Info, color: 'var(--muted-foreground)', word: 'Informational' },
} as const satisfies Record<NotificationSeverity, unknown>

const HOURS = Array.from({ length: 24 }, (_, hour) => hour)

/** 30-100% in fives. Below 30 the drawer is barely used, and finer steps
 *  than five are past what the drawer sensor can tell apart. A value saved
 *  outside the list (the API allows 10-100) is added so it still shows. */
const drawerLevels = (current: number) =>
  [...new Set([...Array.from({ length: 15 }, (_, i) => 30 + i * 5), current])].sort(
    (a, b) => a - b,
  )

const hourLabel = (hour: number) => {
  const suffix = hour < 12 ? 'am' : 'pm'
  const twelve = hour % 12 === 0 ? 12 : hour % 12
  return `${twelve}:00 ${suffix}`
}

/** A switch rather than a checkbox: this toggles a setting that takes effect
 *  immediately, with no form to submit. role="switch" is what tells a screen
 *  reader that, and the label is wired through aria-labelledby. */
function Toggle({
  checked,
  onChange,
  disabled,
  labelId,
}: {
  checked: boolean
  onChange: (next: boolean) => void
  disabled?: boolean
  labelId: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelId}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`focus-visible:ring-ring relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border border-transparent transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 after:absolute after:-inset-x-0.5 after:-inset-y-2.5 after:content-[''] ${
        checked ? 'bg-primary' : 'bg-input'
      }`}
    >
      <span
        className={`bg-background pointer-events-none block size-5 rounded-full shadow transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-0.5'
        }`}
      />
    </button>
  )
}

export function NotificationSettings({ onBack }: { onBack: () => void }) {
  const settings = useNotificationSettings()
  const alerts = useNotificationAlerts()
  const update = useUpdateNotificationSettings()
  const session = useSession()
  const signOut = useSignOut()
  const [theme, setTheme] = useThemePreference()
  const [showHistory, setShowHistory] = useState(false)

  const data = settings.data
  const config = data?.config

  // Quiet hours are stored as two nullable columns; the UI treats "both set"
  // as on. Clearing sets both back to null rather than to equal values, which
  // the ingester would read as a zero-length window.
  const quietOn =
    config?.quietHoursStart !== null && config?.quietHoursStart !== undefined

  return (
    <div className="lt-safe bg-background min-h-svh">
      <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
        <header className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            onClick={onBack}
            aria-label="Back to dashboard"
          >
            <ArrowLeft className="size-4" aria-hidden />
          </Button>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
            <p className="text-muted-foreground text-sm">
              Appearance and phone notifications through ntfy.
            </p>
          </div>
        </header>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Appearance</CardTitle>
            <CardDescription>
              Follow your device theme or pin light or dark mode.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Tabs
              value={theme}
              onValueChange={(value) => setTheme(value as ThemePreference)}
            >
              <TabsList>
                <TabsTrigger value="system">
                  <Monitor className="size-3.5" aria-hidden />
                  System
                </TabsTrigger>
                <TabsTrigger value="light">
                  <Sun className="size-3.5" aria-hidden />
                  Light
                </TabsTrigger>
                <TabsTrigger value="dark">
                  <Moon className="size-3.5" aria-hidden />
                  Dark
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </CardContent>
        </Card>

        {update.isError && (
          <Alert className="border-[var(--status-critical)]/40 bg-[var(--status-critical)]/5">
            <TriangleAlert
              className="size-4 text-[var(--status-critical)]"
              aria-hidden
            />
            <AlertTitle>Couldn't save setting</AlertTitle>
            <AlertDescription>
              The server did not accept the change, so it was reverted. Try
              again in a moment.
            </AlertDescription>
            <AlertAction>
              <Button
                variant="ghost"
                size="icon-xs"
                onClick={() => update.reset()}
                aria-label="Dismiss error"
              >
                <X className="size-3.5" aria-hidden />
              </Button>
            </AlertAction>
          </Alert>
        )}

        {settings.isError && (
          <WidgetError what="notification settings" onRetry={() => void settings.refetch()} />
        )}

        {settings.isPending && <Skeleton className="h-64 w-full" />}

        {data && !data.deliveryConfigured && (
          <Card className="bg-[var(--status-warning)]/5 ring-[var(--status-warning)]/40">
            <CardContent className="flex items-start gap-3 py-4 text-sm">
              <BellOff
                className="mt-0.5 size-4 shrink-0"
                style={{ color: 'var(--status-warning)' }}
                aria-hidden
              />
              <p>
                No ntfy topic is configured, so nothing is being sent. Set{' '}
                <code className="bg-muted rounded px-1 py-0.5">NTFY_TOPIC</code> in{' '}
                <code className="bg-muted rounded px-1 py-0.5">.env</code> and restart
                the ingester. Choices below are saved either way.
              </p>
            </CardContent>
          </Card>
        )}

        {data && config && (
          <>
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Delivery</CardTitle>
                <CardDescription>
                  Nothing is sent while this is off, whatever is selected below.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="flex items-center justify-between gap-4">
                  <span id="master-switch" className="text-sm font-medium">
                    Send notifications
                  </span>
                  <Toggle
                    checked={config.enabled}
                    labelId="master-switch"
                    onChange={(enabled) => update.mutate({ config: { ...config, enabled } })}
                  />
                </div>

                <div
                  className={`space-y-3 border-t pt-4 transition-opacity ${!config.enabled ? 'opacity-60' : ''}`}
                >
                  <div className="flex items-center justify-between gap-4">
                    <span
                      id="quiet-switch"
                      className="flex items-center gap-2 text-sm font-medium"
                    >
                      <Moon className="text-muted-foreground size-4" aria-hidden />
                      Quiet hours
                    </span>
                    <Toggle
                      checked={quietOn}
                      labelId="quiet-switch"
                      disabled={!config.enabled}
                      onChange={(on) =>
                        update.mutate({
                          config: {
                            ...config,
                            quietHoursStart: on ? 22 : null,
                            quietHoursEnd: on ? 7 : null,
                          },
                        })
                      }
                    />
                  </div>
                  <p className="text-muted-foreground text-sm">
                    Holds the heads-up notifications until morning. Urgent ones —
                    repeated trips to the box, no visits at all — still come through,
                    because those are the ones worth waking up for.
                  </p>
                  {quietOn && (
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="text-muted-foreground">From</span>
                      <Select
                        value={String(config.quietHoursStart)}
                        disabled={!config.enabled}
                        onValueChange={(value) =>
                          update.mutate({
                            config: { ...config, quietHoursStart: Number(value) },
                          })
                        }
                      >
                        <SelectTrigger className="w-32" aria-label="Quiet hours start">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {HOURS.map((hour) => (
                            <SelectItem key={hour} value={String(hour)}>
                              {hourLabel(hour)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <span className="text-muted-foreground">until</span>
                      <Select
                        value={String(config.quietHoursEnd)}
                        disabled={!config.enabled}
                        onValueChange={(value) =>
                          update.mutate({
                            config: { ...config, quietHoursEnd: Number(value) },
                          })
                        }
                      >
                        <SelectTrigger className="w-32" aria-label="Quiet hours end">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {HOURS.map((hour) => (
                            <SelectItem key={hour} value={String(hour)}>
                              {hourLabel(hour)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </div>

                <div
                  className={`space-y-3 border-t pt-4 transition-opacity ${!config.enabled ? 'opacity-60' : ''}`}
                >
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="text-muted-foreground">Send the daily summary at</span>
                    <Select
                      value={String(config.digestHour)}
                      disabled={!config.enabled}
                      onValueChange={(value) =>
                        update.mutate({ config: { ...config, digestHour: Number(value) } })
                      }
                    >
                      <SelectTrigger className="w-32" aria-label="Daily summary time">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {HOURS.map((hour) => (
                          <SelectItem key={hour} value={String(hour)}>
                            {hourLabel(hour)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-lg">What to send</CardTitle>
                <CardDescription>
                  Only things the Whisker app does not already tell you. Litter low,
                  faults and offline alerts stay in Whisker rather than arriving
                  twice.
                </CardDescription>
              </CardHeader>
              <CardContent
                className={`divide-y transition-opacity ${!config.enabled ? 'opacity-60' : ''}`}
              >
                {data.kinds.map((kind) => {
                  const severity = SEVERITY[kind.severity]
                  const Icon = severity.icon
                  const labelId = `kind-${kind.kind}`
                  return (
                    <div
                      key={kind.kind}
                      className="flex items-start justify-between gap-4 py-4 first:pt-0 last:pb-0"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <Icon
                            className="size-4 shrink-0"
                            style={{ color: severity.color }}
                            aria-hidden
                          />
                          <span id={labelId} className="text-sm font-medium">
                            {kind.label}
                          </span>
                          <span className="text-muted-foreground text-xs">
                            {severity.word}
                          </span>
                        </div>
                        <p className="text-muted-foreground text-sm">{kind.description}</p>
                        {kind.kind === 'drawer-level' && kind.enabled && (
                          <div className="flex flex-wrap items-center gap-2 pt-2 text-sm">
                            <span className="text-muted-foreground">Alert at</span>
                            <Select
                              value={String(config.drawerAlertPercent)}
                              disabled={!config.enabled}
                              onValueChange={(value) =>
                                update.mutate({
                                  config: { ...config, drawerAlertPercent: Number(value) },
                                })
                              }
                            >
                              <SelectTrigger className="w-24" aria-label="Drawer alert level">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {drawerLevels(config.drawerAlertPercent).map((pct) => (
                                  <SelectItem key={pct} value={String(pct)}>
                                    {pct}%
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <span className="text-muted-foreground">full</span>
                          </div>
                        )}
                      </div>
                      <Toggle
                        checked={kind.enabled}
                        labelId={labelId}
                        disabled={!config.enabled}
                        onChange={(enabled) =>
                          update.mutate({ kinds: { [kind.kind]: enabled } })
                        }
                      />
                    </div>
                  )
                })}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Recent alerts</CardTitle>
                <CardDescription>
                  What has fired, whether or not it reached your phone.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {!showHistory ? (
                  <Button variant="outline" onClick={() => setShowHistory(true)}>
                    Show history
                  </Button>
                ) : alerts.isError ? (
                  <WidgetError
                    what="recent alerts"
                    onRetry={() => void alerts.refetch()}
                    height="h-[140px]"
                  />
                ) : alerts.isPending ? (
                  <Skeleton className="h-24 w-full" />
                ) : alerts.data?.length ? (
                  <ul className="divide-y text-sm">
                    {alerts.data.map((alert) => (
                      <li key={alert.id} className="space-y-1 py-3 first:pt-0 last:pb-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">{alert.title}</span>
                          <span className="text-muted-foreground text-xs">
                            {dateTime(alert.raisedAt)}
                          </span>
                          {alert.clearedAt && (
                            <span className="text-muted-foreground text-xs">· resolved</span>
                          )}
                        </div>
                        <p className="text-muted-foreground">{alert.body}</p>
                        {alert.notifyError && (
                          <p style={{ color: 'var(--status-critical)' }}>
                            Delivery failed: {alert.notifyError}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-muted-foreground text-sm">
                    Nothing has fired yet.
                  </p>
                )}
              </CardContent>
            </Card>

            <p className="text-muted-foreground text-sm">
              These are prompts to go and look at your cat, not diagnoses. Anything
              marked urgent is worth acting on the same day.
            </p>
          </>
        )}

        {session.data?.authRequired && (
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Session</CardTitle>
              <CardDescription>
                Sign out on this device. You will need the dashboard password to
                sign back in.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button
                variant="outline"
                onClick={() => signOut.mutate()}
                disabled={signOut.isPending}
              >
                <LogOut data-icon="inline-start" aria-hidden />
                {signOut.isPending ? 'Signing out…' : 'Sign out'}
              </Button>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  )
}
