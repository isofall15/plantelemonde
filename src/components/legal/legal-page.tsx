import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Alert } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import { MAIN_CONTENT_ID } from "@/constants/navigation";
import { LEGAL_UPDATED } from "@/constants/site";
import { formatDate } from "@/lib/utils/format";

export type LegalSection = { id: string; title: string; body: ReactNode };

/** Gabarit des pages légales : sobre, une section par sujet. */
export function LegalPage({
  title,
  sections,
  updated = LEGAL_UPDATED,
}: {
  title: string;
  sections: readonly LegalSection[];
  updated?: string;
}) {
  const t = useTranslations("legal");
  const locale = useLocale();

  return (
    <div className="page-ambiance flex flex-1 flex-col">
      <main id={MAIN_CONTENT_ID} tabIndex={-1} className="container-page flex flex-1 flex-col items-center gap-6 py-10 outline-none">
        <div className="flex w-full max-w-2xl flex-col gap-3">
          <h1 className="text-h1">{title}</h1>
          <p className="text-caption text-gray">{t("updated", { date: formatDate(updated, locale) })}</p>
        </div>
        <Alert variant="warning" title={t("draft")} className="w-full max-w-2xl" />
        <Card className="flex w-full max-w-2xl flex-col gap-8 p-5 md:p-8">
          {sections.map(({ id, title: heading, body }) => (
            <section key={id} aria-labelledby={id} className="flex flex-col gap-3">
              <h2 id={id} className="text-h3">
                {heading}
              </h2>
              <div className="flex flex-col gap-3 text-body">{body}</div>
            </section>
          ))}
        </Card>
      </main>
    </div>
  );
}
