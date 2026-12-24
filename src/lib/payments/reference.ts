import "server-only";

import { randomBytes } from "node:crypto";

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

/** Référence interne, unique en base. Elle n'ouvre rien à elle seule. */
export const randomReference = (prefix: "DON" | "SUB"): string =>
  `${prefix}-${Array.from(randomBytes(16), (byte) => alphabet[byte % alphabet.length]).join("")}`;
