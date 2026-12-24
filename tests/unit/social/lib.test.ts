// @vitest-environment node
// Ce que le navigateur et le serveur partagent : appels aux routes, curseur, canal temps réel et
// saisies.
import { afterEach, describe, expect, it, vi } from "vitest";

import { socialLimits } from "@/constants/social";
import { socialRequest } from "@/lib/social/client";
import { decodeSocialCursor, encodeSocialCursor } from "@/lib/social/cursor";
import { watchChannel, type RealtimeLike } from "@/lib/social/realtime";
import { commentBodySchema, commentText, reportBodySchema, resolveReportSchema } from "@/lib/validations/social";

const uuid = "0b9c3b62-8d5a-4f4e-9a55-5d9b0c3f7a11";

afterEach(() => vi.unstubAllGlobals());

const answers = (status: number, body: unknown) => {
  const fetch = vi.fn(async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
};

describe("appels aux routes", () => {
  it("rend les données, avec la session et sans cache", async () => {
    const fetch = answers(200, { data: { unread: 2 } });

    expect(await socialRequest("/api/notifications/unread")).toEqual({ ok: true, data: { unread: 2 } });
    expect(fetch).toHaveBeenCalledWith("/api/notifications/unread", {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
    });
  });

  it("envoie le corps en JSON", async () => {
    const fetch = answers(201, { data: { id: uuid } });
    await socialRequest("/api/comments", { method: "POST", body: { content: "Bravo" } });

    expect(fetch).toHaveBeenCalledWith(
      "/api/comments",
      expect.objectContaining({ method: "POST", body: '{"content":"Bravo"}', headers: { "Content-Type": "application/json" } }),
    );
  });

  it("envoie un formulaire avec fichier tel quel : le navigateur écrit son type", async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json({ data: null }));
    const body = new FormData();

    await socialRequest("/api/shops", { method: "PATCH", body, fetcher });

    expect(fetcher.mock.calls[0]![1]).toMatchObject({ method: "PATCH", body });
    expect(fetcher.mock.calls[0]![1]).not.toHaveProperty("headers");
  });

  it("rend le code du refus et le délai à attendre", async () => {
    answers(429, { error: { code: "RATE_LIMITED", retryAfterSeconds: 60 } });
    expect(await socialRequest("/x")).toEqual({ ok: false, code: "RATE_LIMITED", retryAfterSeconds: 60 });
  });

  it("distingue le mot refusé des autres saisies invalides", async () => {
    answers(400, { error: { code: "VALIDATION_FAILED", fields: ["body.content.banned"] } });
    expect(await socialRequest("/x")).toMatchObject({ ok: false, code: "banned" });
  });

  it("parle d'erreur interne quand la réponse n'en dit rien", async () => {
    answers(500, {});
    expect(await socialRequest("/x")).toMatchObject({ ok: false, code: "INTERNAL" });
  });

  it.each([
    ["une coupure", () => vi.fn(async () => Promise.reject(new TypeError("offline")))],
    ["un portail Wi-Fi qui répond en HTML", () => vi.fn(async () => new Response("<html>", { status: 200 }))],
  ])("ne lance rien pour %s", async (_, fetch) => {
    vi.stubGlobal("fetch", fetch());
    expect(await socialRequest("/x")).toEqual({ ok: false, code: "network" });
  });
});

describe("curseur", () => {
  it("fait l'aller et retour, sans caractère à encoder dans une adresse", () => {
    const value = encodeSocialCursor(["2026-12-20T10:00:00+00:00", uuid]);

    expect(value).toMatch(/^[\w-]+$/);
    expect(decodeSocialCursor(value)).toEqual(["2026-12-20T10:00:00+00:00", uuid]);
  });

  it.each(["", "%%%", btoa("pas du JSON"), btoa(JSON.stringify(["hier", "1; drop table comments"]))])(
    "refuse « %s »",
    (value) => expect(decodeSocialCursor(value)).toBeNull(),
  );
});

describe("canal temps réel", () => {
  it("écoute le signal, dit s'il est branché, puis se débranche", () => {
    let report: (status: string) => void = () => {};
    let signal: () => void = () => {};
    const channel = {
      on: vi.fn((_type: string, _filter: unknown, callback: () => void) => {
        signal = callback;
        return channel;
      }),
      subscribe: vi.fn((callback: (status: string) => void) => {
        report = callback;
      }),
    };
    const client = { channel: vi.fn(() => channel), removeChannel: vi.fn() } satisfies RealtimeLike;
    const onSignal = vi.fn();
    const onStatus = vi.fn();

    const stop = watchChannel(client, "notifications:abc", { onSignal, onStatus });
    report("SUBSCRIBED");
    signal();
    report("CHANNEL_ERROR");
    stop();

    expect(client.channel).toHaveBeenCalledWith("notifications:abc");
    expect(channel.on).toHaveBeenCalledWith("broadcast", { event: "notification" }, onSignal);
    expect(onSignal).toHaveBeenCalledOnce();
    expect(onStatus.mock.calls).toEqual([[true], [false]]);
    expect(client.removeChannel).toHaveBeenCalledWith(channel);
  });
});

describe("saisies", () => {
  const issue = (value: unknown) => commentText.safeParse(value).error?.issues[0]?.message;

  it("refuse un commentaire vide ou trop long, en comptant un emoji pour un caractère", () => {
    expect(issue("   ")).toBe("required");
    expect(issue(undefined)).toBe("required");
    expect(issue("a".repeat(socialLimits.commentMax + 1))).toBe("tooLong");
    expect(issue("🌍".repeat(socialLimits.commentMax))).toBeUndefined();
  });

  it("refuse un champ de trop, comme un auteur annoncé par le navigateur", () => {
    const comment = { plantation_id: uuid, content: "Bravo" };
    expect(commentBodySchema.safeParse(comment).success).toBe(true);
    expect(commentBodySchema.safeParse({ ...comment, user_id: uuid }).success).toBe(false);
    expect(reportBodySchema.safeParse({ target_type: "donation", target_id: uuid, reason: "spam" }).success).toBe(false);
    expect(reportBodySchema.safeParse({ target_type: "product", target_id: uuid, reason: "spam" }).success).toBe(true);
  });

  it("exige un motif pour supprimer un arbre, pas pour le reste", () => {
    const decision = { target_type: "plantation", target_id: uuid, action: "removed" };

    expect(resolveReportSchema.safeParse(decision).error?.issues[0]).toMatchObject({ path: ["reason"], message: "required" });
    expect(resolveReportSchema.safeParse({ ...decision, reason: "Photo volée" }).success).toBe(true);
    expect(resolveReportSchema.safeParse({ ...decision, action: "hidden" }).success).toBe(true);
    expect(resolveReportSchema.safeParse({ ...decision, reason: "x".repeat(501) }).success).toBe(false);
  });
});
