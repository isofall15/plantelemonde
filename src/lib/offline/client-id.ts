/**
 * Identifiant d'un envoi, tiré par le navigateur et gardé pour toutes les tentatives : c'est lui
 * qui empêche une coupure de réseau de créer deux fois le même arbre. UUID v4.
 */
export function newClientId(): string {
  // `randomUUID` n'existe qu'en contexte sécurisé, et pas sur les vieux téléphones.
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();

  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
