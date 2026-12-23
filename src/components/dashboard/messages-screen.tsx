import { Archive, ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";

import { ClientMessages } from "@/components/layout/client-messages";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { ConversationPage } from "@/lib/messaging/types";

import { ConversationList } from "./conversation-list";
import { DashboardShell } from "./dashboard-shell";

type MessagesScreenProps = {
  page: ConversationPage;
  archived: boolean;
  userId: string;
};

/** Les conversations de la personne, puis le chemin vers ses archives. */
export function MessagesScreen({ page, archived, userId }: MessagesScreenProps) {
  const t = useTranslations("messaging");

  return (
    <DashboardShell title={archived ? t("archivedTitle") : t("title")} current="messages">
      <ClientMessages namespaces={["messaging"]}>
        {/* Une autre liste repart d'un état neuf. */}
        <ConversationList key={archived ? "archives" : "inbox"} initial={page} archived={archived} userId={userId} />
      </ClientMessages>
      <Link
        href={archived ? "/dashboard/messages" : { pathname: "/dashboard/messages", query: { archives: "1" } }}
        prefetch={false}
        className={`${buttonVariants({ variant: "ghost" })} self-center`}
      >
        {archived ? (
          <ArrowLeft aria-hidden className="size-5 shrink-0 rtl:rotate-180" />
        ) : (
          <Archive aria-hidden className="size-5 shrink-0" />
        )}
        {archived ? t("inbox") : t("archived")}
      </Link>
    </DashboardShell>
  );
}
