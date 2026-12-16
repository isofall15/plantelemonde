import { fileURLToPath } from "node:url";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const fromRoot = (path: string) => fileURLToPath(new URL(path, import.meta.url));

const threshold = (value: number) => ({
  statements: value,
  branches: value,
  functions: value,
  lines: value,
});

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": fromRoot("./src"),
      // `server-only` lève une erreur en dehors de Next.js : il est neutralisé dans les tests.
      "server-only": fromRoot("./node_modules/server-only/empty.js"),
    },
  },
  test: {
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "lcov"],
      include: ["src/lib/**/*.{ts,tsx}", "src/services/**/*.{ts,tsx}"],
      // Seuils fixés par CLAUDE.md, section 10.
      thresholds: {
        "src/{lib,services}/**": threshold(80),
        "src/{lib,services}/{auth,security,payments,offline}/**": threshold(90),
      },
    },
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          environment: "jsdom",
          include: ["tests/unit/**/*.test.{ts,tsx}"],
          setupFiles: ["tests/unit/setup.ts"],
          // next-intl importe `next/navigation` sans extension : Node ne sait pas le résoudre seul.
          server: { deps: { inline: ["next-intl"] } },
        },
      },
      {
        extends: true,
        test: {
          name: "integration",
          environment: "node",
          include: ["tests/integration/**/*.test.ts"],
        },
      },
    ],
  },
});
