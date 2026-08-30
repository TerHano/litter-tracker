import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, type Session } from '@/lib/api'

export const SESSION_KEY = ['session'] as const

/** Cheap and never stale-cached: this is the query the whole app gates on. */
export const useSession = () =>
  useQuery({
    queryKey: SESSION_KEY,
    queryFn: ({ signal }) => api.session(signal),
    staleTime: Infinity,
    retry: false,
  })

/** Flips the app back to the login card without a page reload. */
export function useSignOut() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => api.logout(),
    onSettled: (session) => {
      // Flip the gate first, and never through queryClient.clear(). Removing a
      // query destroys it while mounted observers keep pointing at the dead
      // object and its stale data -- so clear() left AuthGate still reading
      // `authenticated: true` and wrote the new value to a query nothing was
      // watching. The dashboard stayed on screen, 401ing on every poll.
      queryClient.setQueryData<Session>(
        SESSION_KEY,
        session ?? { authRequired: true, authenticated: false },
      )

      // Then drop the dashboard's cached data, so it is not sitting in memory
      // after sign-out. Safe to remove because nothing gates on these: their
      // observers unmount with the dashboard on the very next render.
      queryClient.removeQueries({
        predicate: (query) => query.queryKey[0] !== SESSION_KEY[0],
      })
    },
  })
}
