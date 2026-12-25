// Export CSV. Un tableur exécute comme formule une cellule qui commence par « = », « + », « - »,
// « @ », une tabulation ou un retour : ces textes sont précédés d'une apostrophe.

const formula = /^[=+\-@\t\r]/;

export type CsvValue = string | number | boolean | null;

function cell(value: CsvValue): string {
  if (value === null) return "";
  const text = typeof value === "string" && formula.test(value) ? `'${value}` : String(value);
  return /[;"\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** Séparateur « ; » et marque d'ordre des octets : un tableur en français l'ouvre tel quel. */
export function toCsv(header: readonly string[], rows: readonly (readonly CsvValue[])[]): string {
  const lines = [header, ...rows].map((row) => row.map(cell).join(";"));
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
