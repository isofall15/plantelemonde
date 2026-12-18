/**
 * Raccourcit un texte à `max` caractères au plus, « … » compris, en coupant à la fin d'un mot.
 * Un texte qui tient est rendu tel quel. Les caractères codés sur deux unités (emoji) ne sont
 * jamais coupés en deux.
 */
export function truncateText(text: string, max: number): string {
  const characters = Array.from(text.trim());
  if (characters.length <= max) return characters.join("");

  const room = Math.max(1, max - 1);
  let end = room;
  // Le dernier espace qui laisse au moins la moitié de la place : sinon un seul mot très long
  // serait réduit à presque rien.
  for (let index = room; index > room / 2; index--) {
    if (/\s/u.test(characters[index] ?? "")) {
      end = index;
      break;
    }
  }
  const cut = characters.slice(0, end).join("").replace(/[\s,;:.\-–—!?'’"«»(]+$/u, "");
  return `${cut}…`;
}
