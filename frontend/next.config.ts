import type { NextConfig } from "next";
import { BASE_PATH } from "./lib/basePath";

const nextConfig: NextConfig = {
  // The finished World Cup site lives under this path; the TrueScout hub
  // (a separate Vercel project) rewrites /world-cup-2026/* to this app.
  basePath: BASE_PATH,
  async redirects() {
    return [
      // Keep this app's own deployment URL working.
      { source: "/", destination: BASE_PATH, basePath: false, permanent: false },
      // Links from when this site was at the root of its address.
      {
        source: "/:page(players|bracket|matchups|nations|compare|brier|about|methodology)/:rest*",
        destination: `${BASE_PATH}/:page/:rest*`,
        basePath: false,
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
