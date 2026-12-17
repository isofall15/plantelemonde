import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/** Une information d'une fiche : son pictogramme, son nom, sa valeur. À placer dans une liste. */
export function Fact({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) {
  return (
    <li className="flex items-center gap-3 py-3">
      <span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
        <Icon className="size-6" />
      </span>
      <div className="flex min-w-0 flex-col">
        <span className="text-caption text-gray">{label}</span>
        <span className="text-body break-words whitespace-pre-line text-dark">{children}</span>
      </div>
    </li>
  );
}
