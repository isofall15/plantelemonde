// @vitest-environment node
// Ce qui est compté, et qui peut le lire. La base est simulée : ses règles sont dans
// tests/integration/db/visits.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { countedPages } from "@/constants/visits";
import type { CurrentUser } from "@/lib/auth/current-user";
import { visitSchema, visitSearchSchema } from "@/lib/validations/visits";
import { countedPageOf, countryOf, deviceOf, isRobot, sourceOf } from "@/lib/visits/classify";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/admin", () => ({ createAdminSupabase: () => ({ rpc }) }));

const { recordVisit } = await import("@/services/visits/record");
const { getVisitStatistics } = await import("@/services/admin/visits");

const phone = "Mozilla/5.0 (Linux; Android 11; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36";
const computer = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const member = (roles: string[], status = "active") => ({ id: "awa", roles, status }) as unknown as CurrentUser;

beforeEach(() => {
  rpc.mockReset();
  rpc.mockResolvedValue({ data: null, error: null });
});

afterEach(() => vi.unstubAllEnvs());

describe("ce que le serveur accepte", () => {
  const input = { path: "/fr", visit: true, visitor: true, from: "" };

  it("refuse un champ en trop ou trop long", () => {
    expect(visitSchema.safeParse(input).success).toBe(true);
    for (const bad of [{ ...input, ip: "1.2.3.4" }, { ...input, path: "/".repeat(301) }, { ...input, from: "a".repeat(254) }]) {
      expect(visitSchema.safeParse(bad).success).toBe(false);
    }
  });

  it("revient à 30 jours pour une période inconnue", () => {
    expect(visitSearchSchema.parse({}).periode).toBe("30");
    expect(visitSearchSchema.parse({ periode: "100000" }).periode).toBe("30");
    expect(visitSearchSchema.parse({ periode: "7" }).periode).toBe("7");
  });
});

describe("la page comptée", () => {
  it.each([
    ["/fr", "home"],
    ["/en/", "home"],
    ["/fr/carte", "map"],
    ["/en/map", "map"],
    ["/fr/galerie/page/3", "gallery"],
    ["/fr/galerie/arbre/9f1c6c9e-2b1a-4d55-8f4e-0a2b7c3d4e5f", "tree"],
    ["/en/sponsor", "donate"],
    ["/fr/profil/abc", "profile"],
  ])("%s est « %s »", (path, page) => expect(countedPageOf(path)).toBe(page));

  it.each(["/fr/admin", "/fr/dashboard/messages", "/fr/sponsoring/recu", "/de/carte", "/fr/inconnue", "/fr/carte/autre", "carte"])(
    "%s n'est pas comptée",
    (path) => expect(countedPageOf(path)).toBeNull(),
  );

  it("tient dans la colonne de la base", () => {
    for (const page of Object.values(countedPages)) expect(page.length).toBeLessThanOrEqual(30);
  });
});

describe("la provenance, l'appareil, le pays", () => {
  it.each([
    ["", "direct"],
    ["www.plantelemonde.com", "direct"],
    ["www.google.sn", "google"],
    ["www.google.com.sn", "google"],
    ["www.google.co.uk", "google"],
    ["com.google.android.googlequicksearchbox", "google"],
    ["www.bing.com", "bing"],
    ["duckduckgo.com", "search"],
    ["l.facebook.com", "facebook"],
    ["l.instagram.com", "instagram"],
    ["web.whatsapp.com", "whatsapp"],
    ["youtu.be", "youtube"],
    ["www.tiktok.com", "tiktok"],
    ["t.co", "x"],
    ["lnkd.in", "linkedin"],
    ["google.evil.example", "other"],
    ["notfacebook.com", "other"],
  ])("« %s » : %s", (host, source) => expect(sourceOf(host, "www.plantelemonde.com")).toBe(source));

  it("reconnaît les robots, dont la surveillance du site", () => {
    expect(isRobot("")).toBe(true);
    expect(isRobot("Mozilla/5.0 (compatible; Googlebot/2.1)")).toBe(true);
    expect(isRobot(`${phone} PlanteleMonde-monitoring-bot`)).toBe(true);
    expect(isRobot("Mozilla/5.0 HeadlessChrome/130.0")).toBe(true);
    expect(isRobot(phone)).toBe(false);
  });

  it("distingue le téléphone de l'ordinateur", () => {
    expect(deviceOf(phone)).toBe("phone");
    expect(deviceOf(computer)).toBe("computer");
  });

  it("ne croit le pays annoncé que derrière Vercel", () => {
    const headers = new Headers({ "x-vercel-ip-country": "SN" });
    vi.stubEnv("VERCEL", "");
    expect(countryOf(headers)).toBe("ZZ");
    vi.stubEnv("VERCEL", "1");
    expect(countryOf(headers)).toBe("SN");
    expect(countryOf(new Headers({ "x-vercel-ip-country": "<b>" }))).toBe("ZZ");
  });
});

describe("enregistrer une page vue", () => {
  const input = { path: "/fr/carte", visit: true, visitor: false, from: "www.google.com" };
  const headers = new Headers({ "user-agent": phone, host: "www.plantelemonde.com" });

  it("n'envoie à la base que des noms connus", async () => {
    await recordVisit(input, headers);
    expect(rpc).toHaveBeenCalledWith("count_visit", {
      p_page: "map",
      p_visit: true,
      p_visitor: false,
      p_source: "google",
      p_country: "ZZ",
      p_device: "phone",
    });
  });

  it("ignore une page privée et un robot", async () => {
    await recordVisit({ ...input, path: "/fr/admin" }, headers);
    await recordVisit(input, new Headers({ "user-agent": "bingbot" }));
    await recordVisit(input, new Headers());
    expect(rpc).not.toHaveBeenCalled();
  });

  it("signale une base indisponible", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "panne" } });
    await expect(recordVisit(input, headers)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });
});

describe("les statistiques de l'administration", () => {
  const now = new Date("2026-12-27T12:00:00Z");
  const data = {
    days: [
      { day: "2026-12-26", views: 5, visits: 2, visitors: 2 },
      { day: "2026-12-27", views: 3, visits: 1, visitors: 1 },
    ],
    shares: [
      { metric: "view", key: "home", total: 6 },
      { metric: "source", key: "google", total: 2 },
      { metric: "source", key: "oublie", total: 9 },
      { metric: "country", key: "SN", total: 3 },
      { metric: "device", key: "phone", total: 3 },
    ],
  };

  it.each([["planter"], ["moderator"]])("sont refusées à un compte « %s »", async (role) => {
    await expect(getVisitStatistics(member([role]), "7", now)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("sont refusées à un administrateur suspendu", async () => {
    await expect(getVisitStatistics(member(["admin"], "suspended"), "7", now)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("complètent les jours sans visite et additionnent la période", async () => {
    rpc.mockResolvedValue({ data, error: null });
    const statistics = await getVisitStatistics(member(["admin"]), "7", now);

    expect(rpc).toHaveBeenCalledWith("visit_summary", { p_from: "2026-12-21", p_limit: 10 });
    expect(statistics.days).toHaveLength(7);
    expect(statistics.days[0]).toEqual({ day: "2026-12-21", views: 0, visits: 0, visitors: 0 });
    expect(statistics.totals).toEqual({ views: 8, visits: 3, visitors: 3 });
    expect(statistics.pages).toEqual([{ key: "home", total: 6 }]);
    // Une clé que le code ne connaît pas n'est pas montrée.
    expect(statistics.sources).toEqual([{ key: "google", total: 2 }]);
    expect(statistics.countries).toEqual([{ key: "SN", total: 3 }]);
    expect(statistics.devices).toEqual([{ key: "phone", total: 3 }]);
  });

  it("signalent une base indisponible", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "08006", message: "panne" } });
    await expect(getVisitStatistics(member(["superadmin"]), "30", now)).rejects.toThrow();
  });
});
