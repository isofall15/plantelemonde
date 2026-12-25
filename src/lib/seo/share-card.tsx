// L'image de partage d'une page sans photo : le nom du site, la rubrique et le titre. Dessinée par
// Satori (next/og), qui ne lit que des styles en ligne : flex, sans classes ni grille.
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { ImageResponse } from "next/og";

import { shareImage } from "@/constants/seo";
import { truncateText } from "@/lib/gallery/text";

export type ShareCardText = { site: string; kicker: string; title: string; detail?: string; footer: string };

// Les couleurs de docs/DESIGN.md.
const colors = { background: "#14613B", text: "#FFFFFF", soft: "#E8F3ED", accent: "#F0A500" };

// La police fournie avec next/og ne dessine que l'alphabet latin : pour un autre texte, elle irait
// chercher des polices sur un autre serveur, et ne saurait pas lier les lettres arabes.
const drawableText = /^[\u0000-\u024F\u1E00-\u1EFF\u2000-\u206F\u20A0-\u20CF]*$/;
// Un emoji serait lui aussi téléchargé d'un autre serveur.
const pictures = /[\p{Extended_Pictographic}\uFE0F\u200D]/gu;

const cleaned = (text: string, max: number) => truncateText(text.replace(pictures, "").replace(/\s+/g, " "), max);

/** Les textes prêts à dessiner, ou `null` si la police ne sait pas les écrire. */
export function drawableCard(text: ShareCardText): ShareCardText | null {
  const card = {
    site: cleaned(text.site, 40),
    kicker: cleaned(text.kicker, 60),
    title: cleaned(text.title, 90),
    ...(text.detail ? { detail: cleaned(text.detail, 80) } : {}),
    footer: cleaned(text.footer, 90),
  };
  return Object.values(card).every((value) => drawableText.test(value)) ? card : null;
}

let logo: Promise<string> | undefined;

const readLogo = () =>
  (logo ??= readFile(join(process.cwd(), "public", "icons", "icon-192.png"), "base64").then(
    (data) => `data:image/png;base64,${data}`,
  ));

export async function shareCardImage({ site, kicker, title, detail, footer }: ShareCardText): Promise<Response> {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          backgroundColor: colors.background,
          color: colors.text,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          <div style={{ display: "flex", padding: 12, borderRadius: 999, backgroundColor: colors.text }}>
            {/* Satori ne connaît que <img> ; l'image est décorative, le nom est écrit à côté. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={await readLogo()} width={80} height={80} alt="" />
          </div>
          <div style={{ display: "flex", fontSize: 40 }}>{site}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ display: "flex", fontSize: 32, color: colors.accent }}>{kicker}</div>
          <div style={{ display: "flex", fontSize: 68, lineHeight: 1.15 }}>{title}</div>
          {detail ? <div style={{ display: "flex", fontSize: 34, color: colors.soft }}>{detail}</div> : null}
        </div>
        <div style={{ display: "flex", fontSize: 28, color: colors.soft }}>{footer}</div>
      </div>
    ),
    {
      ...shareImage,
      // Un jour chez les réseaux et le CDN, puis l'ancienne sert le temps d'en redessiner une.
      headers: { "cache-control": "public, max-age=86400, stale-while-revalidate=604800" },
    },
  );
}
