import { ArrowRight } from "lucide-react";

import { MapPreview } from "@/components/map/map-preview";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";

type MapSectionProps = {
  locale: string;
  title: string;
  open: string;
  label: string;
};

/** La carte mondiale miniature de l'accueil, avec le chemin vers la carte complète. */
export function MapSection({ locale, title, open, label }: MapSectionProps) {
  return (
    <section aria-labelledby="accueil-carte" className="flex w-full max-w-3xl flex-col items-center gap-6 pb-12 text-center">
      <h2 id="accueil-carte" className="text-h2">
        {title}
      </h2>
      <MapPreview locale={locale} label={label} />
      <Link href="/carte" prefetch={false} className={buttonVariants({ variant: "secondary" })}>
        {open}
        <ArrowRight aria-hidden className="size-5 shrink-0 rtl:rotate-180" />
      </Link>
    </section>
  );
}
