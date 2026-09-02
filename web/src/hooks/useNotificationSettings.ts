import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, type NotificationConfig, type NotificationSettings } from '@/lib/api'

const SETTINGS_KEY = ['notification-settings'] as const

export const useNotificationSettings = () =>
  useQuery({
    queryKey: SETTINGS_KEY,
    queryFn: ({ signal }) => api.notificationSettings(signal),
    // Nothing else changes these, so there is no reason to poll.
    staleTime: Infinity,
  })

export const useNotificationAlerts = (limit = 20) =>
  useQuery({
    queryKey: ['notification-alerts', limit],
    queryFn: ({ signal }) => api.notificationAlerts({ limit }, signal),
    staleTime: 60_000,
  })

/**
 * Toggling writes through optimistically: a switch that waits for a round trip
 * before moving reads as broken, and the failure path here is a rollback plus
 * the error the panel renders.
 */
export function useUpdateNotificationSettings() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (body: { config?: NotificationConfig; kinds?: Record<string, boolean> }) =>
      api.updateNotificationSettings(body),

    onMutate: async (body) => {
      await queryClient.cancelQueries({ queryKey: SETTINGS_KEY })
      const previous = queryClient.getQueryData<NotificationSettings>(SETTINGS_KEY)

      queryClient.setQueryData<NotificationSettings>(SETTINGS_KEY, (current) =>
        current === undefined
          ? current
          : {
              ...current,
              config: body.config ?? current.config,
              kinds: current.kinds.map((kind) =>
                body.kinds && kind.kind in body.kinds
                  ? { ...kind, enabled: body.kinds[kind.kind] }
                  : kind,
              ),
            },
      )

      return { previous }
    },

    onError: (_error, _body, context) => {
      if (context?.previous) {
        queryClient.setQueryData(SETTINGS_KEY, context.previous)
      }
    },

    // Re-read regardless: the server resolves a kind with no override row to
    // its catalog default, which the optimistic update cannot know.
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: SETTINGS_KEY })
    },
  })
}
