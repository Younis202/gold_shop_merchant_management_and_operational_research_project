"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, TENANT_ID, BRANCH_ID } from "./db";
import { appendAudit } from "./audit";
import { lockAuditChain, nextInvoiceNumber } from "./sequence";
import { assertRole, clearLoginFailures, createSession, currentSessionId, currentUser, destroySession, hashPin, isLegacyPinHash, loginRateLimited, pinGateBlocked, recordLoginFailure, verifyPin, type Role, type SessionUser } from "./auth";
import type { Prisma } from "@/generated/prisma/client";
import { headers } from "next/headers";
import {
  cairoDayKey,
  cairoDayStart,
  drawerBreakdown,
  getSettings,
  latestBoard,
  taxConfigAt,
} from "./queries";
import {
  allocateCreditRepayment,
  buildPostings,
  fineMg,
  isKarat,
  priceExchange,
  wastage,
  type Karat,
  type OpenCreditInvoice,
  type RepaymentMethod,
  type TenderMethod,
} from "@/lib/domain/gold";
import { normalizeDigits, parseGramsToMg, parseMoneyToPiasters, parsePercentToBps } from "@/lib/format";
import { ACTION_ROLES, discountError, discountLimitForRole } from "@/lib/domain/permissions";
import { assayError, assayKaratOf, maskNationalId, scrapDocError, type ScrapSellerDoc } from "@/lib/domain/scrap-doc";
import {
  approvalDecisionError,
  changePinError,
  deactivateError,
  DEMO_PINS,
  discountNeedsApproval,
  editUserError,
  isDemoPin,
  needsOwnerApproval,
  newUserError,
  roleChangeError,
  type ApprovalKind,
} from "@/lib/domain/approvals";
import {
  EXPENSE_CATEGORY_LABELS,
  expenseError,
  expensePostings,
  isDayLocked,
  type ExpenseCategory,
} from "@/lib/domain/closing";

/** تصادم قيد فريد (رقم فاتورة/مفتاح أوفلاين) — يستاهل إعادة محاولة، مش خطأ مستخدم. */
function isUniqueViolation(e: unknown): boolean {
  return typeof e === "object" && e !== null && (e as { code?: string }).code === "P2002";
}

async function mustUser(): Promise<SessionUser> {
  const user = await currentUser();
  if (!user) throw new Error("لازم تسجل دخول الأول");
  // بوابة الرقم المؤقت: مفيش أكشن شغل قبل اختيار رقم شخصي
  if (pinGateBlocked(user)) throw new Error("غيّر رقمك السري المؤقت الأول");
  return user;
}

/**
 * تفرّد الرقم السري بين كل مستخدمي المحل (نشط وموقوف — التفعيل ما يصنعش
 * تصادم). الرقم المكرر بيكسر نسبة موافقة المعلم لصاحبها، فهو ممنوع أصلًا.
 * يُستدعى جوه معاملة بعد قفل التدقيق عشان فحص-ثم-كتابة ما يتسابقش.
 */
async function pinTakenByOther(
  tx: Prisma.TransactionClient,
  pin: string,
  excludeId: string | null,
): Promise<boolean> {
  const users = await tx.user.findMany({
    where: { tenantId: TENANT_ID, ...(excludeId ? { id: { not: excludeId } } : {}) },
    select: { pinHash: true },
  });
  return users.some((u) => verifyPin(pin, u.pinHash));
}

/**
 * قفل اليوم: بعد اعتماد التقفيل مفيش حركة كاش جديدة (بيع/عكس/سداد/
 * مصروف/دفع ورشة) لحد ما المعلم يفتح اليوم بسبب مكتوب. الفحص جوه نفس
 * المعاملة وبعد lockAuditChain، فالتقفيل والحركة المتزامنة بيتسلسلوا:
 * اللي يمسك القفل الأول يكمل، والتاني يشوف الحالة الجديدة.
 */
async function assertDayOpen(tx: Prisma.TransactionClient): Promise<void> {
  const closing = await tx.dailyClosing.findUnique({
    where: {
      tenantId_branchId_dayKey: { tenantId: TENANT_ID, branchId: BRANCH_ID, dayKey: cairoDayKey() },
    },
    select: { status: true },
  });
  if (isDayLocked(closing))
    throw new Error("اليوم متقفل خلاص — مفيش بيع ولا حركة كاش لحد ما المعلم يفتح اليوم من شاشة التقفيل");
}

// ── maker–checker: موافقة المعلم برقمه السري ─────────────────────────────────
// الرقم بيتقارن بهاشات المعلمين الشغالين (غير اللي طلب)، والمحاولات الغلط
// بتتحسب على اللي طلب بنفس حد محاولات الدخول — تخمين رقم المعلم على الكاونتر
// بيقفل بسرعة. الرقم نفسه عمره ما بيتخزن ولا بيتسجل في التدقيق.
async function verifyOwnerPin(
  maker: SessionUser,
  pinRaw: string,
): Promise<{ owner: SessionUser } | { error: string }> {
  const pin = normalizeDigits(pinRaw ?? "");
  const limitKey = `approval:${maker.id}`;
  if (loginRateLimited(limitKey))
    return { error: "محاولات موافقة غلط كتير — استنى شوية وجرّب تاني" };
  if (!pin) return { error: "المعلم يدخل رقمه السري للموافقة" };
  // الرقم المؤقت (تجريبي/لسه ما اتغيرش) ما يوقّعش موافقة — وإلا أي بيّاع
  // يعرف ١١١١ يوقّع لنفسه قبل ما المعلم يدخل أصلًا.
  const owners = await db.user.findMany({
    where: { tenantId: TENANT_ID, role: "OWNER", active: true, mustChangePin: false, id: { not: maker.id } },
  });
  const matches = owners.filter((o) => verifyPin(pin, o.pinHash));
  if (matches.length > 1) {
    recordLoginFailure(limitKey);
    return { error: "في رقم سري مكرر بين المعلمين — الموافقة واقفة لحد ما يتظبط من الإعدادات" };
  }
  const owner = matches[0];
  if (!owner) {
    recordLoginFailure(limitKey);
    return { error: "رقم المعلم السري غلط — الموافقة ما تمتش" };
  }
  clearLoginFailures(limitKey);
  return { owner: { id: owner.id, name: owner.name, role: "OWNER", mustChangePin: false } };
}

// ── الدخول ───────────────────────────────────────────────────────────────────
export async function loginAction(formData: FormData) {
  const userId = String(formData.get("userId") ?? "");
  const pin = normalizeDigits(String(formData.get("pin") ?? ""));
  if (loginRateLimited(userId)) redirect("/login?error=1");
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user || user.tenantId !== TENANT_ID || !user.active || !verifyPin(pin, user.pinHash)) {
    recordLoginFailure(userId);
    if (user && user.tenantId === TENANT_ID)
      await db
        .$transaction((tx) =>
          appendAudit(tx, {
            actorId: null,
            action: "LOGIN_FAILED",
            entity: "User",
            entityId: user.id,
            summary: `محاولة دخول فاشلة على حساب ${user.name}`,
          }),
        )
        .catch(() => null);
    redirect("/login?error=1");
  }
  clearLoginFailures(userId);
  // رقم تجريبي معروف = مؤقت بالتعريف حتى لو العلم مش متعلم (نسخة مستعادة/
  // مستخدم اتفعّل/بيانات قديمة). والهاش القديم يترقّى لـscrypt هنا.
  const mustChangePin = user.mustChangePin || isDemoPin(pin);
  await db.$transaction(async (tx) => {
    if (mustChangePin !== user.mustChangePin || isLegacyPinHash(user.pinHash))
      await tx.user.update({
        where: { id: user.id },
        data: { mustChangePin, ...(isLegacyPinHash(user.pinHash) ? { pinHash: hashPin(pin) } : {}) },
      });
    await appendAudit(tx, {
      actorId: user.id,
      action: "LOGIN_SUCCEEDED",
      entity: "User",
      entityId: user.id,
      summary: `${user.name} سجّل دخول`,
    });
  });
  await createSession(user.id, (await headers()).get("user-agent"));
  if (pinGateBlocked({ id: user.id, name: user.name, role: user.role as Role, mustChangePin }))
    redirect("/change-pin");
  redirect(user.role === "OWNER" ? "/" : "/pos");
}

/**
 * تغيير الرقم الشخصي بنفسك — أول مرة إجباري لو الرقم مؤقت. الرقم الحالي
 * بيتحقق بمحاولات محدودة، والجديد فريد ومش تجريبي، وجلساتك التانية بتتلغي.
 */
export async function changeOwnPinAction(formData: FormData): Promise<UserAdminResult> {
  const session = await currentUser();
  if (!session) return { ok: false, error: "لازم تسجل دخول الأول" };
  try {
    const currentPin = normalizeDigits(String(formData.get("currentPin") ?? ""));
    const pin = normalizeDigits(String(formData.get("pin") ?? ""));
    const pinConfirm = normalizeDigits(String(formData.get("pinConfirm") ?? ""));
    const limitKey = `selfpin:${session.id}`;
    if (loginRateLimited(limitKey)) return { ok: false, error: "محاولات كتير غلط — استنى شوية وجرّب تاني" };
    const me = await db.user.findUnique({ where: { id: session.id } });
    if (!me || me.tenantId !== TENANT_ID || !me.active) return { ok: false, error: "المستخدم مش موجود" };
    if (!verifyPin(currentPin, me.pinHash)) {
      recordLoginFailure(limitKey);
      return { ok: false, error: "الرقم السري الحالي غلط" };
    }
    const err = changePinError({ pin, pinConfirm });
    if (err) return { ok: false, error: err };
    if (pin === currentPin) return { ok: false, error: "ده نفس الرقم الحالي — اختار رقم جديد" };
    clearLoginFailures(limitKey);
    const keepSessionId = await currentSessionId();
    let taken = false;
    await db.$transaction(async (tx) => {
      await lockAuditChain(tx, TENANT_ID);
      taken = await pinTakenByOther(tx, pin, me.id);
      if (taken) return;
      await tx.user.update({
        where: { id: me.id },
        data: { pinHash: hashPin(pin), mustChangePin: false },
      });
      await tx.sessionDevice.updateMany({
        where: {
          tenantId: TENANT_ID,
          userId: me.id,
          revokedAt: null,
          ...(keepSessionId ? { id: { not: keepSessionId } } : {}),
        },
        data: { revokedAt: new Date() },
      });
      await appendAudit(tx, {
        actorId: me.id,
        action: "USER_PIN_CHANGED",
        entity: "User",
        entityId: me.id,
        summary: me.mustChangePin
          ? `${me.name} غيّر رقمه السري المؤقت واختار رقمًا شخصيًا`
          : `${me.name} غيّر رقمه السري بنفسه ولغى جلساته التانية`,
      });
    });
    if (taken) return { ok: false, error: "الرقم ده مستخدم في المحل — اختار رقم غيره" };
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "حصلت مشكلة" };
  }
}

export async function logoutAction() {
  await destroySession();
  redirect("/login");
}

// ── الفاتورة: بيع / شراء قديم / استبدال ─────────────────────────────────────
export interface InvoicePayload {
  clientUuid: string;
  customerId: string | null;
  pieceIds: string[];
  scrapLines: {
    karat: number;
    /** عيار الاختبار — التسعير بيه، وkarat هو المدّعى من البائع. */
    assayKarat?: number | null;
    grossGrams: string;
    stoneGrams: string;
    deductionPct: string;
    description: string;
  }[];
  /** توثيق البائع إلزامي مع أي سطر كسر — آخر ٤ أرقام بطاقة بس. */
  scrapSeller?: ScrapSellerDoc | null;
  discountEgp: string;
  tenders: { method: TenderMethod; amountEgp: string }[];
  /** رقم المعلم السري لموافقة خصم فوق الحد — بيتحقق وبيترمي، عمره ما بيتخزن. */
  ownerPin?: string;
  /**
   * لقطة التسعير وقت البيع: نسخة لوحة الأسعار ولحظة الاتفاق. فاتورة
   * الأوفلاين اللي تتزامن بعد نشر أسعار جديدة تتحسب بسعر الزبون دفع بيه،
   * مش تتعاد تسعيرها في صمت.
   */
  boardVersion?: number;
  quotedAt?: string;
}

export interface InvoiceResult {
  ok: boolean;
  error?: string;
  invoiceNumber?: number;
  netDuePiasters?: number;
  duplicate?: boolean;
  /** الخصم فوق حد الدور: الكاشير يطلب رقم المعلم ويبعت تاني. */
  needsOwnerApproval?: boolean;
  discountPiasters?: number;
  discountLimitPiasters?: number;
}

export async function createInvoiceAction(payload: InvoicePayload): Promise<InvoiceResult> {
  const user = await mustUser();
  try {
    // Idempotent offline sync: same clientUuid never posts twice.
    const existing = await db.invoice.findUnique({ where: { clientUuid: payload.clientUuid } });
    if (existing) return { ok: true, invoiceNumber: existing.number, netDuePiasters: existing.netDuePiasters, duplicate: true };

    const quotedAt = payload.quotedAt ? new Date(payload.quotedAt) : null;
    if (quotedAt && (Number.isNaN(quotedAt.getTime()) || quotedAt.getTime() > Date.now() + 5 * 60_000))
      return { ok: false, error: "وقت تسعير الفاتورة مش مظبوط" };
    const [settings, board, taxAt] = await Promise.all([
      getSettings(),
      payload.boardVersion
        ? db.priceBoard.findFirst({
            where: { tenantId: TENANT_ID, version: payload.boardVersion },
            include: { lines: true },
          })
        : latestBoard(),
      taxConfigAt(quotedAt ?? new Date()),
    ]);
    if (!board)
      return {
        ok: false,
        error: payload.boardVersion
          ? "لوحة الأسعار اللي اتباعت بيها الفاتورة مش موجودة — راجع المعلم"
          : "مفيش لوحة أسعار منشورة — المعلم ينشر أسعار النهاردة الأول",
      };
    const tax = taxAt.tax;
    const price = (karat: Karat, side: "sell" | "buy") => {
      const line = board.lines.find((l) => l.karat === karat);
      if (!line) throw new Error(`مفيش سعر لعيار ${karat} في لوحة الأسعار`);
      return side === "sell" ? line.sellPiastersPerGram : line.buyPiastersPerGram;
    };

    if (new Set(payload.pieceIds).size !== payload.pieceIds.length)
      return { ok: false, error: "في قطعة متكررة في نفس الفاتورة" };
    const pieces = payload.pieceIds.length
      ? await db.piece.findMany({ where: { id: { in: payload.pieceIds }, tenantId: TENANT_ID } })
      : [];
    if (pieces.length !== payload.pieceIds.length) return { ok: false, error: "في قطعة مش موجودة في المخزون" };
    // فحص ودي بدري بس — الحارس الحقيقي هو الحجز المشروط جوه المعاملة تحت،
    // لأن قطعة ممكن تتباع بين الفحص ده والتسجيل.
    const unavailable = pieces.find((p) => p.status !== "IN_STOCK");
    if (unavailable) return { ok: false, error: `القطعة ${unavailable.tag} مش متاحة للبيع دلوقتي` };

    const saleInputs = pieces.map((p) => {
      if (!isKarat(p.karat)) throw new Error("عيار غير معروف");
      return {
        karat: p.karat,
        grossMg: p.grossMg,
        stoneMg: p.stoneMg,
        otherDeductionMg: p.otherDeductionMg,
        sellPricePiastersPerGram: price(p.karat, "sell"),
        makingPiastersPerGram: p.makingPiastersPerGram,
      };
    });
    // شراء الكسر موثّق أو ما يتمش: بائع مسمّى + بطاقة اتشافت (آخر ٤ أرقام
    // بس بتتخزن) + عيار اختبار لكل سطر، والتسعير بعيار الاختبار.
    if (payload.scrapLines.length > 0) {
      const docErr = scrapDocError(payload.scrapSeller);
      if (docErr) return { ok: false, error: docErr };
      for (const s of payload.scrapLines) {
        const aErr = assayError(s.karat, s.assayKarat);
        if (aErr) return { ok: false, error: aErr };
      }
    }
    const scrapInputs = payload.scrapLines.map((s) => {
      const assay = assayKaratOf(s);
      if (!isKarat(assay)) throw new Error("عيار القديم غير معروف");
      return {
        karat: assay,
        grossMg: parseGramsToMg(s.grossGrams),
        stoneMg: s.stoneGrams ? parseGramsToMg(s.stoneGrams) : 0,
        buyPricePiastersPerGram: price(assay, "buy"),
        deductionBps: s.deductionPct ? parsePercentToBps(s.deductionPct) : 0,
      };
    });
    if (saleInputs.length === 0 && scrapInputs.length === 0)
      return { ok: false, error: "الفاتورة فاضية — ضيف قطعة أو دهب قديم" };
    if (scrapInputs.some((s) => !Number.isFinite(s.grossMg) || s.grossMg <= 0))
      return { ok: false, error: "وزن الدهب القديم مش مظبوط" };

    const discountPiasters = payload.discountEgp ? parseMoneyToPiasters(payload.discountEgp) : 0;
    const ex = priceExchange(saleInputs, scrapInputs, tax, discountPiasters);
    // حد خصم لكل دور: بيّاع وكاشير بحدود المعلم، والمعلم بلا حد. الخصم السالب
    // أو الأكبر من إجمالي البيع مرفوض لأي دور — الموافقة ما بتصلّحش رقم غلط.
    // فوق الحد بس: maker–checker، المعلم يوافق برقمه السري على الكاونتر.
    let discountApprover: SessionUser | null = null;
    if (discountNeedsApproval(user.role, discountPiasters, ex.saleTotalPiasters, settings)) {
      const limit = discountLimitForRole(user.role, settings);
      if (!payload.ownerPin)
        return {
          ok: false,
          needsOwnerApproval: true,
          discountPiasters,
          discountLimitPiasters: limit,
          error: "الخصم أكبر من حدّك — محتاج موافقة المعلم برقمه السري",
        };
      const verdict = await verifyOwnerPin(user, payload.ownerPin);
      if ("error" in verdict)
        return {
          ok: false,
          needsOwnerApproval: true,
          discountPiasters,
          discountLimitPiasters: limit,
          error: verdict.error,
        };
      discountApprover = verdict.owner;
    } else {
      const dErr = discountError(user.role, discountPiasters, ex.saleTotalPiasters, settings);
      if (dErr) return { ok: false, error: dErr };
    }
    if (payload.customerId) {
      const cust = await db.customer.findFirst({ where: { id: payload.customerId, tenantId: TENANT_ID } });
      if (!cust) return { ok: false, error: "الزبون المختار مش موجود" };
    }
    if (scrapInputs.some((x) => x.deductionBps < 0 || x.deductionBps > 10000))
      return { ok: false, error: "نسبة خصم الكسر لازم تكون بين صفر و١٠٠٪" };
    if (scrapInputs.some((x) => x.stoneMg < 0 || x.stoneMg > x.grossMg))
      return { ok: false, error: "وزن الفصوص أكبر من الوزن القائم" };
    const TENDER_METHODS = ["CASH", "INSTAPAY", "CARD", "CREDIT", "OLD_GOLD"];
    if (payload.tenders.some((t) => !TENDER_METHODS.includes(t.method)))
      return { ok: false, error: "طريقة دفع غير معروفة" };
    const tenders = payload.tenders
      .map((t) => ({ method: t.method, amountPiasters: t.amountEgp ? parseMoneyToPiasters(t.amountEgp) : 0 }))
      .filter((t) => t.amountPiasters !== 0);
    // إشارة الدفع تتبع الفرق: موجب = الزبون يدفع، سالب = المحل يدفع له.
    // دفعة عكس الإشارة (آجل سالب + كاش زيادة) مرفوضة.
    if (tenders.some((t) => t.method !== "OLD_GOLD" && Math.sign(t.amountPiasters) !== Math.sign(ex.netDuePiasters) && ex.netDuePiasters !== 0))
      return { ok: false, error: "في دفعة بإشارة عكس الفرق المطلوب" };
    const tenderSum = tenders.filter((t) => t.method !== "OLD_GOLD").reduce((s, t) => s + t.amountPiasters, 0);
    // Net due may be negative (shop pays customer): then tenders are payouts.
    if (tenderSum !== ex.netDuePiasters)
      return { ok: false, error: "مجموع الدفع لازم يساوي الفرق المطلوب بالظبط" };
    if (tenders.some((t) => t.method === "CREDIT" && t.amountPiasters < 0))
      return { ok: false, error: "الآجل ما ينفعش يكون بالسالب — اللي المحل يدفعه للزبون كاش أو تحويل" };
    if (tenders.some((t) => t.method === "CREDIT") && !payload.customerId && !payload.scrapSeller?.name.trim())
      return { ok: false, error: "الآجل لازم يكون باسم زبون مسجل" };

    const type = saleInputs.length && scrapInputs.length ? "EXCHANGE" : saleInputs.length ? "SALE" : "SCRAP_BUY";
    const postings = buildPostings(ex, tenders);

    // إعادة محاولة محدودة عند تصادم قيد فريد (رقم فاتورة من معاملة
    // متزامنة، أو نفس clientUuid وصل مرتين من طابور الأوفلاين).
    let invoice: Awaited<ReturnType<typeof db.invoice.create>> | undefined;
    for (let attempt = 0; ; attempt++) {
      try {
        invoice = await db.$transaction(async (tx) => {
      // حجز القطع أول حاجة وبشرط الحالة: بيعان متزامنان لنفس القطعة —
      // واحد بس يعدي، والتاني معاملته كلها بتتلغي من غير قيود.
      for (const piece of pieces) {
        const claimed = await tx.piece.updateMany({
          where: { id: piece.id, tenantId: TENANT_ID, status: "IN_STOCK" },
          data: { status: "SOLD" },
        });
        if (claimed.count !== 1)
          throw new Error(`القطعة ${piece.tag} اتباعت أو مش متاحة دلوقتي — الفاتورة متسجلتش`);
      }
      const number = await nextInvoiceNumber(tx, TENANT_ID);
      await lockAuditChain(tx, TENANT_ID);
      // بائع الكسر من غير زبون مسجل بيبقى زبون مسجل باسمه — الشراء القديم
      // عمره ما يبقى من غير صاحب في الدفتر.
      let customerId = payload.customerId;
      if (!customerId && payload.scrapLines.length > 0 && payload.scrapSeller?.name.trim()) {
        const seller = await tx.customer.create({
          data: { tenantId: TENANT_ID, name: payload.scrapSeller.name.trim() },
        });
        customerId = seller.id;
      }
      await assertDayOpen(tx);
      const inv = await tx.invoice.create({
        data: {
          tenantId: TENANT_ID,
          branchId: BRANCH_ID,
          number,
          type,
          customerId,
          sellerIdMasked:
            payload.scrapLines.length > 0 && payload.scrapSeller
              ? maskNationalId(payload.scrapSeller.nationalIdLast4)
              : null,
          scrapPhotoRef: payload.scrapSeller?.photoRef?.trim() || null,
          actorId: user.id,
          boardId: board.id,
          taxRuleId: taxAt.taxRuleId,
          saleTotalPiasters: ex.saleTotalPiasters,
          scrapCreditPiasters: ex.scrapCreditPiasters,
          discountPiasters,
          netDuePiasters: ex.netDuePiasters,
          clientUuid: payload.clientUuid,
        },
      });
      for (let i = 0; i < ex.saleLines.length; i++) {
        const l = ex.saleLines[i];
        await tx.invoiceLine.create({
          data: {
            invoiceId: inv.id,
            direction: "OUT",
            pieceId: pieces[i].id,
            description: pieces[i].name,
            karat: l.karat,
            grossMg: l.grossMg,
            stoneMg: l.stoneMg,
            otherDeductionMg: l.otherDeductionMg,
            netMg: l.netMg,
            pricePiastersPerGram: l.sellPricePiastersPerGram,
            metalPiasters: l.metalPiasters,
            makingPiasters: l.makingPiasters,
            makingPiastersPerGram: l.makingPiastersPerGram,
            vatBasePiasters: l.vatBasePiasters,
            vatPiasters: l.vatPiasters,
            damghaPiasters: l.damghaPiasters,
            lineTotalPiasters: l.totalPiasters,
          },
        });
      }
      for (let i = 0; i < ex.scrapLines.length; i++) {
        const l = ex.scrapLines[i];
        await tx.invoiceLine.create({
          data: {
            invoiceId: inv.id,
            direction: "IN",
            description: payload.scrapLines[i].description || "دهب قديم",
            karat: payload.scrapLines[i].karat,
            assayKarat: l.karat,
            grossMg: l.grossMg,
            stoneMg: l.stoneMg,
            otherDeductionMg: l.otherDeductionMg,
            netMg: l.netMg,
            pricePiastersPerGram: l.buyPricePiastersPerGram,
            metalPiasters: l.grossValuePiasters,
            deductionBps: l.deductionBps,
            lineTotalPiasters: -l.creditPiasters,
          },
        });
      }
      for (const t of tenders)
        await tx.payment.create({ data: { invoiceId: inv.id, method: t.method, amountPiasters: t.amountPiasters } });
      for (const g of postings.grams)
        await tx.gramPosting.create({
          data: { tenantId: TENANT_ID, branchId: BRANCH_ID, invoiceId: inv.id, account: g.account, karat: g.karat, deltaMg: g.deltaMg, fineDeltaMg: g.fineDeltaMg, memo: g.memo },
        });
      for (const m of postings.money)
        await tx.moneyPosting.create({
          data: {
            tenantId: TENANT_ID,
            branchId: BRANCH_ID,
            invoiceId: inv.id,
            account: m.account,
            deltaPiasters: m.deltaPiasters,
            memo: m.memo,
            customerId: m.account === "RECEIVABLE" ? customerId : null,
          },
        });
      if (discountApprover) {
        const req = await tx.approvalRequest.create({
          data: {
            tenantId: TENANT_ID,
            kind: "DISCOUNT_OVERRIDE",
            status: "APPROVED",
            entity: "Invoice",
            entityId: inv.id,
            summary: `${user.name} طلب خصم ${discountPiasters} قرش فوق حدّه على فاتورة ${number}، و${discountApprover.name} وافق برقمه السري`,
            amountPiasters: discountPiasters,
            requestedById: user.id,
            decidedById: discountApprover.id,
            decidedAt: new Date(),
          },
        });
        await appendAudit(tx, {
          actorId: discountApprover.id,
          action: "APPROVAL_GRANTED",
          entity: "ApprovalRequest",
          entityId: req.id,
          summary: `${discountApprover.name} وافق برقمه السري على خصم ${discountPiasters} قرش طلبه ${user.name} لفاتورة ${number}`,
        });
      }
      await appendAudit(tx, {
        actorId: user.id,
        action: "INVOICE_POSTED",
        entity: "Invoice",
        entityId: inv.id,
        summary: `فاتورة ${number} · ${type === "SALE" ? "بيع" : type === "EXCHANGE" ? "استبدال" : "شراء قديم"} · خارج ${(ex.gramsOutMg/1000).toFixed(3)} جرام · داخل ${(ex.gramsInMg/1000).toFixed(3)} جرام${discountApprover ? ` · خصم ${discountPiasters} قرش بموافقة ${discountApprover.name}` : ""}${payload.scrapLines.length > 0 && payload.scrapSeller ? ` · بائع القديم ${payload.scrapSeller.name.trim()} بطاقة ${maskNationalId(payload.scrapSeller.nationalIdLast4)} اتشافت${payload.scrapSeller.photoRef ? ` · صورة ${payload.scrapSeller.photoRef}` : ""}` : ""}`,
      });
      return inv;
        });
        break;
      } catch (e) {
        if (!isUniqueViolation(e) || attempt >= 2) throw e;
        const dup = await db.invoice.findUnique({ where: { clientUuid: payload.clientUuid } });
        if (dup) return { ok: true, invoiceNumber: dup.number, netDuePiasters: dup.netDuePiasters, duplicate: true };
      }
    }
    if (!invoice) throw new Error("حصلت مشكلة في تسجيل الفاتورة");

    revalidatePath("/", "layout");
    return { ok: true, invoiceNumber: invoice.number, netDuePiasters: ex.netDuePiasters };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "حصلت مشكلة" };
  }
}

type Tx = Prisma.TransactionClient;

/**
 * تنفيذ العكس جوه معاملة: قيود عكسية وقطع ترجع للمخزون — مفيش حذف ولا تعديل.
 * بيتنادى من المعلم مباشرة أو من حسم طلب موافقة، فالتنفيذ واحد في الحالتين.
 */
async function reverseInvoiceTx(
  tx: Tx,
  invoiceId: string,
  actor: SessionUser,
  auditSummary: (reversalNumber: number, originalNumber: number) => string,
): Promise<number> {
  const inv = await tx.invoice.findUnique({
    where: { id: invoiceId },
    include: { lines: true, gramPostings: true, moneyPostings: true },
  });
  if (!inv || inv.tenantId !== TENANT_ID || inv.status !== "POSTED" || inv.type === "REVERSAL")
    throw new Error("الفاتورة دي مش قابلة للعكس");
  const reversalNumber = await nextInvoiceNumber(tx, TENANT_ID);
  await lockAuditChain(tx, TENANT_ID);
  await assertDayOpen(tx);
  // حجز العكس بشرط الحالة: عكسان متزامنان لنفس الفاتورة — واحد بس يعدي.
  const claimed = await tx.invoice.updateMany({
    where: { id: inv.id, tenantId: TENANT_ID, status: "POSTED" },
    data: { status: "REVERSED" },
  });
  if (claimed.count !== 1) throw new Error("الفاتورة دي اتعكست أو مش قابلة للعكس");
  const reversal = await tx.invoice.create({
    data: {
      tenantId: TENANT_ID,
      branchId: BRANCH_ID,
      number: reversalNumber,
      type: "REVERSAL",
      customerId: inv.customerId,
      actorId: actor.id,
      boardId: inv.boardId,
      taxRuleId: inv.taxRuleId,
      saleTotalPiasters: -inv.saleTotalPiasters,
      scrapCreditPiasters: -inv.scrapCreditPiasters,
      discountPiasters: -inv.discountPiasters,
      netDuePiasters: -inv.netDuePiasters,
      reversalOfId: inv.id,
    },
  });
  for (const g of inv.gramPostings)
    await tx.gramPosting.create({
      data: { tenantId: TENANT_ID, branchId: BRANCH_ID, invoiceId: reversal.id, account: g.account, karat: g.karat, deltaMg: -g.deltaMg, fineDeltaMg: -g.fineDeltaMg, memo: `عكس فاتورة ${inv.number}` },
    });
  for (const m of inv.moneyPostings)
    await tx.moneyPosting.create({
      data: { tenantId: TENANT_ID, branchId: BRANCH_ID, invoiceId: reversal.id, account: m.account, deltaPiasters: -m.deltaPiasters, memo: `عكس فاتورة ${inv.number}`, customerId: m.customerId },
    });
  for (const l of inv.lines)
    if (l.direction === "OUT" && l.pieceId) {
      const back = await tx.piece.updateMany({
        where: { id: l.pieceId, tenantId: TENANT_ID, status: "SOLD" },
        data: { status: "IN_STOCK" },
      });
      if (back.count !== 1) throw new Error("في قطعة من الفاتورة حالتها اتغيرت — العكس متسجلش");
    }
  await appendAudit(tx, {
    actorId: actor.id,
    action: "INVOICE_REVERSED",
    entity: "Invoice",
    entityId: inv.id,
    summary: auditSummary(reversal.number, inv.number),
  });
  return reversal.number;
}

/** عكس مباشر للمعلم؛ غير المعلم بيطلب موافقة (requestApprovalAction). */
export async function reverseInvoiceAction(invoiceId: string) {
  const user = await mustUser();
  assertRole(user, ["OWNER"]);
  await db.$transaction((tx) =>
    reverseInvoiceTx(tx, invoiceId, user, (rev, orig) => `${user.name} عكس فاتورة ${orig} بفاتورة عكسية ${rev}`),
  );
  revalidatePath("/", "layout");
}

/**
 * تنفيذ تسليم الأمانة جوه معاملة: الحالة وقيود الجرامات والتدقيق مع بعض،
 * والحجز بشرط «لسه ما اتسلمتش» عشان تسليمين متزامنين ما يعملوش قيود مرتين.
 */
async function deliverCustodyTx(
  tx: Tx,
  custodyId: string,
  actor: SessionUser,
  auditSummary: (description: string) => string,
) {
  await assertDayOpen(tx); // تسليم بعربون بيحرّك الدرج — بعد القفل ممنوع
  const item = await tx.custodyItem.findUnique({ where: { id: custodyId } });
  if (!item || item.tenantId !== TENANT_ID) throw new Error("الأمانة مش موجودة");
  if (item.status === "DELIVERED") throw new Error("الأمانة دي اتسلمت خلاص — حالتها ما بتتغيرش");
  const claimed = await tx.custodyItem.updateMany({
    where: { id: custodyId, tenantId: TENANT_ID, status: { not: "DELIVERED" } },
    data: { status: "DELIVERED", deliveredAt: new Date() },
  });
  if (claimed.count !== 1) throw new Error("الأمانة دي اتسلمت خلاص — حالتها ما بتتغيرش");
  if (isKarat(item.karat)) {
    await tx.gramPosting.create({
      data: { tenantId: TENANT_ID, branchId: BRANCH_ID, account: "CUSTODY", karat: item.karat, deltaMg: -item.netMg, fineDeltaMg: -fineMg(item.netMg, item.karat), memo: "تسليم الأمانة لصاحبها" },
    });
    await tx.gramPosting.create({
      data: { tenantId: TENANT_ID, branchId: BRANCH_ID, account: "CUSTOMER", karat: item.karat, deltaMg: item.netMg, fineDeltaMg: fineMg(item.netMg, item.karat), memo: "استلام الزبون أمانته" },
    });
  }
  if (item.depositPiasters > 0) {
    await tx.moneyPosting.create({ data: { tenantId: TENANT_ID, branchId: BRANCH_ID, account: "DEPOSIT", deltaPiasters: item.depositPiasters, customerId: item.customerId, memo: `تسوية عربون عند التسليم: ${item.description}` } });
    await tx.moneyPosting.create({ data: { tenantId: TENANT_ID, branchId: BRANCH_ID, account: "REVENUE_MAKING", deltaPiasters: -item.depositPiasters, customerId: item.customerId, memo: `عربون اتحقق عند التسليم: ${item.description}` } });
  }
  await appendAudit(tx, {
    actorId: actor.id,
    action: "CUSTODY_STATUS",
    entity: "CustodyItem",
    entityId: custodyId,
    summary: auditSummary(item.description),
  });
}

// ── طلبات موافقة المعلم (maker–checker) ──────────────────────────────────────
export interface ApprovalResult {
  ok: boolean;
  error?: string;
  requestId?: string;
}

/**
 * غير المعلم يطلب: تسليم أمانة أو عكس فاتورة. الطلب بيقعد معلّق لحد ما
 * المعلم يحسم برقمه السري، ومفيش طلبين معلّقين لنفس الحاجة.
 */
export async function requestApprovalAction(
  kind: Exclude<ApprovalKind, "DISCOUNT_OVERRIDE">,
  entityId: string,
): Promise<ApprovalResult> {
  const user = await mustUser();
  try {
    if (!needsOwnerApproval(user.role, kind))
      return { ok: false, error: "انت المعلم — نفّذ مباشرة من غير طلب موافقة" };
    let summary: string;
    let entity: string;
    if (kind === "CUSTODY_DELIVERY") {
      assertRole(user, ACTION_ROLES.CUSTODY_DELIVER);
      const item = await db.custodyItem.findUnique({
        where: { id: entityId },
        include: { customer: { select: { name: true } } },
      });
      if (!item || item.tenantId !== TENANT_ID) return { ok: false, error: "الأمانة مش موجودة" };
      if (item.status === "DELIVERED") return { ok: false, error: "الأمانة دي اتسلمت خلاص" };
      entity = "CustodyItem";
      summary = `${user.name} طلب تسليم أمانة (${item.description}) ل${item.customer.name} — وزنها ${item.netMg} مليجرام عيار ${item.karat}`;
    } else {
      const inv = await db.invoice.findUnique({ where: { id: entityId } });
      if (!inv || inv.tenantId !== TENANT_ID) return { ok: false, error: "الفاتورة مش موجودة" };
      if (inv.status !== "POSTED" || inv.type === "REVERSAL")
        return { ok: false, error: "الفاتورة دي مش قابلة للعكس" };
      entity = "Invoice";
      summary = `${user.name} طلب عكس فاتورة ${inv.number} — صافيها ${inv.netDuePiasters} قرش`;
    }
    const existing = await db.approvalRequest.findFirst({
      where: { tenantId: TENANT_ID, kind, entityId, status: "PENDING" },
    });
    if (existing) return { ok: true, requestId: existing.id };
    const req = await db.$transaction(async (tx) => {
      const created = await tx.approvalRequest.create({
        data: { tenantId: TENANT_ID, kind, entity, entityId, summary, requestedById: user.id },
      });
      await appendAudit(tx, {
        actorId: user.id,
        action: "APPROVAL_REQUESTED",
        entity: "ApprovalRequest",
        entityId: created.id,
        summary,
      });
      return created;
    });
    revalidatePath("/", "layout");
    return { ok: true, requestId: req.id };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "حصلت مشكلة" };
  }
}

/**
 * المعلم يحسم برقمه السري — من أي جلسة على الكاونتر، لأن الرقم هو التوقيع.
 * الموافقة والتنفيذ في معاملة واحدة: لو التنفيذ فشل (اتسلمت/اتعكست من طريق
 * تاني) الطلب يفضل معلّق زي ما هو، ومفيش موافقة يتيمة.
 */
export async function decideApprovalAction(
  requestId: string,
  ownerPin: string,
  decision: "APPROVE" | "REJECT",
): Promise<ApprovalResult> {
  const user = await mustUser();
  try {
    const req = await db.approvalRequest.findUnique({
      where: { id: requestId },
      include: { requestedBy: { select: { id: true, name: true } } },
    });
    if (!req || req.tenantId !== TENANT_ID) return { ok: false, error: "طلب الموافقة مش موجود" };
    if (req.status !== "PENDING") return { ok: false, error: "الطلب ده اتحسم خلاص — مش مستني موافقة" };
    // صاحب الطلب واقف على الكاونتر والمعلم بيدخل رقمه على نفس الشاشة — ده
    // أصل التصميم. الحارس هو الرقم: لازم يبقى لمعلم غير اللي طلب، وحد
    // المحاولات بيتحسب على صاحب الطلب.
    void user;
    const verdict = await verifyOwnerPin(
      { id: req.requestedById, name: req.requestedBy.name, role: "SALES", mustChangePin: false },
      ownerPin,
    );
    if ("error" in verdict) return { ok: false, error: verdict.error };
    const owner = verdict.owner;
    const decisionErr = approvalDecisionError({
      status: req.status,
      requestedById: req.requestedById,
      approverId: owner.id,
      approverRole: owner.role,
    });
    if (decisionErr) return { ok: false, error: decisionErr };

    await db.$transaction(async (tx) => {
      const claimed = await tx.approvalRequest.updateMany({
        where: { id: req.id, tenantId: TENANT_ID, status: "PENDING" },
        data: {
          status: decision === "APPROVE" ? "APPROVED" : "REJECTED",
          decidedById: owner.id,
          decidedAt: new Date(),
        },
      });
      if (claimed.count !== 1) throw new Error("الطلب ده اتحسم خلاص — مش مستني موافقة");
      if (decision === "REJECT") {
        await appendAudit(tx, {
          actorId: owner.id,
          action: "APPROVAL_REJECTED",
          entity: "ApprovalRequest",
          entityId: req.id,
          summary: `${owner.name} رفض برقمه السري طلب ${req.requestedBy.name}: ${req.summary}`,
        });
        return;
      }
      await appendAudit(tx, {
        actorId: owner.id,
        action: "APPROVAL_GRANTED",
        entity: "ApprovalRequest",
        entityId: req.id,
        summary: `${owner.name} وافق برقمه السري على طلب ${req.requestedBy.name}: ${req.summary}`,
      });
      if (req.kind === "CUSTODY_DELIVERY" && req.entityId) {
        await deliverCustodyTx(
          tx,
          req.entityId,
          owner,
          (desc) => `${req.requestedBy.name} طلب و${owner.name} وافق — اتسلمت أمانة (${desc}) لصاحبها`,
        );
      } else if (req.kind === "INVOICE_REVERSAL" && req.entityId) {
        await reverseInvoiceTx(
          tx,
          req.entityId,
          owner,
          (rev, orig) => `${req.requestedBy.name} طلب و${owner.name} وافق — اتعكست فاتورة ${orig} بفاتورة عكسية ${rev}`,
        );
      } else {
        throw new Error("طلب الموافقة ده مش قابل للتنفيذ");
      }
    });
    revalidatePath("/", "layout");
    return { ok: true, requestId: req.id };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "حصلت مشكلة" };
  }
}

// ── المخزون ──────────────────────────────────────────────────────────────────
export async function addPieceAction(formData: FormData) {
  const user = await mustUser();
  assertRole(user, ACTION_ROLES.PIECE_CREATE);
  const karat = Number(normalizeDigits(String(formData.get("karat") ?? "21")));
  const grossMg = parseGramsToMg(String(formData.get("grossGrams") ?? ""));
  const stoneMg = parseGramsToMg(String(formData.get("stoneGrams") ?? "0")) || 0;
  if (!isKarat(karat) || !Number.isFinite(grossMg) || grossMg <= 0 || !Number.isFinite(stoneMg) || stoneMg < 0 || stoneMg >= grossMg)
    throw new Error("بيانات القطعة مش مظبوطة — الصافي لازم يبقى موجب");
  const count = await db.piece.count({ where: { tenantId: TENANT_ID } });
  const tag = String(formData.get("tag") ?? "").trim() || `ق-${count + 1}`;
  await db.$transaction(async (tx) => {
    const piece = await tx.piece.create({
      data: {
        tenantId: TENANT_ID,
        branchId: BRANCH_ID,
        tag,
        name: String(formData.get("name") ?? "قطعة"),
        category: String(formData.get("category") ?? "OTHER"),
        karat,
        grossMg,
        stoneMg,
        netMg: grossMg - stoneMg,
        makingPiastersPerGram: parseMoneyToPiasters(String(formData.get("makingEgp") ?? "0")) || 0,
        hallmarkStatus: String(formData.get("hallmark") ?? "HALLMARKED"),
      },
    });
    await tx.gramPosting.create({
      data: { tenantId: TENANT_ID, branchId: BRANCH_ID, account: "INVENTORY", karat, deltaMg: piece.netMg, fineDeltaMg: fineMg(piece.netMg, karat), memo: `دخول قطعة ${tag} للمخزون` },
    });
    await tx.gramPosting.create({
      data: { tenantId: TENANT_ID, branchId: BRANCH_ID, account: "OPENING", karat, deltaMg: -piece.netMg, fineDeltaMg: -fineMg(piece.netMg, karat), memo: `مقابل دخول قطعة ${tag}` },
    });
    await appendAudit(tx, { actorId: user.id, action: "PIECE_ADDED", entity: "Piece", entityId: piece.id, summary: `${user.name} ضاف قطعة ${piece.name} (${tag}) وزنها الصافي ${piece.netMg} مليجرام عيار ${karat}` });
  });
  revalidatePath("/", "layout");
}

export async function stocktakeAction(countedTags: string[]) {
  const user = await mustUser();
  assertRole(user, ACTION_ROLES.STOCKTAKE);
  const expected = await db.piece.findMany({ where: { tenantId: TENANT_ID, status: { in: ["IN_STOCK", "RESERVED"] } } });
  const counted = expected.filter((p) => countedTags.includes(p.tag));
  const missing = expected.filter((p) => !countedTags.includes(p.tag));
  await db.$transaction(async (tx) => {
    const st = await tx.stocktake.create({
      data: {
        tenantId: TENANT_ID,
        actorId: user.id,
        expectedPieces: expected.length,
        countedPieces: counted.length,
        expectedMg: expected.reduce((s, p) => s + p.netMg, 0),
        countedMg: counted.reduce((s, p) => s + p.netMg, 0),
        missingTagsJson: JSON.stringify(missing.map((p) => p.tag)),
      },
    });
    await appendAudit(tx, {
      actorId: user.id,
      action: "STOCKTAKE",
      entity: "Stocktake",
      entityId: st.id,
      summary: `${user.name} عمل جرد: اتعدّ ${counted.length} من ${expected.length} قطعة، الناقص ${missing.length} قطعة`,
    });
  });
  revalidatePath("/", "layout");
  return { missingTags: missing.map((p) => p.tag), counted: counted.length, expected: expected.length };
}

// ── الزباين والأمانات ────────────────────────────────────────────────────────
export async function addCustomerAction(formData: FormData) {
  const user = await mustUser();
  const customer = await db.customer.create({
    data: {
      tenantId: TENANT_ID,
      name: String(formData.get("name") ?? "").trim(),
      phone: normalizeDigits(String(formData.get("phone") ?? "")).trim() || null,
    },
  });
  await db.$transaction(async (tx) => {
    await appendAudit(tx, { actorId: user.id, action: "CUSTOMER_ADDED", entity: "Customer", entityId: customer.id, summary: `${user.name} ضاف زبون ${customer.name}` });
  });
  revalidatePath("/", "layout");
}

export async function addCustodyAction(formData: FormData) {
  const user = await mustUser();
  assertRole(user, ACTION_ROLES.CUSTODY_INTAKE);
  const karat = Number(normalizeDigits(String(formData.get("karat") ?? "21")));
  const grossMg = parseGramsToMg(String(formData.get("grossGrams") ?? ""));
  if (!isKarat(karat) || !Number.isFinite(grossMg) || grossMg <= 0) throw new Error("بيانات الأمانة مش مظبوطة");
  const promisedRaw = normalizeDigits(String(formData.get("promisedAt") ?? "")).trim();
  // تاريخ عربي يوم/شهر/سنة (أرقام عربية أو غربية) — لا mm/dd من المتصفح.
  const dm = promisedRaw.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/);
  const promised = dm ? new Date(Date.UTC(Number(dm[3]), Number(dm[2]) - 1, Number(dm[1]))) : promisedRaw ? new Date(promisedRaw) : null;
  if (promised && Number.isNaN(promised.getTime())) throw new Error("ميعاد التسليم مش مظبوط — اكتبه يوم/شهر/سنة");
  await db.$transaction(async (tx) => {
    await lockAuditChain(tx, TENANT_ID);
    await assertDayOpen(tx); // عربون الأمانة كاش درج — بعد القفل يبوّظ المعادلة
    const item = await tx.custodyItem.create({
      data: {
        tenantId: TENANT_ID,
        customerId: String(formData.get("customerId")),
        type: String(formData.get("type") ?? "AMANA"),
        description: String(formData.get("description") ?? ""),
        karat,
        grossMg,
        netMg: grossMg,
        depositPiasters: parseMoneyToPiasters(String(formData.get("depositEgp") ?? "0")) || 0,
        promisedAt: promised,
      },
    });
    // Custody grams are a liability register — never owned stock.
    await tx.gramPosting.create({
      data: { tenantId: TENANT_ID, branchId: BRANCH_ID, account: "CUSTODY", karat, deltaMg: grossMg, fineDeltaMg: fineMg(grossMg, karat), memo: "استلام أمانة من زبون" },
    });
    await tx.gramPosting.create({
      data: { tenantId: TENANT_ID, branchId: BRANCH_ID, account: "CUSTOMER", karat, deltaMg: -grossMg, fineDeltaMg: -fineMg(grossMg, karat), memo: "تسليم الزبون أمانته للمحل" },
    });
    if (item.depositPiasters > 0) {
      // العربون كاش دخل الدرج والتزام على المحل لحد التسليم — مش إيراد.
      await tx.moneyPosting.create({ data: { tenantId: TENANT_ID, branchId: BRANCH_ID, account: "CASH", deltaPiasters: item.depositPiasters, customerId: item.customerId, memo: `عربون أمانة/حجز: ${item.description}` } });
      await tx.moneyPosting.create({ data: { tenantId: TENANT_ID, branchId: BRANCH_ID, account: "DEPOSIT", deltaPiasters: -item.depositPiasters, customerId: item.customerId, memo: `التزام عربون: ${item.description}` } });
    }
    await appendAudit(tx, { actorId: user.id, action: "CUSTODY_IN", entity: "CustodyItem", entityId: item.id, summary: `${user.name} استلم أمانة: ${item.description} وزنها ${grossMg} مليجرام عيار ${karat}` });
  });
  revalidatePath("/", "layout");
}

const CUSTODY_STATUSES = ["HELD", "AT_WORKSHOP", "READY", "DELIVERED"] as const;

export async function custodyStatusAction(id: string, status: string) {
  const user = await mustUser();
  assertRole(user, status === "DELIVERED" ? ACTION_ROLES.CUSTODY_DELIVER : ACTION_ROLES.CUSTODY_STATUS);
  if (!(CUSTODY_STATUSES as readonly string[]).includes(status)) throw new Error("حالة أمانة غير معروفة");
  // تسليم الأمانة لغير المعلم maker–checker: يطلب موافقة، ما يسلّمش بإيده.
  if (status === "DELIVERED" && needsOwnerApproval(user.role, "CUSTODY_DELIVERY"))
    throw new Error("تسليم الأمانة محتاج موافقة المعلم — اطلب الموافقة من كرت الأمانة");
  if (status === "DELIVERED") {
    await db.$transaction((tx) =>
      deliverCustodyTx(tx, id, user, (desc) => `${user.name} سلّم أمانة (${desc}) لصاحبها`),
    );
    revalidatePath("/", "layout");
    return;
  }
  const item = await db.custodyItem.findUnique({ where: { id } });
  if (!item || item.tenantId !== TENANT_ID) throw new Error("الأمانة مش موجودة");
  if (item.status === "DELIVERED") throw new Error("الأمانة دي اتسلمت خلاص — حالتها ما بتتغيرش");
  await db.$transaction(async (tx) => {
    const claimed = await tx.custodyItem.updateMany({
      where: { id, tenantId: TENANT_ID, status: { not: "DELIVERED" } },
      data: { status },
    });
    if (claimed.count !== 1) throw new Error("الأمانة دي اتسلمت خلاص — حالتها ما بتتغيرش");
    await appendAudit(tx, { actorId: user.id, action: "CUSTODY_STATUS", entity: "CustodyItem", entityId: id, summary: `${user.name} غيّر حالة أمانة (${item.description}) إلى ${status}` });
  });
  revalidatePath("/", "layout");
}

/**
 * سداد آجل: تحصيل من زبون بيقفل أقدم فاتورة مفتوحة الأول (FIFO).
 * No schema change: each allocation is a Payment on that invoice plus two
 * money postings — RECEIVABLE −amount (balance/ageing drop) and the tender
 * account +amount (cash lands in today's drawer, إنستاباي/كارت in theirs).
 * Reversing an invoice later negates its repayment postings too, which is
 * exactly the refund. Overpayment is refused by the domain allocator.
 */
export async function repayCreditAction(customerId: string, formData: FormData) {
  const user = await mustUser();
  assertRole(user, ["OWNER", "CASHIER"]);
  const amountPiasters = parseMoneyToPiasters(String(formData.get("amountEgp") ?? ""));
  const methodRaw = String(formData.get("method") ?? "CASH");
  const method: RepaymentMethod =
    methodRaw === "INSTAPAY" || methodRaw === "CARD" ? methodRaw : "CASH";
  const methodAr = method === "CASH" ? "كاش" : method === "INSTAPAY" ? "إنستاباي" : "كارت";
  const note = String(formData.get("note") ?? "").trim();

  let remainingPiasters = 0;
  try {
    if (!Number.isFinite(amountPiasters) || amountPiasters <= 0)
      throw new Error("اكتب مبلغ السداد الأول");
    remainingPiasters = await db.$transaction(async (tx) => {
      await lockAuditChain(tx, TENANT_ID);
      await assertDayOpen(tx);
      const customer = await tx.customer.findFirst({ where: { id: customerId, tenantId: TENANT_ID } });
      if (!customer) throw new Error("الزبون مش موجود");
      // Open credit per invoice, derived from the ledger itself — the same
      // postings the customers page ages FIFO, so they can never disagree.
      const postings = await tx.moneyPosting.findMany({
        where: { tenantId: TENANT_ID, account: "RECEIVABLE", customerId },
        select: {
          invoiceId: true,
          deltaPiasters: true,
          createdAt: true,
          invoice: { select: { number: true } },
        },
        orderBy: { createdAt: "asc" },
      });
      const balancePiasters = postings.reduce((s, p) => s + p.deltaPiasters, 0);
      if (balancePiasters <= 0) throw new Error("الزبون ده مفيش عليه آجل");
      if (amountPiasters > balancePiasters)
        throw new Error("مبلغ السداد أكبر من الآجل اللي عليه — راجع الرقم");
      const byInvoice = new Map<string, OpenCreditInvoice>();
      for (const p of postings) {
        if (!p.invoiceId || !p.invoice) continue;
        const row = byInvoice.get(p.invoiceId) ?? {
          invoiceId: p.invoiceId,
          invoiceNumber: p.invoice.number,
          openedAt: p.createdAt,
          openPiasters: 0,
        };
        row.openPiasters += p.deltaPiasters;
        byInvoice.set(p.invoiceId, row);
      }
      const allocations = allocateCreditRepayment([...byInvoice.values()], amountPiasters);
      if (allocations.reduce((s, a) => s + a.amountPiasters, 0) !== amountPiasters)
        throw new Error("في آجل مش مربوط بفاتورة — المعلم يراجعه قبل السداد");
      for (const a of allocations) {
        await tx.payment.create({
          data: { invoiceId: a.invoiceId, method, amountPiasters: a.amountPiasters },
        });
        await tx.moneyPosting.create({
          data: {
            tenantId: TENANT_ID,
            branchId: BRANCH_ID,
            invoiceId: a.invoiceId,
            customerId,
            account: "RECEIVABLE",
            deltaPiasters: -a.amountPiasters,
            memo: `سداد آجل — فاتورة ${a.invoiceNumber}${note ? ` · ${note}` : ""}`,
          },
        });
        await tx.moneyPosting.create({
          data: {
            tenantId: TENANT_ID,
            branchId: BRANCH_ID,
            invoiceId: a.invoiceId,
            customerId,
            account: method,
            deltaPiasters: a.amountPiasters,
            memo: `تحصيل سداد آجل ${methodAr} — فاتورة ${a.invoiceNumber}${note ? ` · ${note}` : ""}`,
          },
        });
      }
      const remaining = balancePiasters - amountPiasters;
      await appendAudit(tx, {
        actorId: user.id,
        action: "CREDIT_REPAID",
        entity: "Customer",
        entityId: customer.id,
        summary:
          `${user.name} حصّل سداد آجل ${amountPiasters} قرش ${methodAr} من ${customer.name} — ` +
          `اتقفل الأقدم الأول: ${allocations.map((a) => `فاتورة ${a.invoiceNumber} بـ${a.amountPiasters} قرش`).join("، ")} — ` +
          (remaining > 0 ? `والباقي عليه ${remaining} قرش` : "وخلّص اللي عليه كله") +
          (note ? ` · ${note}` : ""),
      });
      return remaining;
    });
  } catch (e) {
    redirect(`/customers?repayError=${encodeURIComponent(e instanceof Error ? e.message : "حصلت مشكلة في السداد")}`);
  }
  revalidatePath("/", "layout");
  redirect(`/customers?repaid=${amountPiasters}&remaining=${remainingPiasters}`);
}

// ── الورش والموردين ──────────────────────────────────────────────────────────
export async function addCounterpartyAction(formData: FormData) {
  const user = await mustUser();
  assertRole(user, ["OWNER"]);
  const c = await db.counterparty.create({
    data: {
      tenantId: TENANT_ID,
      name: String(formData.get("name") ?? "").trim(),
      type: String(formData.get("type") ?? "WORKSHOP"),
      phone: normalizeDigits(String(formData.get("phone") ?? "")).trim() || null,
      wastageToleranceBps: parsePercentToBps(String(formData.get("tolerancePct") ?? "1.5")) || 150,
    },
  });
  await db.$transaction(async (tx) => {
    await appendAudit(tx, { actorId: user.id, action: "COUNTERPARTY_ADDED", entity: "Counterparty", entityId: c.id, summary: `${user.name} ضاف ${c.type === "WORKSHOP" ? "ورشة" : "مورد"}: ${c.name}` });
  });
  revalidatePath("/", "layout");
}

export async function counterpartyMovementAction(formData: FormData) {
  const user = await mustUser();
  assertRole(user, ["OWNER"]);
  const counterpartyId = String(formData.get("counterpartyId"));
  const type = String(formData.get("type"));
  const karat = Number(normalizeDigits(String(formData.get("karat") ?? "21")));
  const gramsMg = parseGramsToMg(String(formData.get("grams") ?? "0")) || 0;
  const makingPiasters = parseMoneyToPiasters(String(formData.get("makingEgp") ?? "0")) || 0;
  const expectedReturnMg = parseGramsToMg(String(formData.get("expectedGrams") ?? "0")) || 0;
  if (!isKarat(karat)) throw new Error("عيار غير معروف");
  if (gramsMg < 0 || makingPiasters < 0 || expectedReturnMg < 0)
    throw new Error("الأرقام السالبة مش مقبولة — الاتجاه بيحدده نوع الحركة");
  if (gramsMg === 0 && makingPiasters === 0) throw new Error("حركة فاضية — اكتب جرامات أو مصنعية");
  const cpExists = await db.counterparty.findFirst({ where: { id: counterpartyId, tenantId: TENANT_ID } });
  if (!cpExists) throw new Error("الورشة/المورد مش موجود");

  // Signed from shop perspective: + grams received / making owed.
  let signedGrams = 0;
  let signedMaking = 0;
  let wastageMg = 0;
  if (type === "ISSUE") signedGrams = -gramsMg;
  else if (type === "RETURN") {
    signedGrams = gramsMg;
    signedMaking = makingPiasters;
    if (expectedReturnMg > 0) wastageMg = wastage(expectedReturnMg, gramsMg).wastageMg;
  } else if (type === "PURCHASE") {
    signedGrams = gramsMg;
    signedMaking = makingPiasters;
  } else if (type === "SETTLE_GRAMS") signedGrams = -gramsMg;
  else if (type === "SETTLE_CASH") signedMaking = -makingPiasters;
  else throw new Error("نوع حركة غير معروف");

  await db.$transaction(async (tx) => {
    await lockAuditChain(tx, TENANT_ID);
    if (type === "SETTLE_CASH" && makingPiasters > 0) await assertDayOpen(tx);
    // حواجز اتجاه: ما نصرفش دهب مش عندنا، ولا نسدد فوق المستحق
    if (type === "ISSUE" && gramsMg > 0) {
      const loose = await tx.gramPosting.aggregate({
        where: { tenantId: TENANT_ID, account: "LOOSE", karat },
        _sum: { deltaMg: true },
      });
      if ((loose._sum.deltaMg ?? 0) < gramsMg)
        throw new Error("السائب من العيار ده أقل من اللي هتصرفه للورشة — راجع الوزن");
    }
    if (type === "SETTLE_CASH" && makingPiasters > 0) {
      const owed = await tx.counterpartyMovement.aggregate({
        where: { tenantId: TENANT_ID, counterpartyId },
        _sum: { makingPiasters: true },
      });
      if (makingPiasters > (owed._sum.makingPiasters ?? 0))
        throw new Error("التسوية أكبر من المصنعية المستحقة للورشة دي");
    }
    if (type === "SETTLE_GRAMS" && gramsMg > 0) {
      const bal = await tx.counterpartyMovement.aggregate({
        where: { tenantId: TENANT_ID, counterpartyId, karat },
        _sum: { gramsMg: true },
      });
      if ((bal._sum.gramsMg ?? 0) < gramsMg)
        throw new Error("تسوية الجرامات أكبر من اللي علينا للورشة دي من العيار ده");
    }
    const mv = await tx.counterpartyMovement.create({
      data: {
        tenantId: TENANT_ID,
        counterpartyId,
        type,
        karat,
        gramsMg: signedGrams,
        makingPiasters: signedMaking,
        wastageMg,
        actorId: user.id,
        note: String(formData.get("note") ?? "") || null,
      },
    });
    if (signedGrams !== 0) {
      // الفيزيائي: الصرف للورشة ينقّص السائب والاستلام يزوّده (LOOSE بيتبع
      // الإشارة). حساب الطرف عكسه: موجب = دهبنا عنده/مستحق لينا.
      await tx.gramPosting.create({
        data: { tenantId: TENANT_ID, branchId: BRANCH_ID, account: "LOOSE", karat, deltaMg: signedGrams, fineDeltaMg: Math.sign(signedGrams) * fineMg(Math.abs(signedGrams), karat), memo: `حركة ورشة/مورد: ${type}` },
      });
      await tx.gramPosting.create({
        data: { tenantId: TENANT_ID, branchId: BRANCH_ID, account: "WORKSHOP", karat, deltaMg: -signedGrams, fineDeltaMg: -Math.sign(signedGrams) * fineMg(Math.abs(signedGrams), karat), counterpartyId, memo: `مقابل حركة ورشة/مورد: ${type}` },
      });
    }
    // مصنعية مستحقة للورشة التزام سالب، والدفع يقفله قصاد الكاش — متوازن
    if ((type === "RETURN" || type === "PURCHASE") && makingPiasters > 0)
      await tx.moneyPosting.create({
        data: { tenantId: TENANT_ID, branchId: BRANCH_ID, account: "COUNTERPARTY", deltaPiasters: -makingPiasters, counterpartyId, memo: "مصنعية مستحقة لورشة/مورد" },
      });
    if (type === "SETTLE_CASH" && makingPiasters > 0) {
      await tx.moneyPosting.create({
        data: { tenantId: TENANT_ID, branchId: BRANCH_ID, account: "CASH", deltaPiasters: -makingPiasters, counterpartyId, memo: "دفع مصنعية لورشة/مورد" },
      });
      await tx.moneyPosting.create({
        data: { tenantId: TENANT_ID, branchId: BRANCH_ID, account: "COUNTERPARTY", deltaPiasters: makingPiasters, counterpartyId, memo: "تسوية مصنعية مستحقة" },
      });
    }
    const cp = await tx.counterparty.findUnique({ where: { id: counterpartyId } });
    await appendAudit(tx, {
      actorId: user.id,
      action: "COUNTERPARTY_MOVEMENT",
      entity: "CounterpartyMovement",
      entityId: mv.id,
      summary: `${user.name} سجّل حركة مع ${cp?.name ?? ""}: ${type} — جرامات ${signedGrams} مليجرام، مصنعية ${signedMaking} قرش${wastageMg ? `، فاقد ${wastageMg} مليجرام` : ""}`,
    });
  });
  revalidatePath("/", "layout");
}

// ── التقفيل ──────────────────────────────────────────────────────────────────
/**
 * Blind count reveal: expected drawer cash is NOT rendered into the closing
 * page; it is fetched only after the count is entered (anti-anchoring, 08).
 * The reveal carries the whole equation — yesterday's counted, today's
 * movements, today's expenses — so the variance is explainable, not magic.
 */
export interface DrawerReveal {
  openingPiasters: number;
  openingSource: "PREVIOUS_COUNTED" | "SETTINGS";
  openingDayKey: string | null;
  movementsPiasters: number;
  expensesPiasters: number;
  expectedPiasters: number;
  variancePiasters: number;
  locked: boolean;
}

export async function revealDrawerAction(countedPiasters: number): Promise<DrawerReveal> {
  const user = await mustUser();
  assertRole(user, ACTION_ROLES.DAY_CLOSE);
  const b = await drawerBreakdown();
  return {
    openingPiasters: b.openingPiasters,
    openingSource: b.openingSource,
    openingDayKey: b.openingDayKey,
    movementsPiasters: b.movementsPiasters,
    expensesPiasters: b.expensesPiasters,
    expectedPiasters: b.expectedPiasters,
    variancePiasters: countedPiasters - b.expectedPiasters,
    locked: b.locked,
  };
}

/**
 * تسجيل مصروف كاش من الدرج — معلم أو كاشير، بفئة وملاحظة، وقيداه
 * (كاش خارج / مصروفات) مربوطين بسجل المصروف. بيخصم من المتوقع في
 * التقفيل، وبيتقفل مع اليوم: مصروف بعد القفل محتاج فتح المعلم الأول.
 */
export async function recordExpenseAction(formData: FormData) {
  const user = await mustUser();
  assertRole(user, ACTION_ROLES.EXPENSE_RECORD);
  const category = String(formData.get("category") ?? "");
  const amountPiasters = parseMoneyToPiasters(String(formData.get("amountEgp") ?? ""));
  const note = String(formData.get("note") ?? "").trim();
  try {
    const err = expenseError({ category, amountPiasters, note });
    if (err) throw new Error(err);
    const cat = category as ExpenseCategory;
    await db.$transaction(async (tx) => {
      await lockAuditChain(tx, TENANT_ID);
      await assertDayOpen(tx);
      const expense = await tx.expense.create({
        data: {
          tenantId: TENANT_ID,
          branchId: BRANCH_ID,
          dayKey: cairoDayKey(),
          category: cat,
          amountPiasters,
          note: note || null,
          actorId: user.id,
        },
      });
      for (const posting of expensePostings(amountPiasters, cat))
        await tx.moneyPosting.create({
          data: {
            tenantId: TENANT_ID,
            branchId: BRANCH_ID,
            account: posting.account,
            deltaPiasters: posting.deltaPiasters,
            memo: posting.memo,
            expenseId: expense.id,
          },
        });
      await appendAudit(tx, {
        actorId: user.id,
        action: "EXPENSE_RECORDED",
        entity: "Expense",
        entityId: expense.id,
        summary: `${user.name} سجّل مصروف ${EXPENSE_CATEGORY_LABELS[cat]} ${amountPiasters} قرش من الدرج${note ? ` · ${note}` : ""}`,
      });
    });
  } catch (e) {
    redirect(`/closing?expenseError=${encodeURIComponent(e instanceof Error ? e.message : "حصلت مشكلة في تسجيل المصروف")}`);
  }
  revalidatePath("/", "layout");
  redirect(`/closing?expense=${amountPiasters}`);
}

/**
 * فتح يوم متقفل — المعلم بس، وبسبب مكتوب يدخل سجل التدقيق. الفتح مش
 * حذف للتقفيل: العدّ القديم وسببه بيضلوا، والبيع يرجع يشتغل، والتقفيل
 * اللي بعده بعدّ جديد بيحل محل اللقطة وبيقفل اليوم تاني.
 */
export async function unlockDayAction(formData: FormData) {
  const user = await mustUser();
  assertRole(user, ACTION_ROLES.DAY_UNLOCK);
  const reason = String(formData.get("reason") ?? "").trim();
  try {
    if (!reason) throw new Error("اكتب سبب فتح اليوم — السبب بيتحفظ في سجل الحركات");
    await db.$transaction(async (tx) => {
      await lockAuditChain(tx, TENANT_ID);
      const dayKey = cairoDayKey();
      const closing = await tx.dailyClosing.findUnique({
        where: { tenantId_branchId_dayKey: { tenantId: TENANT_ID, branchId: BRANCH_ID, dayKey } },
      });
      if (!closing || closing.status !== "LOCKED")
        throw new Error("اليوم مش متقفل أصلًا — مفيش حاجة تتفتح");
      await tx.dailyClosing.update({
        where: { id: closing.id },
        data: { status: "UNLOCKED", unlockedAt: new Date(), unlockedById: user.id, unlockReason: reason },
      });
      await appendAudit(tx, {
        actorId: user.id,
        action: "DAY_UNLOCKED",
        entity: "DailyClosing",
        entityId: closing.id,
        summary: `${user.name} فتح اليوم ${dayKey} بعد ما كان متقفل بمعدود ${closing.countedCashPiasters} قرش — السبب: ${reason}`,
      });
    });
  } catch (e) {
    redirect(`/closing?unlockError=${encodeURIComponent(e instanceof Error ? e.message : "حصلت مشكلة في فتح اليوم")}`);
  }
  revalidatePath("/", "layout");
  redirect("/closing?unlocked=1");
}

export async function closeDayAction(formData: FormData) {
  const user = await mustUser();
  assertRole(user, ACTION_ROLES.DAY_CLOSE);
  const denominations: Record<string, number> = {};
  let counted = 0;
  try {
    for (const denom of [200, 100, 50, 20, 10, 5]) {
      const raw = normalizeDigits(String(formData.get(`denom${denom}`) ?? "0")).trim();
      const n = raw === "" ? 0 : Number(raw);
      if (!Number.isInteger(n) || n < 0)
        throw new Error("عدد الورق في كل فئة لازم يبقى رقم صحيح موجب أو صفر");
      denominations[String(denom)] = n;
      counted += denom * n * 100;
    }
    const note = String(formData.get("note") ?? "").trim();
    const dayKey = cairoDayKey();
    await db.$transaction(async (tx) => {
      // القفل الأول: من هنا لآخر المعاملة مفيش حركة كاش تانية تعدي،
      // فاللقطة اللي بتتحسب هي نفسها اللي بتتقفل.
      await lockAuditChain(tx, TENANT_ID);
      const existing = await tx.dailyClosing.findUnique({
        where: { tenantId_branchId_dayKey: { tenantId: TENANT_ID, branchId: BRANCH_ID, dayKey } },
        select: { status: true },
      });
      if (isDayLocked(existing))
        throw new Error("اليوم متقفل خلاص — لو في غلطة، المعلم يفتح اليوم بسبب مكتوب وبعدين تقفلوا بعدّ جديد");
      const b = await drawerBreakdown(tx);
      const start = cairoDayStart();
      const [gramOut, gramIn] = await Promise.all([
        tx.invoiceLine.aggregate({ where: { direction: "OUT", invoice: { tenantId: TENANT_ID, status: "POSTED", createdAt: { gte: start } } }, _sum: { netMg: true } }),
        tx.invoiceLine.aggregate({ where: { direction: "IN", invoice: { tenantId: TENANT_ID, status: "POSTED", createdAt: { gte: start } } }, _sum: { netMg: true } }),
      ]);
      const variancePiasters = counted - b.expectedPiasters;
      if (variancePiasters !== 0 && !note)
        throw new Error("في فرق في الدرج — اكتب سببه قبل الاعتماد");
      const snapshot = {
        actorId: user.id,
        status: "LOCKED",
        openingCashPiasters: b.openingPiasters,
        openingSource: b.openingSource,
        openingDayKey: b.openingDayKey,
        movementsPiasters: b.movementsPiasters,
        expensesPiasters: b.expensesPiasters,
        expectedCashPiasters: b.expectedPiasters,
        countedCashPiasters: counted,
        variancePiasters,
        denominationsJson: JSON.stringify(denominations),
        gramsOutMg: gramOut._sum.netMg ?? 0,
        gramsInMg: gramIn._sum.netMg ?? 0,
        note: note || null,
        lockedAt: new Date(),
      };
      const closing = await tx.dailyClosing.upsert({
        where: { tenantId_branchId_dayKey: { tenantId: TENANT_ID, branchId: BRANCH_ID, dayKey } },
        update: snapshot,
        create: { tenantId: TENANT_ID, branchId: BRANCH_ID, dayKey, ...snapshot },
      });
      const openingAr =
        b.openingSource === "PREVIOUS_COUNTED"
          ? `أول اليوم معدود تقفيل ${b.openingDayKey} ${b.openingPiasters} قرش`
          : `أول اليوم من الإعدادات ${b.openingPiasters} قرش (مفيش تقفيل سابق)`;
      await appendAudit(tx, {
        actorId: user.id,
        action: "DAY_CLOSED",
        entity: "DailyClosing",
        entityId: closing.id,
        summary:
          `${user.name} قفّل اليوم ${dayKey} وقفل البيع: ${openingAr} + حركات كاش ${b.movementsPiasters} قرش ` +
          `− مصروفات ${b.expensesPiasters} قرش = متوقع ${b.expectedPiasters} قرش، معدود ${counted} قرش، فرق ${variancePiasters} قرش، ` +
          `جرامات خارجة ${snapshot.gramsOutMg} وداخلة ${snapshot.gramsInMg} مليجرام${note ? ` · ${note}` : ""}`,
      });
    });
  } catch (e) {
    redirect(`/closing?closeError=${encodeURIComponent(e instanceof Error ? e.message : "حصلت مشكلة في التقفيل")}`);
  }
  revalidatePath("/", "layout");
  redirect("/closing?closed=1");
}

// ── الإعدادات ولوحة الأسعار ──────────────────────────────────────────────────
export async function publishBoardAction(formData: FormData) {
  const user = await mustUser();
  assertRole(user, ["OWNER"]);
  const lines = ([24, 21, 18, 14] as Karat[]).map((karat) => ({
    karat,
    sellPiastersPerGram: parseMoneyToPiasters(String(formData.get(`sell${karat}`) ?? "")),
    buyPiastersPerGram: parseMoneyToPiasters(String(formData.get(`buy${karat}`) ?? "")),
  }));
  if (lines.some((l) => !Number.isFinite(l.sellPiastersPerGram) || l.sellPiastersPerGram <= 0 || !Number.isFinite(l.buyPiastersPerGram) || l.buyPiastersPerGram <= 0))
    throw new Error("أسعار الجرام لازم تكون أرقام موجبة لكل العيارات");
  if (lines.some((l) => l.buyPiastersPerGram > l.sellPiastersPerGram))
    throw new Error("سعر الشراء ما ينفعش يبقى أعلى من سعر البيع");
  await db.$transaction(async (tx) => {
    const last = await tx.priceBoard.findFirst({ where: { tenantId: TENANT_ID }, orderBy: { version: "desc" } });
    const board = await tx.priceBoard.create({
      data: { tenantId: TENANT_ID, branchId: BRANCH_ID, version: (last?.version ?? 0) + 1, createdById: user.id, lines: { create: lines } },
    });
    await appendAudit(tx, {
      actorId: user.id,
      action: "PRICE_BOARD_PUBLISHED",
      entity: "PriceBoard",
      entityId: board.id,
      summary: `${user.name} نشر لوحة أسعار نسخة ${board.version} — عيار ٢١ بيع ${lines[1].sellPiastersPerGram} قرش وشراء ${lines[1].buyPiastersPerGram} قرش للجرام`,
    });
  });
  revalidatePath("/", "layout");
}

export async function updateSettingsAction(formData: FormData) {
  const user = await mustUser();
  assertRole(user, ["OWNER"]);
  const num = (key: string, fallback: number) => {
    const v = parseMoneyToPiasters(String(formData.get(key) ?? ""));
    return Number.isFinite(v) ? v : fallback;
  };
  const current = await getSettings();
  await db.$transaction(async (tx) => {
    await tx.shopSetting.update({
      where: { id: "main" },
      data: {
        shopName: String(formData.get("shopName") ?? current.shopName).trim() || current.shopName,
        digitStyle: String(formData.get("digitStyle") ?? "arab") === "latn" ? "latn" : "arab",
        damghaPiastersPerGram: num("damghaEgp", current.damghaPiastersPerGram),
        vatRateBps: parsePercentToBps(String(formData.get("vatPct") ?? "")) || current.vatRateBps,
        vatAvg21PiastersPerGram: num("vatAvg21Egp", current.vatAvg21PiastersPerGram),
        vatAvg18PiastersPerGram: num("vatAvg18Egp", current.vatAvg18PiastersPerGram),
        hedgeLowFineMg: parseGramsToMg(String(formData.get("hedgeLowGrams") ?? "")) || current.hedgeLowFineMg,
        hedgeHighFineMg: parseGramsToMg(String(formData.get("hedgeHighGrams") ?? "")) || current.hedgeHighFineMg,
        costOfCapitalBpsPerMonth: parsePercentToBps(String(formData.get("costOfCapitalPct") ?? "")) || current.costOfCapitalBpsPerMonth,
        deadAfterDays: Number(normalizeDigits(String(formData.get("deadAfterDays") ?? ""))) || current.deadAfterDays,
        discountLimitSalesPiasters: num("discountLimitEgp", current.discountLimitSalesPiasters),
        discountLimitCashierPiasters: num("discountLimitCashierEgp", current.discountLimitCashierPiasters),
        openingCashPiasters: num("openingCashEgp", current.openingCashPiasters),
        monthlyFixedCostPiasters: num("monthlyFixedCostEgp", current.monthlyFixedCostPiasters),
        openDaysPerMonth: Number(normalizeDigits(String(formData.get("openDays") ?? ""))) || current.openDaysPerMonth,
      },
    });
    await appendAudit(tx, { actorId: user.id, action: "SETTINGS_UPDATED", entity: "ShopSetting", entityId: "main", summary: `${user.name} عدّل إعدادات المحل` });
  });
  revalidatePath("/", "layout");
}

// ── سجل عروض الأسعار + إلغاء الجلسات ────────────────────────────────────────
export async function logQuoteAction(input: {
  karat: number;
  grams: string;
  makingEgp: string;
  reason: string | null;
}): Promise<{ ok: boolean; error?: string; quoteId?: string }> {
  const user = await mustUser();
  const { quoteError } = await import("@/lib/domain/or");
  const gramsMg = parseGramsToMg(input.grams) || 0;
  const makingPiastersPerGram = parseMoneyToPiasters(input.makingEgp) || 0;
  const err = quoteError({ karat: input.karat, gramsMg, makingPiastersPerGram, reason: input.reason });
  if (err) return { ok: false, error: err };
  const board = await latestBoard();
  const created = await db.quoteLog.create({
    data: {
      tenantId: TENANT_ID,
      branchId: BRANCH_ID,
      actorId: user.id,
      boardId: board?.id ?? null,
      karat: input.karat,
      gramsMg,
      quotedMakingPiastersPerGram: makingPiastersPerGram,
      status: "OPEN",
      bought: false,
      reason: null, // السبب يتسجل عند الحسم «مشي»، مش عند السؤال
    },
  });
  revalidatePath("/", "layout");
  return { ok: true, quoteId: created.id };
}

/** حسم عرض مفتوح: اشترى، أو مشي بسبب. المحسوم ما يتحسمش تاني. */
export async function decideQuoteAction(
  quoteId: string,
  decision: string,
  reason: string | null,
): Promise<{ ok: boolean; error?: string }> {
  const user = await mustUser();
  const { quoteDecisionError } = await import("@/lib/domain/or");
  const quote = await db.quoteLog.findUnique({ where: { id: quoteId } });
  if (!quote || quote.tenantId !== TENANT_ID) return { ok: false, error: "العرض مش موجود" };
  const err = quoteDecisionError({ status: quote.status, decision, reason });
  if (err) return { ok: false, error: err };
  // تحديث مشروط بالمفتوح: حسمين متزامنين واحد بس يكسب
  const updated = await db.quoteLog.updateMany({
    where: { id: quoteId, tenantId: TENANT_ID, status: "OPEN" },
    data: {
      status: decision,
      bought: decision === "BOUGHT",
      reason: decision === "LEFT" ? reason : null,
      decidedAt: new Date(),
      decidedById: user.id,
    },
  });
  if (updated.count === 0) return { ok: false, error: "العرض ده اتحسم خلاص" };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function revokeSessionAction(sessionId: string) {
  const user = await mustUser();
  assertRole(user, ["OWNER"]);
  const device = await db.sessionDevice.findUnique({ where: { id: sessionId } });
  if (!device || device.tenantId !== TENANT_ID || device.revokedAt) return;
  const target = await db.user.findUnique({ where: { id: device.userId }, select: { name: true } });
  await db.$transaction(async (tx) => {
    await tx.sessionDevice.updateMany({
      where: { id: sessionId, tenantId: TENANT_ID, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await appendAudit(tx, {
      actorId: user.id,
      action: "SESSION_REVOKED",
      entity: "SessionDevice",
      entityId: sessionId,
      summary: `${user.name} لغى جلسة ${target?.name ?? "مستخدم"}`,
    });
  });
  revalidatePath("/", "layout");
}

// ── إدارة المستخدمين والرقم السري: المعلم بس، والرقم بيتحفظ هاش scrypt ───────
export interface UserAdminResult {
  ok: boolean;
  error?: string;
}

const ROLE_AR: Record<Role, string> = { OWNER: "المعلم", SALES: "بيّاع", CASHIER: "كاشير" };

export async function addUserAction(formData: FormData): Promise<UserAdminResult> {
  const user = await mustUser();
  try {
    assertRole(user, ["OWNER"]);
    const name = String(formData.get("name") ?? "").trim();
    const role = String(formData.get("role") ?? "");
    const pin = normalizeDigits(String(formData.get("pin") ?? ""));
    const pinConfirm = normalizeDigits(String(formData.get("pinConfirm") ?? ""));
    const err = newUserError({ name, role, pin, pinConfirm });
    if (err) return { ok: false, error: err };
    let conflict: string | null = null;
    await db.$transaction(async (tx) => {
      await lockAuditChain(tx, TENANT_ID);
      const duplicate = await tx.user.findFirst({
        where: { tenantId: TENANT_ID, active: true, name: { equals: name } },
      });
      if (duplicate) {
        conflict = "في مستخدم شغال بنفس الاسم — غيّر الاسم عشان ما تتلخبطوش";
        return;
      }
      if (await pinTakenByOther(tx, pin, null)) {
        conflict = "الرقم ده مستخدم في المحل — اختار رقم غيره";
        return;
      }
      // الرقم اللي المعلم حطه مؤقت: صاحبه يختار رقمه عند أول دخول
      const created = await tx.user.create({
        data: { tenantId: TENANT_ID, name, role: role as Role, pinHash: hashPin(pin), mustChangePin: true },
      });
      await appendAudit(tx, {
        actorId: user.id,
        action: "USER_CREATED",
        entity: "User",
        entityId: created.id,
        summary: `${user.name} ضاف مستخدم ${name} بدور ${ROLE_AR[role as Role]} برقم مؤقت`,
      });
    });
    if (conflict) return { ok: false, error: conflict };
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "حصلت مشكلة" };
  }
}

/** إيقاف/تفعيل: الإيقاف بيلغي جلسات المستخدم فورًا، وآخر معلم ما يتوقفش. */
export async function setUserActiveAction(userId: string, active: boolean): Promise<UserAdminResult> {
  const user = await mustUser();
  try {
    assertRole(user, ["OWNER"]);
    const target = await db.user.findUnique({ where: { id: userId } });
    if (!target || target.tenantId !== TENANT_ID) return { ok: false, error: "المستخدم مش موجود" };
    if (!active) {
      const activeOwnerCount = await db.user.count({
        where: { tenantId: TENANT_ID, role: "OWNER", active: true },
      });
      const err = deactivateError({
        actorId: user.id,
        targetId: target.id,
        targetRole: target.role as Role,
        targetActive: target.active,
        activeOwnerCount,
      });
      if (err) return { ok: false, error: err };
    } else if (target.active) {
      return { ok: false, error: "المستخدم ده شغال أصلًا" };
    }
    await db.$transaction(async (tx) => {
      // تفعيل مستخدم رقمه تجريبي معروف يرجّع البوابة عليه فورًا
      const demoPin = active && DEMO_PINS.some((p) => verifyPin(p, target.pinHash));
      await tx.user.update({
        where: { id: target.id },
        data: { active, ...(demoPin ? { mustChangePin: true } : {}) },
      });
      if (!active)
        await tx.sessionDevice.updateMany({
          where: { tenantId: TENANT_ID, userId: target.id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      await appendAudit(tx, {
        actorId: user.id,
        action: active ? "USER_REACTIVATED" : "USER_DEACTIVATED",
        entity: "User",
        entityId: target.id,
        summary: active
          ? `${user.name} فعّل مستخدم ${target.name} (${ROLE_AR[target.role as Role]})`
          : `${user.name} وقف مستخدم ${target.name} (${ROLE_AR[target.role as Role]}) ولغى جلساته`,
      });
    });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "حصلت مشكلة" };
  }
}

/**
 * تغيير الرقم السري: هاش جديد، وجلسات المستخدم التانية بتتلغي — الرقم
 * القديم لو اتسرب ما يفضلش شغال على جهاز تاني. جلسة المعلم الحالية لو
 * بيغيّر رقمه هو بتفضل، عشان ما يطردش نفسه وهو واقف.
 */
export async function changeUserPinAction(userId: string, formData: FormData): Promise<UserAdminResult> {
  const user = await mustUser();
  try {
    assertRole(user, ["OWNER"]);
    const pin = normalizeDigits(String(formData.get("pin") ?? ""));
    const pinConfirm = normalizeDigits(String(formData.get("pinConfirm") ?? ""));
    const err = changePinError({ pin, pinConfirm });
    if (err) return { ok: false, error: err };
    const target = await db.user.findUnique({ where: { id: userId } });
    if (!target || target.tenantId !== TENANT_ID) return { ok: false, error: "المستخدم مش موجود" };
    if (verifyPin(pin, target.pinHash))
      return { ok: false, error: "ده نفس الرقم السري الحالي — اختار رقم جديد" };
    const keepSessionId = target.id === user.id ? await currentSessionId() : null;
    let taken = false;
    await db.$transaction(async (tx) => {
      await lockAuditChain(tx, TENANT_ID);
      taken = await pinTakenByOther(tx, pin, target.id);
      if (taken) return;
      // المعلم غيّر لغيره = رقم مؤقت صاحبه يبدّله؛ غيّر لنفسه = رقمه الشخصي
      await tx.user.update({
        where: { id: target.id },
        data: { pinHash: hashPin(pin), mustChangePin: target.id !== user.id },
      });
      await tx.sessionDevice.updateMany({
        where: {
          tenantId: TENANT_ID,
          userId: target.id,
          revokedAt: null,
          ...(keepSessionId ? { id: { not: keepSessionId } } : {}),
        },
        data: { revokedAt: new Date() },
      });
      await appendAudit(tx, {
        actorId: user.id,
        action: "USER_PIN_CHANGED",
        entity: "User",
        entityId: target.id,
        summary: `${user.name} غيّر الرقم السري لمستخدم ${target.name} (${ROLE_AR[target.role as Role]}) ولغى جلساته التانية`,
      });
    });
    if (taken) return { ok: false, error: "الرقم ده مستخدم في المحل — اختار رقم غيره" };
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "حصلت مشكلة" };
  }
}

/**
 * تعديل الاسم والدور: المعلم بس. تغيير الدور يلغي جلسات الهدف كلها —
 * الترقية ما تسريش على جلسة قائمة والتنزيل ما يسيبش صلاحية قديمة شغالة.
 * آخر معلم شغال ما يتنزّلش، والمعلم ما يغيّرش دور نفسه.
 */
export async function updateUserAction(userId: string, formData: FormData): Promise<UserAdminResult> {
  const user = await mustUser();
  try {
    assertRole(user, ["OWNER"]);
    const name = String(formData.get("name") ?? "").trim();
    const role = String(formData.get("role") ?? "");
    const err = editUserError({ name, role });
    if (err) return { ok: false, error: err };
    const target = await db.user.findUnique({ where: { id: userId } });
    if (!target || target.tenantId !== TENANT_ID) return { ok: false, error: "المستخدم مش موجود" };
    let conflict: string | null = null;
    await db.$transaction(async (tx) => {
      await lockAuditChain(tx, TENANT_ID);
      const fresh = await tx.user.findUnique({ where: { id: userId } });
      if (!fresh) {
        conflict = "المستخدم مش موجود";
        return;
      }
      const duplicate = await tx.user.findFirst({
        where: { tenantId: TENANT_ID, active: true, name: { equals: name }, id: { not: userId } },
      });
      if (duplicate) {
        conflict = "في مستخدم شغال بنفس الاسم — غيّر الاسم عشان ما تتلخبطوش";
        return;
      }
      const activeOwnerCount = await tx.user.count({
        where: { tenantId: TENANT_ID, role: "OWNER", active: true },
      });
      const roleErr = roleChangeError({
        actorId: user.id,
        targetId: fresh.id,
        targetRole: fresh.role as Role,
        newRole: role as Role,
        targetActive: fresh.active,
        activeOwnerCount,
      });
      if (roleErr) {
        conflict = roleErr;
        return;
      }
      if (fresh.name === name && fresh.role === role) {
        conflict = "مفيش حاجة اتغيرت";
        return;
      }
      await tx.user.update({ where: { id: userId }, data: { name, role: role as Role } });
      if (fresh.role !== role)
        await tx.sessionDevice.updateMany({
          where: { tenantId: TENANT_ID, userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      await appendAudit(tx, {
        actorId: user.id,
        action: "USER_UPDATED",
        entity: "User",
        entityId: userId,
        summary:
          fresh.role !== role
            ? `${user.name} عدّل ${fresh.name} (${ROLE_AR[fresh.role as Role]}) إلى ${name} (${ROLE_AR[role as Role]}) ولغى جلساته`
            : `${user.name} عدّل اسم ${fresh.name} إلى ${name}`,
      });
    });
    if (conflict) return { ok: false, error: conflict };
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "حصلت مشكلة" };
  }
}

// ── الصوت: أوامر قراءة وتنقل بس — التنفيذ اللي ما بيرجعش عمره بالصوت لوحده ──
export interface VoiceAnswer {
  transcript: string;
  explanation: string;
  confidence: string;
  answer: string;
  formula?: string;
  navigateTo?: string;
}

export async function voiceAnswerAction(transcript: string, customerPresent = false): Promise<VoiceAnswer> {
  const user = await mustUser();
  const { parseVoiceCommand } = await import("@/lib/domain/voice");
  const { formatMoneyPiasters, formatNumber, formatPricePerGram, formatWeightMg } = await import("@/lib/format");
  const { boardPrice, goldPosition, todayInvoices } = await import("./queries");
  const { priceSaleLine } = await import("@/lib/domain/gold");
  const parse = parseVoiceCommand(transcript);
  // Transcript (never audio) goes to the audit chain with the actor.
  await db.$transaction(async (tx) => {
    await appendAudit(tx, {
      actorId: user.id,
      action: "VOICE_COMMAND",
      entity: "Voice",
      summary: `صوت: «${transcript}»`,
    });
  });
  const settings = await getSettings();
  const digits = (settings.digitStyle as "arab" | "latn") ?? "arab";
  const board = await latestBoard();
  const base = { transcript, explanation: parse.explanation.replace(/[0-9]/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]), confidence: parse.confidence };
  const intent = parse.intent;

  if (intent.type === "NAVIGATE") {
    const paths = { pos: "/pos", inventory: "/inventory", closing: "/closing", dashboard: "/", customers: "/customers", workshops: "/workshops", board: "/board" } as const;
    return { ...base, answer: parse.explanation, navigateTo: paths[intent.target] };
  }
  if (intent.type === "PRICE") {
    const sell = boardPrice(board, intent.karat, "sell");
    const buy = boardPrice(board, intent.karat, "buy");
    return {
      ...base,
      answer: `جرام عيار ${formatNumber(intent.karat, { digits })} بيع ${formatPricePerGram(sell, { digits })} جنيه وشراء ${formatPricePerGram(buy, { digits })} جنيه، من لوحة أسعار نسخة ${formatNumber(board?.version ?? 0, { digits })}`,
      formula: "السعر من لوحة الأسعار المنشورة في المحل، مش من النت",
    };
  }
  if (intent.type === "CALCULATE") {
    const line = priceSaleLine(
      {
        karat: intent.karat,
        grossMg: intent.gramsMg,
        sellPricePiastersPerGram: boardPrice(board, intent.karat, "sell"),
        makingPiastersPerGram: intent.makingPiastersPerGram,
      },
      (await taxConfigAt()).tax,
    );
    return {
      ...base,
      answer: `${intent.item} ${formatWeightMg(intent.gramsMg, { digits })} جرام عيار ${formatNumber(intent.karat, { digits })} تعمل ${formatMoneyPiasters(line.totalPiasters, { digits })} جنيه`,
      formula: `معدن ${formatMoneyPiasters(line.metalPiasters, { digits })} + مصنعية ${formatMoneyPiasters(line.makingPiasters, { digits })} + ضريبة على المصنعية ${formatMoneyPiasters(line.vatPiasters, { digits })} + دمغة ${formatMoneyPiasters(line.damghaPiasters, { digits })} جنيه`,
    };
  }
  if (intent.type === "STOCK_GRAMS") {
    if (user.role !== "OWNER")
      return { ...base, answer: "أرقام المركز والمخزون للمعلم بس — التفاصيل على شاشة حالة المحل" };
    const position = await goldPosition();
    const byKarat = position.stockByKarat
      .map((r) => `عيار ${formatNumber(r.karat, { digits })}: ${formatWeightMg(r.netMg, { digits })} جرام`)
      .join("، ");
    return {
      ...base,
      answer: `عندنا ${byKarat}. المركز الصافي ${formatWeightMg(position.netFineMg, { digits })} جرام صافي`,
      formula: "صافي المركز = جرامات صافية مملوكة − جرامات صافية مستحقة للورش والموردين، والأمانات بره الحساب",
    };
  }
  if (intent.type === "DRAWER") {
    // العد الأعمى ما يتكسرش بالصوت: المتوقع للمعلم والكاشير بس،
    // ولو في زبون حاضر ما يتقالش رقم أصلًا مهما كان الدور.
    if (user.role === "SALES")
      return { ...base, answer: "رقم الدرج على شاشة التقفيل — مش بالصوت" };
    const { drawerExpectedPiasters } = await import("./queries");
    const expected = await drawerExpectedPiasters();
    return {
      ...base,
      answer: customerPresent
        ? "الدرج مظبوط على الدفتر — التفاصيل على شاشة التقفيل"
        : `كاش الدرج المتوقع ${formatMoneyPiasters(expected, { digits })} جنيه`,
      formula: "معدود آخر تقفيل + حركات الكاش من بعده − المصروفات المسجلة",
    };
  }
  if (intent.type === "CUSTODY_READY") {
    const ready = await db.custodyItem.findMany({ where: { tenantId: TENANT_ID, status: "READY" }, include: { customer: true } });
    return {
      ...base,
      answer: ready.length
        ? `في ${formatNumber(ready.length, { digits })} جاهز للتسليم: ${ready.map((r) => `${r.description} ل${r.customer.name}`).join("، ")}`
        : "مفيش تصليحات جاهزة للتسليم دلوقتي",
    };
  }
  if (intent.type === "DEAD_STOCK") {
    const { assessDeadStock, isKarat: isK } = await import("@/lib/domain/gold");
    const { boardPrice: bp } = await import("./queries");
    const pieces = await db.piece.findMany({ where: { tenantId: TENANT_ID, status: "IN_STOCK" } });
    const dead = pieces.filter(
      (pc) =>
        isK(pc.karat) &&
        assessDeadStock({
          intakeAt: pc.intakeAt, now: new Date(), netMg: pc.netMg, karat: pc.karat,
          buyPiastersPerGram: bp(board, pc.karat, "buy"),
          sunkMakingPiasters: Math.round((pc.netMg * pc.makingPiastersPerGram) / 1000),
          costOfCapitalBpsPerMonth: settings.costOfCapitalBpsPerMonth,
          deadAfterDays: settings.deadAfterDays,
        }).isDead,
    );
    return {
      ...base,
      answer: dead.length
        ? `الراكد ${formatNumber(dead.length, { digits })} قطعة: ${dead.map((d) => d.name).join("، ")} — التفاصيل وتكلفة التجميد على لوحة المعلم`
        : "مفيش راكد دلوقتي، المخزون بيتحرك",
      formula: "راكد = قعدت أكتر من حد الأيام اللي المعلم محدده في الإعدادات من غير حركة",
    };
  }
  if (intent.type === "EXCHANGE_PREP") {
    const tax=(await taxConfigAt()).tax;
    const oldVal=Math.round(intent.oldGramsMg*boardPrice(board,intent.oldKarat,"buy")/1000);
    const line=priceSaleLine({karat:intent.newKarat,grossMg:intent.newGramsMg,sellPricePiastersPerGram:boardPrice(board,intent.newKarat,"sell"),makingPiastersPerGram:intent.makingPiastersPerGram},tax);
    const diff=line.totalPiasters-oldVal;
    return {...base,answer:`القديم يعمل ${formatMoneyPiasters(oldVal,{digits})} جنيه، والجديدة ${formatMoneyPiasters(line.totalPiasters,{digits})} جنيه، والفرق ${formatMoneyPiasters(Math.abs(diff),{digits})} جنيه ${diff>=0?"عليها":"ليها"}. الفاتورة جاهزة للتأكيد على الكاشير.`,formula:`جديد: معدن ${formatMoneyPiasters(line.metalPiasters,{digits})} + مصنعية ${formatMoneyPiasters(line.makingPiasters,{digits})} + ضريبة ودمغة ${formatMoneyPiasters(line.vatPiasters+line.damghaPiasters,{digits})} − قيمة القديم بسعر الشراء`,navigateTo:"/pos"};
  }
  if (intent.type === "QUOTE_LOG") {
    await db.quoteLog.create({data:{tenantId:TENANT_ID,actorId:user.id,boardId:board?.id,karat:intent.karat,gramsMg:intent.gramsMg,quotedMakingPiastersPerGram:intent.makingPiastersPerGram,status:"LEFT",reason:intent.reason,decidedAt:new Date(),decidedById:user.id}});
    return {...base,answer:`اتسجل سؤال السعر: ${formatWeightMg(intent.gramsMg,{digits})} جرام عيار ${formatNumber(intent.karat,{digits})} بمصنعية ${formatMoneyPiasters(intent.makingPiastersPerGram,{digits})} جنيه، ومشي عشان ${intent.reason}. آخر الشهر هتعرف كام واحد مشي وليه.`};
  }
  if (intent.type === "WORKSHOP_RETURN") {
    return {...base,answer:`رجوع ${formatWeightMg(intent.gramsMg,{digits})} جرام جاهز على شاشة الورش — اختار الورشة وهيبان الفاقد وعدى المسموح ولا لأ قبل ما تأكد.`,navigateTo:"/workshops"};
  }
  if (intent.type === "CLOSING_STATUS") {
    if(user.role==="SALES") return {...base,answer:"التقفيل على شاشة التقفيل — العد الأعمى هناك",navigateTo:"/closing"};
    const {drawerExpectedPiasters}=await import("./queries"); const expected=await drawerExpectedPiasters();
    return {...base,answer:customerPresent?"التقفيل جاهز على الشاشة":`الدرج المفروض ${formatMoneyPiasters(expected,{digits})} جنيه. عد من غير ما تشوف الرقم وبعدين قارن على شاشة التقفيل.`,navigateTo:"/closing"};
  }
  if (intent.type === "OLD_CREDIT") {
    const inv=await db.invoice.findMany({where:{tenantId:TENANT_ID},include:{customer:true,payments:true},orderBy:{createdAt:"asc"}});
    const open=inv.map(i=>({i,due:i.netDuePiasters-i.payments.reduce((a,p)=>a+p.amountPiasters,0)})).filter(x=>x.due>0&&x.i.customer);
    return {...base,answer:open.length?`أقدم آجل: ${open.slice(0,3).map(x=>`${x.i.customer!.name} عليه ${formatMoneyPiasters(x.due,{digits})} جنيه من فاتورة ${formatNumber(x.i.number,{digits})}`).join("، ")}`:"مفيش آجل مفتوح دلوقتي",navigateTo:"/customers"};
  }
  if (intent.type === "HELP") {
    return {
      ...base,
      answer: "أجهز لك استبدال بالفرق، أسجل سؤال سعر وسبب المشي، أجهز رجوع الورشة ويبان الفاقد، أقولك مركزك والآجل القديم والراكد ومصنعية النهاردة والتقفيل. أي فلوس تأكيدها على الشاشة برقم سري.",
    };
  }
  if (intent.type === "PROFIT_TODAY") {
    if (customerPresent)
      return { ...base, answer: "في زبون واقف — أرقام المكسب ما بتتقالش بصوت عالي، شوفها على لوحة المعلم" };
    if (user.role !== "OWNER")
      return { ...base, answer: "أرقام المكسب للمعلم بس — اسأله هو أو ادخل بحسابه" };
    const invoices = await todayInvoices();
    const making = invoices.reduce(
      (s, i) => s + i.lines.filter((l) => l.direction === "OUT").reduce((a, l) => a + l.makingPiasters, 0) - i.discountPiasters,
      0,
    );
    return {
      ...base,
      answer: `مصنعية النهاردة ${formatMoneyPiasters(making, { digits })} جنيه من ${formatNumber(invoices.length, { digits })} فاتورة — وده مكسب المحل الحقيقي، فرق سعر الدهب مش مكسب تشغيل`,
      formula: "مصنعية محصلة − خصومات، من فواتير النهاردة المسجلة في الدفتر",
    };
  }
  return { ...base, answer: parse.explanation };
}

// ── النسخ التلقائي + إصدارات الدمغة/الضريبة + حالة ETA ─────────────────────
export async function updateBackupScheduleAction(formData: FormData): Promise<UserAdminResult> {
  const user = await mustUser();
  try {
    assertRole(user, ["OWNER"]);
    const { backupScheduleError } = await import("@/lib/domain/backup-schedule");
    const dir = String(formData.get("backupDir") ?? "").trim();
    const hour = Number(normalizeDigits(String(formData.get("backupHour") ?? "23")));
    const retention = Number(normalizeDigits(String(formData.get("backupRetention") ?? "14")));
    const enabled = String(formData.get("backupEnabled") ?? "") === "on";
    const passphrase = String(formData.get("backupPassphrase") ?? "");
    if (passphrase && passphrase.length < 8)
      return { ok: false, error: "كلمة سر النسخ لازم تكون ٨ حروف على الأقل" };
    if (enabled) {
      const err = backupScheduleError({ dir, hour, retention });
      if (err) return { ok: false, error: err };
    }
    await db.$transaction(async (tx) => {
      await tx.shopSetting.update({
        where: { id: "main" },
        data: {
          backupEnabled: enabled, backupDir: dir || null, backupHour: hour, backupRetention: retention,
          ...(passphrase
            ? { backupPassphraseEnc: (await import("./device-secret")).encryptDeviceSecret(passphrase) }
            : {}),
        },
      });
      await appendAudit(tx, {
        actorId: user.id,
        action: "BACKUP_SCHEDULE_UPDATED",
        entity: "ShopSetting",
        entityId: "main",
        summary: enabled
          ? `${user.name} فعّل النسخ التلقائي اليومي الساعة ${hour} على ${dir}`
          : `${user.name} وقّف النسخ التلقائي`,
      });
    });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "الحفظ فشل" };
  }
}

export async function runBackupNowAction(): Promise<UserAdminResult> {
  const user = await mustUser();
  try {
    assertRole(user, ["OWNER"]);
    const settings = await getSettings();
    if (!settings.backupDir?.trim())
      return { ok: false, error: "اكتب مسار النسخ الأول — قرص تاني أو فلاشة" };
    const { runAutoBackup } = await import("./backup-scheduler");
    const result = await runAutoBackup(settings.backupDir, settings.backupRetention);
    revalidatePath("/", "layout");
    return result.ok ? { ok: true } : { ok: false, error: result.error };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "النسخ فشل" };
  }
}

export async function addTaxRuleAction(formData: FormData): Promise<UserAdminResult> {
  const user = await mustUser();
  try {
    assertRole(user, ["OWNER"]);
    const num = (key: string) => parseMoneyToPiasters(String(formData.get(key) ?? ""));
    const effectiveRaw = String(formData.get("effectiveFrom") ?? "").trim();
    const effectiveFrom = effectiveRaw ? new Date(`${effectiveRaw}T00:00:00+02:00`) : new Date();
    if (Number.isNaN(effectiveFrom.getTime())) return { ok: false, error: "تاريخ السريان مش مظبوط" };
    const damgha = num("damghaEgp");
    const vatAvg21 = num("vatAvg21Egp");
    const vatAvg18 = num("vatAvg18Egp");
    const vatAvg14 = num("vatAvg14Egp");
    const vatRateBps = parsePercentToBps(String(formData.get("vatPct") ?? ""));
    if ([damgha, vatAvg21, vatAvg18, vatAvg14].some((v) => !Number.isFinite(v) || v < 0) || vatRateBps <= 0)
      return { ok: false, error: "في رقم ناقص أو غلط في إصدار الدمغة والضريبة" };
    const sourceNote = String(formData.get("sourceNote") ?? "").trim() || null;
    await db.$transaction(async (tx) => {
      const rule = await tx.taxRuleVersion.create({
        data: {
          tenantId: TENANT_ID,
          effectiveFrom,
          damghaPiastersPerGram: damgha,
          vatRateBps,
          vatAvg21PiastersPerGram: vatAvg21,
          vatAvg18PiastersPerGram: vatAvg18,
          vatAvg14PiastersPerGram: vatAvg14,
          sourceNote,
          createdById: user.id,
        },
      });
      // مرآة الإعدادات الحالية لو الإصدار ساري دلوقتي — الشاشات القديمة
      // والمثال الحي يفضلوا على نفس الرقم.
      if (effectiveFrom.getTime() <= Date.now())
        await tx.shopSetting.update({
          where: { id: "main" },
          data: {
            damghaPiastersPerGram: damgha,
            vatRateBps,
            vatAvg21PiastersPerGram: vatAvg21,
            vatAvg18PiastersPerGram: vatAvg18,
          },
        });
      await appendAudit(tx, {
        actorId: user.id,
        action: "TAX_RULE_ADDED",
        entity: "TaxRuleVersion",
        entityId: rule.id,
        summary: `${user.name} ضاف إصدار دمغة وضريبة ساري من ${effectiveRaw || "النهاردة"}${sourceNote ? ` — المصدر: ${sourceNote}` : ""}`,
      });
    });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "الحفظ فشل" };
  }
}

export async function updateEtaAction(formData: FormData): Promise<UserAdminResult> {
  const user = await mustUser();
  try {
    assertRole(user, ["OWNER"]);
    const status = String(formData.get("etaStatus") ?? "UNCONFIRMED");
    if (!["UNCONFIRMED", "REGISTERED", "NOT_OBLIGATED"].includes(status))
      return { ok: false, error: "حالة ETA مش معروفة" };
    const reg = String(formData.get("taxRegistrationNumber") ?? "").trim() || null;
    await db.$transaction(async (tx) => {
      await tx.shopSetting.update({
        where: { id: "main" },
        data: { etaStatus: status, taxRegistrationNumber: reg },
      });
      await appendAudit(tx, {
        actorId: user.id,
        action: "ETA_STATUS_UPDATED",
        entity: "ShopSetting",
        entityId: "main",
        summary: `${user.name} حدّث حالة الفاتورة الإلكترونية: ${status}`,
      });
    });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "الحفظ فشل" };
  }
}
