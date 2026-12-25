import type { ComponentProps } from "react";

import { Select } from "@/components/ui/select";
import type { ProductCategory } from "@/lib/products/types";

type CategorySelectProps = Omit<ComponentProps<typeof Select>, "children"> & {
  categories: readonly ProductCategory[];
  /** La ligne vide : « Toutes les catégories » dans un filtre, « Choisissez » dans un formulaire. */
  emptyLabel: string;
};

/** La liste des seize catégories, dans l'ordre du référentiel. */
export function CategorySelect({ categories, emptyLabel, ...props }: CategorySelectProps) {
  // Une catégorie fermée ne reste proposée qu'au produit qui la porte déjà.
  const current = String(props.value ?? props.defaultValue ?? "");
  const offered = categories.filter((category) => !category.closed || String(category.id) === current);
  return (
    <Select {...props}>
      <option value="">{emptyLabel}</option>
      {offered.map((category) => (
        <option key={category.id} value={category.id}>
          {category.name}
        </option>
      ))}
    </Select>
  );
}
