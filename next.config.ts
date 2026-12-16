import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

import { headerRules } from "./src/lib/security/headers";

// `cacheComponents` reste volontairement désactivé : il interdit `dynamic` et `revalidate`,
// sur lesquels reposent les règles de rendu de CLAUDE.md (voir docs/DECISIONS.md, D-011).
const nextConfig: NextConfig = {
  poweredByHeader: false,
  compress: true,
  reactStrictMode: true,
  images: {
    formats: ["image/avif", "image/webp"],
  },
  headers: async () => headerRules(),
  // CLAUDE.md est le seul fichier de consignes : Next.js ne doit pas générer d'AGENTS.md.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
  },
};

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

export default withNextIntl(nextConfig);
