import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../context/AuthContext";
import { POLL_INTERVAL_MS, queryKeys } from "../lib/queryClient";
import { getMyQueue } from "../services/queueService";
import { describeApiError } from "../services/apiClient";
import type { QueueEntry } from "../types/queue";
import { slotMinutes } from "../utils/slotUtils";

function bySoonest(a: QueueEntry, b: QueueEntry): number {
  const byDate = (a.date ?? "").localeCompare(b.date ?? "");
  if (byDate !== 0) return byDate;

  const bySlot = slotMinutes(a.timeSlot) - slotMinutes(b.timeSlot);
  if (bySlot !== 0) return bySlot;

  return a.joinedAt.localeCompare(b.joinedAt);
}

export function useQueueStatus() {
  const { isAuthenticated } = useAuth();

  const query = useQuery({
    queryKey: queryKeys.myQueue,
    queryFn: getMyQueue,
    enabled: isAuthenticated,
    refetchInterval: POLL_INTERVAL_MS,
    refetchIntervalInBackground: false,
  });

  const soonest = [...(query.data ?? [])].sort(bySoonest)[0];
  const entry: QueueEntry | null = soonest ?? null;

  return {
    entry: isAuthenticated ? entry : null,
    error:
      isAuthenticated && query.isError
        ? describeApiError(query.error, "Failed to load your queue status.")
        : "",
    loading: isAuthenticated && query.isPending,
  };
}
