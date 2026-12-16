// Le parcours d'une déclaration sur le build de production : ce que les tests d'intégration ne
// voient pas, c'est Next.js lui-même (module natif sharp, cookies, revalidation du cache).
import { randomUUID } from "node:crypto";

import { expect, test, type APIRequestContext, type Cookie, type PlaywrightWorkerArgs } from "@playwright/test";
import sharp from "sharp";

import { localSupabase, sessionCookies, temporaryAccount } from "./helpers/session";

type Plantation = {
  id: string;
  status: string;
  updated_at: string;
  photo: { thumbnail_url: string; medium_url: string; width: number } | null;
};

async function as(
  playwright: PlaywrightWorkerArgs["playwright"],
  cookies: Cookie[],
  baseURL: string,
): Promise<APIRequestContext> {
  const octet = () => Math.floor(Math.random() * 250) + 1;
  return playwright.request.newContext({
    baseURL,
    storageState: { cookies, origins: [] },
    extraHTTPHeaders: { origin: baseURL, "x-vercel-forwarded-for": `10.${octet()}.${octet()}.${octet()}` },
  });
}

test.describe("déclaration d'une plantation", () => {
  test.skip(!localSupabase(), "Supabase local requis : npm run db:start");

  test("déclarer, rejouer, approuver, retirer, supprimer", async ({ playwright, baseURL }, testInfo) => {
    // Sans rendu : une seule taille d'écran suffit.
    test.skip(testInfo.project.name !== "desktop", "test d'API, indépendant de l'écran");

    // Compte jetable : une première approbation lui donne le rôle `planter`.
    const account = await temporaryAccount(baseURL!);
    const planter = await as(playwright, account.cookies, baseURL!);
    const moderator = await as(playwright, await sessionCookies("moderator", baseURL!), baseURL!);

    const file = await sharp({ create: { width: 1200, height: 900, channels: 3, background: "#1e8232" } })
      .withExif({
        IFD0: { Make: "AppareilDeTest" },
        IFD3: { GPSLatitudeRef: "N", GPSLatitude: "12/1 55/1 24/1", GPSLongitudeRef: "W", GPSLongitude: "16/1 44/1 35/1" },
      })
      .jpeg()
      .toBuffer();
    const multipart = {
      data: JSON.stringify({
        client_id: randomUUID(),
        other_tree_label: "Néré",
        country_code: "SN",
        city: "Kafountine",
        latitude: 12.923456,
        longitude: -16.743219,
        location_source: "gps",
        planted_on: new Date(Date.now() - 86_400_000).toISOString().slice(0, 10),
      }),
      photo: { name: "arbre.jpg", mimeType: "image/jpeg", buffer: file },
    };

    const read = async (id: string): Promise<Plantation> => {
      const response = await planter.get(`/api/plantations/${id}`);
      expect(response.status()).toBe(200);
      return ((await response.json()) as { data: Plantation }).data;
    };
    const decide = async (context: APIRequestContext, id: string, action: string) =>
      context.post(`/api/plantations/${id}/moderation`, { data: { action, seen_at: (await read(id)).updated_at } });

    let plantation: Plantation | undefined;
    let removed = false;
    try {
      const created = await planter.post("/api/plantations", { multipart });
      expect(created.status(), await created.text()).toBe(201);
      plantation = ((await created.json()) as { data: Plantation }).data;
      expect(plantation.status).toBe("pending");
      expect(plantation.photo?.width).toBe(960);

      const replay = await planter.post("/api/plantations", { multipart });
      expect(replay.status()).toBe(200);
      expect(((await replay.json()) as { data: Plantation }).data.id).toBe(plantation.id);

      const path = /\/plantation-pending\/([^?]+)/.exec(plantation.photo!.medium_url)![1]!;
      const publicUrl = `${localSupabase()!.url}/storage/v1/object/public/plantation-public/${path}`;
      expect((await planter.get(publicUrl)).ok()).toBe(false);

      expect((await decide(planter, plantation.id, "approve")).status()).toBe(403);

      const approval = await decide(moderator, plantation.id, "approve");
      expect(approval.status(), await approval.text()).toBe(200);

      const published = await planter.get(publicUrl);
      expect(published.status()).toBe(200);
      const variant = await published.body();
      expect(await sharp(variant).metadata()).toMatchObject({ format: "webp", width: 960 });
      expect((await sharp(variant).metadata()).exif).toBeUndefined();

      expect((await planter.delete(`/api/plantations/${plantation.id}`)).status()).toBe(409);

      const flag = await decide(moderator, plantation.id, "flag");
      expect(flag.status(), await flag.text()).toBe(200);
      expect((await planter.get(publicUrl)).ok()).toBe(false);

      expect((await planter.delete(`/api/plantations/${plantation.id}`)).status()).toBe(200);
      removed = true;
      expect((await planter.get(`/api/plantations/${plantation.id}`)).status()).toBe(404);
    } finally {
      // Après un échec en cours de route, ni arbre ni fichier ne restent.
      if (plantation && !removed) {
        if ((await read(plantation.id)).status === "approved") await decide(moderator, plantation.id, "flag");
        await planter.delete(`/api/plantations/${plantation.id}`);
      }
      await planter.dispose();
      await moderator.dispose();
      await account.remove();
    }
  });
});
