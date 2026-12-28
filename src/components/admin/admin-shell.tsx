import {
  ChartColumn,
  Flag,
  Images,
  LayoutDashboard,
  MessageCircle,
  Newspaper,
  ScrollText,
  Settings,
  Store,
  Tag,
  TreeDeciduous,
  Users,
  Wallet,
} from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { features } from "@/constants/features";
import { MAIN_CONTENT_ID } from "@/constants/navigation";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils/cn";

// `admin` : réservée aux administrateurs. `social` : absente quand le réseau social est fermé.
const sections = [
  { id: "overview", href: "/admin", icon: LayoutDashboard },
  { id: "trees", href: "/admin/plantations", icon: TreeDeciduous },
  { id: "reports", href: "/admin/signalements", icon: Flag, social: true },
  { id: "comments", href: "/admin/commentaires", icon: MessageCircle, social: true },
  { id: "gallery", href: "/admin/galerie", icon: Images },
  { id: "shops", href: "/admin/boutiques", icon: Store },
  { id: "products", href: "/admin/produits", icon: Tag },
  { id: "accounts", href: "/admin/utilisateurs", icon: Users, admin: true },
  { id: "content", href: "/admin/contenus", icon: Newspaper, admin: true },
  { id: "finances", href: "/admin/finances", icon: Wallet, admin: true },
  { id: "visits", href: "/admin/frequentation", icon: ChartColumn, admin: true },
  { id: "journal", href: "/admin/journal", icon: ScrollText, admin: true },
  { id: "settings", href: "/admin/parametres", icon: Settings, admin: true },
] as const;

export type AdminSection = (typeof sections)[number]["id"];

function AdminNav({ current, admin }: { current: AdminSection; admin: boolean }) {
  const t = useTranslations("admin.nav");
  const shown = sections.filter(
    (section) => (admin || !("admin" in section)) && (features.social || !("social" in section)),
  );

  return (
    <nav aria-label={t("label")}>
      <ul className="grid grid-cols-3 gap-1 rounded-xl border border-border bg-surface p-1 shadow-card sm:grid-cols-4 lg:grid-cols-6">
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
  /** Montre aussi les entrées réservées aux administrateurs. */
  admin: boolean;
  /** Pour une page à deux colonnes sur grand écran. */
  wide?: boolean;
  children: ReactNode;
};

/** Gabarit des pages de l'administration : le titre, les entrées, puis le contenu. */
export function AdminShell({ title, current, admin, wide = false, children }: AdminShellProps) {
  return (
    <div className="page-ambiance flex flex-1 flex-col">
      <main
        id={MAIN_CONTENT_ID}
        tabIndex={-1}
        className="container-page flex flex-1 flex-col items-center py-6 outline-none md:py-10"
      >
        <div className={cn("flex w-full flex-col gap-6", wide ? "max-w-5xl" : "max-w-3xl")}>
          <h1 className="text-center text-h2 break-words">{title}</h1>
          <AdminNav current={current} admin={admin} />
          {children}
        </div>
      </main>
    </div>
  );
}
