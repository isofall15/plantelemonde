"use client";

import { CircleCheck, CircleX, Clock, CreditCard, LoaderCircle, TriangleAlert } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { subscriptionRules } from "@/constants/shops";
import { useRouter } from "@/i18n/navigation";
import { socialRequest as apiRequest, type SocialFailure } from "@/lib/social/client";
import { cn } from "@/lib/utils/cn";
import type { PaymentState } from "@/services/subscriptions/status";

type SubscriptionPanelProps = {
  shopId: string;
  /** Faux tant que SasPay n'est pas configuré. */
  open: boolean;
  /** Faux pour une boutique fermée, suspendue, ou dont le vendeur n'a plus d'arbre approuvé. */
  canPay: boolean;
  renewal: boolean;
  /** Référence du paiement dont la personne revient, lue dans l'adresse. */
  returned: string | null;
};

const views = {
  pending: { icon: LoaderCircle, color: "text-primary", text: "waiting" },
  active: { icon: CircleCheck, color: "text-success", text: "succeeded" },
  expired: { icon: CircleCheck, color: "text-success", text: "succeeded" },
  cancelled: { icon: CircleX, color: "text-error", text: "failed" },
  review: { icon: TriangleAlert, color: "text-accent", text: "review" },
} as const;

/** Payer un mois, et suivre le paiement au retour. Aucune confirmation ne vient d'ici. */
export function SubscriptionPanel({ shopId, open, canPay, renewal, returned }: SubscriptionPanelProps) {
  const t = useTranslations("dashboard.shops");
  const locale = useLocale();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<SocialFailure | null>(null);
  const [status, setStatus] = useState<PaymentState["status"] | null>(returned ? "pending" : null);
  const [tries, setTries] = useState(0);
  const waiting = returned !== null && status === "pending" && tries < subscriptionRules.pollTries;

  useEffect(() => {
    if (!waiting) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const query = new URLSearchParams({ ref: returned });
      void apiRequest<PaymentState>(`/api/shops/${shopId}/subscription?${query}`, { signal: controller.signal }).then(
        (result) => {
          if (controller.signal.aborted) return;
          if (result.ok) {
            setStatus(result.data.status);
            // Le reste de la page (statut, date, historique) est relu au serveur.
            if (result.data.status !== "pending") router.refresh();
          }
          setTries((count) => count + 1);
        },
      );
    }, subscriptionRules.pollMs);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [waiting, tries, returned, shopId, router]);

  async function pay() {
    setBusy(true);
    setFailure(null);
    const result = await apiRequest<{ checkoutUrl: string }>(`/api/shops/${shopId}/subscription`, {
      method: "POST",
      body: { locale },
    });
    if (result.ok) {
      window.location.assign(result.data.checkoutUrl);
      return;
    }
    setBusy(false);
    setFailure(result);
  }

  const explain = ({ code, retryAfterSeconds = 60 }: SocialFailure) => {
    if (code === "network") return t("errors.network");
    if (code === "TREE_REQUIRED") return t("errors.treeRequired");
    if (code === "FEATURE_CLOSED") return t("errors.closed");
    if (code === "RATE_LIMITED") return t("errors.rateLimited", { minutes: Math.max(1, Math.ceil(retryAfterSeconds / 60)) });
    return t("errors.generic");
  };

  const slow = status === "pending" && !waiting;
  const view = status ? views[status] : null;
  const Icon = slow ? Clock : view?.icon;

  return (
    <div className="flex flex-col gap-3">
      <div role="status" className="empty:hidden">
        {view && Icon && (
          <p className="flex items-start gap-3 text-body">
            <Icon aria-hidden className={cn("size-8 shrink-0", view.color, waiting && "motion-safe:animate-spin")} />
            {t(`subscription.${slow ? "slow" : view.text}`)}
          </p>
        )}
      </div>
      {failure && <Alert variant="error" title={explain(failure)} />}
      {!open ? (
        <p className="text-body text-gray">{t("subscription.soon")}</p>
      ) : (
        canPay && (
          <Button size="lg" icon={CreditCard} loading={busy} onClick={() => void pay()}>
            {renewal ? t("subscription.renew") : t("subscription.pay")}
          </Button>
        )
      )}
    </div>
  );
}
