/*
 * Une page qui a un loading.tsx est envoyée en deux morceaux : le squelette à sa place, puis
 * le vrai contenu dans un bloc caché en fin de document, qu'un script de React remet en place.
 * Sans JavaScript, ce CSS fait le même travail : il cache le squelette, montre le bloc et
 * le range entre l'en-tête et le pied de page.
 *
 * Les règles du bloc sont dans la couche `base` : c'est là que Tailwind impose
 * `display: none !important` aux éléments `hidden`.
 */
const css = `
@layer base {
  body { display: flex; flex-direction: column; min-height: 100dvh; }
  body > div[hidden][id^="S:"] { display: flex !important; flex-direction: column; flex-grow: 1; order: 1; }
}
.site-shell { display: contents; }
footer[data-site-chrome] { order: 2; }
[data-page-skeleton] { display: none !important; }
`;

export function NoScriptStyles() {
  return (
    <noscript>
      {/* Constante du code, sans aucune donnée extérieure. */}
      <style dangerouslySetInnerHTML={{ __html: css }} />
    </noscript>
  );
}
