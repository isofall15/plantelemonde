/**
 * Couleurs du design system et paires texte/fond autorisées.
 *
 * Les valeurs sont reprises à l'identique dans `src/styles/globals.css` (`@theme`).
 * Un test unitaire vérifie cette correspondance, la conformité des couleurs officielles
 * au cahier des charges et le contraste de chaque paire déclarée ici.
 */

/** Palette officielle (cahier des charges, section 14.2). Ne jamais la modifier. */
export const officialColors = {
  primary: "#1A7A4A",
  "primary-light": "#2E9E65",
  background: "#F8FAF9",
  surface: "#FFFFFF",
  dark: "#1A2B22",
  gray: "#4A5568",
  accent: "#F0A500",
  border: "#C0D9CB",
  error: "#E53E3E",
  success: "#38A169",
} as const;

/** Variantes dérivées, réservées aux usages décrits dans docs/DESIGN.md. */
export const derivedColors = {
  "primary-dark": "#14613B",
  field: "#6B9A7F",
  "error-text": "#C53030",
  "success-text": "#276749",
  "primary-soft": "#E8F3ED",
  "accent-soft": "#FEF3DC",
  "error-soft": "#FDECEC",
  "success-soft": "#E9F5EE",
  silver: "#BCCAC3",
  bronze: "#C7864F",
} as const;

export const colors = { ...officialColors, ...derivedColors } as const;

export type ColorToken = keyof typeof colors;

/** Seuils WCAG 2.1 AA : texte normal, grand texte, composant d'interface. */
export const contrastThresholds = {
  text: 4.5,
  "large-text": 3,
  ui: 3,
} as const;

export type ColorPair = {
  foreground: ColorToken;
  background: ColorToken;
  kind: keyof typeof contrastThresholds;
  usage: string;
};

export const colorPairs: readonly ColorPair[] = [
  // Podium des planteurs
  { foreground: "dark", background: "silver", kind: "text", usage: "Rang du deuxième sur le podium" },
  { foreground: "dark", background: "bronze", kind: "text", usage: "Rang du troisième sur le podium" },
  // Texte courant
  { foreground: "dark", background: "background", kind: "text", usage: "Texte principal sur la page" },
  { foreground: "dark", background: "surface", kind: "text", usage: "Texte principal sur une carte" },
  { foreground: "gray", background: "background", kind: "text", usage: "Texte secondaire sur la page" },
  { foreground: "gray", background: "surface", kind: "text", usage: "Texte secondaire sur une carte" },
  { foreground: "primary", background: "background", kind: "text", usage: "Lien sur la page" },
  { foreground: "primary", background: "surface", kind: "text", usage: "Lien sur une carte, bouton secondaire" },

  // Boutons
  { foreground: "surface", background: "primary", kind: "text", usage: "Bouton principal" },
  { foreground: "surface", background: "primary-dark", kind: "text", usage: "Bouton principal au survol" },
  { foreground: "dark", background: "accent", kind: "text", usage: "Bouton « Sponsoriser un arbre »" },
  { foreground: "primary", background: "primary-soft", kind: "text", usage: "Bouton secondaire ou discret au survol, badge d'information, initiales d'avatar" },
  { foreground: "error-text", background: "surface", kind: "text", usage: "Bouton destructif, message d'erreur sur une carte" },
  { foreground: "error-text", background: "error-soft", kind: "text", usage: "Bouton destructif au survol, badge d'erreur" },

  // Messages, badges et alertes
  { foreground: "error-text", background: "background", kind: "text", usage: "Message d'erreur sur la page" },
  { foreground: "success-text", background: "surface", kind: "text", usage: "Message de succès sur une carte" },
  { foreground: "success-text", background: "background", kind: "text", usage: "Message de succès sur la page" },
  { foreground: "success-text", background: "success-soft", kind: "text", usage: "Badge de succès" },
  { foreground: "dark", background: "primary-soft", kind: "text", usage: "Texte d'une alerte d'information" },
  { foreground: "dark", background: "accent-soft", kind: "text", usage: "Badge et alerte d'avertissement" },
  { foreground: "dark", background: "error-soft", kind: "text", usage: "Texte d'une alerte d'erreur" },
  { foreground: "dark", background: "success-soft", kind: "text", usage: "Texte d'une alerte de succès" },

  // Composants d'interface et icônes
  { foreground: "primary", background: "background", kind: "ui", usage: "Anneau de focus sur la page" },
  { foreground: "primary", background: "surface", kind: "ui", usage: "Anneau de focus sur une carte" },
  { foreground: "primary-light", background: "background", kind: "ui", usage: "Icône ou accent sans texte sur la page" },
  { foreground: "primary-light", background: "surface", kind: "ui", usage: "Icône ou accent sans texte sur une carte" },
  { foreground: "field", background: "background", kind: "ui", usage: "Contour d'un champ de saisie, sur la page" },
  { foreground: "field", background: "surface", kind: "ui", usage: "Contour d'un champ de saisie, sur une carte" },
  { foreground: "error", background: "background", kind: "ui", usage: "Bordure d'un champ en erreur, sur la page" },
  { foreground: "error", background: "surface", kind: "ui", usage: "Bordure d'un champ en erreur, sur une carte" },
  { foreground: "success", background: "background", kind: "ui", usage: "Bordure ou icône de succès, sur la page" },
  { foreground: "success", background: "surface", kind: "ui", usage: "Bordure ou icône de succès, sur une carte" },
];
