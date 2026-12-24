// Offline outbox: when the net drops, the till keeps selling. Documents are
// queued locally with a client UUID (idempotency key) and flushed through the
// same server action when connectivity returns; the server recomputes totals
// authoritatively and deduplicates by UUID. Phase 1 storage is localStorage;
// the queue abstraction is the seam for IndexedDB in Phase 1.5.
//
// حالة الطابور لازم تبقى صادقة: كل فاتورة مستنية معاها وقت ما اتحفظت وعدد
// محاولات المزامنة وآخر سبب رفض من السيرفر، عشان «مستنية مزامنة» ما تبقاش
// كلمة بتخبي فاتورة مرفوضة بقالها أيام. والطابور التالف ما بيتمسحش في
// صمت: الخام بيتحفظ على جنب وqueueStatus بتقول corrupt.
import type { InvoicePayload } from "./infra/actions";

const KEY = "almizan_outbox_v1";
const CORRUPT_KEY = "almizan_outbox_v1_corrupt";

export interface QueuedInvoice extends InvoicePayload {
  queuedAt?: string;
  attempts?: number;
  lastError?: string;
}

export interface QueueStatus {
  count: number;
  oldestQueuedAt: string | null;
  maxAttempts: number;
  lastError: string | null;
  corrupt: boolean;
}

function writeQueue(queue: QueuedInvoice[]) {
  localStorage.setItem(KEY, JSON.stringify(queue));
  window.dispatchEvent(new Event("almizan-outbox"));
}

export function enqueueInvoice(payload: InvoicePayload) {
  const queue = readQueue();
  if (queue.some((q) => q.clientUuid === payload.clientUuid)) return;
  queue.push({ ...payload, queuedAt: new Date().toISOString(), attempts: 0 });
  writeQueue(queue);
}

export function readQueue(): QueuedInvoice[] {
  const raw = localStorage.getItem(KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) throw new Error("outbox is not a list");
    return parsed.filter(
      (q): q is QueuedInvoice =>
        typeof q === "object" && q !== null && typeof (q as QueuedInvoice).clientUuid === "string",
    );
  } catch {
    try {
      localStorage.setItem(CORRUPT_KEY, raw);
      localStorage.removeItem(KEY);
    } catch { /* storage blocked */ }
    return [];
  }
}

export function queueLength(): number {
  return readQueue().length;
}

export function queueStatus(): QueueStatus {
  const queue = readQueue();
  const times = queue.map((q) => q.queuedAt).filter((t): t is string => typeof t === "string").sort();
  const withError = [...queue].reverse().find((q) => q.lastError);
  return {
    count: queue.length,
    oldestQueuedAt: times[0] ?? null,
    maxAttempts: queue.reduce((max, q) => Math.max(max, q.attempts ?? 0), 0),
    lastError: withError?.lastError ?? null,
    corrupt: localStorage.getItem(CORRUPT_KEY) !== null,
  };
}

export async function flushQueue(
  send: (payload: InvoicePayload) => Promise<{ ok: boolean; error?: string }>,
): Promise<number> {
  const queue = readQueue();
  const remaining: QueuedInvoice[] = [];
  let sent = 0;
  for (const payload of queue) {
    try {
      const res = await send(payload);
      if (res.ok) sent += 1;
      else remaining.push({ ...payload, attempts: (payload.attempts ?? 0) + 1, lastError: res.error ?? "السيرفر رفض المزامنة من غير سبب" });
    } catch {
      remaining.push({ ...payload, attempts: (payload.attempts ?? 0) + 1, lastError: "المزامنة ما وصلتش للسيرفر" });
    }
  }
  writeQueue(remaining);
  return sent;
}
