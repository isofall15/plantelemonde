"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Check, CircleAlert, Store } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { useForm, useWatch, type Resolver } from "react-hook-form";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { currencyCodes, productLimits } from "@/constants/products";
import { useRouter } from "@/i18n/navigation";
import { preparePhoto } from "@/lib/offline/prepare-photo";
import type { ProductCategory } from "@/lib/products/types";
import { socialRequest as apiRequest, type SocialFailure } from "@/lib/social/client";
import {
  productFormSchema,
  productPublishFormSchema,
  type ProductFormValues,
  type ProductValidationKey,
} from "@/lib/validations/product";
import type { ShopCountry } from "@/services/shops/form";

import { CategorySelect } from "./category-select";
import { PhoneFields } from "./phone-fields";
import { ProductPhotosField } from "./product-photos-field";

type ProductFormProps = {
  shopId: string;
  categories: readonly ProductCategory[];
  countries: readonly ShopCountry[];
  initial: ProductFormValues;
  /** Le produit corrigé et ses photos ; absent pour une publication. */
  product?: { id: string; photos: { id: string; url: string }[] };
};

type Values = ProductFormValues & { acceptsRules: boolean };

type NewPhoto = { key: string; blob: Blob; url: string };

const bounds: Partial<Record<keyof ProductFormValues, { min: number; max: number }>> = {
  name: { min: productLimits.nameMin, max: productLimits.nameMax },
  city: { min: 1, max: productLimits.cityMax },
  description: { min: 1, max: productLimits.descriptionMax },
};

/**
 * Publier ou corriger un produit. Les photos sont réduites par le téléphone avant de partir ; le
 * serveur revalide tout, les ré-encode et vérifie que le numéro existe.
 */
export function ProductForm({ shopId, categories, countries, initial, product }: ProductFormProps) {
  const t = useTranslations("dashboard.products");
  const router = useRouter();
  const [kept, setKept] = useState(product?.photos ?? []);
  const [added, setAdded] = useState<NewPhoto[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [failure, setFailure] = useState<SocialFailure | "photo" | null>(null);
  const [leaving, setLeaving] = useState(false);
  // L'indicatif suit le pays tant que la personne ne l'a pas choisi elle-même.
  const dialChosen = useRef(initial.phone !== "");
  const { control, register, handleSubmit, formState, setError, setValue } = useForm<Values>({
    resolver: zodResolver(product ? productFormSchema : productPublishFormSchema, undefined, {
      raw: true,
    }) as unknown as Resolver<Values>,
    defaultValues: { ...initial, acceptsRules: false },
  });
  const currency = useWatch({ control, name: "currency" });

  // Les adresses des aperçus sont rendues au navigateur quand la page est quittée.
  const previews = useRef<string[]>([]);
  useEffect(() => () => previews.current.forEach((url) => URL.revokeObjectURL(url)), []);

  async function add(file: File) {
    setFailure(null);
    setPreparing(true);
    const prepared = await preparePhoto(file);
    setPreparing(false);
    if (!prepared.ok) return setFailure("photo");
    const url = URL.createObjectURL(prepared.photo.blob);
    previews.current.push(url);
    setAdded((current) => [...current, { key: url, blob: prepared.photo.blob, url }]);
  }

  function remove(key: string) {
    setKept((current) => current.filter((photo) => photo.id !== key));
    setAdded((current) => current.filter((photo) => photo.key !== key));
  }

  const send = async ({ acceptsRules, ...values }: Values) => {
    setFailure(null);
    const form = new FormData();
    const removePhotos = (product?.photos ?? []).filter(({ id }) => !kept.some((photo) => photo.id === id));
    form.set(
      "data",
      JSON.stringify(
        product ? { ...values, removePhotos: removePhotos.map(({ id }) => id) } : { ...values, shopId, acceptsRules },
      ),
    );
    for (const photo of added) {
      form.append("photo", photo.blob, photo.blob.type === "image/jpeg" ? "photo.jpg" : "photo.webp");
    }

    const result = await apiRequest<{ id: string }>(product ? `/api/products/${product.id}` : "/api/products", {
      method: product ? "PATCH" : "POST",
      body: form,
    });
    if (!result.ok) {
      if (result.fields?.includes("body.phone")) setError("phone", { message: "phoneInvalid" });
      return setFailure(result);
    }
    // Le bouton reste bloqué jusqu'à la liste : un second envoi publierait le produit deux fois.
    setLeaving(true);
    router.replace({ pathname: "/dashboard/boutiques/[id]/produits", params: { id: shopId } });
    router.refresh();
  };

  const explain = (problem: SocialFailure | "photo") => {
    if (problem === "photo") return t("errors.photo");
    const { code, retryAfterSeconds = 60 } = problem;
    if (code === "network") return t("errors.network");
    if (code === "PRODUCT_LIMIT") return t("errors.limit", { max: productLimits.perShop });
    if (code === "SHOP_INACTIVE") return t("errors.inactive");
    if (code === "PAYLOAD_TOO_LARGE" || code === "UNSUPPORTED_MEDIA_TYPE" || problem.fields?.includes("photo")) {
      return t("errors.photo");
    }
    if (code === "RATE_LIMITED") return t("errors.rateLimited", { minutes: Math.max(1, Math.ceil(retryAfterSeconds / 60)) });
    return t("errors.generic");
  };

  const formatError = (field: keyof ProductFormValues) => (key: string) =>
    t(`validation.${key as ProductValidationKey}`, bounds[field] ?? { min: 0, max: 0 });

  const photos = [
    ...kept.map((photo) => ({ key: photo.id, url: photo.url })),
    ...added.map((photo) => ({ key: photo.key, url: photo.url })),
  ];
  const rulesError = formState.errors.acceptsRules !== undefined;

  return (
    <form method="post" noValidate onSubmit={(event) => void handleSubmit(send)(event)} className="flex flex-col gap-4">
      <ProductPhotosField photos={photos} preparing={preparing} onAdd={(file) => void add(file)} onRemove={remove} />

      <FormField control={control} name="name" label={t("fields.name")} formatError={formatError("name")}>
        {(field, attributes) => <Input {...field} {...attributes} autoComplete="off" className="min-h-14" />}
      </FormField>
      <div className="grid grid-cols-[1fr_8rem] items-start gap-2">
        <FormField control={control} name="price" label={t("fields.price")} formatError={formatError("price")}>
          {(field, attributes) => (
            <Input {...field} {...attributes} inputMode={currency === "XOF" ? "numeric" : "decimal"} autoComplete="off" className="min-h-14" />
          )}
        </FormField>
        <FormField control={control} name="currency" label={t("fields.currency")} formatError={formatError("currency")}>
          {(field, attributes) => (
            <Select {...field} {...attributes} className="min-h-14">
              {currencyCodes.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </Select>
          )}
        </FormField>
      </div>
      <FormField control={control} name="categoryId" label={t("fields.category")} formatError={formatError("categoryId")}>
        {(field, attributes) => (
          <CategorySelect {...field} {...attributes} categories={categories} emptyLabel={t("fields.categoryChoose")} />
        )}
      </FormField>
      <FormField control={control} name="description" label={t("fields.description")} formatError={formatError("description")}>
        {(field, attributes) => <Textarea {...field} {...attributes} />}
      </FormField>
      <FormField control={control} name="countryCode" label={t("fields.country")} formatError={formatError("countryCode")}>
        {(field, attributes) => (
          <Select
            {...field}
            {...attributes}
            autoComplete="country"
            onChange={(event) => {
              field.onChange(event);
              const dialCode = countries.find((country) => country.code === event.target.value)?.dialCode;
              if (dialCode && !dialChosen.current) setValue("dialCode", dialCode);
            }}
          >
            <option value="">{t("fields.countryChoose")}</option>
            {countries.map((country) => (
              <option key={country.code} value={country.code}>
                {country.name}
              </option>
            ))}
          </Select>
        )}
      </FormField>
      <FormField control={control} name="city" label={t("fields.city")} formatError={formatError("city")}>
        {(field, attributes) => <Input {...field} {...attributes} autoComplete="address-level2" className="min-h-14" />}
      </FormField>
      <PhoneFields
        control={control}
        countries={countries}
        labels={{ dialCode: t("fields.dialCode"), phone: t("fields.phone") }}
        formatError={formatError}
        onDialChosen={() => (dialChosen.current = true)}
      />
      <p className="-mt-2 text-caption text-gray">{t("fields.phoneHint")}</p>

      {!product && (
        <div className="flex flex-col gap-2">
          <label className="flex min-h-12 items-start gap-3 rounded-lg border border-border bg-primary-soft p-3 text-body text-dark">
            <input
              type="checkbox"
              className="mt-0.5 size-7 shrink-0 accent-primary"
              aria-invalid={rulesError}
              {...register("acceptsRules")}
            />
            <span>{t("fields.rules")}</span>
          </label>
          <div aria-live="polite" className="empty:-mt-2">
            {rulesError && (
              <p className="flex items-start gap-2 text-caption text-error-text">
                <CircleAlert aria-hidden className="size-5 shrink-0" />
                {t("validation.rulesRequired")}
              </p>
            )}
          </div>
        </div>
      )}

      <div aria-live="polite" className="empty:hidden">
        {failure && <Alert variant="error" title={explain(failure)} />}
      </div>
      <Button type="submit" size="lg" icon={product ? Check : Store} loading={formState.isSubmitting || leaving} disabled={preparing}>
        {product ? t("save") : t("create")}
      </Button>
    </form>
  );
}
