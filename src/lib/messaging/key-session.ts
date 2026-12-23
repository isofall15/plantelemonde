// La clé de la personne connectée sur cet appareil : la créer à sa première visite, la retrouver
// avec le code de secours sur un autre appareil.

import { newClientId } from "@/lib/offline/client-id";
import { socialRequest } from "@/lib/social/client";

import { createKeyPair, importPrivateKey } from "./crypto";
import { createKeyStore, type KeyStore } from "./key-store";
import { createRecoveryCode, readRecoveryCode, unwrapPrivateKey, VAULT_ITERATIONS, wrapPrivateKey } from "./recovery";
import type { OwnKey } from "./types";

export type KeyState =
  /** `pendingCode` : le code de secours à montrer, tant que la personne ne l'a pas gardé. */
  | { status: "ready"; keyId: string; pendingCode: string | null }
  /** Le compte a une clé que cet appareil n'a pas : il faut le code de secours. */
  | { status: "locked" }
  /** Réseau coupé, ou navigateur trop ancien : ni création ni question. */
  | { status: "unavailable" };

export type KeyDependencies = { fetcher?: typeof fetch; store?: KeyStore; iterations?: number };

const ADDRESS = "/api/messaging/key";

const request = <T>(path: string, { fetcher }: KeyDependencies, body?: object) =>
  socialRequest<T>(path, {
    ...(body ? { method: "POST", body } : {}),
    ...(fetcher ? { fetcher } : {}),
  });

/**
 * Une clé neuve. `replace` : le code de secours est perdu, les anciens messages resteront fermés.
 * La clé privée est rangée sur l'appareil avant d'être annoncée : une réponse perdue en route ne la
 * fait pas perdre.
 */
export async function createKey(
  userId: string,
  { replace }: { replace: boolean },
  dependencies: KeyDependencies = {},
): Promise<KeyState> {
  const { store = createKeyStore(), iterations = VAULT_ITERATIONS } = dependencies;
  const { publicKey, privateKey } = await createKeyPair();
  const code = createRecoveryCode();
  const keyId = newClientId();
  const vault = await wrapPrivateKey(privateKey, code, { userId, publicKey }, iterations);
  await store.save({ keyId, userId, publicKey, privateKey: await importPrivateKey(privateKey), pendingCode: code });

  const result = await request<null>(ADDRESS, dependencies, {
    key_id: keyId,
    public_key: publicKey,
    wrapped_key: vault.wrappedKey,
    salt: vault.salt,
    iv: vault.iv,
    iterations: vault.iterations,
    replace,
  });
  if (result.ok) return { status: "ready", keyId, pendingCode: code };

  // Sans réponse, la clé est peut-être enregistrée : on la garde, la prochaine visite le dira.
  if (result.code === "network" || result.code === "INTERNAL") return { status: "unavailable" };
  await store.forget(keyId);
  // Un autre onglet vient d'en créer une : elle est peut-être déjà sur cet appareil.
  return result.code === "CONFLICT" && !replace ? readKeyState(userId, dependencies) : { status: "unavailable" };
}

async function readKeyState(userId: string, dependencies: KeyDependencies): Promise<KeyState> {
  const { store = createKeyStore() } = dependencies;
  const result = await request<OwnKey | null>(ADDRESS, dependencies);
  if (!result.ok) return { status: "unavailable" };
  const remote = result.data;
  if (!remote) return createKey(userId, { replace: false }, dependencies);

  const identity = await store.identity(userId, remote.keyId);
  if (!identity) return { status: "locked" };
  if (remote.confirmed && identity.pendingCode) await store.save({ ...identity, pendingCode: null });
  return { status: "ready", keyId: remote.keyId, pendingCode: remote.confirmed ? null : identity.pendingCode };
}

const pending = new Map<string, Promise<KeyState>>();

/** Où en est la clé de cette personne ici ; la crée si elle n'en a pas. Un appel à la fois. */
export function ensureKey(userId: string, dependencies: KeyDependencies = {}): Promise<KeyState> {
  let running = pending.get(userId);
  if (!running) {
    running = readKeyState(userId, dependencies)
      // Base locale refusée, ou chiffrement absent du navigateur.
      .catch((): KeyState => ({ status: "unavailable" }))
      .finally(() => pending.delete(userId));
    pending.set(userId, running);
  }
  return running;
}

/** La personne a recopié son code : il ne reste plus sur l'appareil. */
export async function confirmRecoveryCode(
  userId: string,
  keyId: string,
  dependencies: KeyDependencies = {},
): Promise<boolean> {
  const { store = createKeyStore() } = dependencies;
  const result = await request<null>(`${ADDRESS}/confirm`, dependencies, { key_id: keyId });
  if (!result.ok) return false;
  const identity = await store.identity(userId, keyId);
  if (identity) await store.save({ ...identity, pendingCode: null });
  return true;
}

/** Retrouver sa clé avec le code de secours. */
export async function unlockKey(
  userId: string,
  typed: string,
  dependencies: KeyDependencies = {},
): Promise<"unlocked" | "wrong" | "unavailable"> {
  const { store = createKeyStore() } = dependencies;
  const result = await request<OwnKey | null>(ADDRESS, dependencies);
  if (!result.ok || !result.data) return "unavailable";
  const { keyId, publicKey, vault, confirmed } = result.data;

  const bytes = await unwrapPrivateKey(vault, readRecoveryCode(typed), { userId, publicKey });
  if (!bytes) return "wrong";
  await store.save({ keyId, userId, publicKey, privateKey: await importPrivateKey(bytes), pendingCode: null });
  // Qui tape le code l'a gardé.
  if (!confirmed) await request<null>(`${ADDRESS}/confirm`, dependencies, { key_id: keyId });
  return "unlocked";
}
