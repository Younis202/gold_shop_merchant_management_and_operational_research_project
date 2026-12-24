// استعادة نسخة احتياطية من سطر الأوامر — عملية مدمرة للدفتر الحالي،
// فلازم تأكيد صريح بـ --yes بعد ما تشوف ملخص النسخة.
// الاستخدام: npm run restore -- <ملف-النسخة> --yes
// النسخة المشفرة: BACKUP_PASSPHRASE=... npm run restore -- <ملف> --yes
import { readFile } from "node:fs/promises";
import { restoreBackup } from "../src/lib/infra/backup";
import { decryptBackup, isEncryptedBackup, validateBackup } from "../src/lib/domain/backup";
import { TENANT_ID } from "../src/lib/infra/db";

async function main() {
  const file = process.argv[2];
  const confirmed = process.argv.includes("--yes");
  if (!file) {
    console.error("الاستخدام: npm run restore -- <ملف-النسخة> --yes");
    process.exit(1);
  }
  const parsed: unknown = JSON.parse(await readFile(file, "utf8"));
  const raw = isEncryptedBackup(parsed)
    ? decryptBackup(parsed, process.env.BACKUP_PASSPHRASE ?? "")
    : parsed;
  const validation = validateBackup(raw, TENANT_ID);
  if (!validation.ok) {
    console.error(`النسخة مرفوضة: ${validation.error}`);
    process.exit(1);
  }
  const { backup } = validation;
  const total = Object.values(backup.counts).reduce((s, n) => s + n, 0);
  console.log(`نسخة بتاريخ ${backup.exportedAt} — ${total} صف (${backup.counts.invoices} فاتورة، ${backup.counts.pieces} قطعة).`);
  if (!confirmed) {
    console.log("الاستعادة هتمسح الدفتر الحالي وترجع النسخة دي. للتأكيد شغل تاني بـ --yes");
    return;
  }
  const result = await restoreBackup(raw, "سطر الأوامر");
  console.log("الاستعادة تمت. كل الجلسات اتلغت — سجل دخول من جديد.");
  if (result.preRestoreSnapshot) console.log(`نسخة أمان من الحالة قبل الاستعادة: ${result.preRestoreSnapshot}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
