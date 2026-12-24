// سر الجلسة وكوكي الجلسة — قواعد نقية قابلة للاختبار.
// الإنتاج يقفل على نفسه (fail closed): مفيش سر قوي = مفيش دخول، بدل ما
// يشتغل بسر تطويري معروف أي حد يقدر يزوّر بيه جلسة معلم.

export const DEV_SESSION_SECRET = "dev-only-secret-change-in-production";
export const MIN_SESSION_SECRET_LENGTH = 32;

export interface SessionEnv {
  NODE_ENV?: string;
  SESSION_SECRET?: string;
}

export function isProduction(env: SessionEnv): boolean {
  return env.NODE_ENV === "production";
}

/**
 * يرجع سر توقيع الجلسة أو يرمي في الإنتاج لو السر غايب/ضعيف/هو نفسه
 * السر التطويري. بره الإنتاج بس فيه fallback تطويري عشان الشغل المحلي.
 */
export function resolveSessionSecret(env: SessionEnv): string {
  const secret = env.SESSION_SECRET?.trim();
  if (isProduction(env)) {
    if (!secret || secret === DEV_SESSION_SECRET || secret.length < MIN_SESSION_SECRET_LENGTH) {
      throw new Error(
        `SESSION_SECRET لازم يتحط في الإنتاج بقيمة عشوائية ${MIN_SESSION_SECRET_LENGTH} حرف على الأقل — النظام مش هيشتغل بسر تطويري`,
      );
    }
    return secret;
  }
  return secret && secret.length > 0 ? secret : DEV_SESSION_SECRET;
}

/** كوكي الجلسة Secure في الإنتاج دايمًا (HTTPS شرط تشغيل)، وبره الإنتاج لأ عشان localhost. */
export function sessionCookieSecure(env: SessionEnv): boolean {
  return isProduction(env);
}
