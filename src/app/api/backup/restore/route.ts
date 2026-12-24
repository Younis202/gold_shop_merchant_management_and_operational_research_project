import {
  clearLoginFailures,
  currentUser,
  pinGateBlocked,
  loginRateLimited,
  recordLoginFailure,
  verifyPin,
} from "@/lib/infra/auth";
import { db } from "@/lib/infra/db";
import { restoreBackup } from "@/lib/infra/backup";
import { decryptBackup, isEncryptedBackup } from "@/lib/domain/backup";
import { normalizeDigits } from "@/lib/format";

// استعادة نسخة احتياطية — أخطر عملية في النظام: بتمسح الدفتر الحالي
// وترجع النسخة. للمعلم بس، وبرقمه السري من جديد، وبكلمة تأكيد صريحة.
// التحقق من البصمة والمحل جوه restoreBackup، والتنفيذ معاملة واحدة:
// أي فشل والدفتر الحالي زي ما هو. بعد النجاح كل الجلسات ملغية.
const CONFIRM_WORD = "استعادة";
const MAX_BODY_BYTES = 64 * 1024 * 1024;

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user || user.role !== "OWNER" || pinGateBlocked(user))
    return Response.json({ ok: false, error: "غير مصرح" }, { status: 403 });

  const text = await request.text();
  if (text.length > MAX_BODY_BYTES)
    return Response.json({ ok: false, error: "ملف النسخة كبير زيادة عن الحد" }, { status: 413 });

  let body: { pin?: unknown; confirm?: unknown; passphrase?: unknown; backup?: unknown };
  try {
    body = JSON.parse(text) as typeof body;
  } catch {
    return Response.json({ ok: false, error: "الطلب مش صالح" }, { status: 400 });
  }
  if (body.confirm !== CONFIRM_WORD)
    return Response.json({ ok: false, error: `اكتب «${CONFIRM_WORD}» للتأكيد` }, { status: 400 });

  if (loginRateLimited(user.id))
    return Response.json({ ok: false, error: "محاولات كتير غلط — استنى شوية" }, { status: 429 });
  const owner = await db.user.findUnique({ where: { id: user.id } });
  const pin = normalizeDigits(typeof body.pin === "string" ? body.pin : "");
  if (!owner || !verifyPin(pin, owner.pinHash)) {
    recordLoginFailure(user.id);
    return Response.json({ ok: false, error: "الرقم السري غلط" }, { status: 401 });
  }
  clearLoginFailures(user.id);

  try {
    const raw = isEncryptedBackup(body.backup)
      ? decryptBackup(body.backup, typeof body.passphrase === "string" ? body.passphrase : "")
      : body.backup;
    const result = await restoreBackup(raw, user.name);
    return Response.json({
      ok: true,
      exportedAt: result.exportedAt,
      counts: result.counts,
      preRestoreSnapshot: result.preRestoreSnapshot ? "اتحفظت نسخة أمان من الحالة قبل الاستعادة على الجهاز" : null,
      note: "الاستعادة تمت وكل الجلسات اتلغت — سجل دخول من جديد",
    });
  } catch (e) {
    return Response.json(
      { ok: false, error: e instanceof Error ? e.message : "الاستعادة فشلت والدفتر الحالي زي ما هو" },
      { status: 400 },
    );
  }
}
