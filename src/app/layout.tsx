import type { Metadata, Viewport } from "next";
import "@fontsource/noto-sans-arabic/400.css";
import "@fontsource/noto-sans-arabic/500.css";
import "@fontsource/noto-sans-arabic/600.css";
import "@fontsource/noto-kufi-arabic/500.css";
import "@fontsource/noto-kufi-arabic/600.css";
import "./globals.css";
import { messages } from "@/lib/i18n";

const m = messages("ar");

export const metadata: Metadata = {
  title: `${m.appName} — نظام محل الدهب`,
  description: m.appTagline,
  manifest: "/manifest.webmanifest",
  applicationName: m.appName,
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    title: m.appName,
    statusBarStyle: "default",
  },
  other: { "mobile-web-app-capable": "yes" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#2f6b4f",
};

// Arabic is the foundation: lang=ar, dir=rtl by default. Locale lives in
// settings; an LTR locale later flips dir and logical CSS does the rest.
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
