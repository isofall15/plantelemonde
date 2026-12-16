// Nettoyage des textes saisis, avant de les enregistrer. Rien n'est échappé ici : le texte est
// gardé tel qu'il a été écrit, et c'est React qui l'échappe à l'affichage.

// Caractères invisibles qui servent à tromper : espace de largeur nulle, marques et inversions
// du sens de lecture, BOM. Les liants U+200C et U+200D restent : l'arabe, plusieurs écritures
// indiennes et les emoji composés en ont besoin.
const deceptive = /[\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/gu;

// Caractères de contrôle (C0, DEL, C1) et moitiés de paire de substitution isolées.
const unwanted = /[\p{Cc}\p{Cs}]/gu;

function cleanLine(line: string): string {
  return line
    .replace(/\t/g, " ")
    .replace(unwanted, "")
    .replace(deceptive, "")
    .replace(/[^\S\n]+/gu, " ")
    .trim();
}

type SanitizeOptions = {
  /** Garde les retours à la ligne (message, biographie). Par défaut, le texte tient sur une ligne. */
  multiline?: boolean;
};

export function sanitizeText(value: string, { multiline = false }: SanitizeOptions = {}): string {
  const lines = value.normalize("NFC").split(/\r\n?|[\n\u2028\u2029]/u);
  if (!multiline) return cleanLine(lines.join(" "));

  return lines
    .map(cleanLine)
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
