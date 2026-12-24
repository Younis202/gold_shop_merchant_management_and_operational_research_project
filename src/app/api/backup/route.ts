import { currentUser, pinGateBlocked } from "@/lib/infra/auth";
import { collectBackup } from "@/lib/infra/backup";
import { encryptBackup } from "@/lib/domain/backup";

// نسخة احتياطية كاملة قابلة للاستعادة — للمعلم بس. حساسة (هاشات PIN
// وأرقام قومية)، فالأفضل تتنزل مشفرة بكلمة سر (POST) قبل ما تطلع بره المحل.
// GET من غير تشفير للي عايز ملف صريح على جهازه هو.
async function ownerOnly() {
  const user = await currentUser();
  return user && user.role === "OWNER" && !pinGateBlocked(user) ? user : null;
}

function download(body: string, filename: string) {
  return new Response(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}

const day = () => new Date().toISOString().slice(0, 10);

export async function GET() {
  if (!(await ownerOnly())) return new Response("غير مصرح", { status: 403 });
  const backup = await collectBackup();
  return download(JSON.stringify(backup, null, 2), `almizan-backup-${day()}.json`);
}

export async function POST(request: Request) {
  if (!(await ownerOnly())) return new Response("غير مصرح", { status: 403 });
  let passphrase = "";
  try {
    const body = (await request.json()) as { passphrase?: unknown };
    passphrase = typeof body.passphrase === "string" ? body.passphrase : "";
  } catch {
    passphrase = "";
  }
  const backup = await collectBackup();
  if (!passphrase) return download(JSON.stringify(backup, null, 2), `almizan-backup-${day()}.json`);
  try {
    const encrypted = encryptBackup(backup, passphrase);
    return download(JSON.stringify(encrypted, null, 2), `almizan-backup-${day()}.encrypted.json`);
  } catch (e) {
    return new Response(e instanceof Error ? e.message : "التشفير فشل", { status: 400 });
  }
}
