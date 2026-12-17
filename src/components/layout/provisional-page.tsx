import type { ReactNode } from "react";

import { MAIN_CONTENT_ID } from "@/constants/navigation";
import { cn } from "@/lib/utils/cn";

import { SiteLogo } from "./site-logo";

type ProvisionalPageProps = {
  title: ReactNode;
  /** Phrase mise en avant, sous le titre. */
  lead: string;
  /** Phrase secondaire, sous un filet doré. */
  note?: string;
  /** Ce qui illustre la page. Par défaut, l'emblème du logo. */
  visual?: ReactNode;
  /** Action proposée sous le texte, en général un lien habillé en bouton. */
  action?: ReactNode;
  /** Paysage en bas de page. Les pages de travail restent sobres (docs/DESIGN.md, section 10). */
  scenery?: boolean;
  /** Ce qui suit, une fois la page défilée. Le texte occupe alors tout le premier écran. */
  below?: ReactNode;
};

// Gabarit des pages en attente de leur contenu définitif, de la page introuvable
// et de la page d'erreur. L'en-tête et le pied de page viennent du layout.
export function ProvisionalPage({
  title,
  lead,
  note,
  visual = <SiteLogo />,
  action,
  scenery = true,
  below,
}: ProvisionalPageProps) {
  const content = (
    <>
      {visual}
      <h1 className="mt-6 text-h1">{title}</h1>
      <p className="mt-3 text-h3 text-primary">{lead}</p>
      {note && (
        <>
          <span aria-hidden className="mt-6 h-1 w-16 rounded-full bg-accent" />
          <p className="mt-6 text-body text-gray">{note}</p>
        </>
      )}
      {action && <div className="mt-8 flex flex-col items-center gap-3">{action}</div>}
    </>
  );

  return (
    <div className="page-ambiance flex flex-1 flex-col">
      <main
        id={MAIN_CONTENT_ID}
        tabIndex={-1}
        className={cn(
          "container-page flex flex-1 flex-col items-center outline-none motion-safe:animate-rise",
          !below && "justify-center py-12 text-center",
        )}
      >
        {below ? (
          <>
            <div className="flex min-h-svh flex-col items-center justify-center py-12 text-center">{content}</div>
            {below}
          </>
        ) : (
          content
        )}
      </main>
      {scenery && <div aria-hidden className="scenery" />}
    </div>
  );
}
