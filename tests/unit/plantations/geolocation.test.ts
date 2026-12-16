// @vitest-environment node
// Cohérence entre le point déclaré, le pays déclaré et la position inscrite dans la photo.
import { describe, expect, it } from "vitest";

import { countryReason, distanceKm, photoLocationReason } from "@/lib/geolocation/plantation-checks";

const kafountine = { latitude: 12.9234, longitude: -16.7432 };
const dakar = { latitude: 14.6928, longitude: -17.4441 };
const banjul = { latitude: 13.4549, longitude: -16.5775 };

describe("pays déclaré", () => {
  it.each([
    ["Kafountine au Sénégal", "SN", kafountine],
    ["Dakar au Sénégal", "SN", dakar],
    ["Banjul en Gambie", "GM", banjul],
    ["Paris en France", "FR", { latitude: 48.8566, longitude: 2.3522 }],
    ["La Réunion, déclarée comme territoire", "RE", { latitude: -21.1151, longitude: 55.5364 }],
    ["La Réunion, déclarée comme française", "FR", { latitude: -21.1151, longitude: 55.5364 }],
  ])("%s : rien à signaler", (_name, country, point) => {
    expect(countryReason(country, point)).toBeNull();
  });

  it.each([
    ["Banjul déclaré au Sénégal", "SN", banjul],
    ["Dakar déclaré en France", "FR", dakar],
  ])("%s : à vérifier", (_name, country, point) => {
    expect(countryReason(country, point)).toBe("country_mismatch");
  });

  it.each([
    ["en plein Atlantique", { latitude: 20, longitude: -35 }],
    ["au pôle Nord", { latitude: 90, longitude: 0 }],
  ])("un point %s n'est dans aucun pays", (_name, point) => {
    expect(countryReason("SN", point)).toBe("country_unknown");
  });
});

describe("distance", () => {
  it("est nulle entre un point et lui-même", () => {
    expect(distanceKm(dakar, dakar)).toBe(0);
  });

  it("vaut environ 212 km de Dakar à Kafountine, dans les deux sens", () => {
    expect(distanceKm(dakar, kafountine)).toBeGreaterThan(205);
    expect(distanceKm(dakar, kafountine)).toBeLessThan(215);
    expect(distanceKm(kafountine, dakar)).toBeCloseTo(distanceKm(dakar, kafountine), 6);
  });

  it("ne déborde pas entre deux points opposés", () => {
    expect(distanceKm({ latitude: 0, longitude: 0 }, { latitude: 0, longitude: 180 })).toBeCloseTo(20_015, -1);
  });

  it("passe la ligne de changement de date par le court chemin", () => {
    expect(distanceKm({ latitude: 0, longitude: 179.9 }, { latitude: 0, longitude: -179.9 })).toBeLessThan(25);
  });
});

describe("position de la photo", () => {
  it("sans position, rien à dire", () => {
    expect(photoLocationReason(kafountine, null)).toBeNull();
  });

  it("à quelques kilomètres, rien à signaler", () => {
    expect(photoLocationReason(kafountine, { latitude: 13.1, longitude: -16.75 })).toBeNull();
  });

  it("au-delà de 50 km, à vérifier", () => {
    expect(photoLocationReason(kafountine, dakar)).toBe("photo_location_mismatch");
    expect(photoLocationReason(kafountine, { latitude: 13.4, longitude: -16.7432 })).toBe("photo_location_mismatch");
  });
});
