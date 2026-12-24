"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** شاشة أسعار الزبون تتحدث لوحدها كل ٣٠ ثانية — سعر قديم معلّق خطر. */
export function BoardAutoRefresh() {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), 30_000);
    return () => clearInterval(t);
  }, [router]);
  return null;
}
