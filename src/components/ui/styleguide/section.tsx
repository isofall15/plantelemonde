import type { ReactNode } from "react";

type SectionProps = {
  id: string;
  title: string;
  description?: ReactNode;
  children: ReactNode;
};

export function Section({ id, title, description, children }: SectionProps) {
  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h2 id={`${id}-title`} className="text-h2">
          {title}
        </h2>
        {description && <p className="text-body text-gray">{description}</p>}
      </div>
      {children}
    </section>
  );
}
