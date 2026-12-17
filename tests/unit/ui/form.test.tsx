import { zodResolver } from "@hookform/resolvers/zod";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useForm } from "react-hook-form";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

const schema = z.object({ city: z.string().min(1, "Indiquez une ville.") });

function CityForm({ hint, onSubmit }: { hint?: string; onSubmit: (value: unknown) => void }) {
  const { control, handleSubmit } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { city: "" },
  });

  return (
    <form onSubmit={handleSubmit((values) => onSubmit(values))} noValidate>
      <FormField control={control} name="city" label="Ville" hint={hint}>
        {(field, attributes) => <Input {...field} {...attributes} />}
      </FormField>
      <Button type="submit">Valider</Button>
    </form>
  );
}

describe("FormField", () => {
  it("relie le libellé au champ", () => {
    render(<CityForm onSubmit={vi.fn()} />);
    expect(screen.getByRole("textbox", { name: "Ville" })).toBeInTheDocument();
  });

  it("n'annonce ni erreur ni description au départ", () => {
    render(<CityForm onSubmit={vi.fn()} />);
    const input = screen.getByRole("textbox");
    expect(input).toHaveAttribute("aria-invalid", "false");
    expect(input).not.toHaveAttribute("aria-describedby");
  });

  it("relie le message d'erreur au champ par aria-describedby", async () => {
    render(<CityForm onSubmit={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Valider" }));

    const message = await screen.findByText("Indiquez une ville.");
    const input = screen.getByRole("textbox");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input.getAttribute("aria-describedby")).toBe(message.id);
    expect(input).toHaveAccessibleDescription("Indiquez une ville.");
  });

  it("affiche l'erreur avec une icône et dans une région annoncée", async () => {
    render(<CityForm onSubmit={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Valider" }));

    const message = await screen.findByText("Indiquez une ville.");
    expect(message.querySelector("svg")).not.toBeNull();
    expect(message.closest("[aria-live='polite']")).not.toBeNull();
  });

  it("relie à la fois l'aide et l'erreur", async () => {
    render(<CityForm hint="Ville ou village" onSubmit={vi.fn()} />);
    expect(screen.getByRole("textbox")).toHaveAccessibleDescription("Ville ou village");

    await userEvent.click(screen.getByRole("button", { name: "Valider" }));
    await screen.findByText("Indiquez une ville.");
    expect(screen.getByRole("textbox")).toHaveAccessibleDescription(
      "Ville ou village Indiquez une ville.",
    );
  });

  it("transmet la valeur saisie au formulaire", async () => {
    const onSubmit = vi.fn();
    render(<CityForm onSubmit={onSubmit} />);

    await userEvent.type(screen.getByRole("textbox"), "Kafountine");
    await userEvent.click(screen.getByRole("button", { name: "Valider" }));
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ city: "Kafountine" }));
  });
});

describe("champs de base", () => {
  it("Input fait au moins 48 px de haut et a une bordure d'erreur dédiée", () => {
    render(<Input aria-label="Nom" />);
    expect(screen.getByRole("textbox")).toHaveClass("min-h-12", "aria-invalid:border-error");
  });

  it.each([
    ["Input", "textbox", <Input key="input" aria-label="Champ" />],
    ["Textarea", "textbox", <Textarea key="textarea" aria-label="Champ" />],
    [
      "Select",
      "combobox",
      <Select key="select" aria-label="Champ">
        <option>Afrique</option>
      </Select>,
    ],
  ])("%s a le contour foncé des champs, pas celui des cartes (Q13)", (_name, role, element) => {
    render(element);
    expect(screen.getByRole(role)).toHaveClass("border-field");
    expect(screen.getByRole(role)).not.toHaveClass("border-border");
  });

  it("Input peut être désactivé", () => {
    render(<Input aria-label="Nom" disabled />);
    expect(screen.getByRole("textbox")).toBeDisabled();
  });

  it("Textarea accepte une saisie sur plusieurs lignes", async () => {
    render(<Textarea aria-label="Message" />);
    await userEvent.type(screen.getByRole("textbox"), "Un{Enter}arbre");
    expect(screen.getByRole("textbox")).toHaveValue("Un\narbre");
  });

  it("Select propose ses options et change de valeur", async () => {
    render(
      <Select aria-label="Continent" defaultValue="af">
        <option value="af">Afrique</option>
        <option value="eu">Europe</option>
      </Select>,
    );

    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Continent" }), "eu");
    expect(screen.getByRole("combobox")).toHaveValue("eu");
  });

  it("Select peut recevoir le focus au clavier", async () => {
    render(
      <Select aria-label="Continent">
        <option>Afrique</option>
      </Select>,
    );

    await userEvent.tab();
    expect(screen.getByRole("combobox")).toHaveFocus();
  });

  it("Label donne le focus au champ associé", async () => {
    render(
      <>
        <Label htmlFor="name">Prénom</Label>
        <Input id="name" />
      </>,
    );

    await userEvent.click(screen.getByText("Prénom"));
    expect(screen.getByRole("textbox", { name: "Prénom" })).toHaveFocus();
  });
});
