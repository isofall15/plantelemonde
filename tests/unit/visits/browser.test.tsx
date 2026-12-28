// Le signalement d'une page vue par le navigateur, et la page « Visites » de l'administration.
import { render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { VisitsScreen } from "@/components/admin/visits-screen";
import { VisitBeacon } from "@/components/layout/visit-beacon";
import { clearLocalData } from "@/lib/auth/local-data";
import { sendVisit } from "@/lib/visits/beacon";
import type { VisitStatistics } from "@/services/admin/visits";

import { messages, renderWithIntl } from "../helpers/render-with-intl";

const pathname = vi.hoisted(() => ({ value: "/fr" }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.value }));
vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, prefetch, ...props }: Omit<ComponentProps<"a">, "href"> & { href: unknown; prefetch?: boolean }) => (
    <a href={JSON.stringify(href)} data-prefetch={String(prefetch)} {...props} />
  ),
}));

const request = vi.fn(async () => new Response(null, { status: 204 }));
const sent = () => (request.mock.calls as unknown as [string, RequestInit][]).map(([, init]) => JSON.parse(String(init.body)));

beforeEach(() => {
  request.mockClear();
  vi.stubGlobal("fetch", request);
  sessionStorage.clear();
  localStorage.clear();
  pathname.value = "/fr";
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("le signalement d'une page vue", () => {
  it("ouvre une visite et compte la personne une seule fois", () => {
    vi.spyOn(document, "referrer", "get").mockReturnValue("https://www.google.com/search?q=arbre");

    sendVisit("/fr");
    sendVisit("/fr/carte");

    expect(request).toHaveBeenCalledWith("/api/visits", expect.objectContaining({ method: "POST", keepalive: true }));
    expect(sent()).toEqual([
      // Seul le nom du site d'origine part, jamais la recherche.
      { path: "/fr", visit: true, visitor: true, from: "www.google.com" },
      { path: "/fr/carte", visit: false, visitor: false, from: "" },
    ]);
  });

  // La déconnexion recharge la page d'accueil : le même téléphone ne doit pas être compté deux fois.
  it("après une déconnexion, ne recompte ni la visite ni la personne", async () => {
    sendVisit("/fr");
    await clearLocalData();
    sendVisit("/fr");

    expect(sent()[1]).toMatchObject({ visit: false, visitor: false });
  });

  it("recompte la personne le lendemain", () => {
    localStorage.setItem("visit:day", "2000-01-01");
    sendVisit("/fr");
    expect(sent()[0]).toMatchObject({ visitor: true, from: "" });
  });

  it.each(["/fr/admin", "/en/admin/traffic", "/fr/dashboard/messages"])("ne signale pas %s", (path) => {
    sendVisit(path);
    expect(request).not.toHaveBeenCalled();
  });

  it.each([
    ["doNotTrack", "1"],
    ["globalPrivacyControl", true],
  ])("respecte « %s »", (name, value) => {
    vi.stubGlobal("navigator", { [name]: value });
    sendVisit("/fr");
    expect(request).not.toHaveBeenCalled();
  });

  it("compte la page sans visite si la mémoire du navigateur est refusée", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("refusée");
    });
    sendVisit("/fr");
    expect(sent()[0]).toMatchObject({ visit: false, visitor: false });
  });

  it("se tait quand le réseau manque", async () => {
    request.mockRejectedValueOnce(new TypeError("hors ligne"));
    sendVisit("/fr");
    await Promise.resolve();
  });

  // Une réponse refusée a un contenu : tant qu'il n'est pas lu, le navigateur garde la requête ouverte.
  it("lit la réponse jusqu'au bout, même refusée", async () => {
    const refused = new Response('{"error":{"code":"RATE_LIMITED"}}', { status: 429 });
    request.mockResolvedValueOnce(refused);
    sendVisit("/fr");
    await vi.waitFor(() => expect(refused.bodyUsed).toBe(true));
  });

  it("part à l'arrivée et à chaque changement de page", () => {
    const { rerender } = render(<VisitBeacon />);
    pathname.value = "/fr/galerie";
    rerender(<VisitBeacon />);
    expect(sent().map((body) => body.path)).toEqual(["/fr", "/fr/galerie"]);
  });
});

describe("la page « Visites »", () => {
  const t = messages.fr.admin.visits;
  const empty: VisitStatistics = {
    totals: { views: 0, visits: 0, visitors: 0 },
    days: [],
    pages: [],
    sources: [],
    countries: [],
    devices: [],
  };
  const counted: VisitStatistics = {
    totals: { views: 8, visits: 3, visitors: 2 },
    days: [
      { day: "2026-12-26", views: 5, visits: 2, visitors: 1 },
      { day: "2026-12-27", views: 3, visits: 1, visitors: 1 },
    ],
    pages: [{ key: "map", total: 8 }],
    sources: [{ key: "google", total: 3 }],
    countries: [
      { key: "SN", total: 2 },
      { key: "ZZ", total: 1 },
    ],
    devices: [{ key: "phone", total: 3 }],
  };

  it("dit qu'il n'y a rien, sans dessiner de graphique", () => {
    renderWithIntl(<VisitsScreen statistics={empty} period="30" />);
    expect(screen.getByText(t.empty)).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("montre les totaux, la courbe et chaque répartition avec des noms lisibles", () => {
    renderWithIntl(<VisitsScreen statistics={counted} period="7" />);

    for (const label of [t.visitors, t.visits, t.views]) expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    expect(screen.getByRole("img", { name: t.dailyChart })).toBeInTheDocument();
    for (const name of [t.pages.map, t.sources.google, t.devices.phone, t.countries.unknown, "Sénégal"]) {
      expect(screen.getByText(name)).toBeInTheDocument();
    }
    expect(screen.getByRole("link", { name: "7 jours" })).toHaveAttribute("aria-current", "page");
  });
});
