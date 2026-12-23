import { Flag, LayoutDashboard, TreeDeciduous, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { features } from "@/constants/features";
import { MAIN_CONTENT_ID } from "@/constants/navigation";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils/cn";

export type AdminSection = "overview" | "trees" | "reports" | "accounts";

const sections = [
  { id: "overview", href: "/admin", icon: LayoutDashboard },
  { id: "trees", href: "/admin/plantations", icon: TreeDeciduous },
  { id: "reports", href: "/admin/signalements", icon: Flag },
  { id: "accounts", href: "/admin/utilisateurs", icon: Users },
] as const;

function AdminNav({ current, accounts }: { current: AdminSection; accounts: boolean }) {
  const t = useTranslations("admin.nav");
  const shown = sections.filter(
    (section) => (section.id !== "accounts" || accounts) && (section.id !== "reports" || features.social),
  );

  return (
    <nav aria-label={t("label")}>
      <ul
        className={cn(
          "grid gap-1 rounded-xl border border-border bg-surface p-1 shadow-card",
          // Quatre entrées tiennent sur deux lignes d'un petit téléphone.
          shown.length === 4 ? "grid-cols-2 sm:grid-cols-4" : shown.length === 3 ? "grid-cols-3" : "grid-cols-2",
        )}
      >
        {shown.map(({ id, href, icon: Icon }) => (
          <li key={id} className="flex">
            {/* Sans préchargement : ces pages sont rendues à chaque requête. */}
            <Link
              href={href}
              prefetch={false}
              aria-current={id === current ? "page" : undefined}
              className={cn(
                "flex min-h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-lg px-1 py-2 text-center text-caption no-underline transition-colors",
                id === current ? "bg-primary text-surface" : "text-dark hover:bg-primary-soft",
              )}
            >
              <Icon aria-hidden className={cn("size-7 shrink-0", id !== current && "text-primary")} />
              <span className="max-w-full break-words hyphens-auto">{t(id)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

type AdminShellProps = {
  title: string;
  current: AdminSection;
  /** Montre l'entrée « Comptes », réservée aux administrateurs. */
  accounts: boolean;
  /** Pour une page à deux colonnes sur grand écran. */
  wide?: boolean;
  children: ReactNode;
};

/** Gabarit des pages de l'administration : le titre, les entrées, puis le contenu. */
export function AdminShell({ title, current, accounts, wide = false, children }: AdminShellProps) {
  return (
    <div className="page-ambiance flex flex-1 flex-col">
      <main
        id={MAIN_CONTENT_ID}
        tabIndex={-1}
        className="container-page flex flex-1 flex-col items-center py-6 outline-none md:py-10"
      >
        <div className={cn("flex w-full flex-col gap-6", wide ? "max-w-5xl" : "max-w-3xl")}>
          <h1 className="text-center text-h2 break-words">{title}</h1>
          <AdminNav current={current} accounts={accounts} />
          {children}
        </div>
      </main>
    </div>
  );
}
