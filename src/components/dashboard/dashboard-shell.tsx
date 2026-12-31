import { LayoutDashboard, Mail, Settings, Store, TreeDeciduous } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { SponsorIcon } from "@/components/ui/sponsor-icon";
import { features } from "@/constants/features";
import { MAIN_CONTENT_ID } from "@/constants/navigation";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils/cn";

import { KeySetup } from "./key-setup";

export type DashboardSection = "overview" | "trees" | "messages" | "donations" | "shops" | "settings";

const sections = [
  { id: "overview", href: "/dashboard", icon: LayoutDashboard },
  { id: "trees", href: "/dashboard/plantations", icon: TreeDeciduous },
  ...(features.messaging ? ([{ id: "messages", href: "/dashboard/messages", icon: Mail }] as const) : []),
  { id: "donations", href: "/dashboard/sponsoring", icon: SponsorIcon },
  { id: "shops", href: "/dashboard/boutiques", icon: Store },
  { id: "settings", href: "/dashboard/parametres", icon: Settings },
] as const;

function DashboardNav({ current }: { current: DashboardSection | undefined }) {
  const t = useTranslations("dashboard.nav");

  return (
    <nav aria-label={t("label")}>
      {/* Sur téléphone, les libellés ne tiennent pas tous de front : trois par rangée. */}
      <ul className="flex flex-wrap gap-1 rounded-xl border border-border bg-surface p-1 shadow-card">
        {sections.map(({ id, href, icon: Icon }) => (
          <li key={id} className="flex grow basis-1/4 sm:basis-0">
            {/* Sans préchargement : ces pages sont rendues à chaque requête. */}
            <Link
              href={href}
              prefetch={false}
              aria-current={id === current ? "page" : undefined}
              className={cn(
                "flex min-h-16 flex-1 flex-col items-center justify-center gap-1 rounded-lg px-1 py-2 text-center text-caption no-underline transition-colors",
                id === current ? "bg-primary text-surface" : "text-dark hover:bg-primary-soft",
              )}
            >
              <Icon aria-hidden className={cn("size-7 shrink-0", id !== current && "text-primary")} />
              {t(id)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

type DashboardShellProps = {
  title: string;
  /** Une ligne sous le titre. */
  lead?: ReactNode;
  /** Aucune entrée surlignée sur une page qui n'en est pas une (les nouvelles). */
  current?: DashboardSection;
  children: ReactNode;
};

/** Gabarit des pages de l'espace personnel : le titre, les entrées, puis le contenu. */
export function DashboardShell({ title, lead, current, children }: DashboardShellProps) {
  return (
    <div className="page-ambiance flex flex-1 flex-col">
      {features.messaging && <KeySetup />}
      <main
        id={MAIN_CONTENT_ID}
        tabIndex={-1}
        className="container-page flex flex-1 flex-col items-center py-6 outline-none md:py-10"
      >
        <div className="flex w-full max-w-2xl flex-col gap-6">
          <div className="flex flex-col gap-1 text-center">
            <h1 className="text-h2">{title}</h1>
            {lead && <p className="text-body text-primary">{lead}</p>}
          </div>
          <DashboardNav current={current} />
          {children}
        </div>
      </main>
    </div>
  );
}
