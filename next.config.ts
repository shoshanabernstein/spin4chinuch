import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/api/webhook": ["./lib/server/email-templates/purchase-confirmation-v1/**/*"],
    "/api/create-payment-intent": ["./lib/server/email-templates/purchase-confirmation-v1/**/*"],
  },
  // The public Winners page was removed (2026-12-18); old links go to the home page.
  async redirects() {
    return [{ source: "/winners", destination: "/", permanent: false }];
  },
};

export default nextConfig;
