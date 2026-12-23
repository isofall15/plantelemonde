import { CalendarDays, Coins, Hash, TreeDeciduous, UserRound } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Card } from "@/components/ui/card";
import { Fact } from "@/components/ui/fact";
import { MAIN_CONTENT_ID } from "@/constants/navigation";
import { CONTACT, SITE_NAME } from "@/constants/site";
import { formatMoney, formatReceiptNumber } from "@/lib/payments/money";
import type { DonationView } from "@/services/payments/read";

import { PrintButton } from "./print-button";

/** Le reçu électronique, à lire à l'écran ou à imprimer. */
export function ReceiptScreen({ donation }: { donation: DonationView & { receipt: NonNullable<DonationView["receipt"]> } }) {
  const t = useTranslations("donate.receipt");
  const locale = useLocale();
  const { receipt } = donation;
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(new Date(receipt.issuedAt));

  return (
    <div className="page-ambiance flex flex-1 flex-col">
      <main id={MAIN_CONTENT_ID} tabIndex={-1} className="container-page flex flex-1 flex-col items-center gap-6 py-10 outline-none">
        <Card data-receipt className="flex w-full max-w-xl flex-col gap-4 p-6 md:p-8">
          <div className="flex items-center gap-3">
            <TreeDeciduous aria-hidden className="size-10 text-primary" />
            <div>
              <p className="text-button text-dark">{SITE_NAME}</p>
              <p className="flex flex-wrap gap-x-3 text-caption text-gray">
                <span>{CONTACT.email}</span>
                <span dir="ltr">{CONTACT.phone}</span>
              </p>
            </div>
          </div>
          <h1 className="text-h2">{t("title")}</h1>
          <ul className="flex flex-col divide-y divide-border">
            <Fact icon={Hash} label={t("number")}>
              {formatReceiptNumber(receipt.number, receipt.issuedAt)}
            </Fact>
            <Fact icon={CalendarDays} label={t("date")}>
              {date}
            </Fact>
            <Fact icon={Coins} label={t("amount")}>
              {formatMoney(donation.amountMinor, donation.currency, locale)}
            </Fact>
            <Fact icon={UserRound} label={t("donor")}>
              {donation.donorName}
            </Fact>
            <Fact icon={Hash} label={t("reference")}>
              {donation.txRef}
            </Fact>
          </ul>
          <p className="text-body text-primary">{t("thanks")}</p>
        </Card>
        <PrintButton label={t("print")} />
      </main>
    </div>
  );
}
