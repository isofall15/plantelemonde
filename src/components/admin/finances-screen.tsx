import { useLocale, useTranslations } from "next-intl";

import { ClientMessages } from "@/components/layout/client-messages";
import { formatMoney } from "@/lib/payments/money";
import { financeViews, type FinanceView } from "@/lib/validations/admin-tools";
import { formatDate } from "@/lib/utils/format";
import type { ExportKind } from "@/services/admin/exports";
import type { FinanceRow } from "@/services/admin/finances";
import type { Page } from "@/services/admin/list";
import { recordRefundAction } from "@/services/admin/content-actions";

import { AdminForm, type Field } from "./admin-form";
import { AdminShell } from "./admin-shell";
import { ExportButton } from "./export-button";
import { Disclosure, FilterTabs, RecordCard, RecordList } from "./list-parts";

const exportsByView: Partial<Record<FinanceView, ExportKind>> = {
  sponsoring: "donations",
  abonnements: "subscriptions",
  paiements: "transactions",
};

const statuses = ["pending", "succeeded", "failed", "cancelled", "refunded", "anomaly", "active", "expired"] as const;
type Status = (typeof statuses)[number];
const isStatus = (value: string): value is Status => (statuses as readonly string[]).includes(value);

type FinancesScreenProps = { page: Page<FinanceRow>; view: FinanceView };

/** Les sponsorings, abonnements, paiements et remboursements. Aucun argent n'est déplacé depuis ces pages. */
export function FinancesScreen({ page, view }: FinancesScreenProps) {
  const t = useTranslations("admin.finances");
  const locale = useLocale();
  const href = (vue: FinanceView, suite?: string) => ({
    pathname: "/admin/finances" as const,
    query: { vue, ...(suite ? { suite } : {}) },
  });
  const exported = exportsByView[view];

  const refundFields: Field[] = [
    { name: "amount", kind: "text", label: t("refund.amount"), required: true, maxLength: 20 },
    { name: "reference", kind: "text", label: t("refund.reference"), hint: t("refund.referenceHint"), required: true, maxLength: 100 },
    { name: "reason", kind: "textarea", label: t("refund.reason"), required: true, maxLength: 500 },
  ];

  return (
    <AdminShell title={t("title")} current="finances" admin>
      <FilterTabs
        label={t("title")}
        items={financeViews.map((vue) => ({ href: href(vue), text: t(`views.${vue}`), active: view === vue }))}
      />
      <ClientMessages namespaces={["admin"]}>
        {exported && <ExportButton kind={exported} />}
        <RecordList empty={t("empty")} count={page.items.length} next={page.nextCursor ? href(view, page.nextCursor) : null}>
          {page.items.map((row) => (
            <RecordCard
              key={row.id}
              title={formatMoney(row.amountMinor, row.currency, locale)}
              badges={<span className="rounded-sm bg-primary-soft px-3 py-1 text-caption text-primary">{isStatus(row.status) ? t(`status.${row.status}`) : row.status}</span>}
              lines={[row.label, ...row.details, formatDate(row.createdAt, locale, { dateStyle: "medium", timeStyle: "short" })]}
            >
              {row.refundable && (
                <Disclosure summary={t("refund.title")}>
                  <p className="pb-3 text-caption text-gray">{t("refund.text")}</p>
                  <AdminForm
                    fields={refundFields}
                    initial={{ amount: "", reference: "", reason: "" }}
                    fixed={{ transactionId: row.id, currency: row.currency }}
                    action={recordRefundAction}
                    submitLabel={t("refund.submit")}
                    success={t("refund.done")}
                    reset
                  />
                </Disclosure>
              )}
            </RecordCard>
          ))}
        </RecordList>
      </ClientMessages>
    </AdminShell>
  );
}
