import type { PodiumPlanter } from "@/lib/statistics/podium";

// Trois planteurs inventés, avec des portraits dessinés : pour relire et capturer le podium.
type Look = { backdrop: string; skin: string; shirt: string; hair: string; headwear: string };

function portrait({ backdrop, skin, shirt, hair, headwear }: Look): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">` +
    `<rect width="100" height="100" fill="${backdrop}"/>` +
    `<path d="M14 100c2-22 17-31 36-31s34 9 36 31z" fill="${shirt}"/>` +
    `<rect x="42" y="56" width="16" height="18" rx="7" fill="${skin}"/>` +
    `<ellipse cx="50" cy="44" rx="20" ry="23" fill="${skin}"/>` +
    `<path d="${headwear}" fill="${hair}"/>` +
    `<circle cx="42" cy="45" r="2.4" fill="#1A2B22"/><circle cx="58" cy="45" r="2.4" fill="#1A2B22"/>` +
    `<path d="M42 55q8 7 16 0" fill="none" stroke="#1A2B22" stroke-width="2.4" stroke-linecap="round"/>` +
    `</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export const podiumFixture: PodiumPlanter[] = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Aminata Diallo",
    avatar: portrait({
      backdrop: "#FEF3DC",
      skin: "#8D5524",
      shirt: "#1A7A4A",
      hair: "#F0A500",
      headwear: "M28 40C24 18 40 8 54 12c16-3 26 14 18 30-4-12-12-17-22-17s-18 5-22 15z",
    }),
    trees: 128,
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    name: "Moussa Sarr",
    avatar: portrait({
      backdrop: "#E8F3ED",
      skin: "#6B3E1E",
      shirt: "#4A5568",
      hair: "#1A2B22",
      headwear: "M30 40c-2-16 8-24 20-24s22 8 20 24c-4-9-10-13-20-13s-16 4-20 13z",
    }),
    trees: 96,
  },
  {
    id: "33333333-3333-4333-8333-333333333333",
    name: "Fatou Ndiaye",
    avatar: portrait({
      backdrop: "#E9F5EE",
      skin: "#A0663A",
      shirt: "#C7864F",
      hair: "#14613B",
      headwear: "M27 58C20 28 32 14 50 14s30 14 23 44c-3-6-2-18-5-24-10 2-24 0-32-6-2 8-6 14-5 24z",
    }),
    trees: 61,
  },
];
