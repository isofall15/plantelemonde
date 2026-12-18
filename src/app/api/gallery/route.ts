import { withApi } from "@/lib/security/api-handler";
import { galleryQuerySchema } from "@/lib/validations/gallery";
import { galleryCache, readGalleryPage } from "@/services/gallery/read";

export const dynamic = "force-dynamic";

export const GET = withApi(
  { route: "GET /api/gallery", schema: { query: galleryQuerySchema } },
  async ({ query }) => {
    const { locale, cursor, ...filters } = query;
    return {
      data: await readGalleryPage(locale, filters, cursor ? { cursor } : {}),
      sharedCache: galleryCache,
    };
  },
);
