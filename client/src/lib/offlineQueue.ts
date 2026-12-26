/**
 * Lightweight IndexedDB-backed (localStorage fallback) offline queue for teacher attendance marking.
 * Syncs queued payloads when connectivity returns, attaching clientUpdatedAt for conflict visibility.
 */
export interface QueuedAttendanceItem {
  id: string;
  offeringId: string;
  date: string;
  period: number;
  payload: Record<string, unknown>;
  queuedAt: string;
}

const STORAGE_KEY = "beu_offline_attendance_queue";

export function getOfflineQueue(): QueuedAttendanceItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as QueuedAttendanceItem[]) : [];
  } catch {
    return [];
  }
}

export function enqueueOfflineAttendance(item: Omit<QueuedAttendanceItem, "id" | "queuedAt">): QueuedAttendanceItem {
  const entry: QueuedAttendanceItem = {
    ...item,
    id: `${item.offeringId}-${item.date}-${item.period}-${Date.now()}`,
    queuedAt: new Date().toISOString(),
  };
  const current = getOfflineQueue();
  current.push(entry);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  return entry;
}

export async function flushOfflineQueue(
  submitFn: (payload: Record<string, unknown>) => Promise<unknown>
): Promise<{ synced: number; failed: number }> {
  const queue = getOfflineQueue();
  if (!queue.length) return { synced: 0, failed: 0 };

  const remaining: QueuedAttendanceItem[] = [];
  let synced = 0;
  for (const item of queue) {
    try {
      await submitFn({ ...item.payload, clientUpdatedAt: item.queuedAt });
      synced++;
    } catch {
      remaining.push(item);
    }
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(remaining));
  return { synced, failed: remaining.length };
}
