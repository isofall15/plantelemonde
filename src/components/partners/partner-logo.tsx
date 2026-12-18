import { MediaFrame } from "@/components/ui/media-frame";
import type { Partner } from "@/lib/partners/types";

/**
 * Le logo d'un partenaire, toujours dans le même cadre et montré en entier. Sans logo, son nom tient
 * la place. `decorative` : le nom est déjà écrit à côté, l'image n'a rien à ajouter.
 */
export function PartnerLogo({ partner, decorative = false }: { partner: Partner; decorative?: boolean }) {
  return partner.logo ? (
    <div {...(decorative ? { "aria-hidden": true } : {})}>
      <MediaFrame src={partner.logo} alt={partner.name} ratio="4/3" width={400} height={300} fit="contain" className="bg-surface" />
    </div>
  ) : (
    <p
      {...(decorative ? { "aria-hidden": true } : {})}
      className="flex aspect-4/3 w-full items-center justify-center rounded-lg border border-border bg-primary-soft p-3 text-center text-button break-words text-primary"
    >
      {partner.name}
    </p>
  );
}
