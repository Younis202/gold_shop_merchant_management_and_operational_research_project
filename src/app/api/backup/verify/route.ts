import { currentUser, pinGateBlocked } from "@/lib/infra/auth";
import { collectBackup } from "@/lib/infra/backup";
import { TENANT_ID } from "@/lib/infra/db";
import { decryptBackup, inspectBackup, isEncryptedBackup } from "@/lib/domain/backup";

// فحص نسخة احتياطية من غير استعادة: للمعلم بس، قراءة بس، والدفتر الحالي
// ما بيتمسش. { current: true } يفحص نسخة بتتجمع دلوقتي من الدفتر (اختبار
// تصدير)، و{ backup, passphrase } يفحص ملف جاي من بره قبل قرار الاستعادة.
const MAX_BODY_BYTES = 64 * 1024 * 1024;

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user || user.role !== "OWNER" || pinGateBlocked(user))
    return Response.json({ ok: false, error: "غير مصرح" }, { status: 403 });

  const text = await request.text();
  if (text.length > MAX_BODY_BYTES)
    return Response.json({ ok: false, error: "ملف النسخة كبير زيادة عن الحد" }, { status: 413 });

  let body: { current?: unknown; passphrase?: unknown; backup?: unknown };
  try {
    body = text ? (JSON.parse(text) as typeof body) : {};
  } catch {
    return Response.json({ ok: false, error: "الطلب مش صالح" }, { status: 400 });
  }

  try {
    const raw =
      body.current === true
        ? await collectBackup()
        : isEncryptedBackup(body.backup)
          ? decryptBackup(body.backup, typeof body.passphrase === "string" ? body.passphrase : "")
          : body.backup;
    const inspection = inspectBackup(raw, TENANT_ID);
    return Response.json({ ...inspection, current: body.current === true });
  } catch (e) {
    return Response.json(
      { ok: false, error: e instanceof Error ? e.message : "فحص النسخة فشل" },
      { status: 400 },
    );
  }
}
