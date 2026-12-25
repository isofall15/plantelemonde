import { useTranslations } from "next-intl";
import type { ComponentProps, ReactNode } from "react";

import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { MediaFrame } from "@/components/ui/media-frame";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils/cn";

type Href = ComponentProps<typeof Link>["href"];

/** Les vues d'une liste : des liens, sans JavaScript. */
export function FilterTabs({ label, items }: { label: string; items: { href: Href; text: string; active: boolean }[] }) {
  return (
    <nav aria-label={label}>
      <ul className="flex flex-wrap justify-center gap-2">
        {items.map((item) => (
          <li key={item.text}>
            <Link
              href={item.href}
              prefetch={false}
              aria-current={item.active ? "page" : undefined}
              className={cn(buttonVariants({ variant: item.active ? "primary" : "secondary" }), "px-4")}
            >
              {item.text}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Une fiche d'une liste : un titre, des lignes, une image au besoin, puis les gestes. */
export function RecordCard({
  title,
  badges,
  lines,
  image,
  children,
}: {
  title: string;
  badges?: ReactNode;
  lines?: (string | null | undefined)[];
  image?: string | null | undefined;
  children?: ReactNode;
}) {
  return (
    <li>
      <Card className="flex flex-col gap-3 p-4">
        <div className="flex items-start gap-4">
          {image && <MediaFrame src={image} alt={title} ratio="1/1" width={80} height={80} className="w-20 shrink-0 rounded-md" />}
          <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
            <h2 className="text-h3 break-words">{title}</h2>
            {badges && <div className="flex flex-wrap gap-2">{badges}</div>}
            {lines?.map(
              (line, index) =>
                line && (
                  <p key={index} className="max-w-full text-caption break-words whitespace-pre-line text-gray">
                    {line}
                  </p>
                ),
            )}
          </div>
        </div>
        {children && <div className="flex flex-wrap items-start gap-2">{children}</div>}
      </Card>
    </li>
  );
}

/** La liste, ou ce qu'on dit quand elle est vide, et le lien vers la suite. */
export function RecordList({ empty, count, next, children }: { empty: string; count: number; next: Href | null; children: ReactNode }) {
  const t = useTranslations("admin.form");

  if (count === 0) {
    return <p className="text-center text-body text-gray">{empty}</p>;
  }
  return (
    <>
      <ul className="flex flex-col gap-3">{children}</ul>
      {next && (
        <Link href={next} prefetch={false} className={cn(buttonVariants({ variant: "secondary" }), "self-center px-4")}>
          {t("next")}
        </Link>
      )}
    </>
  );
}

/** Un formulaire replié, ouvert au besoin : natif, sans JavaScript. */
export function Disclosure({ summary, children }: { summary: string; children: ReactNode }) {
  return (
    <details className="w-full rounded-lg border border-border bg-surface">
      <summary className="flex min-h-12 cursor-pointer items-center justify-center px-4 text-button text-primary">
        {summary}
      </summary>
      <div className="border-t border-border p-4">{children}</div>
    </details>
  );
}
