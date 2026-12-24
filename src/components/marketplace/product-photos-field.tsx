"use client";

import { Camera, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, type ChangeEvent } from "react";

import { Button } from "@/components/ui/button";
import { MediaFrame } from "@/components/ui/media-frame";
import { productLimits } from "@/constants/products";

export type ShownPhoto = { key: string; url: string };

type ProductPhotosFieldProps = {
  photos: readonly ShownPhoto[];
  preparing: boolean;
  onAdd: (file: File) => void;
  onRemove: (key: string) => void;
};

/** Les deux photos d'un produit au plus : en ajouter depuis le téléphone, en retirer. */
export function ProductPhotosField({ photos, preparing, onAdd, onRemove }: ProductPhotosFieldProps) {
  const t = useTranslations("dashboard.products.fields");
  const input = useRef<HTMLInputElement>(null);

  function chosen(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) onAdd(file);
  }

  return (
    <fieldset className="flex flex-col gap-3" data-product-photo-field>
      <legend className="mb-2 text-button">{t("photos")}</legend>
      <ul className="grid grid-cols-2 gap-3">
        {photos.map((photo, index) => (
          <li key={photo.key} className="flex flex-col gap-2">
            <MediaFrame src={photo.url} alt={t("photoAlt", { number: index + 1 })} ratio="4/3" width={480} height={360} />
            <Button variant="ghost" icon={X} className="px-3" onClick={() => onRemove(photo.key)}>
              {t("removePhoto", { number: index + 1 })}
            </Button>
          </li>
        ))}
      </ul>
      {photos.length < productLimits.photos && (
        <Button variant="secondary" icon={Camera} loading={preparing} className="self-start px-4" onClick={() => input.current?.click()}>
          {preparing ? t("preparing") : t("addPhoto")}
        </Button>
      )}
      <input ref={input} type="file" accept="image/*" hidden onChange={chosen} />
    </fieldset>
  );
}
