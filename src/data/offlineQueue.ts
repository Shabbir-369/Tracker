export interface QueuedMutation {
  clientMutationId: string;
  path: string; // relative to users/{uid}/
  op: 'set' | 'update' | 'push_idempotent';
  payload: unknown;
  createdAt: number;
}

function queueKey(uid: string): string {
  return `placement_offline_queue_${uid || 'local'}`;
}

export function loadOfflineQueue(uid: string): QueuedMutation[] {
  try {
    const raw = window.localStorage.getItem(queueKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QueuedMutation[]) : [];
  } catch {
    return [];
  }
}

export function saveOfflineQueue(uid: string, queue: QueuedMutation[]): void {
  try {
    window.localStorage.setItem(queueKey(uid), JSON.stringify(queue));
  } catch {
    // ignore quota errors
  }
}

export function enqueueOfflineMutation(uid: string, mutation: QueuedMutation): QueuedMutation[] {
  const current = loadOfflineQueue(uid);
  if (current.some((m) => m.clientMutationId === mutation.clientMutationId)) {
    return current;
  }
  const next = [...current, mutation];
  saveOfflineQueue(uid, next);
  return next;
}

export function removeOfflineMutation(uid: string, clientMutationId: string): void {
  const current = loadOfflineQueue(uid);
  const next = current.filter((m) => m.clientMutationId !== clientMutationId);
  saveOfflineQueue(uid, next);
}
