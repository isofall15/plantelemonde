import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  anonClient,
  apiUrl,
  cleanup,
  closePool,
  createActor,
  service,
  sql,
  type Actor,
  type Client,
} from "./helpers/db";

const PENDING = "plantation-pending";
const PUBLIC = "plantation-public";
const AVATARS = "avatars";
// Logos et photos montrés par les pages publiques : seul le serveur les écrit, après les avoir ré-encodés.
const SERVER_ONLY = ["partner-logos", "shop-logos", "product-photos"] as const;
const buckets = [PENDING, PUBLIC, AVATARS, ...SERVER_ONLY];

let alice: Actor;
let bob: Actor;
let moderator: Actor;
let admin: Actor;
let suspended: Actor;

// Trace de ce que les tests déposent, pour tout retirer à la fin.
const created = new Map<string, Set<string>>(buckets.map((bucket) => [bucket, new Set()]));

const image = (content = "image d'essai", type = "image/webp") => new Blob([content], { type });
const name = () => `${randomUUID()}.webp`;

async function upload(client: Client, bucket: string, path: string, file = image(), upsert = false) {
  created.get(bucket)!.add(path);
  return client.storage.from(bucket).upload(path, file, { upsert, contentType: file.type });
}

async function contentOf(bucket: string, path: string) {
  const { data } = await service.storage.from(bucket).download(path);
  return data ? data.text() : null;
}

beforeAll(async () => {
  [alice, bob, moderator, admin, suspended] = await Promise.all([
    createActor(),
    createActor(),
    createActor(["moderator"]),
    createActor(["admin"]),
    createActor(),
  ]);
  await sql("update public.profiles set status = 'suspended' where id = $1", [suspended.id]);
});

afterAll(async () => {
  for (const [bucket, paths] of created) {
    if (paths.size > 0) await service.storage.from(bucket).remove([...paths]);
  }
  await cleanup();
  await closePool();
});

describe("réglages des buckets", () => {
  it.each([
    [PENDING, false, 2_097_152, ["image/avif", "image/jpeg", "image/png", "image/webp"]],
    [PUBLIC, true, 2_097_152, ["image/webp"]],
    [AVATARS, true, 524_288, ["image/jpeg", "image/png", "image/webp"]],
    ["partner-logos", true, 524_288, ["image/jpeg", "image/png", "image/webp"]],
    ["shop-logos", true, 524_288, ["image/webp"]],
    ["product-photos", true, 1_048_576, ["image/webp"]],
  ])("%s", async (bucket, isPublic, limit, types) => {
    const { data, error } = await service.storage.getBucket(bucket);
    expect(error).toBeNull();
    expect(data?.public).toBe(isPublic);
    expect(data?.file_size_limit).toBe(limit);
    expect([...(data?.allowed_mime_types ?? [])].sort()).toEqual(types);
  });
});

describe(PENDING, () => {
  const path = () => `${alice.id}/${name()}`;
  let photo: string;

  beforeAll(async () => {
    photo = path();
    const { error } = await upload(alice.client, PENDING, photo, image("photo d'Alice"));
    expect(error).toBeNull();
  });

  it("le propriétaire lit sa photo", async () => {
    const { data, error } = await alice.client.storage.from(PENDING).download(photo);
    expect(error).toBeNull();
    expect(await data?.text()).toBe("photo d'Alice");
  });

  it("un visiteur ne la lit pas", async () => {
    const { data, error } = await anonClient().storage.from(PENDING).download(photo);
    expect(data).toBeNull();
    expect(error).not.toBeNull();
  });

  it("l'adresse publique ne la donne pas non plus", async () => {
    const response = await fetch(`${apiUrl}/storage/v1/object/public/${PENDING}/${photo}`);
    expect(response.ok).toBe(false);
  });

  it("un autre utilisateur ne la lit pas", async () => {
    const { data } = await bob.client.storage.from(PENDING).download(photo);
    expect(data).toBeNull();
  });

  it("un autre utilisateur ne la voit pas dans la liste", async () => {
    const { data } = await bob.client.storage.from(PENDING).list(alice.id);
    expect(data ?? []).toEqual([]);
  });

  it.each([
    ["un modérateur", () => moderator.client],
    ["un administrateur", () => admin.client],
  ])("%s la lit", async (_label, client) => {
    const { data, error } = await client().storage.from(PENDING).download(photo);
    expect(error).toBeNull();
    expect(await data?.text()).toBe("photo d'Alice");
  });

  it("un visiteur ne peut rien déposer", async () => {
    const target = path();
    const { error } = await upload(anonClient(), PENDING, target);
    expect(error).not.toBeNull();
    expect(await contentOf(PENDING, target)).toBeNull();
  });

  it("personne ne dépose dans le dossier d'un autre", async () => {
    for (const actor of [bob, moderator, admin]) {
      const target = path();
      const { error } = await upload(actor.client, PENDING, target);
      expect(error).not.toBeNull();
      expect(await contentOf(PENDING, target)).toBeNull();
    }
  });

  it("personne ne dépose à la racine du bucket", async () => {
    const target = name();
    const { error } = await upload(alice.client, PENDING, target);
    expect(error).not.toBeNull();
    expect(await contentOf(PENDING, target)).toBeNull();
  });

  it("un compte suspendu ne peut rien déposer", async () => {
    const target = `${suspended.id}/${name()}`;
    const { error } = await upload(suspended.client, PENDING, target);
    expect(error).not.toBeNull();
    expect(await contentOf(PENDING, target)).toBeNull();
  });

  it("une photo déposée ne peut pas être remplacée par son auteur", async () => {
    const { error } = await upload(alice.client, PENDING, photo, image("autre chose"), true);
    expect(error).not.toBeNull();
    expect(await contentOf(PENDING, photo)).toBe("photo d'Alice");
  });

  it("ni supprimée par son auteur, qui pourrait sinon la redéposer modifiée", async () => {
    await alice.client.storage.from(PENDING).remove([photo]);
    expect(await contentOf(PENDING, photo)).toBe("photo d'Alice");
  });

  it("ni déplacée par son auteur", async () => {
    await alice.client.storage.from(PENDING).move(photo, path());
    expect(await contentOf(PENDING, photo)).toBe("photo d'Alice");
  });

  it("refuse un fichier qui n'est pas une image", async () => {
    const target = path();
    const { error } = await upload(alice.client, PENDING, target, image("<script>", "text/html"));
    expect(error).not.toBeNull();
    expect(await contentOf(PENDING, target)).toBeNull();
  });

  it("refuse un fichier de plus de 2 Mo", async () => {
    const target = path();
    const { error } = await upload(alice.client, PENDING, target, image("a".repeat(2_100_000)));
    expect(error).not.toBeNull();
    expect(await contentOf(PENDING, target)).toBeNull();
  });
});

describe(PUBLIC, () => {
  const published = `essai/${name()}`;

  beforeAll(async () => {
    const { error } = await upload(service, PUBLIC, published, image("photo approuvée"));
    expect(error).toBeNull();
  });

  it("se lit sans compte, par son adresse publique", async () => {
    const response = await fetch(`${apiUrl}/storage/v1/object/public/${PUBLIC}/${published}`);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("photo approuvée");
  });

  it.each([
    ["un visiteur", () => anonClient(), () => `essai/${name()}`],
    ["un utilisateur, même dans un dossier à son nom", () => alice.client, () => `${alice.id}/${name()}`],
    ["un modérateur", () => moderator.client, () => `${moderator.id}/${name()}`],
    ["un administrateur", () => admin.client, () => `${admin.id}/${name()}`],
  ])("seul le serveur écrit : %s est refusé", async (_label, client, path) => {
    const target = path();
    const { error } = await upload(client(), PUBLIC, target);
    expect(error).not.toBeNull();
    expect(await contentOf(PUBLIC, target)).toBeNull();
  });

  it("personne d'autre que le serveur ne supprime", async () => {
    for (const client of [anonClient(), alice.client, admin.client]) {
      await client.storage.from(PUBLIC).remove([published]);
    }
    expect(await contentOf(PUBLIC, published)).toBe("photo approuvée");
  });
});

describe.each(SERVER_ONLY)("%s", (bucket) => {
  let file: string;

  beforeAll(async () => {
    file = `${alice.id}/${name()}`;
    const { error } = await upload(service, bucket, file, image("image contrôlée"));
    expect(error).toBeNull();
  });

  it("se lit sans compte, par son adresse publique", async () => {
    const response = await fetch(`${apiUrl}/storage/v1/object/public/${bucket}/${file}`);
    expect(response.status).toBe(200);
  });

  it("la liste des fichiers d'une personne n'est ouverte à personne", async () => {
    for (const client of [anonClient(), alice.client, bob.client]) {
      expect((await client.storage.from(bucket).list(alice.id)).data ?? []).toEqual([]);
    }
  });

  it.each([
    ["un visiteur", () => anonClient()],
    ["la personne nommée par le dossier", () => alice.client],
    ["un administrateur", () => admin.client],
  ])("seul le serveur écrit : %s est refusé", async (_label, client) => {
    const target = `${alice.id}/${name()}`;
    const { error } = await upload(client(), bucket, target);
    expect(error).not.toBeNull();
    expect(await contentOf(bucket, target)).toBeNull();
  });

  it("personne d'autre que le serveur ne remplace ni ne supprime", async () => {
    for (const client of [anonClient(), alice.client, admin.client]) {
      await upload(client, bucket, file, image("usurpée"), true);
      await client.storage.from(bucket).remove([file]);
    }
    expect(await contentOf(bucket, file)).toBe("image contrôlée");
  });
});

describe(AVATARS, () => {
  let avatar: string;

  beforeAll(async () => {
    avatar = `${alice.id}/${name()}`;
    const { error } = await upload(service, AVATARS, avatar, image("avatar d'Alice"));
    expect(error).toBeNull();
  });

  it("se lit sans compte, par son adresse publique", async () => {
    const response = await fetch(`${apiUrl}/storage/v1/object/public/${AVATARS}/${avatar}`);
    expect(response.status).toBe(200);
  });

  it("la liste des avatars d'une personne n'est pas ouverte aux autres", async () => {
    expect((await anonClient().storage.from(AVATARS).list(alice.id)).data ?? []).toEqual([]);
    expect((await bob.client.storage.from(AVATARS).list(alice.id)).data ?? []).toEqual([]);
  });

  it("personne n'écrit dans le dossier d'un autre", async () => {
    const target = `${alice.id}/${name()}`;
    const { error } = await upload(bob.client, AVATARS, target);
    expect(error).not.toBeNull();
    expect(await contentOf(AVATARS, target)).toBeNull();
  });

  it("personne ne remplace l'avatar d'un autre", async () => {
    const { error } = await upload(bob.client, AVATARS, avatar, image("usurpé"), true);
    expect(error).not.toBeNull();
    expect(await contentOf(AVATARS, avatar)).toBe("avatar d'Alice");
  });

  it("personne ne supprime l'avatar d'un autre", async () => {
    await bob.client.storage.from(AVATARS).remove([avatar]);
    expect(await contentOf(AVATARS, avatar)).toBe("avatar d'Alice");
  });

  it("un compte suspendu ne peut rien déposer", async () => {
    const target = `${suspended.id}/${name()}`;
    const { error } = await upload(suspended.client, AVATARS, target);
    expect(error).not.toBeNull();
    expect(await contentOf(AVATARS, target)).toBeNull();
  });

  // Les limites du bucket tiennent même pour le serveur, seul à y écrire.
  it("refuse un fichier de plus de 512 Ko", async () => {
    const target = `${alice.id}/${name()}`;
    const { error } = await upload(service, AVATARS, target, image("a".repeat(530_000)));
    expect(error).not.toBeNull();
    expect(await contentOf(AVATARS, target)).toBeNull();
  });

  it("refuse un SVG", async () => {
    const target = `${alice.id}/${randomUUID()}.svg`;
    const { error } = await upload(service, AVATARS, target, image("<svg/>", "image/svg+xml"));
    expect(error).not.toBeNull();
    expect(await contentOf(AVATARS, target)).toBeNull();
  });

  // Déposée avec le jeton de la personne, une photo garderait ses métadonnées, position comprise.
  it.each([
    ["une personne, dans son propre dossier", () => alice.client, () => alice.id],
    ["un modérateur, dans le sien", () => moderator.client, () => moderator.id],
    ["un administrateur, dans le sien", () => admin.client, () => admin.id],
  ])("seul le serveur écrit : %s est refusé", async (_label, client, folder) => {
    const target = `${folder()}/${name()}`;
    const { error } = await upload(client(), AVATARS, target);
    expect(error).not.toBeNull();
    expect(await contentOf(AVATARS, target)).toBeNull();
  });

  it("le propriétaire ne remplace pas son avatar sans passer par le serveur", async () => {
    const { error } = await upload(alice.client, AVATARS, avatar, image("avec sa position"), true);
    expect(error).not.toBeNull();
    expect(await contentOf(AVATARS, avatar)).toBe("avatar d'Alice");
  });

  it("ni ne le déplace, ni ne le supprime", async () => {
    await alice.client.storage.from(AVATARS).move(avatar, `${alice.id}/${name()}`);
    await alice.client.storage.from(AVATARS).remove([avatar]);
    expect(await contentOf(AVATARS, avatar)).toBe("avatar d'Alice");
  });
});
