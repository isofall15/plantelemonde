import { NextIntlClientProvider, type Messages } from "next-intl";
import { getMessages } from "next-intl/server";
import type { ReactNode } from "react";

/** Les seuls textes envoyés au navigateur : ceux des dons, et ceux de la vérification anti-robot. */
export async function DonateMessages({ children }: { children: ReactNode }) {
  const messages = await getMessages();
  const needed = { donate: messages.donate, auth: { captcha: messages.auth.captcha } };

  return <NextIntlClientProvider messages={needed as unknown as Messages}>{children}</NextIntlClientProvider>;
}
