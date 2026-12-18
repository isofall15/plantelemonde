// Ce que le serveur dit au navigateur de garder, et de recevoir compressé, sur le build de
// production : un fichier versionné ne se redemande jamais, une image du dépôt tient un jour, une
// lecture publique se revérifie sans se retélécharger.
import { expect, test, type APIRequestContext } from "@playwright/test";

import { localSupabase } from "./helpers/session";

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "en-têtes identiques sur tous les appareils");
});

const compressed = { "accept-encoding": "br, gzip" };

async function firstAsset(request: APIRequestContext, pattern: RegExp): Promise<string> {
  const html = await (await request.get("/fr")).text();
  const found = html.match(pattern)?.[0];
  expect(found, `aucun fichier ${pattern} dans l'accueil`).toBeTruthy();
  return found!;
}

for (const [kind, pattern] of [
  ["un script", /\/_next\/static\/[^"?\\]+\.js/],
  ["la feuille de style", /\/_next\/static\/[^"?\\]+\.css/],
] as const) {
  test(`${kind} versionné se garde un an et voyage compressé`, async ({ request }) => {
    const response = await request.get(await firstAsset(request, pattern), { headers: compressed });

    expect(response.headers()["cache-control"]).toBe("public, max-age=31536000, immutable");
    expect(response.headers()["content-encoding"]).toMatch(/^(br|gzip)$/);
  });
}

test("une police se garde un an", async ({ request }) => {
  const response = await request.get(await firstAsset(request, /\/_next\/static\/media\/[^"?\\]+\.woff2/));

  expect(response.headers()["cache-control"]).toBe("public, max-age=31536000, immutable");
});

test("la page voyage compressée", async ({ request }) => {
  const response = await request.get("/fr", { headers: compressed });

  expect(response.headers()["content-encoding"]).toMatch(/^(br|gzip)$/);
});

test("une image du dépôt se garde un jour, puis se revérifie", async ({ request }) => {
  const response = await request.get("/icons/icon-192.png");

  expect(response.ok()).toBe(true);
  expect(response.headers()["cache-control"]).toBe("public, max-age=86400, stale-while-revalidate=604800");
});

test("une lecture publique inchangée ne se retélécharge pas", async ({ request }) => {
  test.skip(!localSupabase(), "Supabase local requis : npm run db:start");
  const first = await request.get("/api/statistics/summary");
  const etag = first.headers()["etag"];
  expect(first.headers()["cache-control"]).toContain("s-maxage=");
  expect(etag).toBeTruthy();

  const again = await request.get("/api/statistics/summary", { headers: { "if-none-match": etag! } });

  expect(again.status()).toBe(304);
  expect((await again.body()).length).toBe(0);
});
