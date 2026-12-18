/// <reference lib="webworker" />
// Le Service Worker de PlanteleMonde, construit par scripts/build-sw.mjs après `next build`. Ce
// qu'il a le droit de garder est décidé dans src/lib/offline/cache-policy.ts ; tout le reste passe
// sans qu'il y touche.

import {
  CacheFirst,
  ExpirationPlugin,
  Serwist,
  StaleWhileRevalidate,
  type PrecacheEntry,
  type RuntimeCaching,
  type SerwistPlugin,
} from "serwist";

import { cacheLimits, SYNC_TAG, WARM_MESSAGE } from "@/constants/offline";
import {
  cacheKind,
  isStorable,
  offlinePageUrl,
  offlineWizardUrl,
  warmKind,
  type CacheKind,
} from "@/lib/offline/cache-policy";
import { syncOutbox } from "@/lib/offline/sync";

declare const self: ServiceWorkerGlobalScope & { __SW_MANIFEST: (PrecacheEntry | string)[] };

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const config = {
  origin: self.location.origin,
  supabaseOrigin: supabaseUrl && URL.canParse(supabaseUrl) ? new URL(supabaseUrl).origin : null,
};

const matches =
  (kind: CacheKind) =>
  ({ url, request }: { url: URL; request: Request }) =>
    cacheKind(
      { url, method: request.method, navigation: request.mode === "navigate", headers: request.headers },
      config,
    ) === kind;

const expiration = ({ maxEntries, maxAgeSeconds }: { maxEntries: number; maxAgeSeconds: number }) =>
  new ExpirationPlugin({ maxEntries, maxAgeSeconds, purgeOnQuotaError: true });

const onlyPublic: SerwistPlugin = {
  cacheWillUpdate: async ({ response }) => (isStorable(response) ? response : null),
};

const offlinePage: SerwistPlugin = {
  handlerDidError: async ({ request }) => Response.redirect(offlinePageUrl(new URL(request.url))),
};

/** Une image d'une autre origine, gardée seulement si elle reste légère. */
const lightImage = (maxBytes: number): SerwistPlugin => ({
  // En CORS, sa taille se mesure ; une réponse opaque compterait pour plusieurs mégaoctets.
  requestWillFetch: async ({ request }) => new Request(request.url, { mode: "cors", credentials: "omit" }),
  cacheWillUpdate: async ({ response }) =>
    response.status === 200 && (await response.clone().blob()).size <= maxBytes ? response : null,
  // Un serveur qui refuse le CORS ne doit pas faire disparaître l'image quand le réseau est là.
  handlerDidError: async ({ request }) => fetch(request.url, { mode: "no-cors" }),
});

/** Jamais gardée : sans réseau, on renvoie vers une page publique prête à l'avance. */
const networkOr =
  (fallback: (url: URL) => string) =>
  async ({ request }: { request: Request }) => {
    try {
      return await fetch(request);
    } catch {
      return Response.redirect(fallback(new URL(request.url)));
    }
  };

const staleWhileRevalidate = (cacheName: string, plugins: SerwistPlugin[]) =>
  new StaleWhileRevalidate({ cacheName, plugins, matchOptions: { ignoreVary: true } });

const images = (cacheName: string, limit: (typeof cacheLimits)["photo" | "tile"]) =>
  new CacheFirst({
    cacheName,
    plugins: [lightImage(limit.maxBytes), expiration(limit)],
    matchOptions: { ignoreVary: true },
  });

const strategies = {
  static: new CacheFirst({ cacheName: "ptm-static", plugins: [expiration(cacheLimits.static)] }),
  page: staleWhileRevalidate("ptm-pages", [onlyPublic, expiration(cacheLimits.page), offlinePage]),
  api: staleWhileRevalidate("ptm-api", [onlyPublic, expiration(cacheLimits.api)]),
  reference: staleWhileRevalidate("ptm-reference", [onlyPublic, expiration(cacheLimits.reference)]),
};

const runtimeCaching: RuntimeCaching[] = [
  ...(Object.keys(strategies) as (keyof typeof strategies)[]).map((kind) => ({
    matcher: matches(kind),
    handler: strategies[kind],
  })),
  { matcher: matches("wizard"), handler: networkOr(offlineWizardUrl) },
  { matcher: matches("uncached-page"), handler: networkOr(offlinePageUrl) },
  { matcher: matches("photo"), handler: images("ptm-photos", cacheLimits.photo) },
  { matcher: matches("tile"), handler: images("ptm-tiles", cacheLimits.tile) },
];

/**
 * Le script d'un « worker » (la compression des photos) reçoit ses réglages après le « # » de son
 * adresse. Une réponse tirée du cache porte sa propre adresse, sans eux : le navigateur la prendrait
 * pour celle du worker. On la rend donc sans adresse. Posé avant Serwist, qui répondrait sinon.
 */
async function workerScript(request: Request): Promise<Response> {
  const response = (await caches.match(request.url, { ignoreVary: true })) ?? (await fetch(request));
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
}

self.addEventListener("fetch", (event) => {
  const { destination, url } = event.request;
  if (destination !== "worker" || !url.startsWith(`${config.origin}/_next/static/`)) return;
  event.stopImmediatePropagation();
  event.respondWith(workerScript(event.request));
});

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  // `from` : l'adresse où revenir, sur la page « hors ligne ».
  precacheOptions: { cleanupOutdatedCaches: true, ignoreURLParametersMatching: [/^from$/, /^utm_/] },
  // Une nouvelle version attend que la personne appuie sur « Mettre à jour » : la recharger de
  // force lui ferait perdre ce qu'elle est en train d'écrire.
  skipWaiting: false,
  clientsClaim: true,
  disableDevLogs: true,
  runtimeCaching,
});

serwist.addEventListeners();

/** Met de côté ce qu'une page demande, sans cookie : seules des réponses publiques sont visées. */
async function warm(event: ExtendableMessageEvent, addresses: unknown[]): Promise<void> {
  for (const address of addresses) {
    if (typeof address !== "string") continue;
    const url = new URL(address, config.origin);
    const kind = warmKind(url, config);
    // Un fichier du site déjà gardé ne change plus : inutile de le redemander.
    if (kind === "static" && (await caches.match(url.href, { ignoreVary: true }))) continue;
    // L'un après l'autre : sur une connexion faible, la page en cours passe avant.
    if (kind) await strategies[kind].handle({ event, request: new Request(url, { credentials: "omit" }) }).catch(() => null);
  }
}

self.addEventListener("message", (event) => {
  const data = event.data as { type?: unknown; urls?: unknown } | null;
  if (data?.type === WARM_MESSAGE && Array.isArray(data.urls)) event.waitUntil(warm(event, data.urls.slice(0, 80)));
});

type SyncEvent = ExtendableEvent & { tag: string };

// Background Sync : le navigateur réveille le Service Worker quand le réseau revient, même si
// l'application est fermée.
self.addEventListener("sync", (event) => {
  const sync = event as SyncEvent;
  if (sync.tag !== SYNC_TAG) return;
  sync.waitUntil(
    syncOutbox().then((report) => {
      // Une erreur demande au navigateur de revenir plus tard.
      if (report.retryAt !== null) throw new Error("envoi à reprendre");
    }),
  );
});
