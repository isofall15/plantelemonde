import { useTranslations } from "next-intl";

import { ClientMessages } from "@/components/layout/client-messages";
import { WriteButton } from "@/components/dashboard/write-button";

type ShopChatProps = { shopId: string; shopName: string };

/** « Contacter par chat » sur la page d'une boutique : ouvre une conversation avec son vendeur. */
export function ShopChat({ shopId, shopName }: ShopChatProps) {
  const t = useTranslations("marketplace.shop");

  return (
    <ClientMessages namespaces={["messaging.anonymous", "messaging.new", "messaging.input", "messaging.errors"]}>
      <WriteButton
        recipient={{ name: shopName, avatar: null }}
        opening={{ shop_id: shopId }}
        here={{ pathname: "/boutique/[id]", params: { id: shopId } }}
        label={t("chat")}
        variant="secondary"
        size="lg"
        className="w-full"
      />
    </ClientMessages>
  );
}
