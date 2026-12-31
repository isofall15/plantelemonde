import { createLucideIcon } from "lucide-react";

/**
 * L'icône du sponsoring : une main qui porte une jeune pousse. Elle se distingue de la pousse seule
 * (« Planter ») et de la poignée de main (les partenaires), pour qui ne lit pas les mots.
 */
export const SponsorIcon = createLucideIcon("sponsor-tree", [
  ["path", { d: "M11 15h2a2 2 0 1 0 0-4h-3c-.6 0-1.1.2-1.4.6L3 17", key: "thumb" }],
  ["path", { d: "m7 21 1.6-1.4c.3-.4.8-.6 1.4-.6h4c1.1 0 2.1-.4 2.8-1.2l4.6-4.4a2 2 0 0 0-2.75-2.91l-4.2 3.9", key: "palm" }],
  ["path", { d: "m2 16 6 6", key: "wrist" }],
  ["path", { d: "M13 11V7.5", key: "stem" }],
  ["path", { d: "M13 8C13 5.2 11 3.5 8 3.5 8 6.3 10 8 13 8Z", key: "leaf-start" }],
  ["path", { d: "M13 7.5c0-3 2.2-5.5 6-5.5 0 3.3-2.4 5.5-6 5.5Z", key: "leaf-end" }],
]);
