const STORAGE_KEY = "attendance_offline_queue_v1";

export function readOfflineQueue() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeOfflineQueue(items) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Enqueues an attendance session payload while offline or when network fails.
 * Deduplicates by subjectId + date + period so retries never create duplicates (F2).
 */
export function enqueueOfflineAttendance(entry) {
  const key = `${entry.subjectId}:${entry.date}:${entry.period}`;
  const current = readOfflineQueue().filter((x) => x.key !== key);
  const next = [
    ...current,
    {
      key,
      queuedAt: new Date().toISOString(),
      payload: {
        subjectId: entry.subjectId,
        date: entry.date,
        period: entry.period,
        records: entry.records,
      },
      label: entry.label || `${entry.date} (P${entry.period})`,
      lastError: null,
    },
  ];
  writeOfflineQueue(next);
  return next;
}

export function clearOfflineItem(key) {
  const next = readOfflineQueue().filter((x) => x.key !== key);
  writeOfflineQueue(next);
  return next;
}

/**
 * Flushes queued attendance entries via the provided `postFn(payload)` callback.
 * Preserves any entry that hits a 409 conflict or transient error with a readable message.
 */
export async function flushOfflineQueue(postFn) {
  const items = readOfflineQueue();
  if (!items.length) return { synced: 0, conflicts: 0, remaining: [] };

  let synced = 0;
  let conflicts = 0;
  const remaining = [];

  for (const item of items) {
    try {
      await postFn(item.payload);
      synced += 1;
    } catch (err) {
      const status = err?.response?.status;
      const msg = err?.response?.data?.message || err?.message || "Sync failed";
      if (status === 409) conflicts += 1;
      remaining.push({ ...item, lastError: msg });
    }
  }

  writeOfflineQueue(remaining);
  return { synced, conflicts, remaining };
}
