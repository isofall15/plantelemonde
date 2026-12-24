import { Info, Sprout, Store } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { ClientMessages } from "@/components/layout/client-messages";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { MAIN_CONTENT_ID } from "@/constants/navigation";
import { Link } from "@/i18n/navigation";
import type { ProductCategory, ProductPage } from "@/lib/products/types";

import { ProductExplorer } from "./product-explorer";
import { ProductGrid } from "./product-grid";

type MarketplaceScreenProps = {
  /** La première page de produits, ou `null` si la base était injoignable au build. */
  page: ProductPage | null;
  categories: ProductCategory[];
};

/** La marketplace : le rappel de ce qui s'y vend, la recherche, les filtres et la grille. */
export async function MarketplaceScreen({ page, categories }: MarketplaceScreenProps) {
  const t = await getTranslations("marketplace.list");

  return (
    <div className="page-ambiance flex flex-1 flex-col">
      <main
        id={MAIN_CONTENT_ID}
        tabIndex={-1}
        className="container-page flex flex-1 flex-col gap-6 py-8 outline-none motion-safe:animate-rise"
      >
        <div className="flex flex-col gap-3">
          <h1 className="text-h1">{t("heading")}</h1>
          <p className="text-body text-gray">{t("intro")}</p>
          <p className="flex items-start gap-3 rounded-lg border border-border bg-primary-soft p-4 text-body text-dark" data-marketplace-rules>
            <Info aria-hidden className="size-6 shrink-0 text-primary" />
            {t("rules")}
          </p>
          <Link href="/dashboard/boutiques" prefetch={false} className={buttonVariants({ variant: "secondary", className: "self-start" })}>
            <Store aria-hidden className="size-5 shrink-0" />
            {t("myShops")}
          </Link>
        </div>

        <ClientMessages namespaces={["marketplace.list", "marketplace.filters", "marketplace.card"]}>
          <ProductExplorer categories={categories} serverCursor={page?.nextCursor ?? null}>
            {page === null ? (
              <Alert variant="warning" title={t("unavailable")} />
            ) : page.items.length === 0 ? (
              <EmptyState icon={Sprout} title={t("empty.none.title")} description={t("empty.none.description")} />
            ) : (
              <ProductGrid products={page.items} priority />
            )}
          </ProductExplorer>
        </ClientMessages>
      </main>
    </div>
  );
}
