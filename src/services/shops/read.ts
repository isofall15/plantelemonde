import "server-only";

// Lectures des boutiques : l'espace du vendeur avec sa session, la page publique sans.

import { unstable_cache } from "next/cache";

import { cacheTags } from "@/constants/cache-tags";
import { shopLimits } from "@/constants/shops";
import { AppError } from "@/lib/security/errors";
import { shopState, type ShopState, type ShopStatus, type SuspensionReason } from "@/lib/shops/period";
import { createPublicSupabase } from "@/lib/supabase/public";
import { createServerSupabase } from "@/lib/supabase/server";
import { orNullWhileBuilding } from "@/services/gallery/read";
import { fromDatabase } from "@/services/plantations/errors";
import type { Database } from "@/types/supabase";

import { logoUrl } from "./logo";

export type SubscriptionStatus = Database["public"]["Enums"]["subscription_status"];

export type MyShop = {
  id: string;
  name: string;
  address: string;
  countryCode: string;
  city: string;
  phone: string | null;
  description: string;
  logo: string | null;
  state: ShopState;
  /** Fin de la dernière période payée. */
  paidUntil: string | null;
};

export type SubscriptionPayment = {
  id: string;
  createdAt: string;
  amountMinor: number;
  currency: string;
  status: SubscriptionStatus;
  periodStart: string | null;
  expiresAt: string | null;
};

const columns =
  "id, name, address, country_code, city, phone, description, logo_path, status, suspension_reason, " +
  "coverage:shop_subscriptions(expires_at)";

type Row = {
  id: string;
  name: string;
  address: string;
  country_code: string;
  city: string;
  phone: string | null;
  description: string;
  logo_path: string | null;
  status: ShopStatus;
  suspension_reason: SuspensionReason | null;
  coverage: { expires_at: string | null }[];
};

function toShop(row: Row, now: Date): MyShop {
  const paidUntil = row.coverage[0]?.expires_at ?? null;
  return {
    id: row.id,
    name: row.name,
    address: row.address,
    countryCode: row.country_code,
    city: row.city,
    phone: row.phone,
    description: row.description,
    logo: logoUrl(row.logo_path),
    paidUntil,
    state: shopState(
      {
        status: row.status,
        suspensionReason: row.suspension_reason,
        paidUntil: paidUntil ? new Date(paidUntil) : null,
      },
      now,
    ),
  };
}

/** Les boutiques de cette personne avec, pour chacune, la fin de la période payée la plus lointaine. */
function shopRows(supabase: Awaited<ReturnType<typeof createServerSupabase>>, userId: string) {
  // Pas de fonction `async` ici : une requête de Supabase est « thenable », elle partirait avant
  // que l'appelant ne l'ait complétée.
  return (
    supabase
      .from("shops")
      .select(columns)
      // La RLS montre toutes les boutiques à l'équipe : « les miennes » le dit.
      .eq("owner_id", userId)
      .in("coverage.status", ["active", "expired"])
      .order("expires_at", { referencedTable: "coverage", ascending: false })
      .limit(1, { referencedTable: "coverage" })
  );
}

/** Les boutiques fermées restent listées après les autres, avec leur historique. */
export async function listMyShops(userId: string): Promise<MyShop[]> {
  const { data, error } = await shopRows(await createServerSupabase(), userId)
    .order("created_at", { ascending: false })
    .limit(shopLimits.perUser * 4);
  if (error) throw fromDatabase(error);

  const now = new Date();
  const shops = (data as unknown as Row[]).map((row) => toShop(row, now));
  return [...shops.filter((shop) => shop.state !== "closed"), ...shops.filter((shop) => shop.state === "closed")];
}

export async function readMyShop(userId: string, shopId: string): Promise<MyShop | null> {
  const { data, error } = await shopRows(await createServerSupabase(), userId)
    .eq("id", shopId)
    .maybeSingle();
  if (error) throw fromDatabase(error);
  return data ? toShop(data as unknown as Row, new Date()) : null;
}

/** L'historique des paiements d'une boutique, du plus récent au plus ancien. */
export async function listShopPayments(
  shopId: string,
  page: number,
): Promise<{ payments: SubscriptionPayment[]; hasMore: boolean }> {
  const supabase = await createServerSupabase();
  const size = shopLimits.paymentsPageSize;
  const from = (page - 1) * size;
  const { data, error } = await supabase
    .from("shop_subscriptions")
    .select("id, created_at, amount_minor, currency, status, period_start, expires_at")
    .eq("shop_id", shopId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    // Une ligne de plus, pour savoir s'il y a une page suivante.
    .range(from, from + size);
  if (error) throw fromDatabase(error);

  return {
    hasMore: data.length > size,
    payments: data.slice(0, size).map((row) => ({
      id: row.id,
      createdAt: row.created_at,
      amountMinor: row.amount_minor,
      currency: row.currency,
      status: row.status,
      periodStart: row.period_start,
      expiresAt: row.expires_at,
    })),
  };
}

export type OpeningConditions = {
  /** Compte actif et au moins un arbre approuvé. */
  approvedTree: boolean;
  /** Boutiques non fermées, et le plafond. */
  openShops: number;
  maximum: number;
};

export async function openingConditions(userId: string): Promise<OpeningConditions> {
  const supabase = await createServerSupabase();
  const [allowed, shops] = await Promise.all([
    supabase.rpc("can_open_shop", { p_user_id: userId }),
    supabase
      .from("shops")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", userId)
      .neq("status", "closed"),
  ]);
  if (allowed.error) throw fromDatabase(allowed.error);
  if (shops.error) throw fromDatabase(shops.error);
  return { approvedTree: Boolean(allowed.data), openShops: shops.count ?? 0, maximum: shopLimits.perUser };
}

export type PublicShop = {
  id: string;
  name: string;
  address: string;
  countryCode: string;
  city: string;
  phone: string;
  description: string;
  logo: string | null;
};

async function readPublicRow(id: string): Promise<PublicShop | null> {
  const { data, error } = await createPublicSupabase()
    .from("public_shops")
    .select("id, name, address, country_code, city, phone, description, logo_path")
    .eq("id", id)
    .maybeSingle();
  if (error) throw fromDatabase(error);
  if (!data) return null;
  // Seule une boutique fermée, donc absente de la vue, est sans numéro.
  if (!data.phone) throw new AppError("INTERNAL", { message: "boutique publique sans numéro" });
  return {
    id,
    name: data.name,
    address: data.address,
    countryCode: data.country_code,
    city: data.city,
    phone: data.phone,
    description: data.description,
    logo: logoUrl(data.logo_path),
  };
}

// Une minute au plus : une boutique échue disparaît sans qu'aucune tâche n'ait tourné.
const readCachedShop = unstable_cache(readPublicRow, ["shop:public"], { tags: [cacheTags.shops], revalidate: 60 });

/** La boutique ouverte au public, ou `null` : inconnue, brouillon, échue, suspendue ou fermée. */
export function getPublicShop(id: string): Promise<PublicShop | null> {
  return orNullWhileBuilding(() => readCachedShop(id));
}
