"use client";

import { supabase } from "./supabase";

export type CrownReward = {
  id: string;
  productId: string;
  productName: string;
  imageUrl: string | null;
  categoryName: string;
  crownsRequired: number;
  active: boolean;
};

export async function getRewards(): Promise<CrownReward[]> {
  const { data, error } = await supabase
    .from("crown_rewards")
    .select("id, product_id, crowns_required, active, created_at, products(name, image_url, categories(name))")
    .order("created_at", { ascending: false });
  if (error) throw error;

  return (data ?? []).map((r: any) => ({
    id: r.id,
    productId: r.product_id,
    productName: r.products?.name ?? "Deleted product",
    imageUrl: r.products?.image_url ?? null,
    categoryName: r.products?.categories?.name ?? "Uncategorized",
    crownsRequired: r.crowns_required,
    active: !!r.active,
  }));
}

export async function addReward(productId: string, crownsRequired: number) {
  const { error } = await supabase
    .from("crown_rewards")
    .insert({ product_id: productId, crowns_required: crownsRequired });
  if (error) throw error;
}

export async function updateRewardCrowns(id: string, crownsRequired: number) {
  const { error } = await supabase
    .from("crown_rewards")
    .update({ crowns_required: crownsRequired })
    .eq("id", id);
  if (error) throw error;
}

export async function setRewardActive(id: string, active: boolean) {
  const { error } = await supabase.from("crown_rewards").update({ active }).eq("id", id);
  if (error) throw error;
}

export async function removeReward(id: string) {
  const { error } = await supabase.from("crown_rewards").delete().eq("id", id);
  if (error) throw error;
}
