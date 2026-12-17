import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

type StatCardProps = {
  icon: LucideIcon;
  value: ReactNode;
  label: ReactNode;
};

/** Un chiffre clé : pictogramme, nombre, puis ce qu'il compte. À placer dans un `<dl>`. */
export function StatCard({ icon: Icon, value, label }: StatCardProps) {
  return (
    <div className="flex min-w-0 flex-col items-center gap-2 rounded-lg border border-border bg-surface px-1 py-4 text-center text-dark shadow-card">
      <dt className="order-last max-w-full text-caption break-words hyphens-auto text-gray">{label}</dt>
      <dd className="flex max-w-full flex-col items-center gap-2">
        <span aria-hidden className="flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary">
          <Icon className="size-7" />
        </span>
        <span className="max-w-full text-h3 break-words tabular-nums">{value}</span>
      </dd>
    </div>
  );
}
