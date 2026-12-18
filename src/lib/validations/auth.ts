// Schémas des formulaires d'authentification, partagés par le navigateur et le serveur. Le
// navigateur s'en sert pour répondre tout de suite, le serveur revalide toujours.
//
// Le message d'une erreur est une clé de traduction, sous `auth.validation`.

import { z } from "zod";

import { locales } from "@/i18n/locales";
import { sanitizeText } from "@/lib/security/sanitize";

export const PASSWORD_MIN_LENGTH = 8;
/** bcrypt ne lit que les 72 premiers octets, et Supabase Auth refuse au-delà. */
export const PASSWORD_MAX_BYTES = 72;
export const NAME_MAX_LENGTH = 100;
export const CODE_LENGTH = 6;

export type ValidationKey =
  | "required"
  | "nameInvalid"
  | "nameTooLong"
  | "emailInvalid"
  | "passwordTooShort"
  | "passwordTooLong"
  | "passwordNeedsLetter"
  | "passwordNeedsDigit"
  | "passwordMismatch"
  | "codeInvalid";

const message = (key: ValidationKey) => key;

// Les mêmes caractères que refuse `private.clean_name` en base : ce qui passe ici sera enregistré.
const forbiddenInName = /[0-9<>{}[\]\\/|@#$%^&*()+=~`";:!?]/;

/** Prénom ou nom d'une personne, à l'inscription comme dans son profil. */
export const personName = z.string().superRefine((value, context) => {
  const clean = sanitizeText(value);
  const issue =
    clean === ""
      ? message("required")
      : [...clean].length > NAME_MAX_LENGTH
        ? message("nameTooLong")
        : forbiddenInName.test(clean)
          ? message("nameInvalid")
          : null;
  if (issue) context.addIssue({ code: "custom", message: issue });
});

const isEmail = (value: string) => value.length <= 254 && z.email().safeParse(value).success;

const email = z
  .string()
  .trim()
  .toLowerCase()
  .superRefine((value, context) => {
    if (value === "") context.addIssue({ code: "custom", message: message("required") });
    else if (!isEmail(value)) context.addIssue({ code: "custom", message: message("emailInvalid") });
  });

/** Une adresse e-mail saisie, en minuscules : partagée avec le formulaire de contact. */
export const emailAddress = email;

const utf8Length = (value: string) => new TextEncoder().encode(value).length;

function passwordIssue(value: string): ValidationKey | null {
  if (value === "") return "required";
  if ([...value].length < PASSWORD_MIN_LENGTH) return "passwordTooShort";
  if (utf8Length(value) > PASSWORD_MAX_BYTES) return "passwordTooLong";
  // Supabase Auth (`letters_digits`) compte les lettres latines sans accent et les chiffres 0 à 9.
  if (!/[a-zA-Z]/.test(value)) return "passwordNeedsLetter";
  if (!/[0-9]/.test(value)) return "passwordNeedsDigit";
  return null;
}

const newPassword = z.string().superRefine((value, context) => {
  const issue = passwordIssue(value);
  if (issue) context.addIssue({ code: "custom", message: issue });
});

/** Mot de passe saisi pour entrer : aucune règle de force, elles ont pu changer depuis. */
export const knownPassword = z.string().min(1, message("required")).max(1024, message("passwordTooLong"));

const code = z
  .string()
  .transform((value) => value.replace(/[\s-]/g, ""))
  .superRefine((value, context) => {
    if (value === "") context.addIssue({ code: "custom", message: message("required") });
    else if (!/^\d{6}$/.test(value)) context.addIssue({ code: "custom", message: message("codeInvalid") });
  });

type Confirmed = { password: string; confirmPassword: string };

function checkConfirmation({ password, confirmPassword }: Confirmed, context: z.RefinementCtx) {
  if (confirmPassword === "") {
    context.addIssue({ code: "custom", path: ["confirmPassword"], message: message("required") });
  } else if (password !== confirmPassword) {
    context.addIssue({ code: "custom", path: ["confirmPassword"], message: message("passwordMismatch") });
  }
}

// Ce que chaque formulaire contient.

const signUpFields = {
  lastName: personName,
  firstName: personName,
  email,
  password: newPassword,
  confirmPassword: z.string(),
};
export const signUpFormSchema = z.object(signUpFields).superRefine(checkConfirmation);

export const logInFormSchema = z.object({ email, password: knownPassword });

export const codeFormSchema = z.object({ code });

export const forgotPasswordFormSchema = z.object({ email });

const resetPasswordFields = { code, password: newPassword, confirmPassword: z.string() };
export const resetPasswordFormSchema = z.object(resetPasswordFields).superRefine(checkConfirmation);

const changePasswordFields = {
  currentPassword: knownPassword,
  password: newPassword,
  confirmPassword: z.string(),
};
export const changePasswordFormSchema = z.object(changePasswordFields).superRefine(checkConfirmation);

// Ce que chaque action serveur reçoit : le formulaire, et ce que la page y ajoute.

const locale = z.enum(locales);
/** Destination demandée. Elle n'est suivie qu'après `safeRedirectPath`. */
const next = z.string().max(2048).optional();
const captchaToken = z.string().max(2048).optional();

export const signUpRequestSchema = z
  .object({
    ...signUpFields,
    // Le nom est enregistré tel qu'il a été contrôlé.
    lastName: personName.transform((value) => sanitizeText(value)),
    firstName: personName.transform((value) => sanitizeText(value)),
    locale,
    next,
    captchaToken,
  })
  .superRefine(checkConfirmation);

export const logInRequestSchema = z.object({ email, password: knownPassword, locale, next, captchaToken });

export const verifyCodeRequestSchema = z.object({ email, code, locale, next });

export const resendCodeRequestSchema = z.object({ email });

export const logOutRequestSchema = z.object({ locale });

export const requestPasswordResetRequestSchema = z.object({ email, locale, captchaToken });

export const resetPasswordRequestSchema = z
  .object({ ...resetPasswordFields, email, locale })
  .superRefine(checkConfirmation);

export const changePasswordRequestSchema = changePasswordFormSchema;

export type SignUpRequest = z.output<typeof signUpRequestSchema>;
export type LogInRequest = z.output<typeof logInRequestSchema>;
export type VerifyCodeRequest = z.output<typeof verifyCodeRequestSchema>;
export type RequestPasswordResetRequest = z.output<typeof requestPasswordResetRequestSchema>;
export type ResetPasswordRequest = z.output<typeof resetPasswordRequestSchema>;
export type ChangePasswordRequest = z.output<typeof changePasswordRequestSchema>;
