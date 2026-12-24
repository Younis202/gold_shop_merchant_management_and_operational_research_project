import { beforeEach, describe, expect, it, vi } from "vitest";
import { enqueueInvoice, flushQueue, queueStatus, readQueue } from "./offline";
import type { InvoicePayload } from "./infra/actions";

const store = new Map<string, string>();

beforeEach(() => {
  store.clear();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  vi.stubGlobal("window", { dispatchEvent: vi.fn() });
  vi.stubGlobal("Event", class { constructor(public type: string) {} });
});

const payload = (uuid: string) => ({ clientUuid: uuid }) as InvoicePayload;

describe("طابور الأوفلاين — حالة صادقة", () => {
  it("نفس الفاتورة ما تدخلش مرتين، ووقتها بيتسجل", () => {
    enqueueInvoice(payload("a"));
    enqueueInvoice(payload("a"));
    enqueueInvoice(payload("b"));
    const status = queueStatus();
    expect(status.count).toBe(2);
    expect(status.oldestQueuedAt).not.toBeNull();
    expect(status.maxAttempts).toBe(0);
    expect(status.lastError).toBeNull();
  });

  it("الرفض من السيرفر بيتسجل بمحاولاته وسببه، واللي نجح بيطلع", async () => {
    enqueueInvoice(payload("ok"));
    enqueueInvoice(payload("bad"));
    const sent = await flushQueue(async (p) =>
      p.clientUuid === "ok" ? { ok: true } : { ok: false, error: "القطعة اتباعت خلاص" },
    );
    expect(sent).toBe(1);
    const status = queueStatus();
    expect(status.count).toBe(1);
    expect(status.maxAttempts).toBe(1);
    expect(status.lastError).toBe("القطعة اتباعت خلاص");
    await flushQueue(async () => { throw new Error("net"); }, { force: true });
    expect(queueStatus().maxAttempts).toBe(2);
    expect(queueStatus().lastError).toMatch(/ما وصلتش/);
  });

  it("الطابور التالف ما بيضيعش في صمت: الخام يتحفظ والحالة تقول", () => {
    store.set("almizan_outbox_v1", "{مش JSON");
    expect(readQueue()).toEqual([]);
    expect(queueStatus().corrupt).toBe(true);
    expect(store.get("almizan_outbox_v1_corrupt")).toBe("{مش JSON");
  });

  it("طابور قديم من غير وقت/محاولات لسه بيقرا", () => {
    store.set("almizan_outbox_v1", JSON.stringify([{ clientUuid: "old" }]));
    expect(queueStatus()).toMatchObject({ count: 1, oldestQueuedAt: null, maxAttempts: 0, corrupt: false });
  });
});
