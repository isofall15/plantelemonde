"use client";

import { MessageCircle } from "lucide-react";
import { useTranslations } from "next-intl";

import { useSignedInHint } from "@/components/auth/use-account";
import { WriteButton } from "@/components/dashboard/write-button";
import { ReportButton } from "@/components/plantations/report-button";
import { buttonVariants } from "@/components/ui/button";
import { features } from "@/constants/features";
import { reportWhatsappClick } from "@/lib/products/client";
import { whatsappUrl } from "@/lib/shops/contact";

type ContactButtonsProps = {
  productId: string;
  productName: string;
  shopName: string;
  /** Numéro au format E.164, lu dans la base. */
  whatsapp: string;
};

/** Les deux façons de joindre le vendeur d'un produit, et de quoi le signaler. */
export function ContactButtons({ productId, productName, shopName, whatsapp }: ContactButtonsProps) {
  const t = useTranslations("marketplace.contact");
  const signedIn = useSignedInHint();
  const link = whatsappUrl(whatsapp, t("whatsappMessage", { product: productName, shop: shopName }));
  const here = { pathname: "/marketplace/[id]", params: { id: productId } } as const;

  return (
    <section aria-label={t("title")} className="flex w-full flex-col gap-3 border-t border-border pt-4">
      {link && (
        <a
          href={link}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => reportWhatsappClick(productId)}
          className={buttonVariants({ size: "lg" })}
          data-contact-whatsapp
        >
          <MessageCircle aria-hidden className="size-6 shrink-0" />
          {t("whatsapp")}
        </a>
      )}
      {features.messaging && (
        <WriteButton
          recipient={{ name: shopName, avatar: null }}
          opening={{ product_id: productId }}
          here={here}
          label={t("chat")}
          variant="secondary"
          size="lg"
          className="w-full"
        />
      )}
      {features.social && (
        <div className="flex flex-wrap items-center justify-center gap-3">
          <ReportButton
            target="product"
            targetId={productId}
            here={here}
            message={t("reportLogin")}
            label={t("report")}
            signedIn={signedIn}
          />
        </div>
      )}
    </section>
  );
}
