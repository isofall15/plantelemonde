import type { Locale } from "@/i18n/locales";
import type messages from "@/i18n/messages/fr.json";

// Le français sert de référence : une clé de traduction inconnue est refusée par TypeScript.
declare module "next-intl" {
  interface AppConfig {
    Locale: Locale;
    Messages: typeof messages;
  }
}
