// نسخة احتياطية كاملة من سطر الأوامر — تنفع مهمة مجدولة (cron) على جهاز المحل.
// الاستخدام: npm run backup -- [ملف-الخروج]
// التشفير: BACKUP_PASSPHRASE=... npm run backup
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { collectBackup } from "../src/lib/infra/backup";
import { physicalSnapshot } from "../src/lib/infra/db";
import { encryptBackup } from "../src/lib/domain/backup";

async function main() {
  const passphrase = process.env.BACKUP_PASSPHRASE ?? "";
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const out =
    process.argv[2] ??
    path.join(process.cwd(), "backups", `almizan-backup-${stamp}${passphrase ? ".encrypted" : ""}.json`);
  const backup = await collectBackup();
  const payload = passphrase ? encryptBackup(backup, passphrase) : backup;
  await mkdir(path.dirname(out), { recursive: true });
  await writeFile(out, JSON.stringify(payload, null, 2), { mode: 0o600 });
  const total = Object.values(backup.counts).reduce((s, n) => s + n, 0);
  console.log(`اتكتبت نسخة ${passphrase ? "مشفرة " : ""}في ${out} — ${total} صف، بصمة ${backup.checksum.slice(0, 12)}…`);
  // نسخة فيزيائية متسقة جنب المنطقية: ملف SQLite كامل بـVACUUM INTO.
  const physical = out.replace(/\.json$/, ".db");
  await physicalSnapshot(physical);
  console.log(`ونسخة فيزيائية في ${physical}`);
  if (!passphrase)
    console.log("تنبيه: النسخة مش مشفرة وفيها بيانات حساسة — شفرها بـ BACKUP_PASSPHRASE قبل ما تطلع بره الجهاز.");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
