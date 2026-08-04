import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Dashboard } from '@/components/Dashboard'
import { useThemeSync } from '@/hooks/useThemeSync'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // The API is read-only and the data changes on the ingester's schedule,
      // so a failed request is almost always transient.
      retry: 1,
      refetchOnWindowFocus: true,
    },
  },
})

export default function App() {
  useThemeSync()
  return (
    <QueryClientProvider client={queryClient}>
      <Dashboard />
    </QueryClientProvider>
  )
}
