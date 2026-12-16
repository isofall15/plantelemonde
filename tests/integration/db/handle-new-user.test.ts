import { randomUUID } from "node:crypto";

import { afterAll, describe, expect, it } from "vitest";

import {
  anonClient,
  cleanup,
  closePool,
  createActor,
  createUser,
  PASSWORD,
  sql,
  trackUser,
} from "./helpers/db";

afterAll(async () => {
  await cleanup();
  await closePool();
});

type ProfileRow = {
  first_name: string | null;
  last_name: string | null;
  country_code: string | null;
  continent_code: string | null;
  status: string;
  approved_trees_count: number;
};

const profileOf = async (id: string) =>
  (
    await sql<ProfileRow>(
      `select first_name, last_name, country_code, continent_code, status, approved_trees_count
         from public.profiles where id = $1`,
      [id],
    )
  )[0];

const rolesOf = async (id: string) =>
  (await sql<{ role: string }>("select role::text from public.user_roles where user_id = $1", [id])).map(
    (row) => row.role,
  );

const profileFor = async (metadata: Record<string, unknown>) =>
  profileOf((await createUser(metadata)).id);

describe("handle_new_user", () => {
  it("crée le profil et le rôle user à l'inscription publique", async () => {
    const { data, error } = await anonClient().auth.signUp({
      email: `test-${randomUUID()}@plantelemonde.test`,
      password: PASSWORD,
      options: { data: { first_name: "Ndèye", last_name: "Sagna", country_code: "SN" } },
    });
    expect(error).toBeNull();
    const id = data.user!.id;
    trackUser(id);

    expect(await profileOf(id)).toEqual({
      first_name: "Ndèye",
      last_name: "Sagna",
      country_code: "SN",
      continent_code: "AF",
      status: "active",
      approved_trees_count: 0,
    });
    expect(await rolesOf(id)).toEqual(["user"]);
  });

  it("crée un profil vide quand il n'y a aucune métadonnée", async () => {
    expect(await profileFor({})).toMatchObject({
      first_name: null,
      last_name: null,
      country_code: null,
      continent_code: null,
    });
  });
});

describe("métadonnées malveillantes", () => {
  it.each([
    ["role", { role: "superadmin" }],
    ["roles", { roles: ["admin", "superadmin"] }],
    ["app_role", { app_role: "moderator" }],
  ])("aucun rôle ne peut venir de la clé %s", async (_key, metadata) => {
    const { id } = await createUser(metadata);
    expect(await rolesOf(id)).toEqual(["user"]);
  });

  it("statut, compteur et continent ne peuvent pas être choisis", async () => {
    expect(
      await profileFor({
        country_code: "FR",
        continent_code: "AS",
        status: "suspended",
        approved_trees_count: 999,
      }),
    ).toMatchObject({ continent_code: "EU", status: "active", approved_trees_count: 0 });
  });

  it.each([
    ["trop long", "a".repeat(101)],
    ["démesuré", "a".repeat(50_000)],
    ["balise HTML", "<script>alert(1)</script>"],
    ["adresse", "http://exemple.test"],
    ["chiffres seuls", "123456"],
    ["caractère de contrôle", "Awa\u0007"],
    ["inversion du sens d'écriture", "Awa‮attaid"],
    ["espaces seuls", "     "],
    ["chaîne vide", ""],
    ["nombre", 42],
    ["objet", { texte: "Awa" }],
    ["tableau", ["Awa"]],
    ["null", null],
  ])("un prénom « %s » est écarté, sans bloquer l'inscription", async (_label, value) => {
    expect(await profileFor({ first_name: value, last_name: "Diatta" })).toMatchObject({
      first_name: null,
      last_name: "Diatta",
    });
  });

  it.each(["XX", "SEN", "", "'; drop table public.profiles; --", 12])(
    "un pays « %s » est écarté",
    async (value) => {
      expect(await profileFor({ country_code: value })).toMatchObject({
        country_code: null,
        continent_code: null,
      });
    },
  );
});

describe("noms légitimes", () => {
  it.each([
    "Jean-Pierre",
    "O'Connor",
    "N’Diaye",
    "Aïssatou",
    "Mamadou Lamine",
    "J. B.",
    "أحمد",
    "Дмитрий",
    "李小龙",
    "प्रिया",
    "a".repeat(100),
  ])("%s est conservé tel quel", async (name) => {
    expect((await profileFor({ first_name: name }))?.first_name).toBe(name);
  });

  it("les espaces en trop sont retirés", async () => {
    expect((await profileFor({ first_name: "  Awa   Marie  " }))?.first_name).toBe("Awa Marie");
  });

  it("les accents décomposés sont recomposés", async () => {
    expect((await profileFor({ first_name: "Nèné" }))?.first_name).toBe("Nèné");
  });

  it("un code pays en minuscules est reconnu", async () => {
    expect((await profileFor({ country_code: "sn" }))?.country_code).toBe("SN");
  });
});

describe("après l'inscription", () => {
  it("modifier ses métadonnées ne donne aucun rôle", async () => {
    const actor = await createActor();
    const { error } = await actor.client.auth.updateUser({ data: { role: "superadmin" } });
    expect(error).toBeNull();
    expect(await rolesOf(actor.id)).toEqual(["user"]);
  });
});
