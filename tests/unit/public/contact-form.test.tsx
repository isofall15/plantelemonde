// Le formulaire de contact dans le navigateur : ce qu'il vérifie, ce qu'il envoie, ce qu'il garde.
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { UnrecognizedActionError } from "next/dist/client/components/unrecognized-action-error";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ContactForm } from "@/components/contact/contact-form";
import { contactFormSchema, contactRequestSchema } from "@/lib/validations/contact";

import { messages, renderWithIntl } from "../helpers/render-with-intl";

const send = vi.hoisted(() => vi.fn());
vi.mock("@/services/contact/actions", () => ({ sendContactAction: send }));
// Le widget de Cloudflare a ses propres tests (auth/) : ici, il donne son jeton tout de suite.
const turnstile = vi.hoisted(() => ({ token: "jeton" as string | null, renewed: 0 }));
vi.mock("@/components/auth/turnstile", () => ({
  TurnstileWidget: () => null,
  useTurnstile: () => ({ token: turnstile.token, round: 0, setToken: () => {}, reset: () => (turnstile.renewed += 1) }),
}));

const t = messages.fr.contact;
const shown = (text: string) => text.replace(/\s+/g, " ");

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "cle-de-test");
  turnstile.token = "jeton";
  turnstile.renewed = 0;
  send.mockReset().mockResolvedValue({ ok: true, data: null });
});
afterEach(() => vi.unstubAllEnvs());

async function fill() {
  const user = userEvent.setup();
  renderWithIntl(<ContactForm />);
  await user.type(screen.getByLabelText(t.fields.fullName), "Awa Diatta");
  await user.type(screen.getByLabelText(t.fields.email), "awa@example.org");
  await user.type(screen.getByLabelText(t.fields.subject), "Bonjour");
  await user.type(screen.getByLabelText(t.fields.message), "Je voudrais planter des arbres.");
  return user;
}

const submit = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole("button", { name: t.submit }));

describe("formulaire de contact", () => {
  it("envoie la saisie, confirme, et permet d'écrire un autre message", async () => {
    const user = await fill();
    await submit(user);

    expect(send).toHaveBeenCalledWith({
      fullName: "Awa Diatta",
      email: "awa@example.org",
      subject: "Bonjour",
      message: "Je voudrais planter des arbres.",
      homepage: "",
      captchaToken: "jeton",
    });
    expect(await screen.findByText(t.sentTitle)).toBeInTheDocument();
    expect(turnstile.renewed).toBe(1);

    await user.click(screen.getByRole("button", { name: t.another }));
    expect(screen.getByLabelText(t.fields.message)).toHaveValue("");
  });

  it("transmet le champ piège quand un robot l'a rempli", async () => {
    const user = await fill();
    await user.type(screen.getByLabelText(t.fields.homepage), "https://spam.example");
    await submit(user);

    expect(send).toHaveBeenCalledWith(expect.objectContaining({ homepage: "https://spam.example" }));
  });

  it("dit ce qui manque sans rien envoyer", async () => {
    const user = userEvent.setup();
    renderWithIntl(<ContactForm />);
    await user.type(screen.getByLabelText(t.fields.message), "court");
    await submit(user);

    expect(await screen.findAllByText(t.validation.required)).toHaveLength(3);
    expect(screen.getByText(shown(t.validation.messageTooShort.replace("{min}", "10")))).toBeInTheDocument();
    expect(send).not.toHaveBeenCalled();
  });

  it("après une mise à jour du site, propose de recharger la page", async () => {
    send.mockRejectedValue(new UnrecognizedActionError("Server Action was not found"));
    const user = await fill();
    await submit(user);

    expect(await screen.findByText(shown(t.errors.outdated))).toBeInTheDocument();
    expect(screen.getByRole("button", { name: t.errors.reload })).toBeInTheDocument();
    expect(screen.getByLabelText(t.fields.message)).toHaveValue("Je voudrais planter des arbres.");
  });

  it.each([
    ["le réseau manque", () => send.mockRejectedValue(new Error("hors ligne")), t.errors.network],
    ["le serveur refuse le jeton", () => send.mockResolvedValue({ ok: false, error: { code: "CAPTCHA_REQUIRED" } }), t.errors.captcha],
    ["la base est en panne", () => send.mockResolvedValue({ ok: false, error: { code: "INTERNAL" } }), t.errors.generic],
    [
      "il y a trop de messages",
      () => send.mockResolvedValue({ ok: false, error: { code: "RATE_LIMITED", retryAfterSeconds: 120 } }),
      "Trop de messages. Réessayez dans 2 minutes.",
    ],
  ])("quand %s, l'explique et garde toute la saisie", async (_, arrange, message) => {
    arrange();
    const user = await fill();
    await submit(user);

    expect(await screen.findByRole("alert")).toHaveTextContent(message.replace(/\s+/g, " "));
    expect(screen.getByLabelText(t.fields.fullName)).toHaveValue("Awa Diatta");
    expect(screen.getByLabelText(t.fields.message)).toHaveValue("Je voudrais planter des arbres.");
    expect(turnstile.renewed).toBe(1);
  });

  it("attend la vérification anti-robot avant d'envoyer", async () => {
    turnstile.token = null;
    const user = await fill();
    await submit(user);

    expect(await screen.findByRole("alert")).toHaveTextContent(shown(t.errors.captcha));
    expect(send).not.toHaveBeenCalled();
  });

  it("sans clé anti-robot, renvoie au téléphone au lieu de montrer un formulaire sans issue", () => {
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "");
    renderWithIntl(<ContactForm />);

    expect(screen.getByText(t.closed)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: t.submit })).toBeNull();
  });
});

describe("schéma du contact", () => {
  const valid = { fullName: "Awa", email: "Awa@Example.org ", subject: "Sujet", message: "Un message assez long." };
  const keys = (input: object) =>
    contactFormSchema.safeParse({ ...valid, ...input }).error?.issues.map((issue) => issue.message) ?? [];

  it("nettoie le texte et met l'adresse en minuscules", () => {
    const result = contactFormSchema.parse({
      ...valid,
      fullName: "  Awa‮   Diatta ",
      message: "Ligne 1\r\n\r\n\r\n\r\nLigne\u0000 2",
    });

    expect(result).toMatchObject({ fullName: "Awa Diatta", email: "awa@example.org", message: "Ligne 1\n\nLigne 2" });
  });

  it.each([
    [{ fullName: "   " }, "required"],
    [{ fullName: "a".repeat(121) }, "nameTooLong"],
    [{ email: "awa@" }, "emailInvalid"],
    [{ subject: "a".repeat(151) }, "subjectTooLong"],
    [{ message: "court" }, "messageTooShort"],
    [{ message: "a".repeat(5001) }, "messageTooLong"],
  ])("refuse %o", (input, key) => {
    expect(keys(input)).toEqual([key]);
  });

  it("accepte le champ piège et le jeton, sans les exiger", () => {
    expect(contactRequestSchema.safeParse(valid).success).toBe(true);
    expect(contactRequestSchema.safeParse({ ...valid, homepage: "x", captchaToken: "y" }).success).toBe(true);
    expect(contactRequestSchema.safeParse({ ...valid, captchaToken: "y".repeat(2049) }).success).toBe(false);
  });
});
