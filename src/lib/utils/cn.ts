import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// Sans cette déclaration, tailwind-merge prendrait `text-body` pour une couleur de texte
// et le supprimerait dès qu'une classe comme `text-dark` l'accompagne.
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [{ text: ["h1", "h2", "h3", "body", "button", "caption"] }],
      shadow: [{ shadow: ["card", "modal"] }],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
