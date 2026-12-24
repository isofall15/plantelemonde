// @vitest-environment node
// Les services de la marketplace sans base ni réseau : ce qui est demandé à la base, ce qui est
// refusé, et ce qui est annulé ou effacé quand il le faut. Les règles de la base et les routes sont
// dans tests/integration/.
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CurrentUser } from "@/lib/auth/current-user";
import { decodeProductCursor } from "@/lib/products/cursor";

const db = await vi.hoisted(async () => (await import("../payments/fake-db")).createFakeDb());
const storage = vi.hoisted(() => ({ upload: vi.fn(), remove: vi.fn() }));
const audit = vi.hoisted(() => vi.fn());
const revalidate = vi.hoisted(() => vi.fn());
const image = vi.hoisted(() => vi.fn());

const bucket = vi.hoisted(() => (name: string) => ({
  upload: storage.upload,
  remove: storage.remove,
  getPublicUrl: (path: string) => ({ data: { publicUrl: `https://fichiers.test/${name}/${path}` } }),
}));
const client = vi.hoisted(() => () => ({ from: db.from, rpc: db.rpc, storage: { from: bucket } }));

vi.mock("@/lib/supabase/admin", () => ({ createAdminSupabase: () => client() }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabase: async () => client() }));
// Le client public ajoute un délai à ses appels de fonction.
vi.mock("@/lib/supabase/public", () => ({
  createPublicSupabase: () => ({
    ...client(),
    rpc: (name: string, args: unknown) => ({ abortSignal: () => db.rpc(name, args) }),
  }),
}));
vi.mock("@/lib/security/audit", () => ({ recordAudit: audit }));
vi.mock("@/lib/images/process", () => ({ processPhoto: image, processLogo: vi.fn() }));
vi.mock("@/services/messaging/reported", () => ({ readReportedMessages: async () => [] }));
vi.mock("next/cache", () => ({ revalidateTag: revalidate, unstable_cache: <T,>(read: T) => read }));

const { readProductPage, getFirstProducts, getShopProducts, listCategories, getPublicProduct } = await import(
  "@/services/products/read"
);
const { createProduct, updateProduct, deleteProduct, countWhatsappClick } = await import("@/services/products/manage");
const { listOwnProducts, activeCount, readOwnProduct, newProductValues } = await import("@/services/products/own");
const { storePhoto, removePhotoFiles, shopPhotoFiles } = await import("@/services/products/photos");
const { listReportQueue, resolveReport } = await import("@/services/admin/reports");

const user = { id: "awa", email: "awa@example.test", roles: [] } as unknown as CurrentUser;
const moderator = { id: "modou", status: "active", roles: ["moderator"] } as unknown as CurrentUser;
const headers = new Headers();
const shopId = "9f1c6c9e-2b1a-4d55-8f4e-0a2b7c3d4e5f";
const productId = "1b4e28ba-2fa1-4d3b-a3f5-ef19b5a7c1d2";
const photo = (id: string, position: number) => ({
  id,
  position,
  thumbnail_path: `awa/p/${id}-480.webp`,
  medium_path: `awa/p/${id}-960.webp`,
  width: 960,
  height: 720,
  dominant_color: "#336633",
});
const input = {
  shopId,
  acceptsRules: true as const,
  name: "Compost",
  description: "Un sac de 10 kg.",
  price: 2500,
  currency: "XOF" as const,
  categoryId: 14,
  countryCode: "SN",
  city: "Diannah",
  dialCode: "+221",
  phone: "77 123 45 67",
};
const update = { ...input, removePhotos: [] as string[] };
const processed = { thumbnail: Buffer.from("a"), medium: Buffer.from("b"), width: 960, height: 720, dominantColor: "#336633", location: null };
const broken = { error: { code: "XX000", message: "panne" } };
const card = {
  id: productId,
  name: "Compost",
  price: "2500.00",
  currency: "XOF",
  category_id: 14,
  country_code: "SN",
  city: "Diannah",
  shop_id: shopId,
  shop_name: "Pépinière",
};
const stored = { thumbnail: "awa/p/a-480.webp", medium: "awa/p/a-960.webp", width: 960, height: 720, color: "#336633" };

beforeEach(() => {
  vi.clearAllMocks();
  db.reset();
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://www.plantelemonde.com");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "cle-de-test");
  vi.stubEnv("IP_HASH_SALT", "sel-de-test-unitaire");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  storage.upload.mockResolvedValue({ error: null });
  storage.remove.mockResolvedValue({ error: null });
  image.mockResolvedValue(processed);
});

const openShop = () => {
  db.answer("shops", { data: { id: shopId } });
  db.answer("rpc:is_shop_active", { data: true });
};

describe("publier un produit", () => {
  it("écrit le produit avec la session, puis ses photos, et le note au journal", async () => {
    openShop();
    db.answer("products", { data: { id: productId } });

    await expect(createProduct(user, input, [new Uint8Array(1), new Uint8Array(1)], headers)).resolves.toEqual({
      id: productId,
    });

    expect(db.args("products", "insert")[0]![0]).toMatchObject({
      shop_id: shopId,
      category_id: 14,
      whatsapp: "+221771234567",
      price: 2500,
    });
    expect(db.args("products", "insert")[0]![0]).not.toHaveProperty("acceptsRules");
    expect(db.args("product_photos", "insert").map(([row]) => (row as { position: number }).position)).toEqual([1, 2]);
    expect(storage.upload).toHaveBeenCalledTimes(4);
    expect((storage.upload.mock.calls[0] as unknown as [string])[0]).toMatch(new RegExp(`^awa/${productId}/`));
    expect(revalidate).toHaveBeenCalledWith("products", { expire: 0 });
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: "product.created", entityId: productId }));
  });

  it("refuse un numéro qui n'existe pas, sans rien demander à la base", async () => {
    await expect(createProduct(user, { ...input, phone: "1234" }, [], headers)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      fields: ["body.phone"],
    });
    expect(db.calls).toEqual([]);
  });

  it("refuse la boutique d'autrui", async () => {
    db.answer("shops", { data: null });

    await expect(createProduct(user, input, [], headers)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(db.args("shops", "eq")).toContainEqual(["owner_id", "awa"]);
    expect(db.args("products", "insert")).toEqual([]);
  });

  it("refuse une boutique fermée au public", async () => {
    db.answer("shops", { data: { id: shopId } });
    db.answer("rpc:is_shop_active", { data: false });

    await expect(createProduct(user, input, [], headers)).rejects.toMatchObject({ code: "SHOP_INACTIVE" });
    expect(db.args("products", "insert")).toEqual([]);
  });

  it.each([
    ["PLP01", "PRODUCT_LIMIT"],
    ["23503", "VALIDATION_FAILED"],
  ])("traduit le refus %s de la base", async (code, expected) => {
    openShop();
    db.answer("products", { error: { code, message: "refus" } });

    await expect(createProduct(user, input, [], headers)).rejects.toMatchObject({ code: expected });
  });

  it("retire le produit si une photo ne se dépose pas", async () => {
    openShop();
    db.answer("products", { data: { id: productId } });
    storage.upload.mockResolvedValue({ error: { message: "plein" } });

    await expect(createProduct(user, input, [new Uint8Array(1)], headers)).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
    });
    expect(db.args("products", "delete")).toHaveLength(1);
    expect(audit).not.toHaveBeenCalled();
  });

  it.each(["shops", "rpc:is_shop_active"])("s'arrête quand %s ne répond pas", async (table) => {
    if (table !== "shops") db.answer("shops", { data: { id: shopId } });
    db.answer(table, broken);

    await expect(createProduct(user, input, [], headers)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });
});

describe("corriger et retirer un produit", () => {
  const own = (status = "published", photos = [photo("a", 1), photo("b", 2)]) =>
    db.answer("products", { data: { id: productId, shop_id: shopId, status, product_photos: photos } });

  it("remplace une photo retirée à la même place", async () => {
    own();
    openShop();
    db.answer("products", { data: [{ id: productId }] });

    await updateProduct(user, productId, { ...update, removePhotos: ["a"] }, [new Uint8Array(1)], headers);

    expect(db.args("products", "eq")).toContainEqual(["shops.owner_id", "awa"]);
    expect(db.args("product_photos", "in")).toContainEqual(["id", ["a"]]);
    expect(storage.remove).toHaveBeenCalledWith(["awa/p/a-480.webp", "awa/p/a-960.webp"]);
    expect(db.args("product_photos", "insert")[0]![0]).toMatchObject({ position: 1 });
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: "product.updated" }));
  });

  it("refuse une troisième photo", async () => {
    own();
    openShop();

    await expect(updateProduct(user, productId, update, [new Uint8Array(1)], headers)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      fields: ["photo"],
    });
    expect(db.args("products", "update")).toEqual([]);
  });

  it("refuse le produit d'autrui, et un produit refusé par la modération", async () => {
    db.answer("products", { data: null });
    await expect(updateProduct(user, productId, update, [], headers)).rejects.toMatchObject({ code: "NOT_FOUND" });

    own("rejected");
    await expect(updateProduct(user, productId, update, [], headers)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(db.args("products", "update")).toEqual([]);
  });

  it("dit « introuvable » si la correction ne touche aucune ligne, et signale une panne", async () => {
    own();
    openShop();
    db.answer("products", { data: [] });
    await expect(updateProduct(user, productId, update, [], headers)).rejects.toMatchObject({ code: "NOT_FOUND" });

    db.answer("products", broken);
    await expect(updateProduct(user, productId, update, [], headers)).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
    });
  });

  it("retire sans supprimer la ligne, et efface les fichiers", async () => {
    own();
    db.answer("products", { data: [{ id: productId }] });

    await deleteProduct(user, productId, headers);

    expect(db.args("products", "update")[0]![0]).toEqual({ status: "deleted" });
    expect(storage.remove).toHaveBeenCalledWith(expect.arrayContaining(["awa/p/b-960.webp"]));
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: "product.deleted", actorId: "awa" }));
  });

  it("compte un clic par la fonction de la base", async () => {
    await countWhatsappClick(productId);
    expect(db.calls).toContainEqual({ table: "rpc:count_whatsapp_click", method: "rpc", args: [{ p_product_id: productId }] });

    db.answer("rpc:count_whatsapp_click", broken);
    await expect(countWhatsappClick(productId)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });
});

describe("la liste publique", () => {
  it("rend les cartes et le curseur de la page suivante", async () => {
    db.answer("rpc:product_page", {
      data: { items: [{ ...card, photo: stored, key_value: "2500.00" }], more: true },
    });

    const page = await readProductPage({ sort: "price_asc", category: 14 });

    expect(page.items[0]).toMatchObject({ price: 2500, shopName: "Pépinière", categoryId: 14 });
    expect(page.items[0]!.photo!.medium.src).toBe("https://fichiers.test/product-photos/awa/p/a-960.webp");
    expect(decodeProductCursor("price_asc", page.nextCursor!)).toEqual({ value: "2500.00", id: productId });
  });

  it("repart du curseur reçu, et refuse un curseur fabriqué", async () => {
    db.answer("rpc:product_page", { data: { items: [{ ...card, photo: null, key_value: "2500" }], more: true } });
    const first = await readProductPage({ sort: "price_asc" });
    db.answer("rpc:product_page", { data: { items: [], more: false } });

    await expect(readProductPage({ sort: "price_asc" }, first.nextCursor!)).resolves.toEqual({ items: [], nextCursor: null });

    expect(db.calls.at(-1)!.args[0]).toMatchObject({ after_value: "2500", after_id: productId, page_size: 24 });
    await expect(readProductPage({}, "bidon")).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it("refuse une réponse qui n'a pas la forme attendue, et signale une panne", async () => {
    db.answer("rpc:product_page", { data: { items: "rien" } });
    await expect(readProductPage()).rejects.toMatchObject({ code: "INTERNAL" });

    db.answer("rpc:product_page", broken);
    await expect(readProductPage()).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("sert la première page et les quinze produits d'une boutique", async () => {
    db.answer("rpc:product_page", { data: { items: [], more: false } }, { data: { items: [], more: false } });

    await getFirstProducts();
    await getShopProducts(shopId);

    expect(db.calls.at(-1)!.args[0]).toMatchObject({ filters: { shop: shopId }, page_size: 15 });
  });

  it("nomme les catégories dans la langue de la page", async () => {
    db.answer("product_categories", { data: [{ id: 1, names: { fr: "Semences", en: "Sowing seeds" } }] });
    await expect(listCategories("en")).resolves.toEqual([{ id: 1, name: "Sowing seeds" }]);

    db.answer("product_categories", broken);
    await expect(listCategories("fr")).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("montre la fiche que la vue publique laisse voir, et rien sinon", async () => {
    db.answer("public_products", {
      data: { ...card, description: "Sac", whatsapp: "+221771234567", created_at: "2026-12-24", photos: [stored] },
    });
    await expect(getPublicProduct(productId)).resolves.toMatchObject({ whatsapp: "+221771234567", description: "Sac" });

    db.answer("public_products", { data: null });
    await expect(getPublicProduct(productId)).resolves.toBeNull();

    db.answer("public_products", { data: { id: productId } });
    await expect(getPublicProduct(productId)).rejects.toMatchObject({ code: "INTERNAL" });

    db.answer("public_products", broken);
    await expect(getPublicProduct(productId)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });
});

describe("l'espace du vendeur", () => {
  const row = (id: string, status: string, photos: ReturnType<typeof photo>[] = []) => ({
    id,
    name: `Produit ${id}`,
    price: "12.50",
    currency: "EUR",
    status,
    product_photos: photos,
  });

  it("liste ses produits avec leur première photo et ce qu'ils ont suscité", async () => {
    db.answer("products", { data: [row("p1", "published", [photo("b", 2), photo("a", 1)]), row("p2", "rejected")] });
    db.answer("rpc:product_interactions", { data: [{ product_id: "p1", conversations: 2, whatsapp_clicks: 5 }] });

    const products = await listOwnProducts(shopId);

    expect(products[0]).toMatchObject({ price: 12.5, conversations: 2, whatsappClicks: 5 });
    expect(products[0]!.photo!.thumbnail.src).toMatch(/a-480\.webp$/);
    expect(products[1]).toMatchObject({ photo: null, conversations: 0, whatsappClicks: 0 });
    expect(activeCount(products)).toBe(1);
  });

  it.each(["products", "rpc:product_interactions"])("signale une panne de %s", async (table) => {
    db.answer("products", ...(table === "products" ? [broken] : [{ data: [] }]));
    if (table !== "products") db.answer(table, broken);

    await expect(listOwnProducts(shopId)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("prépare le formulaire d'un produit, le numéro séparé de son indicatif", async () => {
    db.answer("products", {
      data: {
        ...row("p1", "published", [photo("b", 2), photo("a", 1)]),
        shop_id: shopId,
        description: "Sac",
        category_id: 14,
        country_code: "SN",
        city: "Diannah",
        whatsapp: "+221771234567",
      },
    });

    const product = await readOwnProduct(shopId, productId);

    expect(product!.values).toMatchObject({ price: "12.5", categoryId: "14", dialCode: "+221", phone: "771234567" });
    expect(product!.photos.map((each) => each.id)).toEqual(["a", "b"]);
    expect(db.args("products", "eq")).toContainEqual(["shop_id", shopId]);
  });

  it("ne rend rien pour un produit d'une autre boutique, et signale une panne", async () => {
    db.answer("products", { data: null }, broken);

    await expect(readOwnProduct(shopId, productId)).resolves.toBeNull();
    await expect(readOwnProduct(shopId, productId)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("pré-remplit un nouveau produit avec le pays, la ville et le numéro de la boutique", () => {
    const shop = { countryCode: "SN", city: "Diannah", phone: "+221771234567" } as never;

    expect(newProductValues(shop)).toMatchObject({ currency: "XOF", city: "Diannah", dialCode: "+221", phone: "771234567" });
    expect(newProductValues({ countryCode: "FR", city: "Lyon", phone: null } as never)).toMatchObject({
      dialCode: "+33",
      phone: "",
    });
  });
});

describe("les fichiers des photos", () => {
  it("ne demande rien au stockage sans photo, et note un effacement qui échoue", async () => {
    await removePhotoFiles([]);
    expect(storage.remove).not.toHaveBeenCalled();

    storage.remove.mockResolvedValue({ error: { message: "panne" } });
    await expect(removePhotoFiles([photo("a", 1)])).resolves.toBeUndefined();
  });

  it("efface les fichiers déposés quand la ligne est refusée", async () => {
    db.answer("product_photos", { error: { code: "PLP02", message: "trop" } });

    await expect(storePhoto("awa", productId, 1, processed)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(storage.remove).toHaveBeenCalledTimes(1);
  });

  it("relève les chemins des produits d'une boutique", async () => {
    db.answer("product_photos", { data: [photo("a", 1)] }, { data: null }, broken);

    await expect(shopPhotoFiles(shopId)).resolves.toHaveLength(1);
    await expect(shopPhotoFiles(shopId)).resolves.toEqual([]);
    await expect(shopPhotoFiles(shopId)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(db.args("product_photos", "eq")).toContainEqual(["products.shop_id", shopId]);
  });
});

describe("signalement d'un produit", () => {
  const decide = (action: "hidden" | "removed" | "dismissed") =>
    resolveReport(moderator, { target_type: "product", target_id: productId, action }, headers);

  it("montre le produit, sa boutique et sa première photo dans la file", async () => {
    db.answer("rpc:report_queue", {
      data: [{ target_type: "product", target_id: productId, reports: 1, reasons: ["spam"], first_at: "2026-12-24" }],
    });
    for (const table of ["comments", "plantations", "public_plantations", "profiles", "tree_types"]) {
      db.answer(table, { data: [] });
    }
    db.answer("products", {
      data: [
        {
          id: productId,
          name: "Compost",
          description: "Sac",
          status: "published",
          shops: { name: "Pépinière" },
          product_photos: [photo("a", 1)],
        },
      ],
    });

    const queue = await listReportQueue(moderator, "fr");

    expect(queue.items[0]!.content).toEqual({
      type: "product",
      name: "Compost",
      text: "Sac",
      photo: "https://fichiers.test/product-photos/awa/p/a-480.webp",
      shop: "Pépinière",
      visible: true,
    });
  });

  it("un produit supprimé par la modération perd ses photos", async () => {
    db.answer("rpc:resolve_reports", { data: 1 });
    db.answer("product_photos", { data: [photo("a", 1)] });

    await decide("removed");

    expect(storage.remove).toHaveBeenCalledWith(["awa/p/a-480.webp", "awa/p/a-960.webp"]);
    expect(db.args("product_photos", "delete")).toHaveLength(1);
    expect(revalidate).toHaveBeenCalledWith("products", { expire: 0 });
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: "report.removed" }));
  });

  it("un produit masqué garde ses photos", async () => {
    db.answer("rpc:resolve_reports", { data: 1 });

    await decide("hidden");

    expect(storage.remove).not.toHaveBeenCalled();
    expect(revalidate).toHaveBeenCalledWith("products", { expire: 0 });
  });

  it.each([0, 1])("signale une panne pendant l'effacement (lecture ou suppression n° %i)", async (step) => {
    db.answer("rpc:resolve_reports", { data: 1 });
    db.answer("product_photos", ...(step === 0 ? [broken] : [{ data: [] }, broken]));

    await expect(decide("removed")).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });
});
