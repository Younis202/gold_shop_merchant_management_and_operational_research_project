"use client";

// maker–checker على الشاشة: اللي طلب يبعت الطلب، والمعلم يحسم برقمه السري
// من نفس الكرت — الموافقة بتنفّذ على طول، والرفض بيقفل الطلب، والاتنين
// بيتسجلوا في التدقيق باسم اللي طلب واللي حسم.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDownRight, BadgePercent, Check, Hourglass, KeyRound, PackageCheck, ShieldCheck, X } from "lucide-react";
import { messages } from "@/lib/i18n";
import type { DigitStyle } from "@/lib/format";
import { decideApprovalAction, requestApprovalAction } from "@/lib/infra/actions";
import type { ApprovalKind } from "@/lib/domain/approvals";
import { Count } from "./num";
import { AvatarTile, CountPill, EntityCard, FieldTile, IconTile, SectionHead, StatusPill, selectTile } from "./designed";
import { Module } from "./ui";

const m = messages("ar");

export interface PendingApproval {
  id: string;
  kind: ApprovalKind;
  summary: string;
  makerName: string;
}

const KIND_ICON: Record<ApprovalKind, React.ReactNode> = {
  DISCOUNT_OVERRIDE: <BadgePercent size={24} strokeWidth={1.9} />,
  CUSTODY_DELIVERY: <PackageCheck size={24} strokeWidth={1.9} />,
  INVOICE_REVERSAL: <ArrowDownRight size={24} strokeWidth={1.9} />,
};

const pinInput =
  "min-h-12 w-full min-w-0 rounded-md bg-canvas px-3 text-center text-[22px] font-bold tracking-[0.35em] outline-none transition duration-150 focus:bg-white";

/** كرت طلب واحد: مين طلب وإيه، وخانة رقم المعلم، وحسم بزرارين. */
function ApprovalCard({ req }: { req: PendingApproval }) {
  const router = useRouter();
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<"APPROVED" | "REJECTED" | null>(null);

  async function decide(decision: "APPROVE" | "REJECT") {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await decideApprovalAction(req.id, pin, decision);
      if (res.ok) {
        setDone(decision === "APPROVE" ? "APPROVED" : "REJECTED");
        router.refresh();
      } else {
        setError(res.error ?? m.errors.generic);
      }
    } catch {
      setError(m.errors.generic);
    } finally {
      setPin("");
      setBusy(false);
    }
  }

  return (
    <EntityCard tone="warn">
      <div className="flex items-start gap-3.5">
        <IconTile tone="warn" size="lg">
          {KIND_ICON[req.kind]}
        </IconTile>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[18px] font-bold leading-snug">{m.approvals.kind[req.kind]}</span>
            <StatusPill tone="warn">
              <Hourglass size={15} aria-hidden /> {m.approvals.pending}
            </StatusPill>
          </div>
          <p className="mt-1.5 break-words text-[16px] font-medium leading-[1.8] text-ink2 [overflow-wrap:anywhere]">
            {req.summary}
          </p>
          <div className="mt-2 flex items-center gap-2">
            <AvatarTile name={req.makerName} tone="idle" />
            <span className="min-w-0 truncate text-[15px] font-bold leading-snug">{req.makerName}</span>
          </div>
        </div>
      </div>

      {done ? (
        <p className="mt-4 flex items-center gap-2.5 rounded-[10px] bg-[var(--color-primary-soft)] px-4 py-3 text-[16px] font-bold text-primary-dark" role="status">
          <Check size={21} aria-hidden />
          {done === "APPROVED" ? m.approvals.approved : m.approvals.rejected}
        </p>
      ) : (
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <FieldTile
            icon={<KeyRound size={18} />}
            tone="ink"
            label={m.approvals.ownerPin}
            htmlFor={`approval-pin-${req.id}`}
            className="min-w-44 flex-1 sm:max-w-60"
          >
            <input
              id={`approval-pin-${req.id}`}
              type="password"
              inputMode="numeric"
              autoComplete="off"
              className={pinInput}
              placeholder="٠٠٠٠"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void decide("APPROVE");
              }}
            />
          </FieldTile>
          <button
            type="button"
            disabled={busy || pin.length === 0}
            onClick={() => void decide("APPROVE")}
            className="btn-primary min-h-14 flex-1 px-6 text-[17px] disabled:opacity-50 sm:flex-none"
          >
            <ShieldCheck size={22} aria-hidden /> {m.approvals.approve}
          </button>
          <button
            type="button"
            disabled={busy || pin.length === 0}
            onClick={() => void decide("REJECT")}
            className={`inline-flex min-h-14 items-center gap-1.5 rounded-[10px] border border-line bg-white px-5 text-[16px] font-bold text-warn hover:border-warn hover:bg-[var(--color-warn-soft)] disabled:opacity-50 ${selectTile}`}
          >
            <X size={20} aria-hidden /> {m.approvals.reject}
          </button>
        </div>
      )}
      {error ? (
        <p className="mt-3 rounded-[10px] bg-[var(--color-warn-soft)] px-4 py-3 text-[15px] font-bold leading-relaxed text-warn" role="alert">
          {error}
        </p>
      ) : null}
    </EntityCard>
  );
}

/** صندوق الموافقات المعلّقة — بيظهر بس لما في طلب مستني فعلًا. */
export function ApprovalsInbox({ requests, digits }: { requests: PendingApproval[]; digits: DigitStyle }) {
  if (requests.length === 0) return null;
  return (
    <Module className="mb-5 min-w-0">
      <SectionHead
        icon={<ShieldCheck size={24} strokeWidth={1.9} />}
        tone="warn"
        title={m.approvals.title}
        sub={m.approvals.note}
        end={
          <CountPill>
            <Count value={requests.length} digits={digits} />
          </CountPill>
        }
      />
      <ul className="grid gap-3.5">
        {requests.map((req) => (
          <li key={req.id}>
            <ApprovalCard req={req} />
          </li>
        ))}
      </ul>
    </Module>
  );
}

/** زر الطلب لغير المعلم — وبعد الطلب بيبقى حبة «مستني موافقة المعلم». */
export function RequestApprovalButton({
  kind,
  entityId,
  label,
  alreadyPending = false,
}: {
  kind: Exclude<ApprovalKind, "DISCOUNT_OVERRIDE">;
  entityId: string;
  label: string;
  alreadyPending?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(alreadyPending);
  const [error, setError] = useState<string | null>(null);

  if (sent)
    return (
      <StatusPill tone="warn">
        <Hourglass size={15} aria-hidden /> {m.approvals.pending}
      </StatusPill>
    );

  return (
    <span className="inline-flex flex-col items-end gap-1.5">
      <button
        type="button"
        disabled={busy}
        className="btn-ghost !min-h-11 disabled:opacity-50"
        onClick={async () => {
          if (busy) return;
          setBusy(true);
          setError(null);
          try {
            const res = await requestApprovalAction(kind, entityId);
            if (res.ok) {
              setSent(true);
              router.refresh();
            } else {
              setError(res.error ?? m.errors.generic);
            }
          } catch {
            setError(m.errors.generic);
          } finally {
            setBusy(false);
          }
        }}
      >
        <ShieldCheck size={19} aria-hidden /> {label}
      </button>
      {error ? (
        <span className="max-w-64 text-end text-[14px] font-bold leading-snug text-warn" role="alert">
          {error}
        </span>
      ) : null}
    </span>
  );
}
