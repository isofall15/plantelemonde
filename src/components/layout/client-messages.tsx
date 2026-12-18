import { NextIntlClientProvider, type Messages } from "next-intl";
import { getMessages } from "next-intl/server";
import type { ReactNode } from "react";

import { pickNamespaces, type MessagePath } from "@/lib/utils/messages";

type ClientMessagesProps = {
  namespaces: readonly MessagePath<Messages>[];
  children: ReactNode;
};

/**
 * Le layout racine n'envoie aucun message au navigateur. Un îlot client qui appelle
 * `useTranslations` est enveloppé ici, avec les seuls espaces de noms dont il a besoin :
 *
 * <ClientMessages namespaces={["plant", "validation"]}><PlantForm /></ClientMessages>
 */
export async function ClientMessages({ namespaces, children }: ClientMessagesProps) {
  const messages = await getMessages();

  return (
    <NextIntlClientProvider messages={pickNamespaces(messages, namespaces)}>{children}</NextIntlClientProvider>
  );
}
