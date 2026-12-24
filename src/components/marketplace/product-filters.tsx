"use client";

import { ChevronDown, Search, SlidersHorizontal, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { currencyCodes, DEFAULT_CURRENCY, productLimits, productSorts } from "@/constants/products";
import { fetchCountries } from "@/lib/map/client";
import { activeFilters, cleanText, noProductFilters, type ProductFilterValues } from "@/lib/products/filters";
import { parsePrice } from "@/lib/products/price";
import type { ProductCategory } from "@/lib/products/types";

import { CategorySelect } from "./category-select";

type ProductFiltersProps = {
  value: ProductFilterValues;
  onChange: (value: ProductFilterValues) => void;
  categories: readonly ProductCategory[];
};

type Country = { code: string; name: string };

/** Les noms des pays ne sont demandés qu'à l'ouverture des filtres : rien pour qui ne filtre pas. */
function useCountries(locale: string, wanted: boolean): readonly Country[] {
  const [countries, setCountries] = useState<readonly Country[]>([]);
  useEffect(() => {
    if (!wanted) return;
    const controller = new AbortController();
    fetchCountries(locale, controller.signal).then(
      (list) => setCountries(list.countries),
      () => {},
    );
    return () => controller.abort();
  }, [locale, wanted]);
  return countries;
}

/**
 * La recherche et les filtres de la marketplace. Une liste choisie s'applique tout de suite ; un
 * texte, à la validation seulement : sur une connexion lente, une requête par lettre ralentirait.
 */
export function ProductFilters({ value, onChange, categories }: ProductFiltersProps) {
  const t = useTranslations("marketplace.filters");
  const locale = useLocale();
  const id = useId();
  const [opened, setOpened] = useState(false);
  const countries = useCountries(locale, opened);
  const active = activeFilters(value);

  const field = (form: HTMLFormElement, name: string) => String(new FormData(form).get(name) ?? "");

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onChange({ ...value, q: cleanText(field(event.currentTarget, "q"), productLimits.searchMax) });
  }

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    onChange({
      ...value,
      city: cleanText(field(form, "city"), productLimits.cityMax),
      min: parsePrice(field(form, "min")),
      max: parsePrice(field(form, "max")),
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <form role="search" onSubmit={search} className="flex flex-col gap-2" data-product-search>
        <Label htmlFor={`${id}-q`}>{t("search.label")}</Label>
        <div className="flex gap-2">
          {/* La clé remet le champ à jour quand les filtres sont effacés ailleurs. */}
          <Input
            key={value.q}
            id={`${id}-q`}
            name="q"
            type="search"
            defaultValue={value.q}
            maxLength={productLimits.searchMax}
            autoComplete="off"
            enterKeyHint="search"
            placeholder={t("search.placeholder")}
            className="min-w-0"
          />
          <Button type="submit" className="px-4" aria-label={t("search.submit")}>
            <Search aria-hidden className="size-6" />
          </Button>
        </div>
      </form>

      <details
        className="group rounded-lg border border-border bg-surface"
        onToggle={(event) => event.currentTarget.open && setOpened(true)}
        data-product-filters
      >
        <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 rounded-lg p-3 [&::-webkit-details-marker]:hidden">
          <SlidersHorizontal aria-hidden className="size-6 shrink-0 text-primary" />
          <span className="text-button">{t("title")}</span>
          {active > 0 && (
            <span className="rounded-full bg-accent-soft px-3 py-1 text-caption text-dark">
              {t("active", { count: active })}
            </span>
          )}
          <ChevronDown aria-hidden className="ms-auto size-6 shrink-0 text-primary transition-transform group-open:rotate-180" />
        </summary>
        <div className="grid gap-4 p-3 pt-1 md:grid-cols-2 lg:grid-cols-3">
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-category`}>{t("category")}</Label>
            <CategorySelect
              id={`${id}-category`}
              categories={categories}
              emptyLabel={t("anyCategory")}
              value={value.category ?? ""}
              onChange={(event) => onChange({ ...value, category: Number(event.target.value) || null })}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-country`}>{t("country")}</Label>
            <Select
              id={`${id}-country`}
              value={value.country ?? ""}
              onChange={(event) => onChange({ ...value, country: event.target.value || null })}
            >
              <option value="">{t("anyCountry")}</option>
              {/* Le pays venu d'un lien partagé est proposé même avant l'arrivée de la liste. */}
              {value.country && !countries.some(({ code }) => code === value.country) && (
                <option value={value.country}>{value.country}</option>
              )}
              {countries.map(({ code, name }) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-sort`}>{t("sort")}</Label>
            <Select
              id={`${id}-sort`}
              value={value.sort}
              onChange={(event) =>
                onChange({ ...value, sort: productSorts.find((sort) => sort === event.target.value) ?? "new" })
              }
            >
              {productSorts.map((sort) => (
                <option key={sort} value={sort}>
                  {t(`sorts.${sort}`)}
                </option>
              ))}
            </Select>
          </div>

          <form onSubmit={apply} className="grid gap-4 md:col-span-2 md:grid-cols-2 lg:col-span-3 lg:grid-cols-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor={`${id}-city`}>{t("city")}</Label>
              <Input key={value.city} id={`${id}-city`} name="city" defaultValue={value.city} maxLength={productLimits.cityMax} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor={`${id}-currency`}>{t("currency")}</Label>
              <Select
                id={`${id}-currency`}
                value={value.currency ?? DEFAULT_CURRENCY}
                onChange={(event) =>
                  onChange({ ...value, currency: currencyCodes.find((code) => code === event.target.value) ?? null })
                }
              >
                {currencyCodes.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor={`${id}-min`}>{t("min")}</Label>
              <Input key={value.min ?? ""} id={`${id}-min`} name="min" inputMode="decimal" defaultValue={value.min ?? ""} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor={`${id}-max`}>{t("max")}</Label>
              <Input key={value.max ?? ""} id={`${id}-max`} name="max" inputMode="decimal" defaultValue={value.max ?? ""} />
            </div>
            <p className="text-caption text-gray md:col-span-2 lg:col-span-4">{t("priceNote")}</p>
            <div className="md:col-span-2 lg:col-span-4">
              <Button type="submit" variant="secondary">
                {t("apply")}
              </Button>
            </div>
          </form>

          {active > 0 && (
            <div className="md:col-span-2 lg:col-span-3">
              <Button variant="ghost" icon={X} onClick={() => onChange(noProductFilters)}>
                {t("reset")}
              </Button>
            </div>
          )}
        </div>
      </details>
    </div>
  );
}
