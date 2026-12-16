// @vitest-environment node
// Ce que les formulaires d'authentification acceptent, dans le navigateur comme au serveur.
import { describe, expect, it } from "vitest";
import type { z } from "zod";

import { messages } from "../helpers/render-with-intl";
import {
  changePasswordFormSchema,
  codeFormSchema,
  forgotPasswordFormSchema,
  logInFormSchema,
  logInRequestSchema,
  resetPasswordFormSchema,
  resetPasswordRequestSchema,
  signUpFormSchema,
  signUpRequestSchema,
  type ValidationKey,
} from "@/lib/validations/auth";

const valid = {
  lastName: "Diatta",
  firstName: "Awa",
  email: "awa@exemple.sn",
  password: "Baobab2026",
  confirmPassword: "Baobab2026",
};

/** Les erreurs d'un envoi, par champ. */
function errors(schema: z.ZodType, value: unknown): Record<string, string> {
  const result = schema.safeParse(value);
  if (result.success) return {};
  return Object.fromEntries(result.error.issues.map((issue) => [issue.path.join("."), issue.message]));
}

describe("noms et prénoms", () => {
  it.each([
    "Diatta",
    "N’Diaye",
    "N'Diaye",
    "Ndèye Fatou",
    "Mariama-Bâ",
    "Ibrahima Sory",
    "Ñ",
    "Gómez de la Serna",
    "O. Sarr",
    "فاطمة",
    "Дмитрий",
    "李",
    "राम",
    "Ọlábísí",
  ])("accepte « %s »", (name) => {
    expect(errors(signUpFormSchema, { ...valid, lastName: name, firstName: name })).toEqual({});
  });

  it.each(["", "   ", "​", "\n"])("refuse %j comme vide", (name) => {
    expect(errors(signUpFormSchema, { ...valid, firstName: name })).toEqual({ firstName: "required" });
  });

  it.each(["Awa2", "<script>alert(1)</script>", "awa@exemple", "Awa!", "Awa/Binta", "{Awa}", "Awa=1"])(
    "refuse « %s »",
    (name) => {
      expect(errors(signUpFormSchema, { ...valid, lastName: name })).toEqual({ lastName: "nameInvalid" });
    },
  );

  it("refuse au-delà de cent caractères, et accepte cent", () => {
    expect(errors(signUpFormSchema, { ...valid, lastName: "a".repeat(101) })).toEqual({ lastName: "nameTooLong" });
    expect(errors(signUpFormSchema, { ...valid, lastName: "a".repeat(100) })).toEqual({});
  });

  it("le serveur reçoit le nom nettoyé : espaces, caractères invisibles, forme Unicode", () => {
    const parsed = signUpRequestSchema.parse({
      ...valid,
      firstName: "  Ndèye    Fatou ",
      lastName: "N‮’Diaye",
      locale: "fr",
    });

    expect(parsed.firstName).toBe("Ndèye Fatou");
    expect(parsed.lastName).toBe("N’Diaye");
  });
});

describe("adresse e-mail", () => {
  it.each(["awa@exemple.sn", "awa.diatta+arbres@exemple.co.uk", "a@b.io"])("accepte %s", (email) => {
    expect(errors(forgotPasswordFormSchema, { email })).toEqual({});
  });

  it("est ramenée en minuscules, sans espaces autour", () => {
    expect(forgotPasswordFormSchema.parse({ email: "  Awa@Exemple.SN  " })).toEqual({ email: "awa@exemple.sn" });
  });

  it.each(["", "   "])("refuse %j comme vide", (email) => {
    expect(errors(forgotPasswordFormSchema, { email })).toEqual({ email: "required" });
  });

  it.each(["awa", "awa@", "@exemple.sn", "awa@exemple", "awa exemple.sn", "awa@@exemple.sn", `${"a".repeat(250)}@exemple.sn`])(
    "refuse « %s »",
    (email) => {
      expect(errors(forgotPasswordFormSchema, { email })).toEqual({ email: "emailInvalid" });
    },
  );
});

describe("nouveau mot de passe", () => {
  const issueFor = (password: string) =>
    errors(signUpFormSchema, { ...valid, password, confirmPassword: password }).password;

  it.each<[string, ValidationKey]>([
    ["", "required"],
    ["Ab1", "passwordTooShort"],
    ["Abcde12", "passwordTooShort"],
    ["12345678", "passwordNeedsLetter"],
    ["ééééé123", "passwordNeedsLetter"],
    ["abcdefgh", "passwordNeedsDigit"],
    ["abcdefg٣", "passwordNeedsDigit"],
    [`a1${"x".repeat(71)}`, "passwordTooLong"],
    [`a1${"é".repeat(36)}`, "passwordTooLong"],
  ])("%j : %s", (password, issue) => {
    expect(issueFor(password)).toBe(issue);
  });

  it.each(["Abcdef12", "abcd1234", "mon arbre 2026", `a1${"x".repeat(70)}`, "Baobab2026🌳"])("accepte %j", (password) => {
    expect(issueFor(password)).toBeUndefined();
  });

  it("compte les emoji pour un caractère : sept ne suffisent pas", () => {
    expect(issueFor("a1🌳🌳🌳🌳🌳")).toBe("passwordTooShort");
  });
});

describe("confirmation du mot de passe", () => {
  it.each([
    ["inscription", signUpFormSchema, valid],
    ["réinitialisation", resetPasswordFormSchema, { ...valid, code: "123456" }],
    ["modification", changePasswordFormSchema, { ...valid, currentPassword: "Ancien2025" }],
  ])("%s : refuse deux saisies différentes, et une confirmation vide", (_name, schema, values) => {
    expect(errors(schema, values)).toEqual({});
    expect(errors(schema, { ...values, confirmPassword: "Baobab2027" })).toEqual({ confirmPassword: "passwordMismatch" });
    expect(errors(schema, { ...values, confirmPassword: "" })).toEqual({ confirmPassword: "required" });
  });

  it("un formulaire vide montre toutes ses erreurs d'un coup, confirmation comprise", () => {
    expect(
      errors(signUpFormSchema, { lastName: "", firstName: "", email: "", password: "", confirmPassword: "" }),
    ).toEqual({
      lastName: "required",
      firstName: "required",
      email: "required",
      password: "required",
      confirmPassword: "required",
    });
  });

  it("le serveur la revérifie", () => {
    expect(
      errors(resetPasswordRequestSchema, {
        email: "awa@exemple.sn",
        code: "123456",
        password: "Baobab2026",
        confirmPassword: "Autre2026",
        locale: "fr",
      }),
    ).toEqual({ confirmPassword: "passwordMismatch" });
  });
});

describe("code", () => {
  it.each([
    ["123456", "123456"],
    [" 123 456 ", "123456"],
    ["123-456", "123456"],
    ["000000", "000000"],
  ])("« %s » vaut %s", (typed, code) => {
    expect(codeFormSchema.parse({ code: typed })).toEqual({ code });
  });

  it.each<[string, ValidationKey]>([
    ["", "required"],
    ["12345", "codeInvalid"],
    ["1234567", "codeInvalid"],
    ["12345a", "codeInvalid"],
    ["１２３４５６", "codeInvalid"],
  ])("« %s » : %s", (typed, issue) => {
    expect(errors(codeFormSchema, { code: typed })).toEqual({ code: issue });
  });
});

describe("connexion", () => {
  it("n'impose aucune règle de force au mot de passe saisi pour entrer", () => {
    expect(errors(logInFormSchema, { email: "awa@exemple.sn", password: "x" })).toEqual({});
  });

  it("exige qu'il soit saisi, et le borne", () => {
    expect(errors(logInFormSchema, { email: "awa@exemple.sn", password: "" })).toEqual({ password: "required" });
    expect(errors(logInFormSchema, { email: "awa@exemple.sn", password: "a".repeat(1025) })).toEqual({
      password: "passwordTooLong",
    });
  });

  it("le serveur ne garde que les champs attendus", () => {
    expect(
      logInRequestSchema.parse({ email: "awa@exemple.sn", password: "x", locale: "fr", role: "superadmin" }),
    ).toEqual({ email: "awa@exemple.sn", password: "x", locale: "fr" });
  });

  it("le serveur refuse une langue inconnue", () => {
    expect(logInRequestSchema.safeParse({ email: "awa@exemple.sn", password: "x", locale: "xx" }).success).toBe(false);
  });
});

describe("messages", () => {
  const keys: ValidationKey[] = [
    "required",
    "nameInvalid",
    "nameTooLong",
    "emailInvalid",
    "passwordTooShort",
    "passwordTooLong",
    "passwordNeedsLetter",
    "passwordNeedsDigit",
    "passwordMismatch",
    "codeInvalid",
  ];

  it.each(["fr", "en"] as const)("chaque erreur possible a sa phrase en %s", (locale) => {
    expect(Object.keys(messages[locale].auth.validation).sort()).toEqual([...keys].sort());
  });
});
