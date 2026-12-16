// Schémas de la déclaration d'une plantation : ce qui est accepté, ce qui est refusé, et pourquoi.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { z } from "zod";

import {
  createPlantationSchema,
  listPlantationsQuerySchema,
  moderationSchema,
  plantationParamsSchema,
  plantedOnBounds,
  pointSchema,
  referenceQuerySchema,
  updatePlantationSchema,
} from "@/lib/validations/plantation";

const valid = {
  client_id: "3f2b8a52-6c1d-4f0a-9c3e-2b7a1d9e5f10",
  tree_type_id: 1,
  country_code: "SN",
  city: "Kafountine",
  latitude: 12.923456,
  longitude: -16.743219,
  location_source: "gps",
  accuracy_m: 12,
  planted_on: "2026-06-10",
  message: "Un manguier pour l'école",
};

const without = (...fields: (keyof typeof valid)[]) =>
  Object.fromEntries(Object.entries(valid).filter(([field]) => !(fields as string[]).includes(field)));

const create = (changes: Record<string, unknown>) => createPlantationSchema.safeParse({ ...valid, ...changes });

function issues(result: z.ZodSafeParseResult<unknown>) {
  return result.success ? [] : result.error.issues.map((issue) => `${issue.path.join(".")}:${issue.message}`);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-06-15T12:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("déclaration", () => {
  it("accepte une déclaration complète", () => {
    expect(create({})).toEqual({ success: true, data: valid });
  });

  it("accepte le strict nécessaire", () => {
    expect(createPlantationSchema.safeParse(without("city", "accuracy_m", "message")).success).toBe(true);
  });

  it.each(["user_id", "status", "approved_at", "public_location", "continent_code", "review_reasons"])(
    "refuse le champ « %s », qui ne se choisit pas",
    (field) => {
      expect(create({ [field]: "quelque chose" }).success).toBe(false);
    },
  );
});

describe("position inscrite dans la photo, lue par le navigateur", () => {
  const parse = (photo_location: unknown) => create({ photo_location }).success;

  it("est facultative", () => {
    expect(create({}).success).toBe(true);
  });

  it.each([
    ["un point", { latitude: 12.9, longitude: -16.7 }, true],
    ["une latitude impossible", { latitude: 91, longitude: 0 }, false],
    ["une longitude impossible", { latitude: 0, longitude: -181 }, false],
    ["un point incomplet", { latitude: 12.9 }, false],
    ["un champ en trop", { latitude: 12.9, longitude: -16.7, altitude: 3 }, false],
    ["null", null, false],
  ])("%s", (_name, value, accepted) => {
    expect(parse(value)).toBe(accepted);
  });
});

describe("listes du formulaire", () => {
  it.each(["fr", "en", "ar"])("la langue « %s » est connue", (locale) => {
    expect(referenceQuerySchema.safeParse({ locale }).success).toBe(true);
  });

  it.each([{}, { locale: "xx" }, { locale: "fr", page: "2" }])("%j est refusé", (query) => {
    expect(referenceQuerySchema.safeParse(query).success).toBe(false);
  });

  it.each([
    [{ latitude: 12.9234, longitude: -16.7432 }, true],
    [{ latitude: 95, longitude: 0 }, false],
    [{ latitude: 12.9234 }, false],
    [{ latitude: "12.9", longitude: "-16.7" }, false],
  ])("point %j : %s", (point, accepted) => {
    expect(pointSchema.safeParse(point).success).toBe(accepted);
  });
});

describe("client_id", () => {
  it.each(["", "abc", "12345678-1234-1234-1234-123456789012", "6fa459ea-ee8a-11d2-90d4-00805f9b34fb", 42])(
    "refuse %j",
    (value) => {
      expect(issues(create({ client_id: value }))).toContain("client_id:invalid");
    },
  );
});

describe("coordonnées", () => {
  it.each([
    ["latitude", -90],
    ["latitude", 90],
    ["latitude", 0],
    ["longitude", -180],
    ["longitude", 180],
    ["longitude", 0],
  ])("accepte %s = %d", (field, value) => {
    expect(create({ [field]: value }).success).toBe(true);
  });

  it.each([
    ["latitude", -90.000001],
    ["latitude", 90.000001],
    ["latitude", Number.NaN],
    ["latitude", "12.9"],
    ["latitude", null],
    ["longitude", -180.000001],
    ["longitude", 180.000001],
    ["longitude", Number.POSITIVE_INFINITY],
    ["longitude", undefined],
  ])("refuse %s = %s", (field, value) => {
    expect(issues(create({ [field]: value }))).toContain(`${field}:invalid`);
  });

  it.each([0, 100_000, null])("accepte une précision de %s", (value) => {
    expect(create({ accuracy_m: value }).success).toBe(true);
  });

  it.each([-1, 100_001, "12"])("refuse une précision de %s", (value) => {
    expect(issues(create({ accuracy_m: value }))).toContain("accuracy_m:invalid");
  });

  it("refuse une provenance inconnue", () => {
    expect(issues(create({ location_source: "devinée" }))).toContain("location_source:invalid");
  });
});

describe("date de plantation", () => {
  it("va d'un an avant le jour d'UTC−12 au jour d'UTC+14", () => {
    expect(plantedOnBounds(new Date("2026-06-15T12:00:00Z"))).toEqual({ min: "2025-06-15", max: "2026-06-16" });
    expect(plantedOnBounds(new Date("2026-06-15T05:00:00Z"))).toEqual({ min: "2025-06-14", max: "2026-06-15" });
  });

  it.each(["2025-06-15", "2026-06-15", "2026-06-16"])("accepte %s", (date) => {
    expect(create({ planted_on: date }).success).toBe(true);
  });

  it.each([
    ["2026-06-17", "dateInFuture"],
    ["2027-01-01", "dateInFuture"],
    ["2025-06-14", "dateTooOld"],
    ["2000-01-01", "dateTooOld"],
  ])("refuse %s : %s", (date, reason) => {
    expect(issues(create({ planted_on: date }))).toContain(`planted_on:${reason}`);
  });

  it.each(["2026-02-30", "15/06/2026", "hier", "", "2026-06-10T10:00:00Z", 20260610])("refuse %j", (date) => {
    expect(issues(create({ planted_on: date }))).toContain("planted_on:invalid");
  });
});

describe("type d'arbre", () => {
  const other = without("tree_type_id");

  it("« Autre » avec un libellé n'a pas besoin d'identifiant", () => {
    expect(createPlantationSchema.safeParse({ ...other, other_tree_label: "Néré" }).success).toBe(true);
  });

  it("« Autre » sans libellé est refusé", () => {
    expect(issues(createPlantationSchema.safeParse(other))).toEqual(["other_tree_label:otherTreeRequired"]);
  });

  it.each(["", "   ", "​​"])("un libellé vide une fois nettoyé (%j) est refusé", (label) => {
    expect(issues(createPlantationSchema.safeParse({ ...other, other_tree_label: label }))).toContain(
      "other_tree_label:required",
    );
  });

  it("un libellé de 80 caractères passe, de 81 non", () => {
    expect(createPlantationSchema.safeParse({ ...other, other_tree_label: "a".repeat(80) }).success).toBe(true);
    expect(issues(createPlantationSchema.safeParse({ ...other, other_tree_label: "a".repeat(81) }))).toContain(
      "other_tree_label:tooLong",
    );
  });

  it.each([0, -3, 1.5, 40_000, "3"])("refuse l'identifiant %j", (value) => {
    expect(issues(create({ tree_type_id: value }))).toContain("tree_type_id:invalid");
  });
});

describe("textes", () => {
  it("un message de 500 caractères passe, de 501 non", () => {
    expect(create({ message: "a".repeat(500) }).success).toBe(true);
    expect(issues(create({ message: "a".repeat(501) }))).toContain("message:tooLong");
  });

  it("la longueur se compte en caractères, comme en base : un emoji vaut un", () => {
    expect(create({ message: "🌳".repeat(500) }).success).toBe(true);
    expect(issues(create({ message: "🌳".repeat(501) }))).toContain("message:tooLong");
  });

  it("le message garde ses retours à la ligne et perd ses caractères de contrôle", () => {
    expect(create({ message: "  Première ligne\u0007\nSeconde ‮ligne  " }).data?.message).toBe(
      "Première ligne\nSeconde ligne",
    );
  });

  it.each(["", "   ", null])("un message %j est enregistré vide", (value) => {
    expect(create({ message: value }).data?.message).toBeNull();
  });

  it("la ville tient sur une ligne, en 120 caractères", () => {
    expect(create({ city: "Diannah\nKafountine" }).data?.city).toBe("Diannah Kafountine");
    expect(issues(create({ city: "a".repeat(121) }))).toContain("city:tooLong");
  });

  it.each(["sn", "SEN", "S", "", 221])("refuse le pays %j", (value) => {
    expect(issues(create({ country_code: value }))).toContain("country_code:invalid");
  });
});

describe("modification", () => {
  const update = (changes: unknown) => updatePlantationSchema.safeParse(changes);

  it.each([
    [{}],
    [{ message: "Il a grandi" }],
    [{ city: null }],
    [{ latitude: 14.69, longitude: -17.44 }],
    [{ other_tree_label: "Néré" }],
    [{ tree_type_id: 3 }],
  ])("accepte %j", (changes) => {
    expect(update(changes).success).toBe(true);
  });

  it.each([[{ latitude: 14.69 }], [{ longitude: -17.44 }]])("latitude et longitude vont ensemble : %j", (changes) => {
    expect(issues(update(changes))).toContain("longitude:required");
  });

  it.each(["client_id", "user_id", "status", "moderation_note", "correction_requested_at"])(
    "refuse le champ « %s »",
    (field) => {
      expect(update({ [field]: "x" }).success).toBe(false);
    },
  );

  it("refuse une date future", () => {
    expect(issues(update({ planted_on: "2026-06-17" }))).toContain("planted_on:dateInFuture");
  });

  it("ne juge pas l'ancienneté : elle part du jour de la déclaration, que la base connaît", () => {
    expect(update({ planted_on: "2025-01-01" }).success).toBe(true);
  });
});

describe("liste", () => {
  it.each([[{}], [{ status: "approved" }], [{ cursor: "abc" }]])("accepte %j", (query) => {
    expect(listPlantationsQuerySchema.safeParse(query).success).toBe(true);
  });

  it.each([
    [{ status: "tout" }],
    [{ status: ["pending", "approved"] }],
    [{ limit: "1000" }],
    [{ user_id: "3f2b8a52-6c1d-4f0a-9c3e-2b7a1d9e5f10" }],
    [{ cursor: "a".repeat(301) }],
  ])("refuse %j", (query) => {
    expect(listPlantationsQuerySchema.safeParse(query).success).toBe(false);
  });
});

describe("identifiant dans l'adresse", () => {
  it("doit être un UUID", () => {
    expect(plantationParamsSchema.safeParse({ id: valid.client_id }).success).toBe(true);
    expect(plantationParamsSchema.safeParse({ id: "42; drop table plantations" }).success).toBe(false);
  });
});

describe("décision de modération", () => {
  // Tel que PostgREST rend `updated_at`, microsecondes comprises.
  const seen_at = "2026-06-15T11:59:58.123456+00:00";
  const decide = (decision: unknown) => moderationSchema.safeParse(decision);

  it.each([
    [{ action: "approve", seen_at }],
    [{ action: "reject", seen_at, reason: "La photo ne montre pas d'arbre." }],
    [{ action: "request_correction", seen_at, message: "La photo est floue." }],
    [{ action: "flag", seen_at }],
    [{ action: "flag", seen_at, reason: "Photo déjà vue ailleurs" }],
  ])("accepte %j", (decision) => {
    expect(decide(decision).success).toBe(true);
  });

  it.each([
    ["sans version vue", { action: "approve" }],
    ["version illisible", { action: "approve", seen_at: "tout à l'heure" }],
    ["refus sans motif", { action: "reject", seen_at }],
    ["refus au motif vide", { action: "reject", seen_at, reason: "   " }],
    ["correction sans message", { action: "request_correction", seen_at }],
    ["motif trop long", { action: "reject", seen_at, reason: "a".repeat(1001) }],
    ["action inconnue", { action: "delete", seen_at }],
    ["champ en trop", { action: "approve", seen_at, approved_by: "quelqu'un" }],
  ])("refuse : %s", (_name, decision) => {
    expect(decide(decision).success).toBe(false);
  });
});
