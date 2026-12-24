import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { resolveSessionSecret } from "@/lib/domain/session-secret";

// كلمة سر النسخ التلقائي تتخزن مشفرة بمفتاح جهاز المحل (SESSION_SECRET)
// مش صريحة في القاعدة: نسخة القاعدة لوحدها ما تفتحش النسخ المشفرة.
const key = () => createHash("sha256").update(resolveSessionSecret(process.env)).digest();

export function encryptDeviceSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map((b) => b.toString("base64url")).join(".");
}

export function decryptDeviceSecret(enc: string | null | undefined): string {
  if (!enc) return "";
  try {
    const [iv, tag, body] = enc.split(".").map((s) => Buffer.from(s, "base64url"));
    const decipher = createDecipheriv("aes-256-gcm", key(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8");
  } catch {
    return "";
  }
}
