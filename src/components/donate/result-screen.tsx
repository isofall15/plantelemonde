import { Link2Off } from "lucide-react";
import { useTranslations } from "next-intl";

import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { MAIN_CONTENT_ID } from "@/constants/navigation";
import { Link } from "@/i18n/navigation";
import type { DonationView } from "@/services/payments/read";

import { DonateMessages } from "./donate-messages";
import { DonationResult } from "./donation-result";

type ResultScreenProps = {
  /** `null` : référence inconnue, ou lien périmé. */
  donation: DonationView | null;
  token: string | undefined;
};

/** La page où SasPay renvoie après le paiement. Rien de l'adresse n'y vaut confirmation. */
export function ResultScreen({ donation, token }: ResultScreenProps) {
  const t = useTranslations("donate.result");

  return (
    <div className="page-ambiance flex flex-1 flex-col">
      <main id={MAIN_CONTENT_ID} tabIndex={-1} className="container-page flex flex-1 flex-col items-center py-10 outline-none">
        <Card className="flex w-full max-w-xl flex-col items-center gap-6 p-6 md:p-8">
          <h1 className="text-h2 text-center">{t("pageTitle")}</h1>
          {donation ? (
            <DonateMessages>
              <DonationResult txRef={donation.txRef} token={token} initial={donation.status} />
            </DonateMessages>
          ) : (
            <div className="flex flex-col items-center gap-4 text-center">
              <Link2Off aria-hidden className="size-16 text-gray" />
              <p className="text-h3">{t("unknown")}</p>
              <Link href="/sponsoring" prefetch={false} className={buttonVariants({ size: "lg" })}>
                {t("retry")}
              </Link>
            </div>
          )}
        </Card>
      </main>
    </div>
  );
}
