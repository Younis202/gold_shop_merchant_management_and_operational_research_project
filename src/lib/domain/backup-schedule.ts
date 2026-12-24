// جدولة النسخ الاحتياطي التلقائي — منطق نقي قابل للاختبار.
// النسخة اليومية بتتعمل مرة واحدة بعد الساعة المحددة بتوقيت القاهرة،
// على مسار المعلم يختاره (قرص تاني/فلاشة/مجلد شبكة محلي). لو الجهاز كان
// مطفي وقتها، أول تشغيل بعدها بيعملها — مفيش يوم بيضيع بصمت.

export interface BackupSchedule {
  enabled: boolean;
  dir: string | null;
  hour: number; // 0–23 Africa/Cairo
  retention: number; // عدد النسخ اليومية المحفوظة
  lastBackupAt: Date | null;
}

export function cairoParts(now: Date): { dayKey: string; hour: number } {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(fmt.formatToParts(now).map((p) => [p.type, p.value]));
  return {
    dayKey: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour),
  };
}

/** مستحقة دلوقتي؟ مفعّلة + مسار + عدت الساعة + مفيش نسخة النهاردة. */
export function backupDue(schedule: BackupSchedule, now = new Date()): boolean {
  if (!schedule.enabled || !schedule.dir?.trim()) return false;
  const { dayKey, hour } = cairoParts(now);
  if (hour < schedule.hour) return false;
  if (schedule.lastBackupAt && cairoParts(schedule.lastBackupAt).dayKey === dayKey) return false;
  return true;
}

export function backupScheduleError(input: {
  dir: string;
  hour: number;
  retention: number;
}): string | null {
  if (!input.dir.trim()) return "اكتب مسار النسخ — قرص تاني أو فلاشة، مش نفس قرص الجهاز";
  if (input.dir.length > 500) return "المسار طويل زيادة";
  if (!Number.isInteger(input.hour) || input.hour < 0 || input.hour > 23)
    return "الساعة من ٠ لـ ٢٣";
  if (!Number.isInteger(input.retention) || input.retention < 1 || input.retention > 365)
    return "عدد النسخ المحفوظة من ١ لـ ٣٦٥";
  return null;
}

/** ملفات النسخ التلقائية اللي عدت الاحتفاظ — الأحدث يفضل. */
export function backupsToPrune(files: string[], retention: number): string[] {
  const auto = files
    .filter((f) => f.startsWith("almizan-auto-"))
    .sort()
    .reverse();
  // كل نسخة ملفين (.json و.db بنفس الجذر) — الاحتفاظ بعدد الجذور.
  const roots: string[] = [];
  for (const f of auto) {
    const root = f.replace(/\.(encrypted\.)?(json|db)$/, "");
    if (!roots.includes(root)) roots.push(root);
  }
  const keep = new Set(roots.slice(0, retention));
  return auto.filter((f) => !keep.has(f.replace(/\.(encrypted\.)?(json|db)$/, "")));
}
