import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Règles du design system (docs/DESIGN.md).

// Début d'une classe Tailwind : début de chaîne, espace, variante (`md:`) ou `!`.
const classStart = String.raw`(?:^|[\s:!])`;

const forbiddenClasses = [
  {
    pattern: classStart + String.raw`text-\[(?:length:|-?\.?[0-9]|calc\(|clamp\(|min\(|max\()`,
    message:
      "Taille de texte arbitraire interdite : utilisez text-h1, text-h2, text-h3, text-body, text-button ou text-caption.",
  },
  {
    pattern: classStart + String.raw`text-(?:xs|sm|base|lg|xl|[2-9]xl)(?![\w-])`,
    message:
      "Taille de texte hors échelle : utilisez text-h1, text-h2, text-h3, text-body, text-button ou text-caption.",
  },
  {
    pattern: String.raw`\[font-size:`,
    message: "Taille de texte arbitraire interdite : utilisez les classes de l'échelle typographique.",
  },
  {
    pattern: classStart + String.raw`rounded(?:-[a-z]{1,2})?-\[`,
    message: "Rayon arbitraire interdit : utilisez rounded-sm, -md, -lg, -xl ou -full.",
  },
  // Écriture de droite à gauche : le début et la fin, jamais la gauche et la droite.
  {
    pattern: classStart + String.raw`-?(?:ml|mr|pl|pr|left|right|scroll-ml|scroll-mr|scroll-pl|scroll-pr)-[\w\[\d]`,
    message: "Classe physique interdite : utilisez ms-, me-, ps-, pe-, start- ou end-.",
  },
  {
    pattern: classStart + String.raw`(?:text|float|clear)-(?:left|right)(?![\w-])`,
    message: "Classe physique interdite : utilisez text-start, text-end, float-start ou float-end.",
  },
  {
    pattern: classStart + String.raw`(?:rounded|border)-(?:l|r|tl|tr|bl|br)(?![a-z])`,
    message: "Classe physique interdite : utilisez rounded-s, -e, -ss, -se ou border-s, border-e.",
  },
];

// Une classe peut apparaître dans une chaîne simple ou dans un gabarit de chaîne.
const classRestrictions = forbiddenClasses.flatMap(({ pattern, message }) => [
  { selector: `Literal[value=/${pattern}/]`, message },
  { selector: `TemplateElement[value.raw=/${pattern}/]`, message },
]);

const styleRestrictions = [
  {
    selector: "JSXAttribute[name.name='style'] Property[key.name='fontSize']",
    message: "Taille de texte en ligne interdite : utilisez les classes de l'échelle typographique.",
  },
];

const imageRestrictions = [
  {
    selector: "JSXOpeningElement[name.name='img']",
    message: "Balise <img> interdite : utilisez MediaFrame, ou Avatar pour un portrait.",
  },
];

// Imports interdits dans tout src/.
const imageImports = ["next/image", "next/legacy/image"].map((name) => ({
  name,
  message: "Import interdit : les images s'affichent avec MediaFrame ou Avatar.",
}));

// La clé Service Role contourne la RLS : son client ne sort pas de src/services/ (docs/SECURITY.md).
const adminClientImports = [
  {
    regex: String.raw`(?:^|/)supabase/admin(?:\.tsx?)?$`,
    message:
      "Import interdit : le client Service Role ne s'utilise que dans src/services/, jamais depuis un composant, une page ou un fichier client.",
  },
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...classRestrictions,
        ...styleRestrictions,
        ...imageRestrictions,
      ],
      "no-restricted-imports": ["error", { paths: imageImports, patterns: adminClientImports }],
      // Du HTML injecté tel quel, c'est une faille XSS en attente.
      "react/no-danger": "error",
    },
  },
  {
    // Seuls endroits autorisés à importer le client Service Role.
    files: ["src/services/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", { paths: imageImports }],
    },
  },
  {
    // Une feuille de style constante, écrite dans un <noscript> : aucune donnée n'y entre.
    files: ["src/components/layout/no-script-styles.tsx"],
    rules: {
      "react/no-danger": "off",
    },
  },
  {
    // Seuls endroits autorisés à écrire une balise <img>.
    files: [
      "src/components/ui/media-frame.tsx",
      "src/components/ui/media-image.tsx",
      "src/components/ui/avatar.tsx",
      "src/components/layout/site-logo.tsx",
    ],
    rules: {
      "no-restricted-syntax": ["error", ...classRestrictions, ...styleRestrictions],
      "@next/next/no-img-element": "off",
    },
  },
  {
    // Le dessin d'une image de partage (next/og) : Satori ne lit que des styles en ligne et <img>.
    files: ["src/lib/seo/share-card.tsx"],
    rules: {
      "no-restricted-syntax": ["error", ...classRestrictions],
    },
  },
  {
    // Aucun texte visible codé en dur : tout passe par next-intl (CLAUDE.md, section 9).
    // Les attributs (className, type…) sont ignorés ici ; ceux qui portent du texte visible
    // sont contrôlés par tests/unit/no-hardcoded-text.test.ts.
    files: ["src/**/*.tsx"],
    // Le styleguide est un outil interne, absent de la production, en français (D-016).
    ignores: ["src/components/ui/styleguide/**", "src/app/*/styleguide/**"],
    rules: {
      "react/jsx-no-literals": [
        "error",
        {
          noStrings: true,
          ignoreProps: true,
          // Symboles non linguistiques : ils s'écrivent de la même façon dans toutes les langues.
          // Tout signe qui change avec la langue (deux-points, guillemets…) reste interdit.
          allowedStrings: ["·", "•", "—", "–", "/", "|", "+", "×", "%", "*", "→", "←", "(", ")"],
        },
      ],
    },
  },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "coverage/**",
    "playwright-report/**",
    "test-results/**",
    "blob-report/**",
    "next-env.d.ts",
    // Construit par scripts/build-sw.mjs.
    "public/sw.js",
  ]),
]);

export default eslintConfig;
