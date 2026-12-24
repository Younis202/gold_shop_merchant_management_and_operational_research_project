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

// حارس تزامن + تراجع تدريجي: كتابة الطابور بتطلق حدث almizan-outbox اللي
// الشل بيسمعه وينادي flush — من غير الحارس، فاتورة مرفوضة تعمل حلقة
// لا نهائية تخبط السيرفر. والمرفوضة ما تتحاولش تاني قبل مهلة بتكبر
// مع المحاولات (٣٠ث × ٢^attempts، سقف ١٠ دقايق).
let flushing = false;
let lastFlushAt = 0;

export async function flushQueue(
  send: (payload: InvoicePayload) => Promise<{ ok: boolean; error?: string }>,
  opts?: { force?: boolean },
): Promise<number> {
  if (flushing) return 0;
  const queue = readQueue();
  if (queue.length === 0) return 0;
  const maxAttempts = queue.reduce((m, q) => Math.max(m, q.attempts ?? 0), 0);
  const backoffMs = Math.min(30_000 * 2 ** Math.max(0, maxAttempts - 1), 600_000);
  if (!opts?.force && maxAttempts > 0 && Date.now() - lastFlushAt < backoffMs) return 0;
  flushing = true;
  lastFlushAt = Date.now();
  try {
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
    // دمج: فواتير اتضافت أثناء المزامنة ما تضيعش تحت كتابة الباقي.
    const current = readQueue();
    const known = new Set(queue.map((q) => q.clientUuid));
    const addedDuring = current.filter((q) => !known.has(q.clientUuid));
    writeQueue([...remaining, ...addedDuring]);
    return sent;
  } finally {
    flushing = false;
  }
}
