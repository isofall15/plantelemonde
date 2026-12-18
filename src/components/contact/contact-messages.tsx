import { NextIntlClientProvider, type Messages } from "next-intl";
import { getMessages } from "next-intl/server";
import type { ReactNode } from "react";

/**
 * Les textes envoyés au navigateur pour le formulaire : les siens, et ceux de la vérification
 * anti-robot, pris seuls dans ceux de l'authentification.
 */
export async function ContactMessages({ children }: { children: ReactNode }) {
  const messages = await getMessages();
  const needed = { contact: messages.contact, auth: { captcha: messages.auth.captcha } };

  return <NextIntlClientProvider messages={needed as unknown as Messages}>{children}</NextIntlClientProvider>;
}
