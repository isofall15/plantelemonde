import type { LucideIcon } from "lucide-react";

/** Grand pictogramme qui illustre une page, pour la reconnaître sans lire son titre. */
export function PageIcon({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span className="flex size-28 items-center justify-center rounded-full bg-primary-soft text-primary shadow-card">
      <Icon aria-hidden className="size-14" />
    </span>
  );
}
