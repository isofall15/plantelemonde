import { hasLocale, type Messages } from "next-intl";
import { getRequestConfig } from "next-intl/server";

import { withFallback } from "@/lib/utils/messages";

import { defaultLocale, isPreviewLocale, type Locale } from "./locales";
import { routing } from "./routing";

async function loadMessages(locale: Locale): Promise<Messages> {
  return (await import(`./messages/${locale}.json`)).default;
}

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;
  const messages = await loadMessages(locale);

  return {
    locale,
    // Fixé, pour que le rendu ne dépende pas du fuseau de la machine qui génère la page.
    timeZone: "UTC",
    messages: isPreviewLocale(locale) ? withFallback(await loadMessages(defaultLocale), messages) : messages,
  };
});
