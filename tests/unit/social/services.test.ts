// @vitest-environment node
// Les services du réseau social, sans base ni réseau : ce qu'ils demandent à la base, quand ils
// exigent l'anti-robot, et comment ils refusent. Les règles de la base elle-même sont dans
// tests/integration/db/social.test.ts.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { cacheTags } from "@/constants/cache-tags";
import { socialLimits } from "@/constants/social";
import type { CurrentUser } from "@/lib/auth/current-user";
import { decodeSocialCursor, encodeSocialCursor } from "@/lib/social/cursor";

const flags = vi.hoisted(() => ({ marketplace: false, social: true }));
const db = vi.hoisted(() => ({
  rpc: vi.fn<(name: string, args: unknown) => unknown>(),
  /** La réponse de chaque table, quelle que soit la requête. */
  answers: new Map<string, unknown>(),
  calls: [] as { table: string; method: string; args: unknown[] }[],
}));
const fake = vi.hoisted(() => () => {
  const from = (table: string) => {
    const query: Record<string, unknown> = {
      then: (resolve: (value: unknown) => unknown) => resolve(db.answers.get(table) ?? { data: [], error: null }),
    };
    for (const method of ["select", "eq", "gte", "in", "limit", "upsert", "single", "maybeSingle", "abortSignal"]) {
      query[method] = (...args: unknown[]) => {
        db.calls.push({ table, method, args });
        return query;
      };
    }
    return query;
  };
  return {
    from,
    rpc: (name: string, args: unknown) => {
      const answer = Promise.resolve(db.rpc(name, args));
      return Object.assign(answer, { abortSignal: () => answer });
    },
    storage: {
      from: (bucket: string) => ({
        getPublicUrl: (path: string) => ({ data: { publicUrl: `https://fichiers.test/${bucket}/${path}` } }),
      }),
    },
  };
});
const turnstile = vi.hoisted(() => vi.fn<(token: string, ip: string | null) => Promise<string>>());
const revalidate = vi.hoisted(() => vi.fn());
const audit = vi.hoisted(() => vi.fn());
const removeTree = vi.hoisted(() => vi.fn());

vi.mock("@/constants/features", () => ({ features: flags }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminSupabase: () => fake() }));
vi.mock("@/lib/supabase/public", () => ({ createPublicSupabase: () => fake() }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabase: async () => fake() }));
vi.mock("@/lib/security/turnstile", () => ({ verifyTurnstile: turnstile }));
vi.mock("@/lib/security/audit", () => ({ recordAudit: audit }));
vi.mock("@/services/admin/remove", () => ({ removePlantation: removeTree }));
vi.mock("next/cache", () => ({ revalidateTag: revalidate, unstable_cache: <T,>(read: T) => read }));

const { addComment, deleteComment, listComments } = await import("@/services/social/comments");
const { listOwnReactions, toggleReaction } = await import("@/services/social/reactions");
const { fileReport } = await import("@/services/social/reports");
const { readNotificationFeed } = await import("@/services/social/notifications");
const { readSocialCounts } = await import("@/services/social/counts");
const { getPublicTree } = await import("@/services/gallery/tree");
const { listReportQueue, resolveReport } = await import("@/services/admin/reports");

const id = (n: number) => `0b9c3b62-8d5a-4f4e-9a55-5d9b0c3f7a${String(n).padStart(2, "0")}`;
const tree = id(1);
const commentId = id(2);
const user = { id: id(10), status: "active", roles: ["user"] } as unknown as CurrentUser;
const moderator = { id: id(11), status: "active", roles: ["user", "moderator"] } as unknown as CurrentUser;
const headers = new Headers();
const WHEN = "2026-12-20T10:00:00+00:00";

const counts = { comments: 2, encouragement: 0, bravo: 1, seedling: 0, heart: 0 };
const ok = (data: unknown) => ({ data, error: null });
const refused = (code: string) => ({ data: null, error: { code, message: "refus" } });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  flags.social = true;
  db.answers.clear();
  db.calls.length = 0;
  db.rpc.mockReset();
});

describe("fonctionnalité coupée", () => {
  it("répond comme si rien n'existait, sans rien demander à la base", async () => {
    flags.social = false;

    await expect(listComments(tree)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(toggleReaction(user, tree, "bravo")).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(fileReport(user, { target_type: "comment", target_id: commentId, reason: "spam" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(readNotificationFeed(user)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await readSocialCounts([tree])).toEqual(new Map());
    expect(db.rpc).not.toHaveBeenCalled();
    expect(db.calls).toEqual([]);
  });
});

describe("lire les commentaires", () => {
  const row = (n: number, avatar: string | null) => ({
    id: id(n),
    content: "Bravo",
    created_at: WHEN,
    author_id: user.id,
    first_name: "Awa",
    last_name: "Diatta",
    avatar_path: avatar,
  });

  it("rend le nom et la photo de l'auteur, et le curseur de la suite", async () => {
    db.rpc.mockReturnValue(ok({ items: [row(20, "a.webp"), row(21, null)], more: true }));

    const page = await listComments(tree);

    expect(page.items[0]).toMatchObject({ author: { name: "Awa Diatta", avatar: "https://fichiers.test/avatars/a.webp" } });
    expect(page.items[1]!.author.avatar).toBeNull();
    expect(decodeSocialCursor(page.nextCursor!)).toEqual([WHEN, id(21)]);
    expect(db.rpc).toHaveBeenCalledWith("plantation_comments", {
      p_plantation_id: tree,
      page_size: socialLimits.commentsPageSize,
    });
  });

  it("repart de la dernière ligne servie, et s'arrête à la fin", async () => {
    db.rpc.mockReturnValue(ok({ items: [], more: false }));

    const page = await listComments(tree, encodeSocialCursor([WHEN, commentId]));

    expect(page).toEqual({ items: [], nextCursor: null });
    expect(db.rpc).toHaveBeenCalledWith("plantation_comments", expect.objectContaining({ before_at: WHEN, before_id: commentId }));
  });

  it("refuse un curseur trafiqué sans interroger la base", async () => {
    await expect(listComments(tree, "n-importe-quoi")).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    expect(db.rpc).not.toHaveBeenCalled();
  });
});

describe("publier un commentaire", () => {
  const input = { plantation_id: tree, content: "Bravo" };
  const recent = (count: number) => db.answers.set("comments", { count, error: null });

  beforeEach(() => {
    recent(0);
    db.rpc.mockReturnValue(ok(commentId));
  });

  it("écrit au nom de la personne de la session, sans anti-robot pour un envoi ordinaire", async () => {
    expect(await addComment(user, input, headers)).toEqual({ id: commentId });
    expect(db.rpc).toHaveBeenCalledWith("add_comment", { p_actor_id: user.id, p_plantation_id: tree, p_content: "Bravo" });
    expect(turnstile).not.toHaveBeenCalled();
  });

  it.each(["Voyez https://exemple.test", "allez sur www.exemple.test"])("exige l'anti-robot pour un lien : %s", async (content) => {
    await expect(addComment(user, { ...input, content }, headers)).rejects.toMatchObject({ code: "CAPTCHA_REQUIRED" });
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it("exige l'anti-robot après trop de commentaires d'affilée, puis accepte un jeton valide", async () => {
    recent(socialLimits.suspiciousComments);
    await expect(addComment(user, input, headers)).rejects.toMatchObject({ code: "CAPTCHA_REQUIRED" });

    turnstile.mockResolvedValue("valid");
    expect(await addComment(user, { ...input, captcha_token: "jeton" }, headers)).toEqual({ id: commentId });
    expect(turnstile).toHaveBeenCalledWith("jeton", null);
  });

  it.each([
    ["invalid", "CAPTCHA_REQUIRED"],
    ["unavailable", "SERVICE_UNAVAILABLE"],
  ])("refuse quand l'anti-robot répond « %s »", async (verdict, code) => {
    recent(socialLimits.suspiciousComments);
    turnstile.mockResolvedValue(verdict);

    await expect(addComment(user, { ...input, captcha_token: "jeton" }, headers)).rejects.toMatchObject({ code });
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it.each([
    ["PL422", "VALIDATION_FAILED"],
    ["PL429", "RATE_LIMITED"],
    ["PL409", "CONFLICT"],
    ["PL404", "NOT_FOUND"],
    ["42501", "FORBIDDEN"],
  ])("traduit le refus %s de la base", async (database, code) => {
    db.rpc.mockReturnValue(refused(database));
    await expect(addComment(user, input, headers)).rejects.toMatchObject({ code });
  });

  it("nomme le champ quand un mot est refusé", async () => {
    db.rpc.mockReturnValue(refused("PL422"));
    await expect(addComment(user, input, headers)).rejects.toMatchObject({ fields: ["body.content.banned"] });
  });

  it("ne retire que son propre commentaire : celui d'un autre est introuvable", async () => {
    db.rpc.mockReturnValue(ok(true));
    await expect(deleteComment(user, commentId)).resolves.toBeUndefined();
    expect(db.rpc).toHaveBeenCalledWith("delete_comment", { p_actor_id: user.id, p_comment_id: commentId });

    db.rpc.mockReturnValue(ok(false));
    await expect(deleteComment(user, commentId)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("réactions, signalements et cloche", () => {
  it("lit les réactions de la personne seule", async () => {
    db.answers.set("reactions", ok([{ type: "bravo" }]));

    expect(await listOwnReactions(user, tree)).toEqual(["bravo"]);
    expect(db.calls).toContainEqual({ table: "reactions", method: "eq", args: ["user_id", user.id] });
  });

  it("rend les compteurs à jour après une bascule", async () => {
    db.rpc.mockImplementation((name) =>
      name === "toggle_reaction" ? ok(true) : ok([{ plantation_id: tree, ...counts }]),
    );

    expect(await toggleReaction(user, tree, "bravo")).toEqual({ active: true, counts });
  });

  it("n'invente pas de compteurs quand ils sont illisibles", async () => {
    db.rpc.mockImplementation((name) => (name === "toggle_reaction" ? ok(true) : refused("XX000")));

    await expect(toggleReaction(user, tree, "bravo")).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(await readSocialCounts([tree])).toEqual(new Map());
  });

  it("ne demande rien pour une page vide", async () => {
    expect(await readSocialCounts([])).toEqual(new Map());
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it("enregistre un signalement au nom de la personne", async () => {
    db.rpc.mockReturnValue(ok(null));
    await fileReport(user, { target_type: "comment", target_id: commentId, reason: "insult" });

    expect(db.rpc).toHaveBeenCalledWith("file_report", {
      p_actor_id: user.id,
      p_target_type: "comment",
      p_target_id: commentId,
      p_reason: "insult",
    });

    db.rpc.mockReturnValue(refused("PL404"));
    await expect(fileReport(user, { target_type: "comment", target_id: commentId, reason: "insult" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("donne à la cloche le nombre de nouvelles et le canal de la personne", async () => {
    db.answers.set("notifications", { count: 3, error: null });
    db.answers.set("notification_channels", ok({ topic: id(30) }));

    expect(await readNotificationFeed(user)).toEqual({ unread: 3, channel: `notifications:${id(30)}` });
    expect(db.calls).toContainEqual({ table: "notifications", method: "eq", args: ["user_id", user.id] });

    db.answers.set("notifications", refused("XX000"));
    await expect(readNotificationFeed(user)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });
});

describe("la fiche d'un arbre", () => {
  const row = {
    id: tree,
    tree_type_id: 4,
    other_tree_label: null,
    country_code: "SN",
    city: "Kafountine",
    planted_on: "2026-12-10",
    message: "Un long message, montré en entier sur la fiche.",
    planter_id: user.id,
    planter_first_name: "Awa",
    planter_last_name: "Diatta",
    planter_avatar_path: null,
    photo_thumbnail_path: "p-480.webp",
    photo_medium_path: "p-960.webp",
    photo_dominant_color: "#2e9e65",
    photo_width: 960,
    photo_height: 720,
  };

  beforeEach(() => {
    db.answers.set("tree_types", ok({ names: { fr: "Baobab", en: "Baobab tree" } }));
    db.answers.set("countries", ok({ names: { fr: "Sénégal", en: "Senegal" } }));
  });

  it("montre le message entier et les compteurs, dans la langue demandée", async () => {
    db.answers.set("public_plantations", ok(row));
    db.rpc.mockReturnValue(ok([{ plantation_id: tree, ...counts }]));

    expect(await getPublicTree(tree, "en")).toMatchObject({ message: row.message, social: counts });
  });

  it.each([
    ["inconnu ou non publié", null],
    ["sans photo montrable", { ...row, photo_thumbnail_path: null }],
  ])("n'existe pas pour un arbre %s", async (_, data) => {
    db.answers.set("public_plantations", ok(data));
    expect(await getPublicTree(tree, "fr")).toBeNull();
  });

  it("signale une base en panne au lieu d'annoncer un arbre absent", async () => {
    db.answers.set("public_plantations", refused("XX000"));
    await expect(getPublicTree(tree, "fr")).rejects.toMatchObject({ code: "INTERNAL" });
  });
});

describe("la file des signalements", () => {
  const item = (n: number, type: string) => ({ target_type: type, target_id: id(n), reports: 1, reasons: ["spam"], first_at: WHEN });

  it("est fermée à qui n'est pas de la modération", async () => {
    await expect(listReportQueue(user, "fr")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      resolveReport(user, { target_type: "comment", target_id: commentId, action: "hidden" }, headers),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(db.rpc).not.toHaveBeenCalled();
    expect(removeTree).not.toHaveBeenCalled();
  });

  it("montre ce qui est signalé : commentaire, arbre, compte, ou contenu disparu", async () => {
    db.rpc.mockReturnValue(ok([item(40, "comment"), item(41, "plantation"), item(42, "profile"), item(43, "comment")]));
    db.answers.set("comments", ok([{ id: id(40), content: "Méchant", status: "visible", plantation_id: tree, user_id: id(42) }]));
    db.answers.set(
      "plantations",
      ok([{ id: id(41), status: "flagged", message: null, city: null, country_code: "SN", other_tree_label: null, tree_type_id: 4, user_id: null }]),
    );
    db.answers.set("public_plantations", ok([{ id: id(41), photo_thumbnail_path: "p-480.webp" }]));
    db.answers.set("profiles", ok([{ id: id(42), first_name: "Awa", last_name: "Diatta", bio: "Bonjour", status: "active" }]));
    db.answers.set("tree_types", ok([{ id: 4, names: { fr: "Baobab" } }]));

    const { items, nextCursor } = await listReportQueue(moderator, "en", "illisible");

    expect(items.map((group) => group.content)).toEqual([
      { type: "comment", text: "Méchant", author: { id: id(42), name: "Awa Diatta" }, plantationId: tree, visible: true },
      {
        type: "plantation",
        title: "Baobab, SN",
        message: null,
        photo: "https://fichiers.test/plantation-public/p-480.webp",
        owner: null,
        published: false,
      },
      { type: "profile", person: { id: id(42), name: "Awa Diatta" }, bio: "Bonjour", active: true },
      null,
    ]);
    expect(nextCursor).toBeNull();
    // Un curseur illisible ramène au début.
    expect(db.rpc).toHaveBeenCalledWith("report_queue", { p_limit: socialLimits.reportsPageSize + 1 });
  });

  it("annonce la suite au-delà d'une page, et repart de là", async () => {
    db.rpc.mockReturnValue(ok(Array.from({ length: socialLimits.reportsPageSize + 1 }, (_, n) => item(n + 40, "comment"))));

    const first = await listReportQueue(moderator, "fr");
    expect(first.items).toHaveLength(socialLimits.reportsPageSize);

    await listReportQueue(moderator, "fr", first.nextCursor!);
    expect(db.rpc).toHaveBeenLastCalledWith("report_queue", expect.objectContaining({ p_after_at: WHEN }));
  });
});

describe("une décision de la modération", () => {
  const decide = (target_type: "comment" | "plantation", action: "hidden" | "removed" | "dismissed", reason?: string) =>
    resolveReport(moderator, { target_type, target_id: tree, action, ...(reason ? { reason } : {}) }, headers);

  beforeEach(() => db.rpc.mockReturnValue(ok(2)));

  it("est journalisée, et rafraîchit les pages publiques quand un contenu disparaît", async () => {
    await decide("comment", "hidden");

    expect(revalidate.mock.calls.map(([tag]) => tag)).toEqual([cacheTags.map, cacheTags.statistics]);
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "report.hidden", actorId: moderator.id, metadata: { target: "comment", closed: 2 } }),
    );
  });

  it("laisse les pages publiques quand le signalement est classé", async () => {
    await decide("comment", "dismissed");
    expect(revalidate).not.toHaveBeenCalled();
  });

  it("répond par un conflit quand quelqu'un d'autre vient de s'en charger", async () => {
    db.rpc.mockReturnValue(ok(0));
    await expect(decide("comment", "hidden")).rejects.toMatchObject({ code: "CONFLICT" });
    expect(audit).not.toHaveBeenCalled();
  });

  it("supprime un arbre signalé avec ses photos, comme depuis sa fiche", async () => {
    db.answers.set("plantations", ok({ updated_at: WHEN }));
    await decide("plantation", "removed", "Photo volée");

    expect(removeTree).toHaveBeenCalledWith(moderator, { id: tree, seen_at: WHEN, reason: "Photo volée", confirm: true }, headers);
  });

  it("ferme les signalements d'un arbre déjà supprimé", async () => {
    db.answers.set("plantations", ok(null));
    await decide("plantation", "removed", "Photo volée");

    expect(removeTree).not.toHaveBeenCalled();
    expect(db.rpc).toHaveBeenCalledWith("resolve_reports", expect.objectContaining({ p_action: "removed" }));
  });
});
