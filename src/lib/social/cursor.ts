import { z } from "zod";

// La dernière ligne servie : sa date et son identifiant. Le curseur revient du navigateur, les deux
// valeurs sont revalidées avant d'aller à la base.
const schema = z.tuple([z.iso.datetime({ offset: true }), z.uuid()]);

export type SocialCursor = z.output<typeof schema>;

export function encodeSocialCursor(cursor: SocialCursor): string {
  return btoa(JSON.stringify(cursor)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

export function decodeSocialCursor(value: string): SocialCursor | null {
  try {
    const result = schema.safeParse(JSON.parse(atob(value.replaceAll("-", "+").replaceAll("_", "/"))));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}
