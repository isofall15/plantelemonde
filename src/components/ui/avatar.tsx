import { cn } from "@/lib/utils/cn";
import { getInitials } from "@/lib/utils/initials";

const sizes = {
  48: "size-12 text-button",
  64: "size-16 text-h3",
  96: "size-24 text-h2",
} as const;

type AvatarProps = {
  /** Nom de la personne : sert de texte alternatif et fournit les initiales. */
  name: string;
  src?: string;
  size?: keyof typeof sizes;
  className?: string;
};

export function Avatar({ name, src, size = 48, className }: AvatarProps) {
  const classes = cn(
    "inline-flex aspect-square shrink-0 items-center justify-center rounded-full border border-border bg-primary-soft text-primary",
    sizes[size],
    className,
  );

  if (src) {
    return (
      <img
        src={src}
        alt={name}
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        className={cn(classes, "object-cover")}
      />
    );
  }

  return (
    <span role="img" aria-label={name} className={classes}>
      <span aria-hidden>{getInitials(name)}</span>
    </span>
  );
}
