"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Plus,
  Minus,
  Trash2,
  Printer,
  Wallet,
  Smartphone,
  CreditCard,
  CheckCircle2,
  Crown,
} from "lucide-react";
import { getLocationById } from "@/lib/locations";
import { getAdminProducts, AdminProduct } from "@/lib/products";
import { getAdminCategories, AdminCategory } from "@/lib/categories";
import { createCounterOrder, getCrownBalanceByPhone } from "@/lib/order-store";
import { getRewards, CrownReward } from "@/lib/crownRewards";
import { getStockForProducts, decrementStock } from "@/lib/inventory";
import { Order, PaymentMethod, CustomerGender, orderTotal } from "@/lib/orders";

type CartLine = { product: AdminProduct; qty: number };
type RedeemedLine = { product: AdminProduct; crowns: number };

// Special "category" value that shows the crown rewards instead of products.
const REDEEM_TAB = "__redeem__";

function InstagramGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="12"
      height="12"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
    </svg>
  );
}

const paymentOptions: {
  value: PaymentMethod;
  label: string;
  icon: React.ElementType;
}[] = [
  { value: "cash", label: "Cash", icon: Wallet },
  { value: "upi", label: "UPI", icon: Smartphone },
  { value: "card", label: "Card", icon: CreditCard },
];

// Prices are GST-inclusive (5% total = 2.5% CGST + 2.5% SGST).
// This splits a tax-inclusive total back into its base amount + the two
// tax components, purely for display on the printed receipt.
function splitGst(totalInclusive: number) {
  const base = totalInclusive / 1.05;
  const totalGst = totalInclusive - base;
  const half = totalGst / 2;

  return {
    base: Math.round(base * 100) / 100,
    cgst: Math.round(half * 100) / 100,
    sgst: Math.round(half * 100) / 100,
  };
}

export default function PickupPage() {
  const params = useParams();
  const locationId = params.location as string;
  const location = getLocationById(locationId);

  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [menuLoading, setMenuLoading] = useState(true);
  const [menuError, setMenuError] = useState("");

  const [activeCategory, setActiveCategory] = useState<string>("");
  const [cart, setCart] = useState<Record<string, CartLine>>({});
  // Items paid for with crowns (always quantity 1), keyed by product id.
  const [redeemed, setRedeemed] = useState<Record<string, RedeemedLine>>({});
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerGender, setCustomerGender] =
    useState<CustomerGender>("male");
  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethod>("cash");
  const [lastOrder, setLastOrder] = useState<Order | null>(null);
  const [error, setError] = useState("");
  const [stockWarning, setStockWarning] = useState("");

  // Crown rewards + the current customer's crown balance
  const [rewards, setRewards] = useState<CrownReward[]>([]);
  const [crownBalance, setCrownBalance] = useState<number | null>(null);
  const [balanceLoading, setBalanceLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // productId -> stock.
  // null = untracked/unlimited.
  // Not present in the map yet = still loading.
  const [stockMap, setStockMap] = useState<
    Map<string, number | null>
  >(new Map());

  // Load the live product catalog and categories from Supabase.
  useEffect(() => {
    async function loadMenu() {
      setMenuLoading(true);

      try {
        const [cats, prods] = await Promise.all([
          getAdminCategories(),
          getAdminProducts(),
        ]);

        setCategories(cats);
        setProducts(prods);
        setActiveCategory(
          (prev) => prev || cats[0]?.name || ""
        );
      } catch {
        setMenuError("Couldn't load the menu. Try refreshing.");
      } finally {
        setMenuLoading(false);
      }
    }

    loadMenu();
  }, []);

  // Load the crown rewards the super admin has set up.
  useEffect(() => {
    getRewards()
      .then((all) => setRewards(all.filter((r) => r.active)))
      .catch(() => {
        // Non-critical — the Redeem tab will just be empty.
      });
  }, []);

  // Once products are loaded, fetch live stock for all products.
  useEffect(() => {
    if (products.length === 0) return;

    getStockForProducts(products.map((p) => p.id))
      .then(setStockMap)
      .catch(() => {
        // Non-critical.
      });
  }, [products]);

  // Look up the customer's crowns as soon as a full phone number is typed.
  useEffect(() => {
    if (!/^\d{10}$/.test(customerPhone)) {
      setCrownBalance(null);
      setBalanceLoading(false);
      return;
    }

    let cancelled = false;
    setBalanceLoading(true);

    getCrownBalanceByPhone(customerPhone)
      .then((b) => {
        if (!cancelled) setCrownBalance(b);
      })
      .catch(() => {
        if (!cancelled) setCrownBalance(0);
      })
      .finally(() => {
        if (!cancelled) setBalanceLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [customerPhone]);

  const visibleProducts = useMemo(
    () =>
      products.filter(
        (p) => p.categoryName === activeCategory
      ),
    [products, activeCategory]
  );

  // Rewards joined with their product details
  const rewardItems = useMemo(
    () =>
      rewards
        .map((r) => ({
          reward: r,
          product: products.find((p) => p.id === r.productId),
        }))
        .filter(
          (x): x is { reward: CrownReward; product: AdminProduct } => !!x.product
        )
        .sort((a, b) => a.reward.crownsRequired - b.reward.crownsRequired),
    [rewards, products]
  );

  const cartLines = Object.values(cart);
  const redeemedLines = Object.values(redeemed);

  const cartTotal = cartLines.reduce(
    (sum, line) => sum + line.product.price * line.qty,
    0
  );

  const cartCount = cartLines.reduce(
    (sum, line) => sum + line.qty,
    0
  );

  const crownsUsed = redeemedLines.reduce((sum, l) => sum + l.crowns, 0);
  const phoneValid = /^\d{10}$/.test(customerPhone);
  const crownsLeft = (crownBalance ?? 0) - crownsUsed;

  function stockFor(productId: string): number | null {
    return stockMap.has(productId)
      ? stockMap.get(productId)!
      : null;
  }

  // How many of this product are already on the bill (normal + redeemed)
  function usedQty(productId: string): number {
    return (cart[productId]?.qty ?? 0) + (redeemed[productId] ? 1 : 0);
  }

  function addToCart(product: AdminProduct) {
    const stock = stockFor(product.id);
    const existingQty = usedQty(product.id);

    if (
      stock !== null &&
      existingQty + 1 > stock
    ) {
      setStockWarning(
        stock === 0
          ? `${product.name} is out of stock.`
          : `Only ${stock} left of ${product.name} — you already have ${existingQty} in the order.`
      );
      return;
    }

    setStockWarning("");

    setCart((prev) => {
      const existing = prev[product.id];

      return {
        ...prev,
        [product.id]: {
          product,
          qty: existing
            ? existing.qty + 1
            : 1,
        },
      };
    });
  }

  function decrementFromCart(productId: string) {
    setCart((prev) => {
      const existing = prev[productId];

      if (!existing) return prev;

      if (existing.qty <= 1) {
        const {
          [productId]: _removed,
          ...rest
        } = prev;

        return rest;
      }

      return {
        ...prev,
        [productId]: {
          ...existing,
          qty: existing.qty - 1,
        },
      };
    });
  }

  function removeFromCart(productId: string) {
    setCart((prev) => {
      const {
        [productId]: _removed,
        ...rest
      } = prev;

      return rest;
    });
  }

  function addRedeemed(product: AdminProduct, crowns: number) {
    const stock = stockFor(product.id);
    const existingQty = usedQty(product.id);

    if (stock !== null && existingQty + 1 > stock) {
      setStockWarning(
        stock === 0
          ? `${product.name} is out of stock.`
          : `Only ${stock} left of ${product.name} — you already have ${existingQty} in the order.`
      );
      return;
    }

    setStockWarning("");
    setError("");
    setRedeemed((prev) => ({ ...prev, [product.id]: { product, crowns } }));
  }

  function removeRedeemed(productId: string) {
    setRedeemed((prev) => {
      const { [productId]: _removed, ...rest } = prev;
      return rest;
    });
  }

  function resetOrderForm() {
    setCart({});
    setRedeemed({});
    setCustomerName("");
    setCustomerPhone("");
    setCustomerGender("male");
    setPaymentMethod("cash");
    setError("");
    setStockWarning("");
  }

  async function handleGenerateBill() {
    if (saving) return;

    if (cartLines.length === 0 && redeemedLines.length === 0) {
      setError(
        "Add at least one item before generating the bill."
      );
      return;
    }

    if (!customerName.trim()) {
      setError("Enter the customer's name.");
      return;
    }

    const cleanedPhone = customerPhone.trim();

    if (!/^\d{10}$/.test(cleanedPhone)) {
      setError("Enter a valid 10-digit phone number.");
      return;
    }

    if (crownsUsed > 0) {
      if (crownBalance === null || balanceLoading) {
        setError("Still checking the customer's crowns. Try again in a moment.");
        return;
      }
      if (crownsUsed > crownBalance) {
        setError(
          `This customer has ${crownBalance} crowns but the redeemed items need ${crownsUsed}. Remove a redeemed item.`
        );
        return;
      }
    }

    setError("");
    setSaving(true);

    const items = [
      ...cartLines.map((line) => ({
        name: line.product.name,
        category: line.product.categoryName,
        qty: line.qty,
        price: line.product.price,
      })),
      ...redeemedLines.map((line) => ({
        name: line.product.name,
        category: line.product.categoryName,
        qty: 1,
        price: 0,
        crownCost: line.crowns,
      })),
    ];

    let savedOrder: Order;
    try {
      savedOrder = await createCounterOrder(
        locationId,
        customerName.trim(),
        cleanedPhone,
        items,
        paymentMethod,
        customerGender,
        crownsUsed
      );
    } catch (err) {
      if (err instanceof Error && err.message === "NOT_ENOUGH_CROWNS") {
        setError("This customer doesn't have enough crowns for the redeemed items.");
      } else {
        setError("Couldn't save the order. Please try again.");
      }
      setSaving(false);
      return;
    }

    setLastOrder(savedOrder);
    setSaving(false);

    // Reduce stock for every tracked item (normal and redeemed).
    const stockUpdates = [
      ...cartLines.map((l) => ({ id: l.product.id, qty: l.qty })),
      ...redeemedLines.map((l) => ({ id: l.product.id, qty: 1 })),
    ];
    for (const u of stockUpdates) {
      if (stockFor(u.id) !== null) {
        try {
          await decrementStock(u.id, u.qty);
        } catch {
          // Non-critical for the bill itself.
        }
      }
    }
  }

  function handlePrint() {
    window.print();
  }

  function handleNewOrder() {
    setLastOrder(null);
    resetOrderForm();

    if (products.length > 0) {
      getStockForProducts(products.map((p) => p.id))
        .then(setStockMap)
        .catch(() => {});
    }
  }

  const gst = lastOrder
    ? splitGst(orderTotal(lastOrder))
    : null;

  return (
    <>
      <style>{`
        @media print {
          body * {
            visibility: hidden;
          }

          #receipt,
          #receipt * {
            visibility: visible;
          }

          #receipt {
            position: absolute;
            top: 0;
            left: 0;
            width: 72mm;
          }

          @page {
            size: 72mm auto;
            margin: 0;
          }
        }
      `}</style>

      <main className="min-h-screen bg-[var(--color-cream)] px-5 py-10 md:px-12 print:hidden">
        <div className="max-w-6xl mx-auto">

          <Link
            href={`/cazerts/${locationId}/dashboard`}
            className="inline-flex items-center gap-2 text-sm text-black/40 hover:text-black mb-6"
          >
            <ArrowLeft size={16} />
            Back to dashboard
          </Link>

          <p className="text-[var(--color-magenta)] text-xs font-bold tracking-[0.2em] uppercase mb-2">
            {location ? location.name : "Location"}
          </p>

          <h1 className="font-display font-extrabold text-3xl md:text-4xl mb-8">
            Counter Order
          </h1>

          {menuError && (
            <div className="bg-red-50 text-red-600 text-sm px-4 py-3 rounded-xl mb-6">
              {menuError}
            </div>
          )}

          {stockWarning && (
            <div className="bg-amber-50 text-amber-700 text-sm px-4 py-3 rounded-xl mb-6 flex items-center justify-between gap-4">
              <span>{stockWarning}</span>

              <button
                onClick={() => setStockWarning("")}
                className="text-amber-700/60 hover:text-amber-700 text-xs font-bold"
              >
                Dismiss
              </button>
            </div>
          )}

          {lastOrder ? (
            <div className="bg-white rounded-3xl p-10 shadow-card text-center max-w-md mx-auto">

              <div className="w-16 h-16 rounded-full bg-green-50 text-green-600 flex items-center justify-center mx-auto mb-5">
                <CheckCircle2 size={32} />
              </div>

              <p className="font-display font-extrabold text-xl mb-1">
                Order taken successfully
              </p>

              <p className="text-black/50 text-sm mb-6">
                Sent to Live Tracking — you're clear to take the next order.
              </p>

              <div className="bg-black/5 rounded-2xl px-6 py-4 mb-6">
                <p className="text-black/40 text-xs mb-1">
                  Bill Generated
                </p>

                <p className="font-display font-extrabold text-2xl mb-1">
                  {lastOrder.billNo}
                </p>

                <p className="text-black/50 text-sm">
                  {lastOrder.customerName} · ₹
                  {orderTotal(lastOrder)}
                </p>

                {(lastOrder.crownsSpent ?? 0) > 0 && (
                  <p className="mt-2 inline-flex items-center gap-1.5 bg-[#f5c451]/30 text-black text-xs font-bold px-3 py-1 rounded-full">
                    <Crown size={12} />
                    {lastOrder.crownsSpent} crowns redeemed
                  </p>
                )}
              </div>

              <div className="flex gap-3 justify-center">

                <button
                  onClick={handlePrint}
                  className="inline-flex items-center gap-2 bg-black text-white font-semibold px-6 py-3 rounded-full hover:bg-black/80 transition"
                >
                  <Printer size={18} />
                  Print Receipt
                </button>

                <button
                  onClick={handleNewOrder}
                  className="inline-flex items-center gap-2 bg-[var(--color-magenta)] text-white font-semibold px-6 py-3 rounded-full hover:opacity-90 transition"
                >
                  Next Order
                </button>

              </div>
            </div>
          ) : menuLoading ? (
            <p className="text-black/40 text-sm">
              Loading menu...
            </p>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-6">

              {/* Menu */}
              <div>

                <div className="flex flex-wrap gap-2 mb-6">
                  {categories.map((cat) => (
                    <button
                      key={cat.id}
                      onClick={() =>
                        setActiveCategory(cat.name)
                      }
                      className={`px-4 py-2 rounded-full text-sm font-semibold transition ${
                        activeCategory === cat.name
                          ? "bg-black text-white"
                          : "bg-white text-black/60 hover:bg-black/5"
                      }`}
                    >
                      {cat.name}
                    </button>
                  ))}

                  {/* Crown rewards tab */}
                  <button
                    onClick={() => setActiveCategory(REDEEM_TAB)}
                    className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-semibold transition ${
                      activeCategory === REDEEM_TAB
                        ? "bg-[var(--color-magenta)] text-white"
                        : "bg-white text-[var(--color-magenta)] hover:bg-black/5"
                    }`}
                  >
                    <Crown size={14} />
                    Redeem crowns
                    {redeemedLines.length > 0 && (
                      <span
                        className={`ml-1 rounded-full px-1.5 text-[10px] font-bold ${
                          activeCategory === REDEEM_TAB
                            ? "bg-white text-[var(--color-magenta)]"
                            : "bg-[var(--color-magenta)] text-white"
                        }`}
                      >
                        {redeemedLines.length}
                      </span>
                    )}
                  </button>
                </div>

                {activeCategory === REDEEM_TAB ? (
                  <div>
                    {/* Customer crown balance */}
                    <div className="mb-5 rounded-2xl bg-white px-5 py-4 shadow-card flex items-center gap-3">
                      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#f5c451]/30">
                        <Crown size={18} />
                      </span>
                      <div className="text-sm">
                        {!phoneValid ? (
                          <p className="text-black/50">
                            Enter the customer's phone number in the bill panel to see their crowns.
                          </p>
                        ) : balanceLoading || crownBalance === null ? (
                          <p className="text-black/50">Checking crowns...</p>
                        ) : (
                          <>
                            <p className="font-bold text-black">
                              {crownBalance} crowns available
                            </p>
                            <p className="text-black/40 text-xs">
                              {crownsLeft} left after this bill
                            </p>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {rewardItems.map(({ reward, product }) => {
                        const stock = stockFor(product.id);
                        const outOfStock = stock !== null && stock <= 0;
                        const inBill = !!redeemed[product.id];
                        const missing = reward.crownsRequired - crownsLeft;

                        return (
                          <div
                            key={reward.id}
                            className={`bg-white rounded-2xl p-5 shadow-card flex flex-col relative min-h-[190px] ${
                              outOfStock ? "opacity-60" : ""
                            }`}
                          >
                            <span className="absolute top-3 right-3 inline-flex items-center gap-1 bg-[#f5c451] text-black text-[10px] font-bold px-2.5 py-1 rounded-full">
                              <Crown size={11} />
                              {reward.crownsRequired}
                            </span>

                            <h3 className="font-bold text-black mb-1 pr-16">
                              {product.name}
                            </h3>

                            <p className="text-black/50 text-xs mb-4 line-clamp-2">
                              {product.description}
                            </p>

                            <div className="mt-auto flex items-center justify-between gap-3">
                              <span className="inline-flex items-center gap-1 font-extrabold text-[var(--color-magenta)]">
                                <Crown size={15} />
                                {reward.crownsRequired}
                              </span>

                              {outOfStock ? (
                                <span className="text-[var(--color-magenta)] text-xs font-bold">
                                  Out of Stock
                                </span>
                              ) : inBill ? (
                                <span className="inline-flex items-center gap-1 bg-green-50 text-green-600 text-xs font-semibold px-4 py-2 rounded-full">
                                  Added to bill
                                </span>
                              ) : !phoneValid ? (
                                <button
                                  disabled
                                  className="bg-black/10 text-black/40 text-xs font-semibold px-4 py-2 rounded-full cursor-not-allowed"
                                >
                                  Enter phone first
                                </button>
                              ) : balanceLoading || crownBalance === null ? (
                                <button
                                  disabled
                                  className="bg-black/10 text-black/40 text-xs font-semibold px-4 py-2 rounded-full cursor-not-allowed"
                                >
                                  ...
                                </button>
                              ) : missing > 0 ? (
                                <button
                                  disabled
                                  className="bg-black/10 text-black/40 text-xs font-semibold px-4 py-2 rounded-full cursor-not-allowed"
                                >
                                  Need {missing} more
                                </button>
                              ) : (
                                <button
                                  onClick={() =>
                                    addRedeemed(product, reward.crownsRequired)
                                  }
                                  className="inline-flex items-center gap-1 bg-[var(--color-magenta)] text-white text-xs font-semibold px-4 py-2 rounded-full hover:opacity-90 transition"
                                >
                                  <Crown size={13} />
                                  Redeem
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}

                      {rewardItems.length === 0 && (
                        <p className="text-black/40 text-sm">
                          No redeemable products yet. Add them in Super Admin → Crown rewards.
                        </p>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

                    {visibleProducts.map((product) => {
                      const stock = stockFor(product.id);

                      const isOutOfStock =
                        stock !== null && stock <= 0;

                      const isLowStock =
                        stock !== null &&
                        stock > 0 &&
                        stock <= 5;

                      return (
                        <div
                          key={product.id}
                          className={`bg-white rounded-2xl p-5 shadow-card flex flex-col relative min-h-[210px] ${
                            isOutOfStock
                              ? "opacity-60"
                              : ""
                          }`}
                        >

                          {/* ONLY LOW-STOCK BADGE AT TOP */}
                          {isLowStock && (
                            <span className="absolute top-3 right-3 bg-amber-500 text-white text-[10px] font-bold px-2.5 py-1 rounded-full">
                              {stock} left
                            </span>
                          )}

                          {/* Product name */}
                          <h3 className="font-bold text-black mb-1 pr-16">
                            {product.name}
                          </h3>

                          {/* Product description */}
                          <p className="text-black/50 text-xs mb-4 line-clamp-2">
                            {product.description}
                          </p>

                          {/* Price + action */}
                          <div className="mt-auto flex items-center justify-between gap-3">

                            <span className="font-extrabold text-[var(--color-magenta)]">
                              ₹{product.price}
                            </span>

                            {isOutOfStock ? (
                              <span className="text-[var(--color-magenta)] text-xs font-bold">
                                Out of Stock
                              </span>
                            ) : (
                              <button
                                onClick={() =>
                                  addToCart(product)
                                }
                                className="inline-flex items-center gap-1 bg-black text-white text-xs font-semibold px-4 py-2 rounded-full hover:bg-black/80 transition"
                              >
                                <Plus size={14} />
                                Add
                              </button>
                            )}

                          </div>
                        </div>
                      );
                    })}

                    {visibleProducts.length === 0 && (
                      <p className="text-black/40 text-sm">
                        No items in this category.
                      </p>
                    )}

                  </div>
                )}
              </div>

              {/* Cart / Bill panel */}
              <div className="bg-white rounded-3xl p-6 shadow-card h-fit sticky top-6">

                <h2 className="font-bold text-black mb-4">
                  Current Order
                </h2>

                {cartLines.length === 0 && redeemedLines.length === 0 ? (
                  <p className="text-black/40 text-sm mb-6">
                    No items added yet.
                  </p>
                ) : (
                  <div className="divide-y divide-black/5 mb-4">

                    {cartLines.map((line) => {
                      const stock = stockFor(
                        line.product.id
                      );

                      const atMax =
                        stock !== null &&
                        usedQty(line.product.id) >= stock;

                      return (
                        <div
                          key={line.product.id}
                          className="py-3 flex items-center gap-3"
                        >

                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-semibold text-black truncate">
                              {line.product.name}
                            </p>

                            <p className="text-xs text-black/40">
                              ₹{line.product.price} ×{" "}
                              {line.qty}
                              {stock !== null
                                ? ` · ${stock} in stock`
                                : ""}
                            </p>
                          </div>

                          <div className="flex items-center gap-2">

                            <button
                              onClick={() =>
                                decrementFromCart(
                                  line.product.id
                                )
                              }
                              className="w-7 h-7 rounded-full bg-black/5 flex items-center justify-center hover:bg-black/10"
                            >
                              <Minus size={12} />
                            </button>

                            <span className="text-sm font-semibold w-4 text-center">
                              {line.qty}
                            </span>

                            <button
                              onClick={() =>
                                addToCart(line.product)
                              }
                              disabled={atMax}
                              className="w-7 h-7 rounded-full bg-black/5 flex items-center justify-center hover:bg-black/10 disabled:opacity-30"
                            >
                              <Plus size={12} />
                            </button>

                            <button
                              onClick={() =>
                                removeFromCart(
                                  line.product.id
                                )
                              }
                              className="w-7 h-7 rounded-full bg-red-50 text-red-500 flex items-center justify-center hover:bg-red-100 ml-1"
                            >
                              <Trash2 size={12} />
                            </button>

                          </div>
                        </div>
                      );
                    })}

                    {/* Crown-redeemed items */}
                    {redeemedLines.map((line) => (
                      <div
                        key={`redeemed-${line.product.id}`}
                        className="py-3 flex items-center gap-3"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold text-black truncate">
                            {line.product.name}
                          </p>

                          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-black/40">
                            <span className="inline-flex items-center gap-1 bg-[#f5c451]/30 text-black text-[10px] font-bold px-2 py-0.5 rounded-full">
                              <Crown size={10} />
                              Crown redeemed
                            </span>
                            {line.crowns} crowns × 1
                          </p>
                        </div>

                        <button
                          onClick={() => removeRedeemed(line.product.id)}
                          aria-label={`Remove ${line.product.name}`}
                          className="w-7 h-7 rounded-full bg-red-50 text-red-500 flex items-center justify-center hover:bg-red-100 ml-1"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    ))}

                  </div>
                )}

                <div className="py-3 border-t border-black/10 mb-4">

                  {crownsUsed > 0 && (
                    <div className="flex justify-between items-center text-sm mb-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-black">
                        <Crown size={14} className="text-[#d4a017]" />
                        Crowns used
                      </span>
                      <span className="font-bold text-black">
                        {crownsUsed}
                        {crownBalance !== null && (
                          <span className="ml-1 text-xs font-normal text-black/40">
                            ({crownsLeft} left)
                          </span>
                        )}
                      </span>
                    </div>
                  )}

                  <div className="flex justify-between items-center">
                    <span className="font-bold text-black">
                      Total
                    </span>

                    <span className="font-extrabold text-lg text-[var(--color-magenta)]">
                      ₹{cartTotal}
                    </span>
                  </div>

                  {crownsLeft < 0 && crownsUsed > 0 && crownBalance !== null && (
                    <p className="mt-2 text-xs text-red-500">
                      Not enough crowns for the redeemed items. Remove one to continue.
                    </p>
                  )}

                </div>

                <div className="space-y-3 mb-4">

                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) =>
                      setCustomerName(e.target.value)
                    }
                    placeholder="Customer name"
                    className="w-full px-4 py-2.5 rounded-xl border border-black/10 text-sm focus:outline-none focus:border-black/30"
                  />

                  <div>

                    <input
                      type="tel"
                      inputMode="numeric"
                      value={customerPhone}
                      onChange={(e) =>
                        setCustomerPhone(
                          e.target.value
                            .replace(/\D/g, "")
                            .slice(0, 10)
                        )
                      }
                      placeholder="Phone number"
                      className="w-full px-4 py-2.5 rounded-xl border border-black/10 text-sm focus:outline-none focus:border-black/30"
                    />

                    <p className="text-black/40 text-[11px] mt-1.5">
                      They can log in with this number on the website to see this order and their points.
                    </p>

                    {phoneValid && (
                      <p className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-semibold text-black/60">
                        <Crown size={12} className="text-[#d4a017]" />
                        {balanceLoading || crownBalance === null
                          ? "Checking crowns..."
                          : `${crownBalance} crowns available`}
                      </p>
                    )}

                  </div>

                  <div className="flex gap-2">

                    {(
                      ["male", "female"] as CustomerGender[]
                    ).map((g) => (
                      <button
                        key={g}
                        onClick={() =>
                          setCustomerGender(g)
                        }
                        className={`flex-1 py-2 rounded-xl text-xs font-semibold capitalize transition ${
                          customerGender === g
                            ? "bg-black text-white"
                            : "bg-black/5 text-black/50 hover:bg-black/10"
                        }`}
                      >
                        {g}
                      </button>
                    ))}

                  </div>

                  <div className="flex gap-2">

                    {paymentOptions.map(
                      ({
                        value,
                        label,
                        icon: Icon,
                      }) => (
                        <button
                          key={value}
                          onClick={() =>
                            setPaymentMethod(value)
                          }
                          className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold transition ${
                            paymentMethod === value
                              ? "bg-black text-white"
                              : "bg-black/5 text-black/50 hover:bg-black/10"
                          }`}
                        >
                          <Icon size={13} />
                          {label}
                        </button>
                      )
                    )}

                  </div>
                </div>

                {error && (
                  <p className="text-red-500 text-xs mb-3">
                    {error}
                  </p>
                )}

                <button
                  onClick={handleGenerateBill}
                  disabled={saving}
                  className="w-full bg-[var(--color-magenta)] text-white font-bold py-3.5 rounded-full hover:opacity-90 transition disabled:opacity-50"
                >
                  {saving ? "Saving..." : "Generate Bill"}
                </button>

              </div>
            </div>
          )}
        </div>
      </main>

      {/* Print-only 72mm receipt */}
      {lastOrder && gst && (
        <div
          id="receipt"
          className="hidden print:block font-mono text-black text-[11px] px-3 py-4"
        >

          <div className="text-center mb-2">

            <p className="font-bold text-[16px] tracking-wide">
              CAZERTS
            </p>

            <p className="text-[10px]">
              A unit of RelogFoods
            </p>

            <p className="text-[10px] mt-0.5">
              {location?.address ??
                location?.name ??
                ""}
            </p>

          </div>

          <div className="border-t border-dashed border-black my-2" />

          <div className="flex justify-between">
            <span>
              Bill no: {lastOrder.billNo}
            </span>
          </div>

          <div className="flex justify-between mt-0.5">

            <span>
              Date:{" "}
              {new Date(
                lastOrder.createdAt
              ).toLocaleDateString("en-IN", {
                day: "2-digit",
                month: "short",
                year: "numeric",
              })}
            </span>

            <span>
              Time:{" "}
              {new Date(
                lastOrder.createdAt
              ).toLocaleTimeString("en-IN", {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>

          </div>

          <div className="border-t border-dashed border-black my-2" />

          <div className="flex justify-between font-bold mb-1">
            <span>Items</span>
            <span>Price</span>
          </div>

          {lastOrder.items.map((item, idx) => {
            const isRedeemed = (item.crownCost ?? 0) > 0;
            return (
              <div
                key={idx}
                className="flex justify-between gap-2 mb-0.5"
              >
                <span>
                  {item.name} × {item.qty}
                  {isRedeemed ? " (Crown redeemed)" : ""}
                </span>

                <span className="whitespace-nowrap">
                  {isRedeemed
                    ? `${item.crownCost} crowns`
                    : `₹${item.qty * item.price}`}
                </span>
              </div>
            );
          })}

          <div className="border-t border-dashed border-black my-2" />

          {(lastOrder.crownsSpent ?? 0) > 0 && (
            <div className="flex justify-between mb-1 font-bold">
              <span>Crowns used</span>
              <span>{lastOrder.crownsSpent}</span>
            </div>
          )}

          <div className="flex justify-between mb-0.5">
            <span>CGST (2.5%)</span>
            <span>
              ₹{gst.cgst.toFixed(2)}
            </span>
          </div>

          <div className="flex justify-between mb-1">
            <span>SGST (2.5%)</span>
            <span>
              ₹{gst.sgst.toFixed(2)}
            </span>
          </div>

          <div className="border-t border-black my-1" />

          <div className="flex justify-between font-bold text-[13px]">
            <span>Total</span>
            <span>
              ₹{orderTotal(lastOrder)}
            </span>
          </div>

          <div className="border-t border-dashed border-black my-3" />

          <div className="text-center">

            <p className="font-semibold">
              Thank You
            </p>

            <p>Visit Again</p>

            <div className="flex items-center justify-center gap-1 mt-2">
              <InstagramGlyph />
              <span>@cazerts</span>
            </div>

          </div>
        </div>
      )}
    </>
  );
}