import { withApi } from "@/lib/security/api-handler";
import { pointSchema } from "@/lib/validations/plantation";
import { suggestCountry } from "@/services/plantations/reference-lists";

export const dynamic = "force-dynamic";

// En POST : une position exacte n'a rien à faire dans une adresse, que les journaux gardent.
export const POST = withApi(
  { route: "POST /api/references/country-at", schema: { body: pointSchema } },
  async ({ body }) => ({ data: suggestCountry(body) }),
);
