"use client";

import { useForm, type FieldErrors } from "react-hook-form";

import { FormField } from "../form-field";
import { Input } from "../input";
import { Select } from "../select";
import { Textarea } from "../textarea";

type DemoValues = {
  name: string;
  email: string;
  species: string;
  message: string;
  locked: string;
};

const defaultValues: DemoValues = {
  name: "",
  email: "awa@",
  species: "baobab",
  message: "",
  locked: "Kafountine",
};

// Erreur posée d'emblée, pour que l'état d'erreur soit visible sans manipulation.
const errors: FieldErrors<DemoValues> = {
  email: { type: "manual", message: "Cette adresse e-mail est incomplète." },
};

export function FormDemo() {
  // Sans `shouldFocusError: false`, la page défilerait jusqu'au champ en erreur dès son chargement.
  const { control } = useForm<DemoValues>({ defaultValues, errors, shouldFocusError: false });

  return (
    <form noValidate className="grid max-w-lg gap-4">
      <FormField control={control} name="name" label="Prénom" hint="Celui que vos amis utilisent.">
        {(field, attributes) => <Input {...field} {...attributes} placeholder="Awa" />}
      </FormField>
      <FormField control={control} name="email" label="Adresse e-mail">
        {(field, attributes) => <Input {...field} {...attributes} type="email" />}
      </FormField>
      <FormField control={control} name="species" label="Espèce">
        {(field, attributes) => (
          <Select {...field} {...attributes}>
            <option value="baobab">Baobab</option>
            <option value="manguier">Manguier</option>
            <option value="paletuvier">Palétuvier</option>
          </Select>
        )}
      </FormField>
      <FormField control={control} name="message" label="Message">
        {(field, attributes) => <Textarea {...field} {...attributes} />}
      </FormField>
      <FormField control={control} name="locked" label="Ville (champ désactivé)">
        {(field, attributes) => <Input {...field} {...attributes} disabled />}
      </FormField>
    </form>
  );
}
