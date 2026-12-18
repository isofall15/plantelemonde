"use client";

import { ChevronDown, LayoutDashboard, LogOut } from "lucide-react";
import { useLocale } from "next-intl";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { Alert } from "@/components/ui/alert";
import { Avatar } from "@/components/ui/avatar";
import { Button, buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/locales";
import { clearLocalData } from "@/lib/auth/local-data";
import { localizedPath } from "@/lib/auth/private-paths";
import { unsentCount } from "@/lib/offline/events";
import { cn } from "@/lib/utils/cn";
import { logOutAction } from "@/services/auth/actions";

import { useAccount } from "./use-account";
import { useSubmission } from "./use-submission";

export type AccountLabels = {
  /** Nom du menu quand le prénom n'est pas connu. */
  menu: string;
  dashboard: string;
  logOut: string;
  logOutFailed: string;
  /** Avertissement quand des arbres ne sont pas encore envoyés, et ses deux réponses. */
  unsent: string;
  leave: string;
  stay: string;
};

type AccountAreaProps = {
  labels: AccountLabels;
  /** `header` : un bouton qui déroule ses entrées. `list` : les entrées à plat, pour le menu mobile. */
  variant: "header" | "list";
  /** Les liens montrés aux visiteurs, rendus par le serveur. */
  children: ReactNode;
};

const entry =
  "flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-md px-3 text-button text-dark no-underline transition-colors hover:bg-primary-soft";

function Entries({ labels }: { labels: AccountLabels }) {
  const locale = useLocale() as Locale;
  const { failure, submit } = useSubmission();
  const [warning, setWarning] = useState(false);

  async function logOut() {
    await submit(async () => {
      const result = await logOutAction({ locale });
      if (result.ok) await clearLocalData();
      return result;
    });
  }

  return (
    <>
      {/* Lien ordinaire : l'espace personnel est rendu à chaque requête, rien à précharger. */}
      <a href={localizedPath("/dashboard", locale)} className={entry}>
        <LayoutDashboard aria-hidden className="size-6 shrink-0 text-primary" />
        {labels.dashboard}
      </a>
      {warning ? (
        <div role="alert" className="flex flex-col gap-2 rounded-md bg-accent-soft p-3">
          <p className="text-body text-dark">{labels.unsent}</p>
          <Button variant="secondary" onClick={logOut}>
            {labels.leave}
          </Button>
          <Button onClick={() => setWarning(false)}>{labels.stay}</Button>
        </div>
      ) : (
        // La déconnexion efface aussi les arbres pas encore envoyés : on prévient d'abord.
        <button type="button" onClick={() => (unsentCount() > 0 ? setWarning(true) : void logOut())} className={entry}>
          <LogOut aria-hidden className="size-6 shrink-0 text-primary rtl:rotate-180" />
          {labels.logOut}
        </button>
      )}
      {failure && <Alert variant="error" title={labels.logOutFailed} />}
    </>
  );
}

function Dropdown({ name, labels }: { name: string; labels: AccountLabels }) {
  const details = useRef<HTMLDetailsElement>(null);

  // <details> ne se ferme ni à Échap ni à un clic ailleurs.
  useEffect(() => {
    const close = () => details.current?.removeAttribute("open");
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !details.current?.contains(event.target)) close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  return (
    <details ref={details} data-account-menu className="relative max-lg:hidden">
      <summary
        className={cn(buttonVariants({ variant: "secondary" }), "list-none rounded-full py-0 ps-0 pe-3 [&::-webkit-details-marker]:hidden")}
      >
        <Avatar name={name} className="border-0" />
        <span className="max-w-32 truncate">{name}</span>
        <ChevronDown aria-hidden className="size-5 shrink-0" />
      </summary>
      <div className="absolute end-0 z-50 mt-2 flex w-64 flex-col gap-1 rounded-lg border border-border bg-surface p-2 shadow-modal">
        <Entries labels={labels} />
      </div>
    </details>
  );
}

/**
 * La place du compte dans la navigation : les liens « Connexion » et « Inscription » pour un
 * visiteur, l'espace personnel et la déconnexion pour une personne connectée.
 */
export function AccountArea({ labels, variant, children }: AccountAreaProps) {
  const account = useAccount();
  if (!account) return children;

  const name = account.firstName ?? labels.menu;
  if (variant === "header") return <Dropdown name={name} labels={labels} />;

  return (
    <div className="flex flex-col gap-1 border-t pt-4">
      <p className="flex items-center gap-3 px-3 text-button text-dark">
        <Avatar name={name} />
        <span className="min-w-0 truncate">{name}</span>
      </p>
      <Entries labels={labels} />
    </div>
  );
}
