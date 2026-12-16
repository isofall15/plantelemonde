import { CloudOff } from "lucide-react";

type OfflineBannerProps = {
  offline: boolean;
  message: string;
};

/**
 * Bandeau « hors ligne ». Squelette : il n'est pas encore monté dans le layout.
 * Le Prompt 16 le branchera sur l'état réel du réseau.
 */
export function OfflineBanner({ offline, message }: OfflineBannerProps) {
  // La région reste dans la page : un lecteur d'écran n'annonce pas une région qui apparaît déjà remplie.
  return (
    <div role="status">
      {offline && (
        <p className="flex max-w-none items-center justify-center gap-3 bg-accent-soft px-4 py-3 text-body text-dark">
          <CloudOff aria-hidden className="size-6 shrink-0" />
          {message}
        </p>
      )}
    </div>
  );
}
