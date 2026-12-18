import { cn } from "@/lib/utils/cn";

import { MediaImage } from "./media-image";

const ratioClasses = {
  "1/1": "aspect-square",
  "4/3": "aspect-4/3",
  "16/9": "aspect-video",
} as const;

type MediaFrameProps = {
  src: string;
  /** Obligatoire et non vide : décrit l'image pour qui ne la voit pas. */
  alt: string;
  ratio: keyof typeof ratioClasses;
  /** Dimensions intrinsèques du fichier `src`, en pixels. */
  width: number;
  height: number;
  /** Déclinaisons de la même image, pour composer le `srcset`. */
  variants?: readonly { src: string; width: number }[];
  sizes?: string;
  /** Image principale de la page : chargée immédiatement et en priorité. */
  priority?: boolean;
  /** `contain` montre l'image entière, sans la recadrer. */
  fit?: "cover" | "contain";
  /**
   * Couleur de fond pendant le chargement, en `#rrggbb` : la couleur dominante de la photo. Une
   * autre forme est ignorée, la valeur finissant dans une propriété de style.
   */
  placeholderColor?: string | null;
  className?: string;
};

/** Unique façon d'afficher une image dans l'application (avec `Avatar` pour les portraits). */
export function MediaFrame({
  src,
  alt,
  ratio,
  width,
  height,
  variants,
  sizes,
  priority = false,
  fit = "cover",
  placeholderColor,
  className,
}: MediaFrameProps) {
  if (typeof alt !== "string" || alt.trim() === "") {
    throw new Error("MediaFrame : le texte alternatif (alt) est obligatoire.");
  }

  const srcSet = variants?.length
    ? variants.map((variant) => `${variant.src} ${variant.width}w`).join(", ")
    : undefined;

  const imageClass = cn("absolute inset-0 size-full", fit === "contain" ? "object-contain" : "object-cover");

  return (
    <div
      className={cn(
        "relative w-full overflow-hidden rounded-lg border border-border bg-primary-soft",
        ratioClasses[ratio],
        className,
      )}
      style={placeholderColor && /^#[0-9a-f]{6}$/i.test(placeholderColor) ? { backgroundColor: placeholderColor } : undefined}
    >
      {priority ? (
        <MediaImage
          src={src}
          srcSet={srcSet}
          sizes={srcSet ? sizes : undefined}
          alt={alt}
          width={width}
          height={height}
          className={imageClass}
        />
      ) : (
        <img
          src={src}
          srcSet={srcSet}
          sizes={srcSet ? sizes : undefined}
          alt={alt}
          width={width}
          height={height}
          loading="lazy"
          decoding="async"
          className={imageClass}
        />
      )}
    </div>
  );
}
