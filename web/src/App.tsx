import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AppLoading } from '@/components/AppLoading'
import { Dashboard } from '@/components/Dashboard'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { LoginCard } from '@/components/LoginCard'
import { SESSION_KEY, useSession } from '@/hooks/useAuth'
import { useThemeSync } from '@/hooks/useThemeSync'
import { ApiError, type Session } from '@/lib/api'

const queryCache = new QueryCache({
  // A session that expires while a tab is open shows up as a 401 on the next
  // poll, not on a navigation. Catching it here is what turns that into the
  // login card instead of six broken widgets.
  onError: (error) => {
    if (error instanceof ApiError && error.status === 401) {
      queryClient.setQueryData<Session>(SESSION_KEY, (prev) =>
        prev ? { ...prev, authenticated: false } : prev,
      )
    }
  },
})

const queryClient = new QueryClient({
  queryCache,
  defaultOptions: {
    queries: {
      // The API is read-only and the data changes on the ingester's schedule,
      // so a failed request is almost always transient -- except a 401, which
      // will fail identically every time until the password is entered again.
      retry: (failureCount, error) =>
        !(error instanceof ApiError && error.status === 401) && failureCount < 1,
      refetchOnWindowFocus: true,
    },
  },
})

function AuthGate() {
  const session = useSession()

  // Carries on from the splash in index.html rather than blanking the screen.
  // The check is usually one fast local request, and the splash only fades in
  // after 240ms -- so a warm load still shows no loading chrome at all, while
  // a slow or unreachable API no longer looks like a broken page.
  if (session.isPending) return <AppLoading />

  // A failed session check means the API is unreachable. Show the login card
  // with an upfront server-unreachable notice so the user does not have to
  // type their password first to discover the backend is down.
  if (session.data?.authenticated !== true) {
    return (
      <LoginCard
        unreachable={session.isError}
        retrying={session.isFetching}
        onRetrySession={() => void session.refetch()}
        onAuthenticated={() => {
          queryClient.setQueryData<Session>(SESSION_KEY, {
            authRequired: true,
            authenticated: true,
          })
          queryClient.invalidateQueries()
        }}
      />
    )
  }

  return <Dashboard />
}

export default function App() {
  useThemeSync()
  return (
    // Outside the provider, so it still catches if the provider itself is what
    // throws. Inside it there would be nothing left to render the fallback.
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <AuthGate />
      </QueryClientProvider>
    </ErrorBoundary>
  )
}
