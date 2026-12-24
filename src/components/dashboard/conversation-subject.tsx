import { useTranslations } from "next-intl";

import { Link } from "@/i18n/navigation";
import type { ConversationContext } from "@/lib/messaging/types";

/** « À propos de : … », sous le nom de la personne, avec un lien tant que la page est ouverte. */
export function ConversationSubject({ context }: { context: ConversationContext }) {
  const t = useTranslations("messaging.about");
  const text = context.label === null ? t(`${context.type}Gone`) : t(context.type, { name: context.label });
  const className = "basis-full text-caption break-words text-gray";

  if (!context.visible || context.label === null) {
    return (
      <p className={className} data-conversation-subject>
        {text}
      </p>
    );
  }
  return (
    <p className={className} data-conversation-subject>
      <Link
        href={{ pathname: context.type === "product" ? "/marketplace/[id]" : "/boutique/[id]", params: { id: context.id } }}
        prefetch={false}
        className="inline-flex min-h-12 items-center underline"
      >
        {text}
      </Link>
    </p>
  );
}
