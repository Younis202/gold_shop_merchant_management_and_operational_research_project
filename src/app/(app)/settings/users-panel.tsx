"use client";

// إدارة المستخدمين: إضافة بدور ورقم سري، إيقاف/تفعيل، وتغيير الرقم السري.
// للمعلم بس (الأكشنز بتحرس على الخادم)، والرقم بيتحفظ هاش — مفيش شاشة
// بتعرضه ولا بترجّعه، والتغيير بيلغي جلسات المستخدم التانية.
// الشكل: جدول ناس بيسكرول جوه اللوحة، وإضافة مستخدم ثابتة تحت.

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { messages } from "@/lib/i18n";
import type { DigitStyle } from "@/lib/format";
import type { Role } from "@/lib/domain/permissions";
import { addUserAction, changeUserPinAction, setUserActiveAction, updateUserAction } from "@/lib/infra/actions";
import { Count } from "@/components/num";

const m = messages("ar");

export interface ManagedUser {
  id: string;
  name: string;
  role: Role;
  active: boolean;
}

const pinField = "field !min-h-11 text-center text-[19px] font-bold tracking-[0.3em]";

function Banner({ tone, children }: { tone: "green" | "warn"; children: ReactNode }) {
  return (
    <p
      role={tone === "warn" ? "alert" : "status"}
      className={`mx-6 mt-4 shrink-0 rounded-[12px] px-4 py-3 text-[15px] font-bold leading-relaxed ${
        tone === "green" ? "bg-[#eef6f1] text-primary-dark" : "bg-[#fdecea] text-warn"
      }`}
    >
      {children}
    </p>
  );
}

function PinFields({ idPrefix }: { idPrefix: string }) {
  return (
    <div className="grid grid-cols-2 gap-2.5 max-sm:grid-cols-1">
      <label htmlFor={`${idPrefix}-pin`} className="block">
        <span className="mb-1.5 block text-[15px] font-bold text-ink2">
          {m.settings.pin} · {m.settings.pinHint}
        </span>
        <input
          id={`${idPrefix}-pin`}
          name="pin"
          type="password"
          inputMode="numeric"
          autoComplete="new-password"
          required
          className={pinField}
          placeholder="٠٠٠٠"
        />
      </label>
      <label htmlFor={`${idPrefix}-pin-confirm`} className="block">
        <span className="mb-1.5 block text-[15px] font-bold text-ink2">{m.settings.pinConfirm}</span>
        <input
          id={`${idPrefix}-pin-confirm`}
          name="pinConfirm"
          type="password"
          inputMode="numeric"
          autoComplete="new-password"
          required
          className={pinField}
          placeholder="٠٠٠٠"
        />
      </label>
    </div>
  );
}

export function UsersPanel({
  users,
  currentUserId,
  digits,
}: {
  users: ManagedUser[];
  currentUserId: string;
  digits: DigitStyle;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [role, setRole] = useState<Role>("SALES");
  const activeOwners = users.filter((u) => u.role === "OWNER" && u.active).length;

  async function run(key: string, fn: () => Promise<{ ok: boolean; error?: string }>, success: string) {
    if (busy) return;
    setBusy(key);
    setNotice(null);
    setError(null);
    try {
      const res = await fn();
      if (res.ok) {
        setNotice(success);
        router.refresh();
      } else {
        setError(res.error ?? m.errors.generic);
      }
    } catch {
      setError(m.errors.generic);
    } finally {
      setBusy(null);
    }
  }

  return (
    <section
      className="flex shrink-0 flex-col overflow-hidden rounded-[18px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
      aria-label={m.settings.users}
    >
      <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-[#f0f0f0] px-6 pb-3.5 pt-5">
        <h2 className="text-[19px] font-bold leading-snug">{m.settings.users}</h2>
        <span className="ms-auto text-[15px] font-semibold text-ink3">
          <Count value={users.length} digits={digits} />
        </span>
      </header>

      {notice ? <Banner tone="green">{notice}</Banner> : null}
      {error ? <Banner tone="warn">{error}</Banner> : null}

      <ul className="tbl-scroll tbl-scroll--fade max-h-[min(460px,52dvh)] divide-y divide-[#f0f0f0] overflow-y-auto px-6 pb-2" style={{ scrollSnapType: "none" }}>
        {users.map((u) => {
          const isSelf = u.id === currentUserId;
          const isLastOwner = u.role === "OWNER" && u.active && activeOwners <= 1;
          return (
            <li key={u.id} className={`py-1.5 ${u.active ? "" : "opacity-55"}`}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[17px] font-bold leading-snug">
                    {u.name}
                    <span className="ms-2 text-[14.5px] font-semibold text-ink3">
                      {u.name.includes(m.roles[u.role]) ? "" : m.roles[u.role]}
                      {isSelf ? `${u.name.includes(m.roles[u.role]) ? "" : " · "}${m.settings.you}` : ""}
                      {!u.active ? " · موقوف" : ""}
                    </span>
                  </span>
                </span>
                {u.active ? (
                  <button
                    type="button"
                    disabled={busy !== null || isSelf || isLastOwner}
                    onClick={() => void run(`active-${u.id}`, () => setUserActiveAction(u.id, false), m.settings.userDeactivated)}
                    className="min-h-9 shrink-0 rounded-[10px] border border-[#e2e2e2] bg-white px-3 text-[14.5px] font-bold text-warn transition-colors duration-150 hover:border-warn hover:bg-[#fdecea] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {m.settings.deactivate}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void run(`active-${u.id}`, () => setUserActiveAction(u.id, true), m.settings.userReactivated)}
                    className="min-h-9 shrink-0 rounded-[10px] border border-[#e2e2e2] bg-white px-3 text-[14.5px] font-bold text-primary-dark transition-colors duration-150 hover:border-primary hover:bg-[#eef6f1] disabled:opacity-40"
                  >
                    {m.settings.reactivate}
                  </button>
                )}
              </div>
              {isLastOwner ? (
                <p className="mt-0.5 text-[13.5px] font-semibold leading-snug text-ink3">{m.settings.lastOwnerNote}</p>
              ) : null}
              <div className="grid grid-cols-2 gap-x-6">
              <details className="group min-w-0">
                <summary className="flex min-h-8 cursor-pointer list-none items-center text-[14.5px] font-bold text-ink2 transition-colors duration-150 hover:text-ink [&::-webkit-details-marker]:hidden">
                  {m.settings.editUser}
                  <span aria-hidden className="ms-2 text-ink3 transition-transform duration-150 group-open:rotate-180">
                    ▾
                  </span>
                </summary>
                <form
                  className="grid gap-3 pb-2 pt-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const form = e.currentTarget;
                    void run(`edit-${u.id}`, () => updateUserAction(u.id, new FormData(form)), m.settings.userUpdated);
                  }}
                >
                  <label htmlFor={`edit-name-${u.id}`} className="block">
                    <span className="mb-1.5 block text-[15px] font-bold text-ink2">{m.settings.userName}</span>
                    <input id={`edit-name-${u.id}`} name="name" required defaultValue={u.name} className="field !min-h-11" autoComplete="off" />
                  </label>
                  <div>
                    <span className="mb-1.5 block text-[15px] font-bold text-ink2">{m.settings.userRole}</span>
                    <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={m.settings.userRole}>
                      {(["OWNER", "SALES", "CASHIER"] as Role[]).map((r) => (
                        <label
                          key={r}
                          className="flex min-h-11 cursor-pointer items-center justify-center rounded-[10px] border border-[#e2e2e2] bg-white px-2 text-[16px] font-bold text-ink2 transition-colors duration-150 has-checked:border-[#111] has-checked:bg-[#111] has-checked:text-white"
                        >
                          <input type="radio" name="role" value={r} defaultChecked={u.role === r} className="sr-only" />
                          {m.roles[r]}
                        </label>
                      ))}
                    </div>
                  </div>
                  <button type="submit" disabled={busy !== null} className="btn-ghost !min-h-11 justify-self-start px-6 text-[16px] disabled:opacity-50">
                    {m.settings.save}
                  </button>
                </form>
              </details>
              <details className="group min-w-0">
                <summary className="flex min-h-8 cursor-pointer list-none items-center text-[14.5px] font-bold text-ink2 transition-colors duration-150 hover:text-ink [&::-webkit-details-marker]:hidden">
                  {m.settings.changePin}
                  <span aria-hidden className="ms-2 text-ink3 transition-transform duration-150 group-open:rotate-180">
                    ▾
                  </span>
                </summary>
                <form
                  className="grid gap-3 pb-2 pt-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const form = e.currentTarget;
                    void run(`pin-${u.id}`, () => changeUserPinAction(u.id, new FormData(form)), m.settings.pinChanged).then(() =>
                      form.reset(),
                    );
                  }}
                >
                  <PinFields idPrefix={`user-${u.id}`} />
                  <button type="submit" disabled={busy !== null} className="btn-ghost !min-h-11 justify-self-start px-6 text-[16px] disabled:opacity-50">
                    {m.settings.changePin}
                  </button>
                </form>
              </details>
              </div>
            </li>
          );
        })}
      </ul>

      <details className="group shrink-0 border-t border-[#f0f0f0]">
        <summary className="flex min-h-[52px] cursor-pointer list-none items-center gap-3 px-6 text-[16px] font-bold transition-colors duration-150 hover:bg-[#fafafa] [&::-webkit-details-marker]:hidden">
          <span className="shrink-0 whitespace-nowrap">{m.settings.addUser}</span>
          <span aria-hidden className="ms-auto shrink-0 text-ink3 transition-transform duration-150 group-open:rotate-180">
            ▾
          </span>
        </summary>
        <form
          className="grid max-h-[min(400px,62dvh)] gap-3.5 overflow-y-auto px-6 pb-5 pt-1"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const data = new FormData(form);
            data.set("role", role);
            void run("add", () => addUserAction(data), m.settings.userAdded).then(() => form.reset());
          }}
        >
          <label htmlFor="new-user-name" className="block">
            <span className="mb-1.5 block text-[15px] font-bold text-ink2">{m.settings.userName}</span>
            <input id="new-user-name" name="name" required className="field !min-h-11" autoComplete="off" />
          </label>
          <div>
            <span className="mb-1.5 block text-[15px] font-bold text-ink2">{m.settings.userRole}</span>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={m.settings.userRole}>
              {(["OWNER", "SALES", "CASHIER"] as Role[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  role="radio"
                  aria-checked={role === r}
                  onClick={() => setRole(r)}
                  className={`min-h-11 rounded-[10px] border px-2 text-[16px] font-bold transition-colors duration-150 ${
                    role === r
                      ? "border-[#111] bg-[#111] text-white"
                      : "border-[#e2e2e2] bg-white text-ink2 hover:border-[#c9c9c9] hover:text-ink"
                  }`}
                >
                  {m.roles[r]}
                </button>
              ))}
            </div>
          </div>
          <PinFields idPrefix="new-user" />
          <button type="submit" disabled={busy !== null} className="btn-primary !min-h-12 justify-self-start px-8 text-[16px] disabled:opacity-50">
            {m.settings.addUser}
          </button>
        </form>
      </details>
    </section>
  );
}
