import { describe, expect, it } from "vitest";
import { parseArabicNumber, parseVoiceCommand } from "./voice";

describe("أرقام عربية بالحروف والأرقام", () => {
  it("كلمات مفردة ومركبة", () => {
    expect(parseArabicNumber("اتناشر")).toBe(12);
    expect(parseArabicNumber("واحد وعشرين")).toBe(21);
    expect(parseArabicNumber("تمنتاشر")).toBe(18);
    expect(parseArabicNumber("مية وخمسين")).toBe(150);
    expect(parseArabicNumber("٢١")).toBe(21);
    expect(parseArabicNumber("21")).toBe(21);
  });
});

describe("أوامر صوتية مصرية", () => {
  it("سعر الجرام عيار ٢١؟", () => {
    const p = parseVoiceCommand("سعر الجرام عيار ٢١؟");
    expect(p.intent).toEqual({ type: "PRICE", karat: 21 });
  });
  it("سعر الجرام عيار تمنتاشر", () => {
    expect(parseVoiceCommand("الجرام بكام عيار تمنتاشر").intent).toEqual({ type: "PRICE", karat: 18 });
  });
  it("احسب غويشة ١٢ جرام عيار ٢١ مصنعية ١٥٠", () => {
    const p = parseVoiceCommand("احسب غويشة ١٢ جرام عيار ٢١ مصنعية ١٥٠");
    expect(p.intent).toMatchObject({ type: "CALCULATE", karat: 21, gramsMg: 12_000, makingPiastersPerGram: 15_000 });
  });
  it("احسب غويشة اتناشر جرام عيار واحد وعشرين مصنعية مية وخمسين", () => {
    const p = parseVoiceCommand("احسب غويشة اتناشر جرام عيار واحد وعشرين مصنعية مية وخمسين");
    expect(p.intent).toMatchObject({ type: "CALCULATE", karat: 21, gramsMg: 12_000, makingPiastersPerGram: 15_000 });
  });
  it("عندنا كام جرام؟ وكسبنا كام النهاردة؟", () => {
    expect(parseVoiceCommand("عندنا كام جرام؟").intent.type).toBe("STOCK_GRAMS");
    expect(parseVoiceCommand("كسبنا كام النهاردة؟").intent.type).toBe("PROFIT_TODAY");
  });
  it("افتح الكاشير / المخزون / التقفيل", () => {
    expect(parseVoiceCommand("افتح الكاشير").intent).toEqual({ type: "NAVIGATE", target: "pos" });
    expect(parseVoiceCommand("افتح المخزون").intent).toEqual({ type: "NAVIGATE", target: "inventory" });
    expect(parseVoiceCommand("روح التقفيل").intent).toEqual({ type: "NAVIGATE", target: "closing" });
  });
  it("أمر غير معروف لا ينفذ حاجة", () => {
    const p = parseVoiceCommand("بيع كل الدهب اللي عندنا");
    expect(p.intent.type).toBe("UNKNOWN");
    expect(p.confidence).toBe("منخفضة");
  });
});

describe("كسور مصرية ونوايا إضافية", () => {
  it("اتناشر جرام ونص", () => {
    const p = parseVoiceCommand("احسب غويشة اتناشر جرام ونص عيار واحد وعشرين مصنعية مية وخمسين");
    expect(p.intent).toMatchObject({ type: "CALCULATE", gramsMg: 12_500 });
  });
  it("تلاتة إلا ربع", () => {
    const p = parseVoiceCommand("احسب خاتم تلاتة إلا ربع جرام عيار تمنتاشر مصنعية متين");
    expect(p.intent).toMatchObject({ type: "CALCULATE", karat: 18, gramsMg: 2_750 });
  });
  it("جرامين ومتين ملي", () => {
    const p = parseVoiceCommand("احسب حلق جرامين ومتين ملي عيار واحد وعشرين");
    expect(p.intent).toMatchObject({ type: "CALCULATE", gramsMg: 2_200 });
  });
  it("درج وتصليحات وراكد ومساعدة", () => {
    expect(parseVoiceCommand("كاش الدرج كام؟").intent.type).toBe("DRAWER");
    expect(parseVoiceCommand("في تصليحات جاهزة؟").intent.type).toBe("CUSTODY_READY");
    expect(parseVoiceCommand("ايه الراكد عندنا؟").intent.type).toBe("DEAD_STOCK");
    expect(parseVoiceCommand("تقدر تعمل ايه؟").intent.type).toBe("HELP");
  });
});

describe("سيناريوهات شغل حقيقية", () => {
  it("استبدال بالفرق", () => {
    expect(parseVoiceCommand("استبدال قديم اتناشر جرام ونص عيار واحد وعشرين والجديدة خمستاشر جرام مصنعية مية وخمسين").intent)
      .toMatchObject({ type: "EXCHANGE_PREP", oldGramsMg: 12_000, newGramsMg: 15_000, makingPiastersPerGram: 15_000 });
  });
  it("سؤال سعر وورشة وتقفيل ومركز وآجل", () => {
    expect(parseVoiceCommand("سجل سؤال سعر شبكة عشرين جرام مصنعية ميتين مشي عشان المصنعية").intent)
      .toMatchObject({ type: "QUOTE_LOG", gramsMg: 20_000, reason: "المصنعية" });
    expect(parseVoiceCommand("ورشة الحاج سيد رجعت تمنتاشر جرام").intent).toMatchObject({ type: "WORKSHOP_RETURN", gramsMg: 18_000 });
    expect(parseVoiceCommand("قفلنا؟").intent.type).toBe("CLOSING_STATUS");
    expect(parseVoiceCommand("إحنا واقفين فين؟").intent.type).toBe("STOCK_GRAMS");
    expect(parseVoiceCommand("مين عليه آجل قديم؟").intent.type).toBe("OLD_CREDIT");
    expect(parseVoiceCommand("كسبنا مصنعية كام النهاردة؟").intent.type).toBe("PROFIT_TODAY");
  });
});
