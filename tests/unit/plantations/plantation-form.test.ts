// Ce qu'il faut avoir rempli pour passer chaque étape, et ce qui part vers l'API.
import { describe, expect, it } from "vitest";

import type { PlantationFields } from "@/lib/offline/draft";
import { createPlantationSchema } from "@/lib/validations/plantation";
import {
  emptyFields,
  firstInvalidStep,
  formatCoordinate,
  localDate,
  parseCoordinate,
  stepForServerFields,
  stepIds,
  toSubmissionData,
  validateStep,
  type StepId,
} from "@/lib/validations/plantation-form";

// Midi, heure locale : la date du jour ne dépend pas du fuseau de la machine de test.
const now = new Date(2026, 11, 16, 12);

const filled: PlantationFields = {
  ...emptyFields(now),
  latitude: "12,9234",
  longitude: "-16,7432",
  treeTypeId: 4,
  treeName: "Baobab",
  countryCode: "SN",
  countryName: "Sénégal",
  continentName: "Afrique",
  city: "Kafountine",
};

const check = (step: StepId, changes: Partial<typeof filled>, hasPhoto = true) =>
  validateStep(step, { ...filled, ...changes }, hasPhoto, now);

describe("parseCoordinate", () => {
  it.each([
    ["12,9234", 90, 12.9234],
    ["12.9234", 90, 12.9234],
    [" -16,7432 ", 180, -16.7432],
    ["−16,7432", 180, -16.7432],
    ["–16.7432", 180, -16.7432],
    ["+5", 90, 5],
    ["90", 90, 90],
    ["-180", 180, -180],
    ["0", 90, 0],
    [",5", 90, 0.5],
    ["12.", 90, 12],
  ] as const)("« %s » vaut %d", (text, limit, expected) => {
    expect(parseCoordinate(text, limit)).toBe(expected);
  });

  it.each([
    ["", 90],
    ["nord", 90],
    ["90,0001", 90],
    ["-91", 90],
    ["181", 180],
    ["12,9,3", 90],
    ["1e2", 180],
    ["12°55", 90],
    ["Infinity", 180],
    ["0x10", 90],
  ] as const)("« %s » n'est pas une coordonnée à ±%d", (text, limit) => {
    expect(parseCoordinate(text, limit)).toBeNull();
  });
});

describe("formatCoordinate", () => {
  it.each([
    [12.923456, "fr", "12,923456"],
    [-16.7432, "en", "-16.7432"],
    [123.5, "en", "123.5"],
  ])("%d en %s s'écrit « %s »", (value, locale, expected) => {
    expect(formatCoordinate(value, locale)).toBe(expected);
  });

  it.each(["fr", "en", "ar"])("ce qu'il écrit en %s se relit", (locale) => {
    expect(parseCoordinate(formatCoordinate(-16.743219, locale), 180)).toBe(-16.743219);
  });
});

describe("départ", () => {
  it("la date proposée est celle du jour, au calendrier du téléphone", () => {
    expect(localDate(new Date(2026, 0, 5, 0, 30))).toBe("2026-01-05");
    expect(emptyFields(now).plantedOn).toBe("2026-12-16");
  });

  it("rien d'autre n'est rempli", () => {
    expect(emptyFields(now)).toMatchObject({
      latitude: "",
      longitude: "",
      locationSource: "manual",
      accuracy: null,
      treeTypeId: null,
      countryCode: "",
      city: "",
      message: "",
    });
  });

  it("les étapes sont celles du cahier des charges, dans l'ordre", () => {
    expect(stepIds).toEqual(["photo", "position", "tree", "place", "details", "summary"]);
  });
});

describe("étape photo", () => {
  it("demande une photo", () => {
    expect(check("photo", {}, false)).toEqual({ photo: "photoRequired" });
    expect(check("photo", {}, true)).toEqual({});
  });
});

describe("étape position", () => {
  it.each([
    ["rien", { latitude: "", longitude: " " }, { latitude: "positionRequired" }],
    ["latitude hors bornes", { latitude: "123" }, { latitude: "latitude" }],
    ["longitude illisible", { longitude: "ouest" }, { longitude: "longitude" }],
    ["les deux fausses", { latitude: "x", longitude: "999" }, { latitude: "latitude", longitude: "longitude" }],
    ["une seule remplie", { longitude: "" }, { longitude: "longitude" }],
    ["les deux justes", {}, {}],
  ])("%s", (_name, changes, expected) => {
    expect(check("position", changes)).toEqual(expected);
  });
});

describe("étape arbre", () => {
  it.each([
    ["aucun choix", { treeTypeId: null }, { treeTypeId: "treeRequired" }],
    ["un arbre de la liste", {}, {}],
    ["« Autre » sans nom", { treeIsOther: true, otherTreeLabel: "  " }, { otherTreeLabel: "otherTreeRequired" }],
    ["« Autre » avec un nom trop long", { treeIsOther: true, otherTreeLabel: "a".repeat(500) }, { otherTreeLabel: "tooLong" }],
    ["« Autre » avec un nom", { treeIsOther: true, otherTreeLabel: "Néré" }, {}],
    ["un nom écrit sans la liste", { treeTypeId: null, treeIsOther: true, otherTreeLabel: "Néré" }, {}],
  ])("%s", (_name, changes, expected) => {
    expect(check("tree", changes)).toEqual(expected);
  });
});

describe("étape lieu", () => {
  it.each([
    ["sans pays", { countryCode: "" }, { countryCode: "countryRequired" }],
    ["sans ville : elle est facultative", { city: "" }, {}],
    ["une ville interminable", { city: "a".repeat(500) }, { city: "tooLong" }],
  ])("%s", (_name, changes, expected) => {
    expect(check("place", changes)).toEqual(expected);
  });
});

describe("étape date et message", () => {
  it.each([
    ["aujourd'hui, sans message", {}, {}],
    ["date effacée", { plantedOn: "" }, { plantedOn: "dateRequired" }],
    ["dans un mois", { plantedOn: "2027-01-20" }, { plantedOn: "dateInFuture" }],
    ["il y a vingt ans", { plantedOn: "2006-12-16" }, { plantedOn: "dateTooOld" }],
    ["message de 500 caractères", { message: "a".repeat(500) }, {}],
    ["message de 500 emojis", { message: "🌳".repeat(500) }, {}],
    ["message de 501 caractères", { message: "a".repeat(501) }, { message: "tooLong" }],
  ])("%s", (_name, changes, expected) => {
    expect(check("details", changes)).toEqual(expected);
  });
});

describe("firstInvalidStep", () => {
  it("rien à redire : null", () => {
    expect(firstInvalidStep(filled, true, now)).toBeNull();
  });

  it("rend la première étape en défaut, pas la dernière", () => {
    expect(firstInvalidStep({ ...filled, treeTypeId: null, countryCode: "" }, true, now)).toEqual({
      step: "tree",
      errors: { treeTypeId: "treeRequired" },
    });
    expect(firstInvalidStep(filled, false, now)?.step).toBe("photo");
  });

  it("le récapitulatif n'a rien à valider", () => {
    expect(check("summary", { latitude: "" }, false)).toEqual({});
  });
});

describe("stepForServerFields", () => {
  it.each([
    [["photo"], "photo"],
    [["body.latitude"], "position"],
    [["body.accuracy_m"], "position"],
    [["body.tree_type_id"], "tree"],
    [["body.other_tree_label"], "tree"],
    [["body.city"], "place"],
    [["body.country_code"], "place"],
    [["body.planted_on"], "details"],
    [["body.message"], "details"],
    [["body.photo_location.latitude", "body.message"], "details"],
    [["body.client_id"], "summary"],
    [[], "summary"],
  ])("%j rouvre « %s »", (fields, step) => {
    expect(stepForServerFields(fields)).toBe(step);
  });
});

describe("toSubmissionData", () => {
  const location = { latitude: 12.92, longitude: -16.74 };

  it("donne ce que le schéma de l'API accepte", () => {
    const data = toSubmissionData({ ...filled, plantedOn: localDate(new Date()) }, location);

    const parsed = createPlantationSchema.safeParse({ ...data, client_id: "6f9a1c1e-3b7a-4d2b-9b1a-0d8f3c2e1a4b" });

    expect(parsed.error?.issues ?? []).toEqual([]);
  });

  it("une position du GPS garde sa précision", () => {
    expect(toSubmissionData({ ...filled, locationSource: "gps", accuracy: 8 }, null)).toMatchObject({
      latitude: 12.9234,
      longitude: -16.7432,
      location_source: "gps",
      accuracy_m: 8,
    });
  });

  it("une position écrite à la main n'en a pas", () => {
    expect(toSubmissionData({ ...filled, locationSource: "manual", accuracy: 8 }, null).accuracy_m).toBeNull();
  });

  it("un arbre de la liste part sans libellé libre", () => {
    const data = toSubmissionData({ ...filled, otherTreeLabel: "resté d'un essai" }, null);

    expect(data.tree_type_id).toBe(4);
    expect(data).not.toHaveProperty("other_tree_label");
  });

  it("un nom écrit sans la liste part seul", () => {
    const data = toSubmissionData({ ...filled, treeTypeId: null, treeIsOther: true, otherTreeLabel: " Néré " }, null);

    expect(data.other_tree_label).toBe("Néré");
    expect(data).not.toHaveProperty("tree_type_id");
  });

  it("ville et message vides partent à null", () => {
    expect(toSubmissionData({ ...filled, city: "  ", message: "" }, null)).toMatchObject({ city: null, message: null });
  });

  it("la position de la photo n'est jointe que si elle existe", () => {
    expect(toSubmissionData(filled, location).photo_location).toEqual(location);
    expect(toSubmissionData(filled, null)).not.toHaveProperty("photo_location");
  });

  it("des coordonnées illisibles ne deviennent jamais un point valide", () => {
    const data = toSubmissionData({ ...filled, latitude: "", longitude: "x" }, null);

    expect(data.latitude).toBeNaN();
    expect(data.longitude).toBeNaN();
  });
});
