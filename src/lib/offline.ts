// Offline outbox: when the net drops, the till keeps selling. Documents are
// queued locally with a client UUID (idempotency key) and flushed through the
// same server action when connectivity returns; the server recomputes totals
// authoritatively and deduplicates by UUID. Phase 1 storage is localStorage;
// the queue abstraction is the seam for IndexedDB in Phase 1.5.
import type { InvoicePayload } from "./infra/actions";

const KEY = "almizan_outbox_v1";

export function enqueueInvoice(payload: InvoicePayload) {
  const queue = readQueue();
  queue.push(payload);
  localStorage.setItem(KEY, JSON.stringify(queue));
  window.dispatchEvent(new Event("almizan-outbox"));
}

export function readQueue(): InvoicePayload[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]") as InvoicePayload[];
  } catch {
    return [];
  }
}

export function queueLength(): number {
  return readQueue().length;
}

export async function flushQueue(
  send: (payload: InvoicePayload) => Promise<{ ok: boolean }>,
): Promise<number> {
  const queue = readQueue();
  const remaining: InvoicePayload[] = [];
  let sent = 0;
  for (const payload of queue) {
    try {
      const res = await send(payload);
      if (res.ok) sent += 1;
      else remaining.push(payload);
    } catch {
      remaining.push(payload);
    }
  }
  localStorage.setItem(KEY, JSON.stringify(remaining));
  window.dispatchEvent(new Event("almizan-outbox"));
  return sent;
}
