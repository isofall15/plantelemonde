import "server-only";

import { createHmac } from "node:crypto";
import { isIP } from "node:net";

import { getServerEnv } from "@/lib/env.server";

/**
 * Adresse du client, ou `null` si elle n'est pas connue de façon fiable.
 *
 * Ces en-têtes ne valent que derrière Vercel, qui les écrit lui-même. Ailleurs, c'est le
 * navigateur qui les choisirait : ils sont ignorés.
 */
export function getClientIp(headers: Headers): string | null {
  if (process.env.VERCEL !== "1") return null;

  const header = headers.get("x-vercel-forwarded-for") ?? headers.get("x-real-ip");
  const address = header?.split(",", 1)[0]?.trim();
  return address && isIP(address) !== 0 ? address : null;
}

/**
 * Ce qui identifie un client parmi les autres. Une connexion IPv6 dispose de tout un bloc /64 :
 * compter par adresse permettrait de changer d'adresse à chaque essai.
 */
export function networkOf(address: string): string {
  if (isIP(address) !== 6) return address;

  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped?.[1]) return mapped[1];

  const [head = "", tail] = address.toLowerCase().split("::");
  const before = head ? head.split(":") : [];
  const after = tail ? tail.split(":") : [];
  const groups =
    tail === undefined ? before : [...before, ...Array<string>(8 - before.length - after.length).fill("0"), ...after];

  const prefix = groups.slice(0, 4).map((group) => Number.parseInt(group, 16).toString(16));
  return `${prefix.join(":")}::/64`;
}

/**
 * Empreinte salée d'une donnée personnelle, pour la compter ou la comparer sans l'enregistrer en
 * clair. Préfixer la valeur par sa nature (`email:…`), pour que deux natures ne se confondent pas.
 */
export function hashIdentifier(value: string): string {
  return createHmac("sha256", getServerEnv().IP_HASH_SALT).update(value).digest("hex");
}

/** Empreinte salée du client : c'est la seule forme sous laquelle une adresse est enregistrée. */
export function clientIpHash(headers: Headers): string {
  const address = getClientIp(headers);
  return hashIdentifier(address ? networkOf(address) : "inconnue");
}
