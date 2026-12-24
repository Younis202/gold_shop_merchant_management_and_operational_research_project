// تهيئة قاعدة البيانات المحلية عند إقلاع السيرفر: WAL + synchronous=FULL
// + فحص إصدار المحرك قبل استقبال أي طلب بيع.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { dbReady } = await import("@/lib/infra/db");
    await dbReady();
    const { startBackupScheduler } = await import("@/lib/infra/backup-scheduler");
    startBackupScheduler();
  }
}
