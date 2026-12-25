import "server-only";

import { getTranslations } from "next-intl/server";

import { shareImagePath, type ShareCardKind } from "@/constants/seo";
import { SITE_NAME } from "@/constants/site";
import type { Locale } from "@/i18n/locales";
import { AppError } from "@/lib/security/errors";
import { drawableCard, shareCardImage } from "@/lib/seo/share-card";
import { assetUrl, siteOrigin } from "@/lib/seo/urls";
import { countryName } from "@/lib/utils/format";
import { shopParamsSchema } from "@/lib/validations/shop";
import { getArticle } from "@/services/content/read";
import { getPublicShop } from "@/services/shops/read";

type CardSubject = { kicker: string; title: string; detail?: string };

// Seulement ce que la page publique montre déjà : un article publié, une boutique ouverte.
async function subjectOf(kind: ShareCardKind, key: string, locale: Locale): Promise<CardSubject | null> {
  if (kind === "article") {
    const article = await getArticle(locale, key);
    if (!article) return null;
    const t = await getTranslations({ locale, namespace: "pages.news" });
    return { kicker: t("title"), title: article.title };
  }

  const id = shopParamsSchema.safeParse({ id: key });
  const shop = id.success ? await getPublicShop(id.data.id) : null;
  if (!shop) return null;
  const t = await getTranslations({ locale, namespace: "seo" });
  return { kicker: t("shareShop"), title: shop.name, detail: `${shop.city}, ${countryName(shop.countryCode, locale)}` };
}

/** L'image de partage d'une page sans photo, ou celle du site quand ses lettres ne se dessinent pas. */
export async function shareCard(kind: ShareCardKind, key: string, locale: Locale): Promise<Response> {
  const subject = await subjectOf(kind, key, locale);
  if (!subject) throw new AppError("NOT_FOUND");

  const card = drawableCard({ site: SITE_NAME, ...subject, footer: new URL(siteOrigin()).host });
  if (!card) return new Response(null, { status: 302, headers: { Location: assetUrl(shareImagePath(locale)) } });
  return shareCardImage(card);
}
