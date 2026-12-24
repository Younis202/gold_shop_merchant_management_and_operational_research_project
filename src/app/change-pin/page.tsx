import { redirect } from "next/navigation";
import { currentUser, pinGateBlocked } from "@/lib/infra/auth";
import { messages } from "@/lib/i18n";
import { ChangePinForm } from "./change-pin-form";

const m = messages("ar");
export const dynamic = "force-dynamic";

/* بوابة الرقم المؤقت — بره مجموعة (app) عشان ما تعملش حلقة تحويل مع الشل.
   اللي رقمه مؤقت يقف هنا يختار رقمه، وبعدها الشغل يفتح. */
export default async function ChangePinPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (!pinGateBlocked(user)) redirect(user.role === "OWNER" ? "/" : "/pos");
  return (
    <div className="grid h-dvh place-items-center overflow-y-auto bg-[#f5f5f5] px-5 py-10 text-[#111]">
      <section className="w-full max-w-[520px] rounded-[18px] bg-white p-7 shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:p-9">
        <h1 className="text-[28px] font-bold leading-snug">
          {m.appName}
          <span className="text-primary">.</span>
        </h1>
        <p className="mt-4 text-[20px] font-bold leading-relaxed">
          {user.name}، رقمك الحالي مؤقت ومعروف.
        </p>
        <p className="mb-6 mt-1 text-[17px] leading-relaxed text-ink2">
          اختار رقمك الشخصي دلوقتي — من غيره مفيش شغل على السيستم.
        </p>
        <ChangePinForm homePath={user.role === "OWNER" ? "/" : "/pos"} />
      </section>
    </div>
  );
}
