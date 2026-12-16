"use client";

import type { ReactNode } from "react";

import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils/cn";
import { isActivePath } from "@/lib/utils/navigation";

type BottomNavItem = {
  href: "/" | "/carte" | "/planter" | "/galerie" | "/connexion";
  label: string;
  /** Pictogramme rendu par le serveur. */
  icon: ReactNode;
  /** L'action principale, plus grande, au centre. */
  featured?: boolean;
};

type BottomNavLinksProps = {
  label: string;
  items: readonly BottomNavItem[];
};

// L'état actif se voit à la couleur ET à la forme : une barre au-dessus et une pastille derrière
// le pictogramme ; pour l'action centrale, déjà pleine, un anneau.
function iconClasses(featured: boolean, active: boolean) {
  if (featured) {
    return cn(
      "-mt-6 size-14 bg-primary text-surface shadow-card ring-4",
      active ? "ring-primary-soft" : "ring-surface",
    );
  }
  return cn("h-8 w-14", active && "bg-primary-soft");
}

export function BottomNavLinks({ label, items }: BottomNavLinksProps) {
  const pathname = usePathname();

  return (
    <nav
      aria-label={label}
      data-site-chrome
      className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t bg-surface md:hidden"
    >
      <ul className="grid grid-cols-5">
        {items.map(({ href, label: itemLabel, icon, featured = false }) => {
          const active = isActivePath(pathname, href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex min-h-16 min-w-12 flex-col items-center justify-end gap-1 pb-2 text-caption no-underline",
                  active ? "font-semibold text-primary" : "text-gray",
                )}
              >
                {active && !featured && (
                  <span
                    aria-hidden
                    data-active-indicator
                    className="absolute inset-x-3 top-0 h-1 rounded-full bg-primary"
                  />
                )}
                <span
                  aria-hidden
                  className={cn("flex items-center justify-center rounded-full", iconClasses(featured, active))}
                >
                  {icon}
                </span>
                {itemLabel}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
