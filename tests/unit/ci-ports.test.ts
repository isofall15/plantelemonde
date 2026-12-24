// @vitest-environment node
// Les ports du Supabase local sont dans la plage que Linux prête aux connexions sortantes : sans
// réservation, la CI échoue de temps à autre sur « address already in use » avant tout essai.
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

const ports = [...read("supabase/config.toml").matchAll(/^\s*(?:shadow_)?port\s*=\s*(\d+)/gm)].map((found) => Number(found[1]));

/** Les travaux de la CI qui démarrent Supabase, chacun avec son texte. */
const jobs = read(".github/workflows/ci.yml")
  .split(/^ {2}(?=[a-z][a-z0-9-]*:\s*$)/m)
  .filter((job) => job.includes("npm run db:start"));

describe("CI et Supabase local", () => {
  it("connaît des ports et des travaux à vérifier", () => {
    expect(ports.length).toBeGreaterThanOrEqual(5);
    expect(jobs.length).toBeGreaterThanOrEqual(2);
  });

  it("réserve tous les ports de Supabase avant de le démarrer", () => {
    for (const job of jobs) {
      const name = job.slice(0, job.indexOf(":"));
      const reserved = /ip_local_reserved_ports=(\d+)-(\d+)/.exec(job.slice(0, job.indexOf("npm run db:start")));

      expect(reserved, `${name} : aucune réservation avant le démarrage`).not.toBeNull();
      const [, first, last] = reserved!.map(Number);
      expect(ports.filter((port) => port < first! || port > last!), name).toEqual([]);
    }
  });
});
