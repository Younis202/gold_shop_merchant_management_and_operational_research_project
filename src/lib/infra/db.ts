import path from "node:path";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "@/generated/prisma/client";

// قاعدة بيانات المحل: ملف SQLite واحد على جهاز الكاونتر نفسه — ملك المحل،
// لا سحابة ولا سيرفر خارجي. better-sqlite3 (SQLite حديث) بدل libSQL اللي
// كان شايل محرك قديم وموجه للسحابة أصلًا.
// WAL: قرّاء متزامنين + كاتب واحد (عملية Next الوحيدة على الجهاز).
// synchronous=FULL: انقطاع الكهربا ما يضيّعش معاملة ملتزمة — ده دفتر دهب
// وحجم الكتابة صغير فالتكلفة غير محسوسة.
const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  prismaReady?: Promise<void>;
};

export function databasePath(): string {
  const env = process.env.DATABASE_URL;
  if (env) {
    const raw = env.startsWith("file:") ? env.slice("file:".length) : env;
    return path.isAbsolute(raw)
      ? raw
      : path.join(/*turbopackIgnore: true*/ process.cwd(), raw.replace(/^\.\//, ""));
  }
  return path.join(/*turbopackIgnore: true*/ process.cwd(), "prisma", "dev.db");
}

export const db: PrismaClient =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter: new PrismaBetterSqlite3({
      url: "file:" + databasePath(),
      timeout: 5000,
    }),
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;

/** تهيئة إلزامية مرة واحدة: PRAGMAs + فحص إصدار المحرك. */
export function dbReady(): Promise<void> {
  globalForPrisma.prismaReady ??= (async () => {
    const rows = await db.$queryRawUnsafe<{ v: string }[]>(
      "SELECT sqlite_version() AS v",
    );
    const version = rows[0]?.v ?? "0";
    const [maj, min, pat] = version.split(".").map(Number);
    if (maj < 3 || (maj === 3 && (min < 51 || (min === 51 && pat < 3)))) {
      throw new Error(
        `محرك SQLite قديم (${version}) — لازم 3.51.3 أو أحدث لحماية WAL`,
      );
    }
    await db.$queryRawUnsafe("PRAGMA journal_mode=WAL");
    await db.$executeRawUnsafe("PRAGMA synchronous=FULL");
    await db.$executeRawUnsafe("PRAGMA foreign_keys=ON");
    await db.$executeRawUnsafe("PRAGMA busy_timeout=5000");
    await db.$executeRawUnsafe("PRAGMA cache_size=-16000");
    await db.$executeRawUnsafe("PRAGMA temp_store=MEMORY");
    await db.$executeRawUnsafe("PRAGMA wal_autocheckpoint=1000");
    await db.$executeRawUnsafe("PRAGMA journal_size_limit=67108864");
  })();
  return globalForPrisma.prismaReady;
}

/**
 * نسخة فيزيائية متسقة أثناء التشغيل: VACUUM INTO بيكتب ملف SQLite كامل
 * مدمج في لحظة واحدة — ممنوع نسخ .db يدويًا والبيانات الحديثة في -wal.
 */
export async function physicalSnapshot(outPath: string): Promise<void> {
  await dbReady();
  const escaped = outPath.replace(/'/g, "''");
  await db.$executeRawUnsafe(`VACUUM INTO '${escaped}'`);
}

export const TENANT_ID = "demo-shop";
export const BRANCH_ID = "main";
