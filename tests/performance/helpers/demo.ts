// Les données posées par scripts/perf/seed.mjs, un module que Playwright ne peut pas charger ici.
import { trustedClient } from "../../e2e/helpers/session";

export const DEMO_EMAIL = "perf-demo@example.test";
export const DEMO_ARTICLE = "demonstration-saison-des-pluies";

/** Les fiches publiques des données de démonstration : un arbre, son planteur, une boutique, un produit. */
export async function demoSheets(): Promise<{ tree: string; profile: string; shop: string; product: string }> {
  const db = trustedClient();
  const users = await db.auth.admin.listUsers({ perPage: 1000 });
  const demo = users.data.users.find((user) => user.email === DEMO_EMAIL);
  if (!demo) throw new Error("données de démonstration absentes : node scripts/perf/seed.mjs");
  const tree = await db.from("plantations").select("id").eq("user_id", demo.id).limit(1).single();
  const shop = await db.from("shops").select("id").eq("owner_id", demo.id).limit(1).single();
  const product = await db.from("products").select("id").eq("shop_id", shop.data!.id).limit(1).single();
  return {
    tree: `/fr/galerie/arbre/${tree.data!.id}`,
    profile: `/fr/profil/${demo.id}`,
    shop: `/fr/boutique/${shop.data!.id}`,
    product: `/fr/marketplace/${product.data!.id}`,
  };
}
