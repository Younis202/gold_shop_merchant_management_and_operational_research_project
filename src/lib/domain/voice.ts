// ── محلل أوامر صوتية مصري حتمي ──────────────────────────────────────────────
// Constrained grammar, not free-form AI: a small set of intents a gold merchant
// actually says, parsed deterministically. Anything irreversible is never
// executed by voice alone — voice drafts, the screen confirms, PIN approves.
import type { Karat } from "./gold";

export type VoiceIntent =
  | { type: "PRICE"; karat: Karat }
  | { type: "CALCULATE"; karat: Karat; gramsMg: number; makingPiastersPerGram: number; item: string }
  | { type: "STOCK_GRAMS" }
  | { type: "PROFIT_TODAY" }
  | { type: "NAVIGATE"; target: "pos" | "inventory" | "closing" | "dashboard" | "customers" | "workshops" | "board" }
  | { type: "DRAWER" }
  | { type: "CUSTODY_READY" }
  | { type: "DEAD_STOCK" }
  | { type: "EXCHANGE_PREP"; oldKarat: Karat; oldGramsMg: number; newKarat: Karat; newGramsMg: number; makingPiastersPerGram: number }
  | { type: "QUOTE_LOG"; karat: Karat; gramsMg: number; makingPiastersPerGram: number; reason: string }
  | { type: "WORKSHOP_RETURN"; gramsMg: number }
  | { type: "CLOSING_STATUS" }
  | { type: "OLD_CREDIT" }
  | { type: "HELP" }
  | { type: "UNKNOWN" };

export interface VoiceParse {
  intent: VoiceIntent;
  transcript: string;
  normalized: string;
  confidence: "عالية" | "متوسطة" | "منخفضة";
  explanation: string;
}

const NUMBER_WORDS: Record<string, number> = {
  صفر: 0, واحد: 1, واحده: 1, اتنين: 2, اثنين: 2, تلاته: 3, ثلاثه: 3, اربعه: 4,
  خمسه: 5, سته: 6, سبعه: 7, تمانيه: 8, ثمانيه: 8, تسعه: 9, عشره: 10,
  حداشر: 11, "احد عشر": 11, اتناشر: 12, "اثنا عشر": 12, تلاتاشر: 13, اربعتاشر: 14,
  خمستاشر: 15, ستاشر: 16, سبعتاشر: 17, تمنتاشر: 18, تسعتاشر: 19,
  عشرين: 20, عشرون: 20, تلاتين: 30, ثلاثين: 30, اربعين: 40, خمسين: 50,
  ستين: 60, سبعين: 70, تمانين: 80, تسعين: 90, ميه: 100, مائه: 100, ميتين: 200, متين: 200,
  تلتميه: 300, ربعميه: 400, خمسميه: 500, ستميه: 600, سبعميه: 700, تمنميه: 800, تسعميه: 900,
  الف: 1000,
};

function normalizeArabic(text: string): string {
  // digit conversion only — spaces must survive for word parsing
  const digitsOnly = text.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  return digitsOnly
    .replace(/[ًٌٍَُِّْٰ]/g, "")
    .replace(/إ|أ|آ/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[؟?!.,،؛:]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Parse a number that may be digits or Arabic words, incl. «واحد وعشرين» = 21. */
export function parseArabicNumber(text: string): number | null {
  const t = normalizeArabic(text);
  const digitMatch = t.match(/\d+(?:\.\d+)?/);
  if (digitMatch) return Number(digitMatch[0]);
  // compound: «واحد وعشرين» / «خمسة وتلاتين» / «مية وخمسين»
  const parts = t.split(" و").map((p) => p.trim()).filter(Boolean);
  let total: number | null = null;
  for (const part of parts) {
    const words = part.split(" ");
    let partTotal: number | null = null;
    for (let i = 0; i < words.length; i++) {
      const two = `${words[i]} ${words[i + 1] ?? ""}`.trim();
      if (NUMBER_WORDS[two] != null) {
        partTotal = (partTotal ?? 0) + NUMBER_WORDS[two];
        i++;
      } else if (NUMBER_WORDS[words[i]] != null) {
        partTotal = (partTotal ?? 0) + NUMBER_WORDS[words[i]];
      }
    }
    if (partTotal != null) total = (total ?? 0) + partTotal;
  }
  return total;
}

function extractKarat(t: string): Karat {
  const m = t.match(/عيار\s*([0-9]+|[\u0600-\u06FF ]+?)(?=\s+(?:مصنعيه|جرام|بكام|كام|$)|$)/);
  const raw = m ? parseArabicNumber(m[1]) : null;
  if (raw === 24 || raw === 21 || raw === 18 || raw === 14) return raw;
  for (const k of [24, 21, 18, 14] as Karat[]) if (new RegExp(`(^|\\s)${k}(\\s|$)`).test(t)) return k;
  return 21;
}

function extractGramsMg(t: string): number | null {
  // fractions the way the counter says them: «اتناشر جرام ونص»، «تلاته الا ربع»،
  // «جرامين ومتين ملي» (ملي = مليجرام)
  let mg: number | null = null;
  if (/جرامين/.test(t)) mg = 2000;
  const before = t.match(/([0-9]+(?:\.[0-9]+)?|[\u0600-\u06FF]+(?:\s+و[\u0600-\u06FF]+)?)\s*(?:جرام|غرام|جم)/);
  if (before) {
    const n = parseArabicNumber(before[1]);
    if (n != null) mg = Math.round(n * 1000);
  }
  if (mg == null && /الا ربع/.test(t)) {
    const baseNum = t.match(/([0-9]+|[\u0600-\u06FF]+)\s+الا ربع/);
    const n = baseNum ? parseArabicNumber(baseNum[1]) : null;
    if (n != null) mg = Math.round(n * 1000);
  }
  if (mg == null) return null;
  if (/الا ربع/.test(t)) mg -= 250;
  else if (/ونص/.test(t)) mg += 500;
  else if (/وربع/.test(t)) mg += 250;
  const milli = t.match(/و?([0-9]+|[\u0600-\u06FF]+)\s*ملي/);
  if (milli) {
    const m = parseArabicNumber(milli[1]);
    if (m != null && m < 1000) mg += m;
  }
  return mg;
}

function extractMaking(t: string): number {
  const m = t.match(/مصنعيه\s*([0-9]+(?:\.[0-9]+)?|[\u0600-\u06FF]+(?:\s+و[\u0600-\u06FF]+)?)/);
  if (!m) return 15_000; // افتراضي معلن في الرد، مش مخفي
  const n = parseArabicNumber(m[1]);
  return n == null ? 15_000 : Math.round(n * 100);
}

const ITEMS = ["غويشه", "خاتم", "سلسله", "حلق", "اسوره", "شبكه", "جنيه", "سبيكه", "قطعه"];

export function parseVoiceCommand(transcript: string): VoiceParse {
  const t = normalizeArabic(transcript);
  const base = { transcript, normalized: t };

  const navTargets: [RegExp, Extract<VoiceIntent, { type: "NAVIGATE" }>["target"], string][] = [
    [/الكاشير|الكاشر|نقطه البيع/, "pos", "الكاشير"],
    [/المخزون|الجرد/, "inventory", "المخزون والجرد"],
    [/التقفيل|التقارير/, "closing", "التقفيل والتقارير"],
    [/اللوحه|لوحه المعلم/, "dashboard", "لوحة المعلم"],
    [/الزباين|العملاء/, "customers", "الزباين"],
    [/الورش|الموردين/, "workshops", "الورش والموردين"],
    [/شاشه الاسعار|الاسعار/, "board", "شاشة الأسعار"],
  ];
  if (/استبدال|تبديل/.test(t)) {
    const grams=[...t.matchAll(/([0-9]+(?:\.[0-9]+)?|[\u0600-\u06FF]+(?:\s+و[\u0600-\u06FF]+)?)\s*(?:جرام|غرام)/g)].map(m=>parseArabicNumber(m[1])).filter((n):n is number=>n!=null);
    if(grams.length>=2){const karat=extractKarat(t);return{...base,intent:{type:"EXCHANGE_PREP",oldKarat:karat,oldGramsMg:Math.round(grams[0]*1000),newKarat:karat,newGramsMg:Math.round(grams[1]*1000),makingPiastersPerGram:extractMaking(t)},confidence:"عالية",explanation:"فهمت استبدال: هجهز الفاتورة والفرق، والتأكيد على الشاشة"};}
  }
  if (/سجل سؤال سعر|سؤال سعر/.test(t)&&extractGramsMg(t)!=null){
    const reason=/مصنعيه/.test(t)&&/مشي/.test(t)?"المصنعية":/سعر/.test(t)&&/مشي/.test(t)?"السعر":"بيفكر";
    return{...base,intent:{type:"QUOTE_LOG",karat:extractKarat(t),gramsMg:extractGramsMg(t)!,makingPiastersPerGram:extractMaking(t),reason},confidence:"عالية",explanation:"فهمت تسجيل سؤال سعر وسبب المشي"};
  }
  if (/ورشه|الورشه/.test(t)&&/رجعت|رجع/.test(t)&&extractGramsMg(t)!=null)
    return{...base,intent:{type:"WORKSHOP_RETURN",gramsMg:extractGramsMg(t)!},confidence:"عالية",explanation:"فهمت رجوع شغل من ورشة: هجهزه ويبان الفاقد قبل التأكيد"};
  if (/قفلنا|التقفيل|نقفل/.test(t)&&!/افتح|روح|وديني/.test(t))
    return{...base,intent:{type:"CLOSING_STATUS"},confidence:"عالية",explanation:"فهمت إنك بتسأل عن تقفيل اليوم والدرج"};
  if (/اجل قديم|عليه اجل|مين عليه/.test(t))
    return{...base,intent:{type:"OLD_CREDIT"},confidence:"عالية",explanation:"فهمت إنك بتسأل عن الآجل القديم"};
  if (/افتح|روح|وديني|هات/.test(t)) {
    for (const [re, target, label] of navTargets)
      if (re.test(t))
        return { ...base, intent: { type: "NAVIGATE", target }, confidence: "عالية", explanation: `فهمت إنك عايز تفتح ${label}` };
  }

  if (/كسبنا|المكسب|ربحنا|مصنعيه النهاردة|مصنعيه النهارد/.test(t) && /كام|النهارد/.test(t))
    return { ...base, intent: { type: "PROFIT_TODAY" }, confidence: "عالية", explanation: "فهمت إنك بتسأل عن مكسب النهاردة متقسم" };

  if (/عندنا كام جرام|كام جرام عندنا|المخزون كام|عندنا دهب قد ايه|مركزنا|واقفين فين/.test(t))
    return { ...base, intent: { type: "STOCK_GRAMS" }, confidence: "عالية", explanation: "فهمت إنك بتسأل عن جرامات المخزون والمركز" };

  if (/احسب|حساب|تكلف|هتتكلف|تعمل كام|بكام/.test(t) && extractGramsMg(t) != null) {
    const item = ITEMS.find((i) => t.includes(i)) ?? "قطعة";
    const karat = extractKarat(t);
    const gramsMg = extractGramsMg(t)!;
    const makingPiastersPerGram = extractMaking(t);
    return {
      ...base,
      intent: { type: "CALCULATE", karat, gramsMg, makingPiastersPerGram, item },
      confidence: "عالية",
      explanation: `فهمت: حساب ${item} وزنها ${gramsMg / 1000} جرام عيار ${karat} بمصنعية ${makingPiastersPerGram / 100} جنيه للجرام`,
    };
  }

  if (/سعر الجرام|الجرام بكام|بكام الجرام|سعر الدهب/.test(t)) {
    const karat = extractKarat(t);
    return {
      ...base,
      intent: { type: "PRICE", karat },
      confidence: "عالية",
      explanation: `فهمت إنك بتسأل عن سعر جرام عيار ${karat} بيع وشراء`,
    };
  }

  if (/كاش الدرج|الدرج فيه كام|فلوس الدرج/.test(t))
    return { ...base, intent: { type: "DRAWER" }, confidence: "عالية", explanation: "فهمت إنك بتسأل عن كاش الدرج المتوقع" };
  if (/تصليحات جاهزه|جاهز للتسليم|امانات جاهزه/.test(t))
    return { ...base, intent: { type: "CUSTODY_READY" }, confidence: "عالية", explanation: "فهمت إنك بتسأل عن التصليحات الجاهزة للتسليم" };
  if (/راكد|مجمد|مش بيتحرك/.test(t))
    return { ...base, intent: { type: "DEAD_STOCK" }, confidence: "عالية", explanation: "فهمت إنك بتسأل عن الراكد ورأس المال المجمد" };
  if (/تقدر تعمل ايه|بتعمل ايه|ساعدني|اوامر/.test(t))
    return { ...base, intent: { type: "HELP" }, confidence: "عالية", explanation: "دي الأوامر اللي أفهمها" };

  return {
    ...base,
    intent: { type: "UNKNOWN" },
    confidence: "منخفضة",
    explanation: "ما فهمتش الأمر ده — جرّب: استبدال قديم اتناشر جرام ونص والجديدة خمستاشر جرام مصنعية مية وخمسين، أو إحنا واقفين فين؟",
  };
}
