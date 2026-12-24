"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Camera, Check, Store } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { useForm } from "react-hook-form";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { MediaFrame } from "@/components/ui/media-frame";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { shopLimits } from "@/constants/shops";
import { useRouter } from "@/i18n/navigation";
import { socialRequest as apiRequest, type SocialFailure } from "@/lib/social/client";
import { squareLogo } from "@/lib/utils/avatar-image";
import { shopFormSchema, type ShopFormValues, type ShopValidationKey } from "@/lib/validations/shop";
import type { ShopCountry } from "@/services/shops/form";

type ShopFormProps = {
  countries: ShopCountry[];
  initial: ShopFormValues;
  /** La boutique corrigée ; absent pour une création. */
  shopId?: string;
  currentLogo?: string | null;
};

const bounds: Partial<Record<keyof ShopFormValues, { min: number; max: number }>> = {
  name: { min: shopLimits.nameMin, max: shopLimits.nameMax },
  address: { min: shopLimits.addressMin, max: shopLimits.addressMax },
  city: { min: 1, max: shopLimits.cityMax },
  description: { min: 1, max: shopLimits.descriptionMax },
};

/**
 * Créer ou corriger une boutique. Le navigateur prévient tout de suite ; le serveur revalide tout
 * et vérifie que le numéro existe.
 */
export function ShopForm({ countries, initial, shopId, currentLogo = null }: ShopFormProps) {
  const t = useTranslations("dashboard.shops");
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [logo, setLogo] = useState<{ blob: Blob; url: string } | null>(null);
  const [failure, setFailure] = useState<SocialFailure | "logo" | null>(null);
  const [saved, setSaved] = useState(false);
  const [leaving, setLeaving] = useState(false);
  // L'indicatif suit le pays tant que la personne ne l'a pas choisi elle-même.
  const dialChosen = useRef(shopId !== undefined);
  const { control, handleSubmit, formState, setError, setValue } = useForm<ShopFormValues>({
    resolver: zodResolver(shopFormSchema, undefined, { raw: true }),
    defaultValues: initial,
  });

  useEffect(() => () => void (logo && URL.revokeObjectURL(logo.url)), [logo]);

  const dialCodes = [...new Set(countries.flatMap((country) => country.dialCode ?? []))].sort(
    (left, right) => Number(left) - Number(right),
  );

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setFailure(null);
    const blob = await squareLogo(file);
    if (!blob) return setFailure("logo");
    setLogo({ blob, url: URL.createObjectURL(blob) });
  }

  const send = async (values: ShopFormValues) => {
    setFailure(null);
    setSaved(false);
    const form = new FormData();
    form.set("data", JSON.stringify(values));
    if (logo) form.set("logo", logo.blob, logo.blob.type === "image/jpeg" ? "logo.jpg" : "logo.webp");

    const result = await apiRequest<{ id: string }>(shopId ? `/api/shops/${shopId}` : "/api/shops", {
      method: shopId ? "PATCH" : "POST",
      body: form,
    });
    if (!result.ok) {
      if (result.fields?.includes("body.phone")) setError("phone", { message: "phoneInvalid" });
      return setFailure(result);
    }
    if (shopId) {
      setSaved(true);
      setLogo(null);
      router.refresh();
    } else {
      // Le bouton reste bloqué jusqu'à la page de la boutique : un second envoi en créerait une autre.
      setLeaving(true);
      router.replace({ pathname: "/dashboard/boutiques/[id]", params: { id: result.data.id } });
    }
  };

  const explain = (problem: SocialFailure | "logo") => {
    if (problem === "logo") return t("errors.logo");
    const { code, retryAfterSeconds = 60 } = problem;
    if (code === "network") return t("errors.network");
    if (code === "TREE_REQUIRED") return t("errors.treeRequired");
    if (code === "SHOP_LIMIT") return t("errors.limit", { max: shopLimits.perUser });
    if (code === "SHOP_LOCALITY_TAKEN") return t("errors.locality");
    if (code === "PAYLOAD_TOO_LARGE" || code === "UNSUPPORTED_MEDIA_TYPE" || problem.fields?.includes("photo")) {
      return t("errors.logo");
    }
    if (code === "RATE_LIMITED") return t("errors.rateLimited", { minutes: Math.max(1, Math.ceil(retryAfterSeconds / 60)) });
    return t("errors.generic");
  };

  const formatError = (field: keyof ShopFormValues) => (key: string) =>
    t(`validation.${key as ShopValidationKey}`, bounds[field] ?? { min: 0, max: 0 });

  const picture = logo?.url ?? currentLogo;

  return (
    <form method="post" noValidate onSubmit={(event) => void handleSubmit(send)(event)} className="flex flex-col gap-4">
      <div className="flex flex-col items-center gap-3">
        <span className="flex size-32 items-center justify-center overflow-hidden rounded-lg bg-primary-soft text-primary">
          {picture ? (
            <MediaFrame src={picture} alt={t("fields.logoAlt")} ratio="1/1" width={128} height={128} fit="contain" />
          ) : (
            <Store aria-hidden className="size-12" />
          )}
        </span>
        <p className="text-caption text-gray">{t("fields.logo")}</p>
        <Button variant="secondary" icon={Camera} className="px-4" onClick={() => fileInput.current?.click()}>
          {picture ? t("fields.changeLogo") : t("fields.chooseLogo")}
        </Button>
        <input ref={fileInput} type="file" accept="image/*" hidden onChange={(event) => void onFile(event)} />
      </div>

      <FormField control={control} name="name" label={t("fields.name")} formatError={formatError("name")}>
        {(field, attributes) => <Input {...field} {...attributes} autoComplete="organization" className="min-h-14" />}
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
      <FormField control={control} name="address" label={t("fields.address")} formatError={formatError("address")}>
        {(field, attributes) => <Input {...field} {...attributes} autoComplete="street-address" className="min-h-14" />}
      </FormField>

      <div className="grid grid-cols-[7rem_1fr] items-start gap-2">
        <FormField control={control} name="dialCode" label={t("fields.dialCode")} formatError={formatError("dialCode")}>
          {(field, attributes) => (
            <Select
              {...field}
              {...attributes}
              className="min-h-14 pe-10"
              onChange={(event) => {
                dialChosen.current = true;
                field.onChange(event);
              }}
            >
              {dialCodes.map((dialCode) => (
                <option key={dialCode} value={dialCode}>
                  {dialCode}
                </option>
              ))}
            </Select>
          )}
        </FormField>
        <FormField control={control} name="phone" label={t("fields.phone")} formatError={formatError("phone")}>
          {(field, attributes) => (
            <Input {...field} {...attributes} type="tel" inputMode="tel" autoComplete="tel-national" className="min-h-14" />
          )}
        </FormField>
      </div>
      <p className="-mt-2 text-caption text-gray">{t("fields.phoneHint")}</p>

      <div aria-live="polite" className="empty:hidden">
        {failure && <Alert variant="error" title={explain(failure)} />}
        {saved && <Alert variant="success" title={t("saved")} />}
      </div>
      <Button type="submit" size="lg" icon={shopId ? Check : Store} loading={formState.isSubmitting || leaving}>
        {shopId ? t("save") : t("create")}
      </Button>
    </form>
  );
}
