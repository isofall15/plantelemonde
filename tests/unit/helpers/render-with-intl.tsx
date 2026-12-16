import { render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";

import en from "@/i18n/messages/en.json";
import fr from "@/i18n/messages/fr.json";

export const messages = { fr, en };

/** Rend un composant qui traduit ses textes, dans la langue demandée. */
export function renderWithIntl(ui: ReactNode, locale: "fr" | "en" = "fr") {
  return render(
    <NextIntlClientProvider locale={locale} messages={messages[locale]} timeZone="UTC">
      {ui}
    </NextIntlClientProvider>,
  );
}
