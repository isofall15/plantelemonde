import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

type EmptyStateProps = {
  icon: LucideIcon;
  title: ReactNode;
  description?: ReactNode;
  /** Action proposée, en général un `Button`. */
  action?: ReactNode;
};

export function EmptyState({ icon: Icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center gap-4 text-center">
      <span className="flex size-20 items-center justify-center rounded-full bg-primary-soft text-primary">
        <Icon aria-hidden className="size-10" />
      </span>
      <h3 className="text-h3">{title}</h3>
      {description && <p className="text-body text-gray">{description}</p>}
      {action}
    </div>
  );
}
