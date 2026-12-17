// Ce que le profil, le compte et les paramètres d'URL de l'espace personnel acceptent.
import { describe, expect, it } from "vitest";

import { markNotificationReadSchema, plantationListSearchSchema } from "@/lib/validations/dashboard";
import {
  avatarFieldsSchema,
  BIO_MAX_LENGTH,
  deleteAccountFormSchema,
  deleteAccountRequestSchema,
  profileFormSchema,
  updateProfileRequestSchema,
} from "@/lib/validations/profile";

const profile = { firstName: "Awa", lastName: "Diatta", countryCode: "SN", city: "Kafountine", bio: "Je plante.", locale: "fr" };

describe("profil", () => {
  it("garde les champs modifiables", () => {
    expect(updateProfileRequestSchema.parse(profile)).toEqual(profile);
  });

  it("un champ laissé vide est effacé, pas enregistré comme un texte vide", () => {
    expect(updateProfileRequestSchema.parse({ ...profile, countryCode: "", city: "   ", bio: "" })).toMatchObject({
      countryCode: null,
      city: null,
      bio: null,
    });
  });

  it.each(["status", "role", "approved_trees_count", "id", "avatar_url", "email"])("« %s » est ignoré", (field) => {
    expect(updateProfileRequestSchema.parse({ ...profile, [field]: "admin" })).not.toHaveProperty(field);
  });

  it.each([
    ["prénom vide", { firstName: "" }],
    ["nom avec des chiffres", { lastName: "Diatta 123" }],
    ["pays qui n'est pas un code", { countryCode: "Sénégal" }],
    ["ville trop longue", { city: "a".repeat(500) }],
    ["biographie trop longue", { bio: "a".repeat(BIO_MAX_LENGTH + 1) }],
    ["langue inconnue", { locale: "klingon" }],
  ])("%s : refusé, dans le navigateur comme au serveur", (_name, change) => {
    expect(profileFormSchema.safeParse({ ...profile, ...change }).success).toBe(false);
    expect(updateProfileRequestSchema.safeParse({ ...profile, ...change }).success).toBe(false);
  });

  it("la biographie se compte en caractères, comme en base", () => {
    expect(profileFormSchema.safeParse({ ...profile, bio: "🌳".repeat(BIO_MAX_LENGTH) }).success).toBe(true);
    expect(profileFormSchema.safeParse({ ...profile, bio: "🌳".repeat(BIO_MAX_LENGTH + 1) }).success).toBe(false);
  });
});

describe("suppression du compte", () => {
  it("le mot de passe est exigé", () => {
    expect(deleteAccountFormSchema.safeParse({ password: "" }).success).toBe(false);
    expect(deleteAccountRequestSchema.safeParse({ locale: "fr" }).success).toBe(false);
  });

  it("aucune autre personne ne peut être désignée", () => {
    expect(deleteAccountRequestSchema.parse({ password: "Fromager2026", locale: "fr", userId: "autre" })).toEqual({
      password: "Fromager2026",
      locale: "fr",
    });
  });
});

describe("photo de profil", () => {
  it("l'envoi ne porte aucun champ", () => {
    expect(avatarFieldsSchema.safeParse({}).success).toBe(true);
    expect(avatarFieldsSchema.safeParse({ path: "autre/photo.webp" }).success).toBe(false);
  });
});

describe("paramètres d'URL de « Mes arbres »", () => {
  it("lit le filtre et le curseur", () => {
    expect(plantationListSearchSchema.parse({ statut: "approved", suite: "abc" })).toEqual({ statut: "approved", suite: "abc" });
  });

  it.each([
    ["un état inconnu", { statut: "supprimé" }],
    ["un paramètre répété", { statut: ["approved", "rejected"], suite: ["a", "b"] }],
    ["un curseur démesuré", { suite: "a".repeat(301) }],
  ])("%s est ignoré", (_name, search) => {
    expect(plantationListSearchSchema.parse(search)).toEqual({ statut: undefined, suite: undefined });
  });

  it("une nouvelle se désigne par son identifiant", () => {
    expect(markNotificationReadSchema.safeParse({ id: "0b8e4a52-9d0c-4b6e-8c0e-2f5d7a1b9c33" }).success).toBe(true);
    expect(markNotificationReadSchema.safeParse({ id: "toutes" }).success).toBe(false);
  });
});
