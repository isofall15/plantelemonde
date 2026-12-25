// Les fichiers de route des pages publiques : un seul titre traduit, des métadonnées, et la durée
// au bout de laquelle la page est relue.
import { render, screen } from "@testing-library/react";
import { createTranslator, NextIntlClientProvider } from "next-intl";
import type { ComponentProps, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import * as About from "@/app/[locale]/a-propos/page";
import * as Contact from "@/app/[locale]/contact/page";
import * as LegalNotice from "@/app/[locale]/mentions-legales/page";
import * as Home from "@/app/[locale]/page";
import * as Partners from "@/app/[locale]/partenaires/page";
import * as Privacy from "@/app/[locale]/politique-de-confidentialite/page";
import { PARTNERS_REVALIDATE_SECONDS } from "@/services/partners/read";

import { messages } from "../helpers/render-with-intl";
import { seoFields } from "../helpers/seo";

const request = vi.hoisted(() => ({ locale: "" }));

vi.mock("next-intl/server", () => ({
  setRequestLocale: (locale: string) => {
    request.locale = locale;
  },
  getTranslations: async (options: { locale: "fr" | "en"; namespace?: "pages" | "about" | "seo" }) =>
    createTranslator({ locale: options.locale, messages: messages[options.locale], namespace: options.namespace }),
}));
vi.mock("next/cache", () => ({ unstable_cache: <T,>(read: T) => read }));
vi.mock("@/services/partners/read", async (original) => ({
  ...(await original<typeof import("@/services/partners/read")>()),
  getPartners: async () => [],
}));
// Les passages rédigés par l'administration : aucun ici, les pages disent qu'ils arrivent.
vi.mock("@/services/content/read", () => ({ getPageSection: async () => [], getTeam: async () => [] }));
vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, className, children }: Pick<ComponentProps<"a">, "className" | "children"> & { href: string }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));
vi.mock("@/components/contact/contact-form", () => ({ ContactForm: () => null }));
vi.mock("@/components/contact/contact-messages", () => ({ ContactMessages: ({ children }: { children: ReactNode }) => children }));

type Locale = "fr" | "en";
type Route = {
  default: (props: never) => Promise<ReactNode>;
  generateMetadata: (props: never) => Promise<unknown>;
};

const props = (locale: Locale) => ({ params: Promise.resolve({ locale }), searchParams: Promise.resolve({}) }) as never;

const routes: [string, Route, (locale: Locale) => { title: string; description: string }, (locale: Locale) => string][] = [
  ["À propos", About, (locale) => messages[locale].about, (locale) => messages[locale].about.title],
  ["Partenaires", Partners, (locale) => messages[locale].pages.partners, (locale) => messages[locale].pages.partners.title],
  ["Contact", Contact, (locale) => messages[locale].pages.contact, (locale) => messages[locale].pages.contact.title],
  ["Mentions légales", LegalNotice, (locale) => messages[locale].pages.legalNotice, (locale) => messages[locale].pages.legalNotice.title],
  ["Confidentialité", Privacy, (locale) => messages[locale].pages.privacy, (locale) => messages[locale].pages.privacy.title],
];

const paths: Record<string, { fr: string; en: string }> = {
  "À propos": { fr: "/fr/a-propos", en: "/en/about" },
  Partenaires: { fr: "/fr/partenaires", en: "/en/partners" },
  Contact: { fr: "/fr/contact", en: "/en/contact" },
  "Mentions légales": { fr: "/fr/mentions-legales", en: "/en/legal-notice" },
  "Confidentialité": { fr: "/fr/politique-de-confidentialite", en: "/en/privacy-policy" },
};

describe.each(routes)("%s", (name, route, meta, heading) => {
  it.each(["fr", "en"] as const)("a un seul titre de premier niveau, traduit en %s", async (locale) => {
    render(
      <NextIntlClientProvider locale={locale} messages={messages[locale]} timeZone="UTC">
        {await route.default(props(locale))}
      </NextIntlClientProvider>,
    );

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(heading(locale));
  });

  it.each(["fr", "en"] as const)("a ses métadonnées, en %s", async (locale) => {
    const { title, description } = meta(locale);
    const fields = seoFields({ locale, paths: paths[name]!, title, description });
    expect(await route.generateMetadata(props(locale))).toEqual({ title, description, ...fields });
  });
});

it("les pages qui montrent les partenaires sont relues au même rythme que leur cache", () => {
  expect(About.revalidate).toBe(PARTNERS_REVALIDATE_SECONDS);
  expect(Partners.revalidate).toBe(PARTNERS_REVALIDATE_SECONDS);
  expect(Home.revalidate).toBe(60);
});
