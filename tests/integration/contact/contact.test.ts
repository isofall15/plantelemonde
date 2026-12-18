/**
 * Le formulaire de contact contre le vrai Supabase local : l'action serveur telle que le navigateur
 * l'appelle. Seuls Cloudflare, le service d'e-mail et les en-têtes de Next.js sont simulés.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from "vitest";

import { sendContactAction } from "@/services/contact/actions";

import { closePool, sql } from "../db/helpers/db";

const turnstile = vi.hoisted(() => ({ verdict: "valid" as "valid" | "invalid" | "unavailable" }));
const mails = vi.hoisted(() => ({ sent: [] as { to: string; subject: string; replyTo?: string }[], failing: false }));

vi.mock("@/lib/security/turnstile", () => ({ verifyTurnstile: async () => turnstile.verdict }));
vi.mock("@/lib/email", () => ({
  getEmailProvider: () => ({
    send: async (mail: { to: string; subject: string; replyTo?: string }) => {
      if (mails.failing) throw new Error("envoi refusé");
      mails.sent.push(mail);
    },
  }),
}));
// Une adresse IP différente à chaque test : la limite par adresse ne passe pas d'un test à l'autre.
const request = vi.hoisted(() => ({ ip: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: "localhost", origin: "http://localhost", "x-real-ip": request.ip }),
  cookies: async () => ({ getAll: () => [], get: () => undefined, set: () => {}, delete: () => {} }),
}));

const config = inject("supabase");
const domain = `contact-${randomUUID().slice(0, 8)}.plantelemonde.test`;
const address = () => `${randomUUID()}@${domain}`;

const values = (email: string, extra: Record<string, unknown> = {}) => ({
  fullName: "  Awa   Diatta ",
  email,
  subject: "Planter à l’école",
  message: "Bonjour,\nnous voudrions planter des arbres.",
  homepage: "",
  captchaToken: "jeton",
  ...extra,
});

const saved = (email: string) =>
  sql<{ full_name: string; message: string; status: string; ip_hash: string }>(
    "select full_name, message, status, ip_hash from public.contact_messages where email = $1",
    [email],
  );

beforeAll(() => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", config.apiUrl);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", config.anonKey);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", config.serviceRoleKey);
  vi.stubEnv("IP_HASH_SALT", `sel-${randomUUID()}`);
  vi.stubEnv("VERCEL", "1");
});

beforeEach(() => {
  turnstile.verdict = "valid";
  mails.sent.length = 0;
  mails.failing = false;
  request.ip = `203.0.113.${Math.floor(Math.random() * 250) + 1}`;
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await sql("delete from public.contact_messages where email like $1", [`%@${domain}`]);
  await closePool();
});

describe("formulaire de contact", () => {
  it("enregistre le message nettoyé, prévient l'équipe et ne renvoie rien de la saisie", async () => {
    const email = address();

    const result = await sendContactAction(values(email.toUpperCase()));

    expect(result).toEqual({ ok: true, data: null });
    const [row] = await saved(email);
    expect(row).toMatchObject({ full_name: "Awa Diatta", status: "new", message: "Bonjour,\nnous voudrions planter des arbres." });
    expect(row!.ip_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(row!.ip_hash).not.toContain(request.ip);
    expect(mails.sent).toEqual([expect.objectContaining({ replyTo: email, subject: "[Contact] Planter à l’école" })]);
  });

  it("champ piège rempli : même réponse qu'à une personne, et rien n'est gardé", async () => {
    const email = address();

    const result = await sendContactAction(values(email, { homepage: "https://spam.example" }));

    expect(result).toEqual({ ok: true, data: null });
    expect(await saved(email)).toEqual([]);
    expect(mails.sent).toEqual([]);
  });

  it("refuse un jeton anti-robot invalide, et n'enregistre rien", async () => {
    turnstile.verdict = "invalid";
    const email = address();

    const result = await sendContactAction(values(email));

    expect(result).toMatchObject({ ok: false, error: { code: "CAPTCHA_REQUIRED" } });
    expect(JSON.stringify(result)).not.toContain(email);
    expect(await saved(email)).toEqual([]);
  });

  it("limite les messages d'une même adresse e-mail, même d'une autre connexion", async () => {
    const email = address();
    for (let index = 0; index < 3; index += 1) {
      request.ip = `198.51.100.${index + 1}`;
      expect(await sendContactAction(values(email))).toMatchObject({ ok: true });
    }
    request.ip = "198.51.100.200";

    const refused = await sendContactAction(values(email));

    expect(refused).toMatchObject({ ok: false, error: { code: "RATE_LIMITED" } });
    expect(await saved(email)).toHaveLength(3);
  });

  it("limite les messages d'une même connexion, quelle que soit l'adresse", async () => {
    request.ip = `192.0.2.${Math.floor(Math.random() * 250) + 1}`;
    for (let index = 0; index < 10; index += 1) await sendContactAction(values(address()));

    expect(await sendContactAction(values(address()))).toMatchObject({ ok: false, error: { code: "RATE_LIMITED" } });
  });

  it("refuse une saisie invalide en nommant les champs, sans les recopier", async () => {
    const result = await sendContactAction(values("pas-une-adresse", { message: "court" }));

    expect(result).toMatchObject({ ok: false, error: { code: "VALIDATION_FAILED" } });
    expect(JSON.stringify(result)).not.toContain("pas-une-adresse");
  });

  it("garde le message quand le service d'e-mail est en panne", async () => {
    mails.failing = true;
    const email = address();

    expect(await sendContactAction(values(email))).toEqual({ ok: true, data: null });
    expect(await saved(email)).toHaveLength(1);
  });
});
