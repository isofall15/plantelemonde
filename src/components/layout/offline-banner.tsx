import { CloudOff } from "lucide-react";

type OfflineBannerProps = {
  offline: boolean;
  message: string;
};

/**
 * Bandeau « hors ligne ». La galerie et la carte en montrent un avec leur propre message ;
 * ailleurs, c'est `PwaShell` qui l'affiche.
 */
export function OfflineBanner({ offline, message }: OfflineBannerProps) {
  // La région reste dans la page : un lecteur d'écran n'annonce pas une région qui apparaît déjà remplie.
  return (
    <div role="status" data-offline-banner>
      {offline && (
        <p className="flex max-w-none items-center justify-center gap-3 bg-accent-soft px-4 py-3 text-body text-dark">
          <CloudOff aria-hidden className="size-6 shrink-0" />
          {message}
        </p>
      )}
    </div>
  );
}
