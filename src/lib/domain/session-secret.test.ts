import { describe, expect, it } from "vitest";
import { DEV_SESSION_SECRET, resolveSessionSecret, sessionCookieSecure } from "./session-secret";

const strong = "x".repeat(48);

describe("resolveSessionSecret", () => {
  it("production without a secret fails closed", () => {
    expect(() => resolveSessionSecret({ NODE_ENV: "production" })).toThrow(/SESSION_SECRET/);
    expect(() => resolveSessionSecret({ NODE_ENV: "production", SESSION_SECRET: "  " })).toThrow(/SESSION_SECRET/);
  });

  it("production rejects the dev fallback and short secrets", () => {
    expect(() => resolveSessionSecret({ NODE_ENV: "production", SESSION_SECRET: DEV_SESSION_SECRET })).toThrow();
    expect(() => resolveSessionSecret({ NODE_ENV: "production", SESSION_SECRET: "short" })).toThrow();
  });

  it("production accepts a strong secret", () => {
    expect(resolveSessionSecret({ NODE_ENV: "production", SESSION_SECRET: strong })).toBe(strong);
  });

  it("non-production falls back to the dev secret only when unset", () => {
    expect(resolveSessionSecret({ NODE_ENV: "development" })).toBe(DEV_SESSION_SECRET);
    expect(resolveSessionSecret({})).toBe(DEV_SESSION_SECRET);
    expect(resolveSessionSecret({ NODE_ENV: "development", SESSION_SECRET: strong })).toBe(strong);
  });
});

describe("sessionCookieSecure", () => {
  it("is secure in production only", () => {
    expect(sessionCookieSecure({ NODE_ENV: "production" })).toBe(true);
    expect(sessionCookieSecure({ NODE_ENV: "development" })).toBe(false);
    expect(sessionCookieSecure({})).toBe(false);
  });
});
