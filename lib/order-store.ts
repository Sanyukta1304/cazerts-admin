"use client";

import { supabase } from "./supabase";
import { Order, OrderStatus, CustomerGender, PaymentMethod, OrderItem } from "./orders";

// Location codes used in bill numbers: CZT-01-001, CZT-02-001, etc.
const LOCATION_CODES: Record<string, string> = {
  "btm-layout": "01",
  indiranagar: "02",
  koramangala: "03",
};

function getLocationCode(locationId: string): string {
  return LOCATION_CODES[locationId] ?? "00";
}

// Maps a raw Supabase row (with joined customers + order_items) into
// the app's Order shape. Prefers the name typed at the counter for this
// specific order (row.customer_name) over the account's registered name,
// since staff may type a nickname/short name that's different from what
// the customer signed up with — the account itself is never renamed.
function mapRowToOrder(row: any): Order {
  return {
    id: row.id,
    billNo: row.bill_no || `CZT-${getLocationCode(row.location_id)}-${row.id.slice(0, 4).toUpperCase()}`,
    locationId: row.location_id,
    customerName: row.customer_name || row.customers?.name || "Walk-in",
    customerGender: (row.customers?.gender as CustomerGender) ?? "male",
    customerAvatarId: row.customers?.avatar_id ?? null,
    items: (row.order_items ?? []).map(
      (i: any): OrderItem => ({
        name: i.product_name,
        category: i.category ?? "",
        qty: i.quantity,
        price: i.price,
        crownCost: i.crown_redeemed ? Number(i.crown_cost) || 0 : undefined,
      })
    ),
    mode: row.order_mode,
    paymentMethod: row.payment_method as PaymentMethod,
    status: row.status as OrderStatus,
    createdAt: row.created_at,
    paidTotal: row.total != null ? Number(row.total) : undefined,
    discount: Number(row.discount) || 0,
    crownsSpent: Number(row.crowns_spent) || 0,
  };
}

export async function getOrders(locationId: string): Promise<Order[]> {
  const { data, error } = await supabase
    .from("orders")
    .select("*, customers(name, gender, avatar_id), order_items(*)")
    .eq("location_id", locationId)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Error fetching orders:", error);
    return [];
  }

  return (data ?? []).map(mapRowToOrder);
}

async function generateUniqueBillNo(locationId: string): Promise<string> {
  const code = getLocationCode(locationId);

  const { data, error } = await supabase
    .from("orders")
    .select("bill_no")
    .eq("location_id", locationId)
    .not("bill_no", "is", null);

  if (error) {
    console.error("Error generating bill number:", error);
    return `CZT-${code}-${Date.now()}`;
  }

  let max = 0;
  const pattern = new RegExp(`^CZT-${code}-(\\d+)$`);
  for (const row of data ?? []) {
    const match = pattern.exec(row.bill_no ?? "");
    if (match) {
      const num = parseInt(match[1], 10);
      if (num > max) max = num;
    }
  }
  const next = max + 1;
  return `CZT-${code}-${String(next).padStart(3, "0")}`;
}

// Finds a customer by phone number — the same identity used for login on
// the main site — or creates one if this number hasn't ordered before.
// This is what lets a walk-in customer log in later with the number they
// gave at the counter and see this order in their history/points.
//
// Important: this NEVER renames an existing account. If the phone is
// already registered, we just link the order to that account as-is —
// whatever name staff typed at the counter is stored on the order itself
// (see addOrder), not written back onto the customer's real profile.
async function findOrCreateCustomerByPhone(
  phone: string,
  name: string,
  gender: CustomerGender
): Promise<string> {
  const { data: existing, error: findError } = await supabase
    .from("customers")
    .select("id")
    .eq("phone", phone)
    .maybeSingle();

  if (findError) {
    console.error("Error finding customer by phone:", findError);
  }

  if (existing) {
    return existing.id;
  }

  const { data: created, error: createError } = await supabase
    .from("customers")
    .insert({ name, gender, phone })
    .select("id")
    .single();

  if (createError) {
    console.error("Error creating customer:", createError);
    throw createError;
  }

  return created.id;
}

// ============================================
// Crown balance — same rule as the website:
// crowns earned = 20% of lifetime spend (rounded), minus crowns already spent.
// ============================================

async function crownBalanceForCustomerId(customerId: string): Promise<number> {
  const { data, error } = await supabase
    .from("orders")
    .select("total, crowns_spent")
    .eq("customer_id", customerId);

  if (error) {
    console.error("Error reading crown balance:", error);
    throw error;
  }

  const totalSpent = (data ?? []).reduce((sum, o: any) => sum + (Number(o.total) || 0), 0);
  const redeemed = (data ?? []).reduce((sum, o: any) => sum + (Number(o.crowns_spent) || 0), 0);
  const earned = Math.round(totalSpent * 0.2);

  return Math.max(0, earned - redeemed);
}

// Crowns a customer can spend right now, looked up by phone number.
// A phone with no account yet simply has 0 crowns.
export async function getCrownBalanceByPhone(phone: string): Promise<number> {
  const { data: customer, error } = await supabase
    .from("customers")
    .select("id")
    .eq("phone", phone)
    .maybeSingle();

  if (error) {
    console.error("Error finding customer for crowns:", error);
    throw error;
  }

  if (!customer) return 0;
  return crownBalanceForCustomerId(customer.id);
}

// Adds a new order (used by counter/pickup orders taken by staff).
// Creates the order + order_items rows in Supabase, assigns a unique
// bill number, and returns the final saved Order.
export async function addOrder(
  locationId: string,
  customerName: string,
  customerPhone: string,
  customerGender: CustomerGender,
  items: OrderItem[],
  mode: Order["mode"],
  paymentMethod: PaymentMethod,
  crownsSpent: number = 0
): Promise<Order> {
  const customerId = await findOrCreateCustomerByPhone(customerPhone, customerName, customerGender);

  // Re-check the crown balance right now, so crowns can't be overspent.
  if (crownsSpent > 0) {
    const balance = await crownBalanceForCustomerId(customerId);
    if (crownsSpent > balance) {
      throw new Error("NOT_ENOUGH_CROWNS");
    }
  }

  const billNo = await generateUniqueBillNo(locationId);
  // Crown-redeemed lines have price 0, so they add nothing here.
  const total = items.reduce((sum, i) => sum + i.qty * i.price, 0);

  const { data: order, error: orderError } = await supabase
    .from("orders")
    .insert({
      customer_id: customerId,
      // Snapshot of what staff typed at the counter for this specific
      // order — kept separate from the customer's registered name.
      customer_name: customerName,
      status: "pending",
      total,
      crowns_spent: crownsSpent,
      location_id: locationId,
      order_mode: mode,
      payment_method: paymentMethod,
      bill_no: billNo,
    })
    .select("id, created_at")
    .single();

  if (orderError) {
    console.error("Error creating order:", orderError);
    throw orderError;
  }

  const orderItems = items.map((item) => {
    const redeemed = (item.crownCost ?? 0) > 0;
    return {
      order_id: order.id,
      // The name carries the label, so it shows on every screen.
      product_name: redeemed ? `${item.name} (Crown redeemed)` : item.name,
      category: item.category,
      quantity: item.qty,
      price: redeemed ? 0 : item.price,
      crown_redeemed: redeemed,
      crown_cost: redeemed ? item.crownCost ?? 0 : 0,
    };
  });

  const { error: itemsError } = await supabase.from("order_items").insert(orderItems);

  if (itemsError) {
    console.error("Error creating order items:", itemsError);
    throw itemsError;
  }

  return {
    id: order.id,
    billNo,
    locationId,
    customerName,
    customerGender,
    customerAvatarId: null,
    items,
    mode,
    paymentMethod,
    status: "pending",
    createdAt: order.created_at,
    crownsSpent,
  };
}

export async function updateOrderStatus(
  orderId: string,
  status: OrderStatus
): Promise<void> {
  const { error } = await supabase.from("orders").update({ status }).eq("id", orderId);

  if (error) {
    console.error("Error updating order status:", error);
    throw error;
  }
}

export async function createCounterOrder(
  locationId: string,
  customerName: string,
  customerPhone: string,
  items: OrderItem[],
  paymentMethod: PaymentMethod = "cash",
  customerGender: CustomerGender = "male",
  crownsSpent: number = 0
): Promise<Order> {
  return addOrder(
    locationId,
    customerName,
    customerPhone,
    customerGender,
    items,
    "pickup",
    paymentMethod,
    crownsSpent
  );
}