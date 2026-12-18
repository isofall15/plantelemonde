const variants = {
  hero: {
    src: "/logos/globe-160.webp",
    srcSet: "/logos/globe-160.webp 160w, /logos/globe-240.webp 240w",
    sizes: "(min-width: 768px) 7.5rem, 6rem",
    width: 160,
    height: 251,
    fetchPriority: "low",
    className: "h-auto w-24 md:w-30",
  },
  header: {
    src: "/logos/globe-96.webp",
    fetchPriority: "low",
    width: 96,
    height: 150,
    className: "h-12 w-auto",
  },
} as const;

// Emblème du logo officiel (le globe et ses deux feuilles), détouré de design/logos/logos.pdf.
// Décoratif : le nom de la plateforme est toujours écrit en texte à côté de lui. Il se charge donc
// en second, derrière la feuille de style et le contenu.
export function SiteLogo({ variant = "hero" }: { variant?: keyof typeof variants }) {
  return <img {...variants[variant]} alt="" decoding="async" />;
}
