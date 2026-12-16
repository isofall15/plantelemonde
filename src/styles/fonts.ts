import { Poppins } from "next/font/google";

// Téléchargée au build puis servie par l'application : aucun appel à Google côté visiteur.
export const poppins = Poppins({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-poppins",
});
