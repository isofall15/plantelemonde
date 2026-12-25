// Le contenu rédigé par l'administration est une suite de blocs : titres, paragraphes et listes.
// Aucun HTML : les composants rendent le texte tel quel, React l'échappe.

import { z } from "zod";

export type Block =
  | { type: "heading"; text: string }
  | { type: "paragraph"; text: string }
  | { type: "list"; items: string[] };

export const blockSchema: z.ZodType<Block> = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("heading"), text: z.string().min(1) }),
  z.strictObject({ type: z.literal("paragraph"), text: z.string().min(1) }),
  z.strictObject({ type: z.literal("list"), items: z.array(z.string().min(1)).min(1) }),
]);

const localizedBlocksSchema = z.object({ fr: z.array(blockSchema), en: z.array(blockSchema).optional() });

const heading = /^#{1,3}\s+/;
const item = /^[-•*]\s+/;

/**
 * Lit un texte saisi : « # » ouvre un titre, « - » une ligne de liste, une ligne vide sépare deux
 * paragraphes.
 */
export function parseBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let items: string[] = [];

  const closeParagraph = () => {
    if (paragraph.length > 0) blocks.push({ type: "paragraph", text: paragraph.join(" ") });
    paragraph = [];
  };
  const closeList = () => {
    if (items.length > 0) blocks.push({ type: "list", items });
    items = [];
  };

  for (const raw of text.split(/\r\n?|\n/)) {
    const line = raw.trim();
    if (line === "") {
      closeParagraph();
      closeList();
    } else if (heading.test(line)) {
      closeParagraph();
      closeList();
      blocks.push({ type: "heading", text: line.replace(heading, "") });
    } else if (item.test(line)) {
      closeParagraph();
      items.push(line.replace(item, ""));
    } else {
      closeList();
      paragraph.push(line);
    }
  }
  closeParagraph();
  closeList();
  return blocks;
}

/** Le texte à remettre dans le champ de saisie. `parseBlocks` en redonne les mêmes blocs. */
export function blocksToText(blocks: readonly Block[]): string {
  return blocks
    .map((block) => {
      if (block.type === "heading") return `# ${block.text}`;
      if (block.type === "list") return block.items.map((line) => `- ${line}`).join("\n");
      return block.text;
    })
    .join("\n\n");
}

/** Les blocs enregistrés dans les deux langues, ou des listes vides si la valeur est illisible. */
export function readLocalizedBlocks(value: unknown): { fr: Block[]; en: Block[] } {
  const parsed = localizedBlocksSchema.safeParse(value);
  return parsed.success ? { fr: parsed.data.fr, en: parsed.data.en ?? [] } : { fr: [], en: [] };
}

/** Les blocs à montrer dans cette langue ; le français quand la traduction manque. */
export function blocksFor(value: unknown, locale: string): Block[] {
  const { fr, en } = readLocalizedBlocks(value);
  return locale === "en" && en.length > 0 ? en : fr;
}
