import { mkdir, open, readdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import { db, TENANT_ID } from "./db";
import { collectBackup } from "./backup";
import { encryptBackup } from "@/lib/domain/backup";
import { backupDue, backupScheduleError, backupsToPrune, cairoParts } from "@/lib/domain/backup-schedule";
import { appendAudit } from "./audit";

// النسخ التلقائي اليومي لمسار المعلم (قرص تاني): نسخة منطقية JSON
// (مشفرة لو BACKUP_PASSPHRASE موجودة) + نسخة فيزيائية SQLite بـVACUUM
// INTO، واحتفاظ بعدد أيام، وحالة ظاهرة في الإعدادات. الفشل بيتسجل
// وبيبان — ما بيعديش بصمت أبدًا.

export interface BackupRunResult {
  ok: boolean;
  file?: string;
  error?: string;
}

export async function runAutoBackup(dir: string, retention: number): Promise<BackupRunResult> {
  try {
    const scheduleError = backupScheduleError({ dir, hour: 0, retention });
    if (scheduleError) throw new Error(scheduleError);
    await mkdir(dir, { recursive: true });
    const settingsRow = await db.shopSetting.findUnique({ where: { id: "main" } });
    const { decryptDeviceSecret } = await import("./device-secret");
    const passphrase =
      decryptDeviceSecret(settingsRow?.backupPassphraseEnc) || process.env.BACKUP_PASSPHRASE || "";
    // النسخ التلقائي مشفر بس: ملف دفتر كامل على قرص تاني من غير تشفير
    // مخاطرة ما تتاخدش بصمت — الفشل بيبان في الإعدادات لحد ما تتظبط.
    if (passphrase.length < 8)
      throw new Error("حط كلمة سر النسخ (٨ حروف على الأقل) في إعدادات النسخ عشان النسخ التلقائي يشتغل مشفر");
    const dayKey = cairoParts(new Date()).dayKey;
    const root = path.join(dir, `almizan-auto-${dayKey}`);
    const backup = await collectBackup();
    const jsonFile = `${root}.encrypted.json`;
    // كتابة ذرّية: ملف مؤقت + fsync + rename — انقطاع كهربا في النص ما
    // يسيبش نسخة مقطوعة باسم النهاردة تتاخد على إنها سليمة.
    const tmpFile = `${jsonFile}.tmp-${process.pid}`;
    const handle = await open(tmpFile, "w", 0o600);
    try {
      await handle.writeFile(JSON.stringify(encryptBackup(backup, passphrase), null, 2));
      await handle.sync();
    } finally {
      await handle.close();
    }
    await rename(tmpFile, jsonFile);
    // مفيش نسخة .db فيزيائية في التلقائي: نص صريح فيه هاشات وأرقام قومية.
    const files = await readdir(dir);
    for (const f of backupsToPrune(files, retention)) {
      await rm(path.join(dir, f), { force: true });
    }
    await db.shopSetting.update({
      where: { id: "main" },
      data: { lastBackupAt: new Date(), lastBackupError: null },
    });
    await db.$transaction(async (tx) => {
      await appendAudit(tx, {
        actorId: null,
        action: "AUTO_BACKUP",
        entity: "Backup",
        summary: `نسخة احتياطية تلقائية اتكتبت في ${dir}`,
      });
    });
    return { ok: true, file: jsonFile };
  } catch (e) {
    const error = e instanceof Error ? e.message : "النسخ فشل";
    try {
      await db.shopSetting.update({ where: { id: "main" }, data: { lastBackupError: error } });
    } catch {
      // القاعدة نفسها مش متاحة — الخطأ الأصلي هو اللي يرجع
    }
    return { ok: false, error };
  }
}

let started = false;
let running = false;

/** فحص كل دقيقة: مستحقة؟ انسخ. بيشتغل مع إقلاع السيرفر على جهاز المحل. */
export function startBackupScheduler(): void {
  if (started) return;
  started = true;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const settings = await db.shopSetting.findUnique({ where: { id: "main" } });
      if (
        settings &&
        settings.tenantId === TENANT_ID &&
        backupDue({
          enabled: settings.backupEnabled,
          dir: settings.backupDir,
          hour: settings.backupHour,
          retention: settings.backupRetention,
          lastBackupAt: settings.lastBackupAt,
        })
      ) {
        await runAutoBackup(settings.backupDir!, settings.backupRetention);
      }
    } catch {
      // الفحص الجاي بعد دقيقة — والفشل نفسه متسجل في lastBackupError
    } finally {
      running = false;
    }
  };
  void tick();
  const timer = setInterval(() => void tick(), 60_000);
  timer.unref?.();
}
