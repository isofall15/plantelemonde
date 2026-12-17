import type { StatisticsView } from "@/services/statistics/read";

// Chiffres inventés et dates fixes, pour regarder la page des statistiques remplie et la comparer
// d'une exécution à l'autre.
const series = (starts: readonly string[], values: readonly number[]) =>
  values.map((trees, index) => ({ start: starts[index]!, trees }));

const dates = (length: number, at: (index: number) => number) =>
  Array.from({ length }, (_, index) => new Date(at(index)).toISOString().slice(0, 10));

const days = dates(30, (index) => Date.UTC(2026, 10, 18 + index));
const weeks = dates(12, (index) => Date.UTC(2026, 8, 28 + index * 7));
const months = dates(12, (index) => Date.UTC(2026, index, 1));

export const statisticsFixture: StatisticsView = {
  summary: { trees: 12_480, planters: 1_936, week: 214, countries: 17 },
  continents: [
    { code: "AF", name: "Afrique", trees: 10_920 },
    { code: "EU", name: "Europe", trees: 842 },
    { code: "AS", name: "Asie", trees: 505 },
    { code: "SA", name: "Amérique du Sud", trees: 201 },
    { code: "OC", name: "Océanie", trees: 12 },
  ],
  species: [
    { id: 1, name: "Manguier", trees: 4_310 },
    { id: 2, name: "Baobab", trees: 2_675 },
    { id: 3, name: "Anacardier", trees: 2_104 },
    { id: 4, name: "Neem", trees: 1_388 },
    { id: 5, name: "Palétuvier", trees: 902 },
    { id: 6, name: "Fromager", trees: 431 },
    { id: 7, name: "Cocotier", trees: 288 },
    { id: 8, name: "Chêne", trees: 95 },
  ],
  countries: [
    { code: "SN", name: "Sénégal", trees: 7_842, rank: 1 },
    { code: "GM", name: "Gambie", trees: 1_410, rank: 2 },
    { code: "ML", name: "Mali", trees: 906, rank: 3 },
    { code: "FR", name: "France", trees: 618, rank: 4 },
    { code: "GN", name: "Guinée", trees: 402, rank: 5 },
    { code: "IN", name: "Inde", trees: 331, rank: 6 },
    { code: "BR", name: "Brésil", trees: 201, rank: 7 },
    { code: "MA", name: "Maroc", trees: 160, rank: 8 },
    { code: "KE", name: "Kenya", trees: 160, rank: 8 },
    { code: "BE", name: "Belgique", trees: 124, rank: 10 },
  ],
  series: {
    day: series(
      days,
      [12, 18, 9, 22, 31, 27, 14, 19, 25, 33, 41, 38, 29, 17, 21, 36, 44, 39, 28, 24, 30, 47, 52, 49, 35, 26, 31, 43, 38, 34],
    ),
    week: series(weeks, [96, 118, 142, 131, 167, 189, 176, 203, 241, 228, 259, 214]),
    month: series(months, [410, 455, 520, 610, 702, 980, 1_540, 2_110, 1_895, 1_320, 1_004, 934]),
  },
};
