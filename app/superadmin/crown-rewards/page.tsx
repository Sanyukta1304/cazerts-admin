"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Crown, Eye, EyeOff, Loader2, Plus, Trash2 } from "lucide-react";
import { getAdminProducts, AdminProduct } from "@/lib/products";
import {
  addReward,
  CrownReward,
  getRewards,
  removeReward,
  setRewardActive,
  updateRewardCrowns,
} from "@/lib/crownRewards";

const inputCls =
  "rounded-2xl border border-black/10 bg-[var(--color-cream)] px-4 py-3 text-sm font-semibold outline-none transition focus:border-[var(--color-magenta)] focus:ring-2 focus:ring-[var(--color-magenta)]/20";

export default function SuperAdminCrownRewardsPage() {
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [rewards, setRewards] = useState<CrownReward[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [productId, setProductId] = useState("");
  const [crowns, setCrowns] = useState("");
  const [adding, setAdding] = useState(false);

  const [busyId, setBusyId] = useState<string | null>(null);
  // Crown amounts being edited, keyed by reward id
  const [edits, setEdits] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      const [p, r] = await Promise.all([getAdminProducts(), getRewards()]);
      setProducts(p);
      setRewards(r);
      setError("");
    } catch {
      setError("Couldn't load. Did you run the SQL in Supabase?");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Products that are not on the rewards list yet
  const available = useMemo(() => {
    const used = new Set(rewards.map((r) => r.productId));
    return products.filter((p) => !used.has(p.id));
  }, [products, rewards]);

  async function handleAdd() {
    const n = parseInt(crowns, 10);
    if (!productId) return setError("Choose a product.");
    if (!Number.isFinite(n) || n <= 0) return setError("Enter how many crowns are needed.");

    setAdding(true);
    setError("");
    try {
      await addReward(productId, n);
      setProductId("");
      setCrowns("");
      await load();
    } catch {
      setError("Couldn't add the reward. Please try again.");
    } finally {
      setAdding(false);
    }
  }

  async function handleSaveCrowns(r: CrownReward) {
    const n = parseInt(edits[r.id] ?? "", 10);
    if (!Number.isFinite(n) || n <= 0) return setError("Enter a valid number of crowns.");

    setBusyId(r.id);
    setError("");
    try {
      await updateRewardCrowns(r.id, n);
      setRewards((prev) => prev.map((x) => (x.id === r.id ? { ...x, crownsRequired: n } : x)));
      setEdits((prev) => {
        const next = { ...prev };
        delete next[r.id];
        return next;
      });
    } catch {
      setError("Couldn't save. Please try again.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggle(r: CrownReward) {
    setBusyId(r.id);
    setError("");
    try {
      await setRewardActive(r.id, !r.active);
      setRewards((prev) => prev.map((x) => (x.id === r.id ? { ...x, active: !r.active } : x)));
    } catch {
      setError("Couldn't update. Please try again.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleRemove(r: CrownReward) {
    if (!window.confirm(`Remove "${r.productName}" from crown rewards?`)) return;
    setBusyId(r.id);
    setError("");
    try {
      await removeReward(r.id);
      setRewards((prev) => prev.filter((x) => x.id !== r.id));
    } catch {
      setError("Couldn't remove. Please try again.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <main className="px-5 py-8 md:px-12 md:py-12">
      <div className="mx-auto max-w-5xl">
        <p className="text-xs font-bold uppercase tracking-[0.22em] text-[var(--color-magenta)]">
          CAZERTS Super Admin
        </p>
        <h1 className="mt-2 font-display text-4xl font-extrabold tracking-tight md:text-5xl">
          Crown rewards
        </h1>
        <p className="mt-2 max-w-xl text-sm text-black/45 md:text-base">
          Choose the products customers can redeem with crowns, and set how many crowns each one
          costs. They show up on the website's Rewards page.
        </p>

        {error && (
          <div className="mt-6 rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-600">
            {error}
          </div>
        )}

        {/* Add reward */}
        <section className="mt-8 rounded-3xl border border-black/10 bg-white p-6 shadow-sm md:p-8">
          <h2 className="font-display text-lg font-extrabold">Add a redeemable product</h2>

          <div className="mt-5 flex flex-col gap-3 sm:flex-row">
            <select
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              className={`${inputCls} flex-1`}
            >
              <option value="">Choose a product...</option>
              {available.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.categoryName} · {p.name}
                </option>
              ))}
            </select>

            <input
              type="number"
              min="1"
              value={crowns}
              onChange={(e) => setCrowns(e.target.value)}
              placeholder="Crowns needed"
              className={`${inputCls} sm:w-44`}
            />

            <button
              type="button"
              onClick={handleAdd}
              disabled={adding}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[var(--color-magenta)] px-6 py-3 text-sm font-bold text-white shadow-md shadow-[var(--color-magenta)]/30 transition hover:-translate-y-0.5 disabled:opacity-50"
            >
              {adding ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
              Add
            </button>
          </div>

          {!loading && available.length === 0 && (
            <p className="mt-3 text-xs text-black/40">Every product is already on the list.</p>
          )}
        </section>

        {/* Rewards list */}
        <section className="mt-8">
          <h2 className="font-display text-xl font-extrabold">Redeemable products</h2>

          {loading ? (
            <p className="mt-4 text-sm text-black/40">Loading...</p>
          ) : rewards.length === 0 ? (
            <p className="mt-4 rounded-2xl border border-dashed border-black/15 bg-white px-5 py-8 text-center text-sm text-black/40">
              No rewards yet. Add your first product above.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {rewards.map((r) => {
                const busy = busyId === r.id;
                const draft = edits[r.id];
                const changed = draft !== undefined && draft !== String(r.crownsRequired);

                return (
                  <div
                    key={r.id}
                    className={`flex flex-col gap-4 rounded-2xl border border-black/10 bg-white p-4 shadow-sm sm:flex-row sm:items-center ${
                      r.active ? "" : "opacity-60"
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-4">
                      <div
                        className="h-16 w-16 shrink-0 rounded-xl bg-black/5 bg-cover bg-center"
                        style={r.imageUrl ? { backgroundImage: `url('${r.imageUrl}')` } : undefined}
                      />
                      <div className="min-w-0">
                        <p className="truncate font-display text-base font-extrabold">
                          {r.productName}
                        </p>
                        <p className="text-xs text-black/40">{r.categoryName}</p>
                        {!r.active && (
                          <span className="mt-1 inline-block rounded-full bg-black px-2 py-0.5 text-[10px] font-bold text-white">
                            Hidden on website
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-2 rounded-2xl bg-[var(--color-cream)] px-3 py-2">
                        <Crown size={16} className="text-[var(--color-magenta)]" />
                        <input
                          type="number"
                          min="1"
                          value={draft ?? String(r.crownsRequired)}
                          onChange={(e) =>
                            setEdits((prev) => ({ ...prev, [r.id]: e.target.value }))
                          }
                          className="w-20 bg-transparent text-sm font-bold outline-none"
                        />
                      </div>

                      {changed && (
                        <button
                          type="button"
                          onClick={() => handleSaveCrowns(r)}
                          disabled={busy}
                          className="rounded-full bg-black px-4 py-2 text-xs font-bold text-white transition hover:opacity-90 disabled:opacity-50"
                        >
                          Save
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleToggle(r)}
                        disabled={busy}
                        className="inline-flex items-center gap-1.5 rounded-full bg-black/5 px-4 py-2 text-xs font-bold text-black/70 transition hover:bg-black/10 disabled:opacity-50"
                      >
                        {busy ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : r.active ? (
                          <EyeOff size={13} />
                        ) : (
                          <Eye size={13} />
                        )}
                        {r.active ? "Hide" : "Show"}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleRemove(r)}
                        disabled={busy}
                        aria-label={`Remove ${r.productName}`}
                        className="flex h-9 w-9 items-center justify-center rounded-full text-red-500 transition hover:bg-red-50 disabled:opacity-50"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}