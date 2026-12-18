import { Poppins } from "next/font/google";

// Téléchargée au build puis servie par l'application : aucun appel à Google côté visiteur.
// Seule la graisse du texte courant, en alphabet latin, est préchargée : en 3G lente, chaque fichier
// demandé d'avance retarde la feuille de style et la photo principale (docs/PERFORMANCE.md).
// `subsets` ne désigne que ce qui est préchargé : les autres alphabets restent déclarés, et le
// navigateur ne les demande que si une page en a les caractères.
export const poppins = Poppins({
  subsets: ["latin"],
  weight: ["400"],
  display: "swap",
  variable: "--font-poppins",
});

// Les autres graisses de la charte, sous le même nom de famille : déclarées dans la feuille de style,
// demandées quand un texte s'en sert.
export const poppinsOtherWeights = Poppins({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  display: "swap",
  preload: false,
});
