import type { NextConfig } from "next";

// شاشات كاونتر فيها فلوس ودهب: ما تتفتحش جوه إطار حد تاني، وما تسرّبش
// عنوانها لبره، والمتصفح ما يخمّنش نوع المحتوى.
const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=()" },
];

const nextConfig: NextConfig = {
  serverExternalPackages: ["better-sqlite3"],
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};
export default nextConfig;
