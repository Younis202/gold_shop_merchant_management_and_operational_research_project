import { describe, expect, it } from "vitest";
import { assayError, assayKaratOf, maskNationalId, nationalIdLast4, scrapDocError } from "./scrap-doc";

describe("توثيق شراء الكسر", () => {
  it("الرقم القومي الكامل بيتحول لآخر ٤ أرقام بس، والعربي مقبول", () => {
    expect(nationalIdLast4("29001011234567")).toBe("4567");
    expect(nationalIdLast4("٢٩٠٠١٠١١٢٣٤٥٦٧")).toBe("4567");
    expect(nationalIdLast4("12345")).toBeNull();
    expect(nationalIdLast4("2900101123456أ")).toBeNull();
    expect(maskNationalId("4567")).toBe("••••4567");
    expect(maskNationalId("")).toBe("••••");
  });

  it("من غير اسم بائع أو بطاقة أو إقرار رؤية، التوثيق ناقص", () => {
    const ok = { name: "محمود علي", nationalIdLast4: "4567", idSighted: true };
    expect(scrapDocError(ok)).toBeNull();
    expect(scrapDocError(null)).not.toBeNull();
    expect(scrapDocError({ ...ok, name: "  " })).not.toBeNull();
    expect(scrapDocError({ ...ok, nationalIdLast4: "456" })).not.toBeNull();
    expect(scrapDocError({ ...ok, idSighted: false })).not.toBeNull();
  });

  it("التسعير بعيار الاختبار مش العيار المدّعى", () => {
    expect(assayKaratOf({ karat: 21, assayKarat: 18 })).toBe(18);
    expect(assayKaratOf({ karat: 21, assayKarat: null })).toBe(21);
    expect(assayError(21, 18)).toBeNull();
    expect(assayError(21, null)).not.toBeNull();
    expect(assayError(21, 99)).not.toBeNull();
  });
});
