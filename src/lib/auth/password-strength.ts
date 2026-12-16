import { PASSWORD_MIN_LENGTH } from "@/lib/validations/auth";

export type PasswordStrength = "weak" | "medium" | "strong";

/**
 * Estimation affichée pendant la saisie. Elle conseille, elle ne décide pas : ce qui est accepté
 * est fixé par les schémas de `validations/auth.ts`.
 */
export function passwordStrength(value: string): PasswordStrength {
  const length = [...value].length;
  if (length < PASSWORD_MIN_LENGTH || !/[a-zA-Z]/.test(value) || !/[0-9]/.test(value)) return "weak";
  // « aaaaaaa1 » est long, mais ne tient qu'à deux caractères.
  if (new Set(value).size < 5) return "weak";

  const kinds = [/[a-z]/, /[A-Z]/, /[^a-zA-Z0-9]/].filter((kind) => kind.test(value)).length;
  return length >= 12 && (kinds >= 2 || length >= 16) ? "strong" : "medium";
}
