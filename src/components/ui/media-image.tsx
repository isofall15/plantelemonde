"use client";

type MediaImageProps = {
  src: string;
  srcSet: string | undefined;
  sizes: string | undefined;
  /** Déjà vérifié non vide par `MediaFrame`. */
  alt: string;
  width: number;
  height: number;
  className: string;
};

/**
 * L'image prioritaire d'un `MediaFrame`, rendue côté navigateur et dans le HTML de la page, jamais
 * dans la réponse « RSC » du serveur. Quand le navigateur anticipe un lien, il lit cette réponse,
 * et React y annonce comme « à précharger » toute image non différée d'un composant serveur : la
 * photo en tête de la galerie serait alors téléchargée depuis n'importe quelle page qui y mène.
 * Dans le HTML de la page elle-même, l'annonce reste faite, et c'est elle qu'on veut.
 */
export function MediaImage({ src, srcSet, sizes, alt, width, height, className }: MediaImageProps) {
  return (
    <img
      src={src}
      srcSet={srcSet}
      sizes={sizes}
      alt={alt}
      width={width}
      height={height}
      loading="eager"
      decoding="auto"
      fetchPriority="high"
      className={className}
    />
  );
}
