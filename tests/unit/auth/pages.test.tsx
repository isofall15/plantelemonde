import { render, screen, within } from "@testing-library/react";
import { createTranslator, NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import type { Locale } from "@/i18n/locales";

import { messages } from "../helpers/render-with-intl";
import { seoFields } from "../helpers/seo";

const request = vi.hoisted(() => ({ locale: "fr" as "fr" | "en" }));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  usePathname: () => "/",
  useParams: () => ({}),
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({}),
  redirect: () => {},
  permanentRedirect: () => {},
}));

vi.mock("next-intl/server", () => ({
  setRequestLocale: (locale: "fr" | "en") => {
    request.locale = locale;
  },
  getTranslations: async (options: "pages" | "auth" | { locale: "fr" | "en"; namespace?: "pages" | "seo" }) => {
    const locale = typeof options === "string" ? request.locale : options.locale;
    const namespace = typeof options === "string" ? options : options.namespace;
    return createTranslator({ locale, messages: messages[locale], namespace });
  },
}));

// ClientMessages est un composant serveur asynchrone : ici, les messages sont déjà fournis.
vi.mock("@/components/layout/client-messages", () => ({
  ClientMessages: ({ children }: { children: ReactNode }) => children,
}));

// Les actions serveur ne s'exécutent pas dans ce test : seules les pages sont rendues.
vi.mock("@/services/auth/actions", () => ({}));

type PageModule = {
  default: (props: { params: Promise<{ locale: string }> }) => Promise<ReactNode>;
  generateMetadata: (props: { params: Promise<{ locale: string }> }) => Promise<object>;
};

const pages = [
  { segment: "connexion", key: "login", section: "logIn", search: "", paths: { fr: "/fr/connexion", en: "/en/login" } },
  { segment: "inscription", key: "signup", section: "signUp", search: "", paths: { fr: "/fr/inscription", en: "/en/signup" } },
  { segment: "verification", key: "verification", section: "verify", search: "?email=awa%40exemple.sn", paths: null },
  {
    segment: "mot-de-passe-oublie",
    key: "forgotPassword",
    section: "forgot",
    search: "",
    paths: { fr: "/fr/mot-de-passe-oublie", en: "/en/forgot-password" },
  },
  { segment: "reinitialiser-mot-de-passe", key: "resetPassword", section: "reset", search: "?email=awa%40exemple.sn", paths: null },
] as const;

const load = async (segment: string) =>
  (await import(`../../../src/app/[locale]/${segment}/page.tsx`)) as PageModule;

const props = (locale: Locale) => ({ params: Promise.resolve({ locale }) });

async function renderPage(segment: string, search: string, locale: "fr" | "en") {
  window.history.replaceState(null, "", `/${search}`);
  const element = await (await load(segment)).default(props(locale));
  return render(
    <NextIntlClientProvider locale={locale} messages={messages[locale]} timeZone="UTC">
      {element}
    </NextIntlClientProvider>,
  );
}

describe.each(pages)("page $segment", ({ segment, key, section, search, paths }) => {
  it.each(["fr", "en"] as const)("a un seul titre de premier niveau et sa phrase d'accroche, en %s", async (locale) => {
    await renderPage(segment, search, locale);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(messages[locale].pages[key].title);
    expect(screen.getByText(messages[locale].auth[section].lead)).toBeInTheDocument();
    expect(screen.queryByText(messages[locale].pages.comingSoon)).toBeNull();
  });

  it.each(["fr", "en"] as const)("a ses métadonnées, en %s", async (locale) => {
    const { generateMetadata } = await load(segment);
    const { title, description } = messages[locale].pages[key];
    // Sans adresses, la page n'est pas à garder : ni adresse de référence, ni aperçu.
    const extra = paths ? seoFields({ locale, paths, title, description }) : { robots: { index: false, follow: false } };

    expect(await generateMetadata(props(locale))).toEqual({ title, description, ...extra });
  });

  it("propose d'appeler à l'aide, au numéro de contact", async () => {
    await renderPage(segment, search, "fr");

    expect(screen.getByRole("link", { name: messages.fr.auth.help })).toHaveAttribute("href", "tel:+221771331482");
  });

  it("porte l'ancre du contenu principal", async () => {
    await renderPage(segment, search, "fr");

    expect(screen.getByRole("main")).toHaveAttribute("id", "contenu");
  });

  it("envoie son formulaire en POST : avant l'hydratation, rien ne doit partir dans l'URL", async () => {
    const { container } = await renderPage(segment, search, "fr");

    expect(container.querySelector("form")).toHaveAttribute("method", "post");
  });
});

describe("inscription", () => {
  it("demande cinq choses, dans l'ordre, avec le bon remplissage automatique", async () => {
    const { container } = await renderPage("inscription", "", "fr");
    const t = messages.fr.auth.fields;

    const inputs = [...container.querySelectorAll("input")];
    expect(inputs.map((input) => input.labels?.[0]?.textContent)).toEqual([
      t.lastName,
      t.firstName,
      t.email,
      t.password,
      t.confirmPassword,
    ]);
    expect(inputs.map((input) => input.getAttribute("autocomplete"))).toEqual([
      "family-name",
      "given-name",
      "email",
      "new-password",
      "new-password",
    ]);
  });
});

describe("connexion", () => {
  it("ne demande que l'adresse et le mot de passe", async () => {
    const { container } = await renderPage("connexion", "", "fr");

    const inputs = [...container.querySelectorAll("input")];
    expect(inputs.map((input) => input.name)).toEqual(["email", "password"]);
  });

  it("mène au mot de passe oublié et à l'inscription", async () => {
    const { container } = await renderPage("connexion", "", "fr");
    const main = within(container.querySelector("main")!);

    expect(main.getByRole("link", { name: messages.fr.auth.logIn.forgot })).toHaveAttribute("href", "/fr/mot-de-passe-oublie");
    expect(main.getByRole("link", { name: messages.fr.auth.logIn.createAccount })).toHaveAttribute("href", "/fr/inscription");
  });
});

describe("vérification", () => {
  it("n'a qu'un champ, numérique, que le téléphone peut remplir seul", async () => {
    const { container } = await renderPage("verification", "?email=awa%40exemple.sn", "fr");

    const inputs = container.querySelectorAll("input");
    expect(inputs).toHaveLength(1);
    expect(inputs[0]).toHaveAttribute("inputmode", "numeric");
    expect(inputs[0]).toHaveAttribute("autocomplete", "one-time-code");
  });
});
