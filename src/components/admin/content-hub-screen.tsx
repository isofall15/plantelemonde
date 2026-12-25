import { Handshake, ListTree, Newspaper, ScrollText, UsersRound } from "lucide-react";
import { useTranslations } from "next-intl";

import { Card } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";

import { AdminShell } from "./admin-shell";

const entries = [
  { id: "articles", href: "/admin/contenus/actualites", icon: Newspaper },
  { id: "partners", href: "/admin/contenus/partenaires", icon: Handshake },
  { id: "team", href: "/admin/contenus/equipe", icon: UsersRound },
  { id: "pages", href: "/admin/contenus/pages", icon: ScrollText },
  { id: "categories", href: "/admin/contenus/categories", icon: ListTree },
] as const;

export function ContentHubScreen() {
  const t = useTranslations("admin.content");

  return (
    <AdminShell title={t("title")} current="content" admin>
      <ul className="grid gap-3 sm:grid-cols-2">
        {entries.map(({ id, href, icon: Icon }) => (
          <li key={id} className="flex">
            <Link href={href} prefetch={false} className="flex flex-1 no-underline">
              <Card className="flex flex-1 items-center gap-4 p-4 transition-colors hover:bg-primary-soft">
                <Icon aria-hidden className="size-9 shrink-0 text-primary" />
                <span className="flex flex-col gap-1">
                  <span className="text-button text-dark">{t(`${id}.title`)}</span>
                  <span className="text-caption text-gray">{t(`${id}.text`)}</span>
                </span>
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </AdminShell>
  );
}
