import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Dashboard } from '@/components/Dashboard'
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

  // Deliberately blank rather than a spinner: the check is one local request,
  // and a flash of loading chrome before a login card reads as jank.
  if (session.isPending) return <div className="bg-background min-h-svh" />

  // A failed session check means the API is unreachable. The login card is
  // still the right screen -- submitting it reports the real problem.
  if (session.data?.authenticated !== true) {
    return (
      <LoginCard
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
    <QueryClientProvider client={queryClient}>
      <AuthGate />
    </QueryClientProvider>
  )
}
