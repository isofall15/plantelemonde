// @vitest-environment node
// Les services du Prompt 15, sans base ni réseau : ce qu'ils demandent, ce qu'ils rendent, et
// comment ils échouent.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { cacheTags } from "@/constants/cache-tags";
import { FakeEmailProvider } from "@/lib/email/fake";

const cached = vi.hoisted(() => [] as { key: string[]; options: { tags?: string[]; revalidate?: number } }[]);
const rpc = vi.hoisted(() => vi.fn());
const partners = vi.hoisted(() => vi.fn());
const asked = vi.hoisted(() => ({ calls: [] as unknown[][] }));
const inserted = vi.hoisted(() => vi.fn());
const limit = vi.hoisted(() => vi.fn());
const human = vi.hoisted(() => vi.fn());

vi.mock("next/cache", () => ({
  unstable_cache: <T,>(read: T, key: string[], options: { tags?: string[]; revalidate?: number }) => {
    cached.push({ key, options });
    return read;
  },
}));
vi.mock("@/lib/supabase/public", () => ({
  createPublicSupabase: () => ({
    rpc: (name: string, args?: unknown) => ({ abortSignal: async () => rpc(name, args) }),
    from: (table: string) => {
      const query: Record<string, unknown> = {};
      for (const step of ["select", "eq", "order", "limit"]) {
        query[step] = (...args: unknown[]) => {
          asked.calls.push([table, step, ...args]);
          return query;
        };
      }
      query.abortSignal = async () => partners();
      return query;
    },
    storage: {
      from: (bucket: string) => ({
        getPublicUrl: (path: string) => ({ data: { publicUrl: `https://fichiers.test/${bucket}/${path}` } }),
      }),
    },
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabase: () => ({ from: (table: string) => ({ insert: async (row: unknown) => inserted(table, row) }) }),
}));
vi.mock("@/services/security/rate-limit-store", () => ({ consumeRateLimit: limit }));
vi.mock("@/services/auth/limits", () => ({ assertHuman: human }));

const { getPartners, PARTNERS_REVALIDATE_SECONDS } = await import("@/services/partners/read");
const { getLatestPlantations, LATEST_PLANTATIONS } = await import("@/services/gallery/read");
const { getFeaturedPlanters, getPodium, FEATURED_PLANTERS } = await import("@/services/profile/public");
const { sendContactMessage, contactEmailLimit } = await import("@/services/contact/send");
const { getEmailProvider } = await import("@/lib/email");

const id = "0b9c3b62-8d5a-4f4e-9a55-5d9b0c3f7a11";

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://base.test");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "cle-publique");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "cle-service");
  vi.stubEnv("IP_HASH_SALT", "sel-de-test-assez-long");
  asked.calls.length = 0;
  inserted.mockReset().mockResolvedValue({ error: null });
  limit.mockReset().mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
  human.mockReset().mockResolvedValue(undefined);
  rpc.mockReset();
  partners.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("partenaires", () => {
  const row = {
    id,
    name: "Association Mangrove",
    descriptions: { fr: "Replante la mangrove.", en: "Replants the mangrove." },
    category: "ngo",
    logo_path: "mangrove.webp",
    website: "https://example.org",
  };

  it("demande les partenaires actifs, rangés et limités", async () => {
    partners.mockResolvedValue({ data: [row, { ...row, logo_path: null, website: null }], error: null });

    const [first, second] = (await getPartners("en"))!;

    expect(first).toEqual({
      id,
      name: "Association Mangrove",
      description: "Replants the mangrove.",
      category: "ngo",
      logo: "https://fichiers.test/partner-logos/mangrove.webp",
      website: "https://example.org",
    });
    expect(second).toMatchObject({ logo: null, website: null });
    expect(asked.calls).toContainEqual(["partners", "eq", "active", true]);
    expect(asked.calls.filter(([, step]) => step === "order").map(([, , column]) => column)).toEqual(["category", "position", "name"]);
    expect(asked.calls.find(([, step]) => step === "limit")?.[2]).toBeGreaterThan(0);
    expect(cached).toContainEqual({
      key: ["partners:active"],
      options: { tags: [cacheTags.partners], revalidate: PARTNERS_REVALIDATE_SECONDS },
    });
  });

  it.each([
    ["la base répond une erreur", { data: null, error: { message: "panne" } }],
    ["un site n'est pas en http", { data: [{ ...row, website: "javascript:alert(1)" }], error: null }],
  ])("refuse quand %s", async (_, answer) => {
    partners.mockResolvedValue(answer);
    await expect(getPartners("fr")).rejects.toMatchObject({ code: "INTERNAL" });
  });

  it("pendant le build, une base injoignable donne « null » plutôt qu'un échec", async () => {
    vi.stubEnv("NEXT_PHASE", "phase-production-build");
    partners.mockResolvedValue({ data: null, error: { message: "panne" } });
    expect(await getPartners("fr")).toBeNull();
  });
});

describe("accueil", () => {
  const tree = {
    id,
    tree_type_id: 4,
    other_tree_label: null,
    country_code: "SN",
    city: "Kafountine",
    planted_on: "2026-12-10",
    message: null,
    planter_id: null,
    planter_first_name: null,
    planter_last_name: null,
    planter_avatar_path: null,
    photo_thumbnail_path: "a-480.webp",
    photo_medium_path: "a-960.webp",
    photo_dominant_color: "#2e9e65",
    photo_width: 960,
    photo_height: 720,
    tree_names: { fr: "Baobab" },
    country_names: { fr: "Sénégal" },
  };

  it("demande six arbres et les rend en cartes", async () => {
    rpc.mockResolvedValue({ data: [tree], error: null });

    const [card] = (await getLatestPlantations("fr"))!;

    expect(rpc).toHaveBeenCalledWith("latest_plantations", { how_many: LATEST_PLANTATIONS });
    expect(card).toMatchObject({ tree: "Baobab", country: "Sénégal", planter: null });
    expect(card!.photo.thumbnail.src).toBe("https://fichiers.test/plantation-public/a-480.webp");
  });

  it("demande les planteurs et donne l'adresse de leur photo", async () => {
    rpc.mockResolvedValue({
      data: [
        { id, first_name: "Awa", last_name: "Diatta", avatar_path: "a.webp", trees: 3 },
        { id, first_name: null, last_name: null, avatar_path: null, trees: 1 },
      ],
      error: null,
    });

    expect(await getFeaturedPlanters()).toEqual([
      { id, name: "Awa Diatta", avatar: "https://fichiers.test/avatars/a.webp", trees: 3 },
      { id, name: "", avatar: null, trees: 1 },
    ]);
    expect(rpc).toHaveBeenCalledWith("featured_planters", { how_many: FEATURED_PLANTERS });
  });

  it("demande au plus trois planteurs pour le podium", async () => {
    rpc.mockResolvedValue({ data: [{ id, first_name: "Awa", last_name: "Diatta", avatar_path: null, trees: 3 }], error: null });

    expect(await getPodium()).toEqual([{ id, name: "Awa Diatta", avatar: null, trees: 3 }]);
    expect(rpc).toHaveBeenCalledWith("featured_planters", { how_many: 3 });
  });

  it.each([
    ["les derniers arbres", () => getLatestPlantations("fr")],
    ["les planteurs", () => getFeaturedPlanters()],
    ["le podium", () => getPodium()],
  ])("refuse une réponse illisible pour %s", async (_, read) => {
    rpc.mockResolvedValue({ data: [{ surprise: true }], error: null });
    await expect(read()).rejects.toMatchObject({ code: "INTERNAL" });
    rpc.mockResolvedValue({ data: null, error: { message: "panne" } });
    await expect(read()).rejects.toMatchObject({ code: "INTERNAL" });
  });
});

describe("message de contact", () => {
  const input = {
    fullName: "Awa Diatta",
    email: "awa@example.org",
    subject: "Bonjour",
    message: "Je voudrais planter.",
    captchaToken: "jeton",
  };
  const headers = new Headers();

  it("contrôle, enregistre, puis prévient l'équipe à l'adresse du site", async () => {
    const mail = new FakeEmailProvider();

    await sendContactMessage(input, headers, mail);

    expect(human).toHaveBeenCalledWith("jeton", headers);
    expect(limit).toHaveBeenCalledWith(expect.stringMatching(/^contact\.send\|email:[0-9a-f]{64}$/), contactEmailLimit);
    expect(limit.mock.calls[0]![0]).not.toContain("awa@");
    expect(inserted).toHaveBeenCalledWith(
      "contact_messages",
      expect.objectContaining({ full_name: "Awa Diatta", ip_hash: expect.stringMatching(/^[0-9a-f]{64}$/) }),
    );
    expect(mail.sent).toEqual([
      {
        to: "plantelemonde@gmail.com",
        subject: "[Contact] Bonjour",
        text: "Awa Diatta <awa@example.org>\n\nJe voudrais planter.",
        replyTo: "awa@example.org",
      },
    ]);
  });

  it("écrit à l'adresse choisie par la configuration", async () => {
    vi.stubEnv("CONTACT_NOTIFICATION_TO", "equipe@example.org");
    const mail = new FakeEmailProvider();
    await sendContactMessage(input, headers, mail);
    expect(mail.sent[0]!.to).toBe("equipe@example.org");
  });

  it("champ piège : rien n'est contrôlé, enregistré ni envoyé", async () => {
    const mail = new FakeEmailProvider();
    await sendContactMessage({ ...input, homepage: "x" }, headers, mail);
    expect(human).not.toHaveBeenCalled();
    expect(inserted).not.toHaveBeenCalled();
    expect(mail.sent).toEqual([]);
  });

  it("trop de messages de la même adresse : refus avec le délai, rien n'est enregistré", async () => {
    limit.mockResolvedValue({ allowed: false, retryAfterSeconds: 120 });
    await expect(sendContactMessage(input, headers, null)).rejects.toMatchObject({ code: "RATE_LIMITED", retryAfterSeconds: 120 });
    expect(inserted).not.toHaveBeenCalled();
  });

  it("base en panne : une erreur, et aucun e-mail", async () => {
    inserted.mockResolvedValue({ error: { message: "panne" } });
    const mail = new FakeEmailProvider();
    await expect(sendContactMessage(input, headers, mail)).rejects.toMatchObject({ code: "INTERNAL" });
    expect(mail.sent).toEqual([]);
  });

  it.each([
    ["sans service d'e-mail", null],
    ["quand le service est en panne", Object.assign(new FakeEmailProvider(), { failing: true })],
  ])("réussit %s : le message est enregistré", async (_, mail) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(sendContactMessage(input, headers, mail)).resolves.toBeUndefined();
    expect(inserted).toHaveBeenCalled();
  });
});

describe("service d'e-mail", () => {
  const mail = { to: "equipe@example.org", subject: "Sujet", text: "Texte" };

  it("n'existe pas sans clé ni adresse d'expédition", () => {
    vi.stubEnv("EMAIL_API_KEY", "");
    expect(getEmailProvider()).toBeNull();
    vi.stubEnv("EMAIL_API_KEY", "cle");
    vi.stubEnv("EMAIL_FROM", "");
    expect(getEmailProvider()).toBeNull();
  });

  it("appelle Resend avec la clé, l'expéditeur et l'adresse de réponse", async () => {
    vi.stubEnv("EMAIL_API_KEY", "cle-resend");
    vi.stubEnv("EMAIL_FROM", "PlanteleMonde <ne-pas-repondre@plantelemonde.test>");
    const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetch);

    await getEmailProvider()!.send({ ...mail, replyTo: "awa@example.org" });
    await getEmailProvider()!.send(mail);

    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.headers).toMatchObject({ authorization: "Bearer cle-resend" });
    expect(JSON.parse(init.body as string)).toEqual({
      from: "PlanteleMonde <ne-pas-repondre@plantelemonde.test>",
      to: ["equipe@example.org"],
      subject: "Sujet",
      text: "Texte",
      reply_to: "awa@example.org",
    });
    expect(JSON.parse(fetch.mock.calls[1]![1].body as string)).not.toHaveProperty("reply_to");
  });

  it("échoue quand Resend refuse, sans recopier sa réponse", async () => {
    vi.stubEnv("EMAIL_API_KEY", "cle-resend");
    vi.stubEnv("EMAIL_FROM", "a@plantelemonde.test");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("equipe@example.org refusé", { status: 422 })));

    await expect(getEmailProvider()!.send(mail)).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
      message: "Resend a répondu 422",
    });
  });
});
