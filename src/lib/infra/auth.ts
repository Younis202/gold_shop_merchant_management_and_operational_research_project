import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "./db";
import { resolveSessionSecret, sessionCookieSecure } from "@/lib/domain/session-secret";

export type Role = "OWNER" | "SALES" | "CASHIER";

export interface SessionUser {
  id: string;
  name: string;
  role: Role;
}

const COOKIE = "almizan_session";
// الإنتاج يقفل على نفسه: سر غايب/ضعيف = خطأ صريح، مش fallback معروف.
const secret = () => resolveSessionSecret(process.env);

// PIN hashing: scrypt (memory-hard, Node built-in) with per-user salt —
// documented equivalent to Argon2id for Phase 1; no native dependency.
// Format: scrypt$<saltHex>$<hashHex>. Legacy sha256 hashes still verify.
export function hashPin(pin: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(pin, salt, 32, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`;
}

export function verifyPin(pin: string, stored: string): boolean {
  if (stored.startsWith("scrypt$")) {
    const [, saltHex, hashHex] = stored.split("$");
    const hash = scryptSync(pin, Buffer.from(saltHex, "hex"), 32, { N: 16384, r: 8, p: 1 });
    const expected = Buffer.from(hashHex, "hex");
    return hash.length === expected.length && timingSafeEqual(hash, expected);
  }
  return stored === createHash("sha256").update(`almizan:${pin}`).digest("hex");
}

// Login rate limit: 5 failed attempts per user per 10 minutes (in-memory;
// single-instance Phase 1 — move to DB/Redis when scaling out).
const attempts = new Map<string, { count: number; firstAt: number }>();
export function loginRateLimited(userId: string): boolean {
  const rec = attempts.get(userId);
  if (!rec) return false;
  if (Date.now() - rec.firstAt > 10 * 60_000) {
    attempts.delete(userId);
    return false;
  }
  return rec.count >= 5;
}
export function recordLoginFailure(userId: string) {
  const rec = attempts.get(userId);
  if (!rec || Date.now() - rec.firstAt > 10 * 60_000) attempts.set(userId, { count: 1, firstAt: Date.now() });
  else rec.count += 1;
}
export function clearLoginFailures(userId: string) {
  attempts.delete(userId);
}

function sign(userId: string, sessionId: string): string {
  const mac = createHmac("sha256", secret()).update(`${userId}.${sessionId}`).digest("hex");
  return `${userId}.${sessionId}.${mac}`;
}

function verify(token: string): { userId: string; sessionId: string } | null {
  const [userId, sessionId, mac] = token.split(".");
  if (!userId || !sessionId || !mac) return null;
  const expected = createHmac("sha256", secret()).update(`${userId}.${sessionId}`).digest("hex");
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b) ? { userId, sessionId } : null;
}

export async function createSession(userId: string, userAgent?: string | null) {
  const device = await db.sessionDevice.create({
    data: { userId, userAgent: userAgent?.slice(0, 200) ?? null },
  });
  const jar = await cookies();
  jar.set(COOKIE, sign(userId, device.id), {
    httpOnly: true,
    secure: sessionCookieSecure(process.env), // إنتاج = HTTPS فقط
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 12,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  // الخروج يلغي جلسة الجهاز في القاعدة فعلًا، مش يمسح الكوكي بس —
  // توكن متسرب بعد الخروج مينفعش يرجع يشتغل.
  if (token) {
    const parsed = verify(token);
    if (parsed)
      await db.sessionDevice.updateMany({
        where: { id: parsed.sessionId, userId: parsed.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
  }
  jar.delete(COOKIE);
}

/** معرّف جلسة الجهاز الحالية — عشان تغيير الرقم السري يلغي باقي الجلسات مش دي. */
export async function currentSessionId(): Promise<string | null> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  return token ? (verify(token)?.sessionId ?? null) : null;
}

export async function currentUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (!token) return null;
  const parsed = verify(token);
  if (!parsed) return null;
  const device = await db.sessionDevice.findUnique({ where: { id: parsed.sessionId } });
  if (!device || device.revokedAt || device.userId !== parsed.userId) return null;
  // آخر ظهور يتحدث بحد أقصى مرة كل ٥ دقايق — من غير كتابة في كل طلب.
  if (Date.now() - device.lastSeenAt.getTime() > 5 * 60_000)
    await db.sessionDevice.updateMany({
      where: { id: device.id, revokedAt: null },
      data: { lastSeenAt: new Date() },
    });
  const user = await db.user.findUnique({ where: { id: parsed.userId } });
  if (!user || !user.active) return null;
  return { id: user.id, name: user.name, role: user.role as Role };
}

/** Page guard: must be signed in, optionally with one of the given roles. */
export async function requireUser(roles?: Role[]): Promise<SessionUser> {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (roles && !roles.includes(user.role)) redirect(user.role === "OWNER" ? "/" : "/pos");
  return user;
}

export function assertRole(user: SessionUser, roles: Role[]) {
  if (!roles.includes(user.role)) throw new Error("العملية دي مش من صلاحياتك");
}
