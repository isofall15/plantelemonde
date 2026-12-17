/** Haut de l'axe : la plus petite valeur ronde (1, 2 ou 5 fois une puissance de dix) qui contient `value`. */
export function axisMax(value: number): number {
  if (value <= 1) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 5].find((candidate) => candidate * power >= value) ?? 10;
  return step * power;
}

export type Point = { x: number; y: number };

const round = (value: number) => Math.round(value * 100) / 100;

/** La place de chaque valeur dans un cadre de `width` sur `height`, l'origine en haut à gauche. */
export function plot(values: readonly number[], max: number, width: number, height: number): Point[] {
  const step = values.length > 1 ? width / (values.length - 1) : 0;
  return values.map((value, index) => ({
    x: round(values.length > 1 ? index * step : width / 2),
    y: round(height - (value / max) * height),
  }));
}

/** Attribut `d` de la courbe qui relie ces points. */
export function linePath(points: readonly Point[]): string {
  return points.map(({ x, y }, index) => `${index === 0 ? "M" : "L"}${x} ${y}`).join("");
}

/** Attribut `d` de la surface comprise entre la courbe et le bas du cadre. */
export function areaPath(points: readonly Point[], height: number): string {
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return "";
  return `${linePath(points)}L${last.x} ${height}L${first.x} ${height}Z`;
}
