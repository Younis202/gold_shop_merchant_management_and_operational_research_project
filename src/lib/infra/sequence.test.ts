import { describe, expect, it } from "vitest";
import { FIRST_INVOICE_NUMBER, initialInvoiceCounterValue } from "./sequence";

describe("initialInvoiceCounterValue", () => {
  it("starts a fresh shop at the historical first number", () => {
    expect(initialInvoiceCounterValue(null)).toBe(FIRST_INVOICE_NUMBER);
    expect(initialInvoiceCounterValue(undefined)).toBe(FIRST_INVOICE_NUMBER);
    expect(initialInvoiceCounterValue(0)).toBe(FIRST_INVOICE_NUMBER);
  });

  it("continues after the last pre-counter invoice, never reusing a number", () => {
    expect(initialInvoiceCounterValue(1042)).toBe(1043);
    expect(initialInvoiceCounterValue(999)).toBe(FIRST_INVOICE_NUMBER);
  });
});
