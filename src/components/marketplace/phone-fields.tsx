"use client";

import type { Control, FieldValues } from "react-hook-form";

import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type { ShopCountry } from "@/services/shops/form";

type PhoneValues = { dialCode: string; phone: string };

type PhoneFieldsProps<T extends FieldValues & PhoneValues> = {
  control: Control<T>;
  countries: readonly ShopCountry[];
  labels: PhoneValues;
  formatError: (field: keyof PhoneValues) => (key: string) => string;
  /** La personne a choisi l'indicatif elle-même : il ne suivra plus le pays. */
  onDialChosen: () => void;
};

/** L'indicatif et le numéro, côte à côte : ceux d'une boutique comme d'un produit. */
export function PhoneFields<T extends FieldValues & PhoneValues>({
  control,
  countries,
  labels,
  formatError,
  onDialChosen,
}: PhoneFieldsProps<T>) {
  const phoneControl = control as unknown as Control<PhoneValues>;
  const dialCodes = [...new Set(countries.flatMap((country) => country.dialCode ?? []))].sort(
    (left, right) => Number(left) - Number(right),
  );

  return (
    <div className="grid grid-cols-[7rem_1fr] items-start gap-2">
      <FormField control={phoneControl} name="dialCode" label={labels.dialCode} formatError={formatError("dialCode")}>
        {(field, attributes) => (
          <Select
            {...field}
            {...attributes}
            className="min-h-14 pe-10"
            onChange={(event) => {
              onDialChosen();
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
      <FormField control={phoneControl} name="phone" label={labels.phone} formatError={formatError("phone")}>
        {(field, attributes) => (
          <Input {...field} {...attributes} type="tel" inputMode="tel" autoComplete="tel-national" className="min-h-14" />
        )}
      </FormField>
    </div>
  );
}
