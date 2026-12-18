import type { ReactNode } from "react";

type PageSectionProps = {
  /** Identifiant du titre, qui nomme la section. */
  id: string;
  title: string;
  subtitle?: string;
  children: ReactNode;
};

/** Une section d'une page publique : même espacement, même titre et même sous-titre partout. */
export function PageSection({ id, title, subtitle, children }: PageSectionProps) {
  return (
    <section aria-labelledby={id} data-section={id} className="section-y flex w-full flex-col items-center gap-8">
      <div className="flex max-w-2xl flex-col items-center gap-3 text-center">
        <span aria-hidden className="h-1 w-16 rounded-full bg-accent" />
        <h2 id={id} className="text-h2">
          {title}
        </h2>
        {subtitle && <p className="text-body text-gray">{subtitle}</p>}
      </div>
      {children}
    </section>
  );
}
