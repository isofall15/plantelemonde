// Emblème du logo officiel (le globe et ses deux feuilles), détouré de design/logos/logos.pdf.
// Décoratif : le nom de la plateforme est toujours écrit en texte à côté de lui.
export function SiteLogo() {
  return (
    <img
      src="/logos/globe-160.webp"
      srcSet="/logos/globe-160.webp 160w, /logos/globe-240.webp 240w"
      sizes="(min-width: 768px) 7.5rem, 6rem"
      width={160}
      height={251}
      alt=""
      decoding="async"
      fetchPriority="high"
      className="h-auto w-24 md:w-30"
    />
  );
}
