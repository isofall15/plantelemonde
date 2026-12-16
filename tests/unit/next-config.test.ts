// @vitest-environment node
import { expect, it } from "vitest";

import nextConfig from "../../next.config";

it("applique les réglages de sécurité et de performance du socle", () => {
  expect(nextConfig).toMatchObject({
    poweredByHeader: false,
    compress: true,
    reactStrictMode: true,
    images: { formats: ["image/avif", "image/webp"] },
  });
});

// CLAUDE.md est le seul fichier de consignes du projet.
it("empêche Next.js de générer ou de modifier AGENTS.md", () => {
  expect(nextConfig.agentRules).toBe(false);
  expect(nextConfig.experimental?.agentUpgrade).toBe(false);
});
