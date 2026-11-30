"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ImagePlus,
  Loader2,
  Check,
  ChevronDown,
  ChevronUp,
  Trash2,
  Plus,
  X,
  Eye,
  EyeOff,
} from "lucide-react";
import {
  getAdminProducts,
  uploadProductImage,
  updateProductName,
  createProduct,
  deleteProduct,
  setProductHidden,
  getProductGallery,
  addProductGalleryImage,
  deleteProductGalleryImage,
  AdminProduct,
  ProductGalleryImage,
  MAX_GALLERY_IMAGES,
} from "@/lib/products";
import {
  getAdminCategories,
  uploadCategoryImage,
  createCategory,
  deleteCategory,
  AdminCategory,
} from "@/lib/categories";
import ImageCropModal from "@/components/ImageCropModal";

// A photo the superadmin just picked, waiting in the crop window.
type PendingCrop =
  | { kind: "product"; product: AdminProduct; file: File }
  | { kind: "gallery"; productId: string; productName: string; file: File }
  | { kind: "category"; category: AdminCategory; file: File };

export default function SuperAdminPhotosPage() {
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [justUpdatedId, setJustUpdatedId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [brokenImageIds, setBrokenImageIds] = useState<Set<string>>(new Set());

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [galleries, setGalleries] = useState<Record<string, ProductGalleryImage[]>>({});
  const [galleryLoadingId, setGalleryLoadingId] = useState<string | null>(null);
  const [galleryUploadingId, setGalleryUploadingId] = useState<string | null>(null);

  const [editingNameId, setEditingNameId] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState("");
  const [savingNameId, setSavingNameId] = useState<string | null>(null);

  // Delete confirm: null = not confirming, else the id of the product pending confirmation
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Hide / show on the main site
  const [hidingId, setHidingId] = useState<string | null>(null);

  // "Add New Product" form
  const [showAddForm, setShowAddForm] = useState(false);
  const [newProduct, setNewProduct] = useState({
    name: "",
    description: "",
    price: "",
    categoryId: "",
    newCategoryName: "",
  });
  const [usingNewCategory, setUsingNewCategory] = useState(false);
  const [creatingProduct, setCreatingProduct] = useState(false);

  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [categoryUploadingId, setCategoryUploadingId] = useState<string | null>(null);
  const [confirmDeleteCategoryId, setConfirmDeleteCategoryId] = useState<string | null>(null);
  const [deletingCategoryId, setDeletingCategoryId] = useState<string | null>(null);

  // "Add category" card (name only, no price)
  const [showAddCategory, setShowAddCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [creatingCategory, setCreatingCategory] = useState(false);

  // Crop window
  const [pendingCrop, setPendingCrop] = useState<PendingCrop | null>(null);

  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const galleryInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const categoryInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  async function load() {
    setLoading(true);
    try {
      const data = await getAdminProducts();
      setProducts(data);
    } catch {
      setError("Couldn't load products. Try refreshing.");
    } finally {
      setLoading(false);
    }
  }

  async function loadCategories() {
    setCategoriesLoading(true);
    try {
      const data = await getAdminCategories();
      setCategories(data);
    } catch {
      setError("Couldn't load categories. Try refreshing.");
    } finally {
      setCategoriesLoading(false);
    }
  }

  useEffect(() => {
    load();
    loadCategories();
  }, []);

  /* ---------------- Crop window ---------------- */

  function handleCropConfirm(cropped: File) {
    const pending = pendingCrop;
    setPendingCrop(null);
    if (!pending) return;

    if (pending.kind === "product") {
      void uploadMainPhoto(pending.product, cropped);
    } else if (pending.kind === "gallery") {
      void uploadGalleryPhoto(pending.productId, cropped);
    } else {
      void uploadCategoryPhoto(pending.category, cropped);
    }
  }

  function cropTitle(p: PendingCrop) {
    if (p.kind === "product") return `Main photo · ${p.product.name}`;
    if (p.kind === "gallery") return `Gallery photo · ${p.productName}`;
    return `Category cover · ${p.category.name}`;
  }

  // The exact shape of the box each photo sits in on this page:
  // main photo box = aspect-[4/3], gallery box = square, category cover = aspect-[3/4].
  function cropCard(p: PendingCrop): { aspect: number; label: string } {
    if (p.kind === "product") return { aspect: 4 / 3, label: "4:3" };
    if (p.kind === "gallery") return { aspect: 1, label: "1:1" };
    return { aspect: 3 / 4, label: "3:4" };
  }

  /* ---------------- Main product photo ---------------- */

  function triggerUpload(productId: string) {
    fileInputRefs.current[productId]?.click();
  }

  function handleFileSelected(product: AdminProduct, file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Please choose an image file.");
      return;
    }
    setError("");
    setPendingCrop({ kind: "product", product, file });
  }

  async function uploadMainPhoto(product: AdminProduct, file: File) {
    setError("");
    setUploadingId(product.id);

    const localPreviewUrl = URL.createObjectURL(file);
    setProducts((prev) =>
      prev.map((p) => (p.id === product.id ? { ...p, imageUrl: localPreviewUrl } : p))
    );
    setBrokenImageIds((prev) => {
      const next = new Set(prev);
      next.delete(product.id);
      return next;
    });

    try {
      const finalUrl = await uploadProductImage(product.id, file);
      setProducts((prev) =>
        prev.map((p) => (p.id === product.id ? { ...p, imageUrl: finalUrl } : p))
      );
      setJustUpdatedId(product.id);
      setTimeout(() => setJustUpdatedId(null), 2000);
    } catch (err: any) {
      setError(err?.message || `Failed to upload image for ${product.name}. Please try again.`);
      await load();
    } finally {
      setUploadingId(null);
    }
  }

  /* ---------------- Gallery ---------------- */

  async function toggleGallery(productId: string) {
    if (expandedId === productId) {
      setExpandedId(null);
      return;
    }
    setExpandedId(productId);
    if (!galleries[productId]) {
      setGalleryLoadingId(productId);
      try {
        const images = await getProductGallery(productId);
        setGalleries((prev) => ({ ...prev, [productId]: images }));
      } catch {
        setError("Couldn't load gallery photos for this product.");
      } finally {
        setGalleryLoadingId(null);
      }
    }
  }

  function triggerGalleryUpload(productId: string) {
    galleryInputRefs.current[productId]?.click();
  }

  function handleGalleryFileSelected(product: AdminProduct, file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Please choose an image file.");
      return;
    }

    const current = galleries[product.id] ?? [];
    if (current.length >= MAX_GALLERY_IMAGES) {
      setError(`You can only add up to ${MAX_GALLERY_IMAGES} gallery photos per product.`);
      return;
    }

    setError("");
    setPendingCrop({ kind: "gallery", productId: product.id, productName: product.name, file });
  }

  async function uploadGalleryPhoto(productId: string, file: File) {
    const current = galleries[productId] ?? [];

    setError("");
    setGalleryUploadingId(productId);

    try {
      const nextSortOrder = current.length;
      const added = await addProductGalleryImage(productId, file, nextSortOrder);
      setGalleries((prev) => ({
        ...prev,
        [productId]: [...(prev[productId] ?? []), added],
      }));
    } catch {
      setError("Failed to add gallery photo. Please try again.");
    } finally {
      setGalleryUploadingId(null);
    }
  }

  async function handleDeleteGalleryImage(productId: string, imageId: string) {
    try {
      await deleteProductGalleryImage(imageId);
      setGalleries((prev) => ({
        ...prev,
        [productId]: (prev[productId] ?? []).filter((img) => img.id !== imageId),
      }));
    } catch {
      setError("Failed to remove that photo. Please try again.");
    }
  }

  /* ---------------- Product name ---------------- */

  function startEditingName(product: AdminProduct) {
    setEditingNameId(product.id);
    setNameDraft(product.name);
  }

  function cancelEditingName() {
    setEditingNameId(null);
    setNameDraft("");
  }

  async function saveName(productId: string) {
    if (!nameDraft.trim()) {
      setError("Product name can't be empty.");
      return;
    }
    setError("");
    setSavingNameId(productId);
    try {
      await updateProductName(productId, nameDraft);
      setProducts((prev) =>
        prev.map((p) => (p.id === productId ? { ...p, name: nameDraft.trim() } : p))
      );
      setEditingNameId(null);
    } catch (err: any) {
      setError(err?.message || "Failed to update the name. Please try again.");
    } finally {
      setSavingNameId(null);
    }
  }

  /* ---------------- Hide / show on main site ---------------- */

  async function toggleHidden(product: AdminProduct) {
    setError("");
    setHidingId(product.id);
    const next = !product.hidden;
    try {
      await setProductHidden(product.id, next);
      setProducts((prev) =>
        prev.map((p) => (p.id === product.id ? { ...p, hidden: next } : p))
      );
    } catch (err: any) {
      setError(err?.message || "Couldn't update visibility. Please try again.");
    } finally {
      setHidingId(null);
    }
  }

  /* ---------------- Delete product ---------------- */

  function askDeleteProduct(productId: string) {
    setError("");
    setConfirmDeleteId(productId);
  }

  function cancelDeleteProduct() {
    setConfirmDeleteId(null);
  }

  async function confirmDeleteProduct(productId: string) {
    setError("");
    setDeletingId(productId);
    try {
      await deleteProduct(productId);
      setProducts((prev) => prev.filter((p) => p.id !== productId));
      setGalleries((prev) => {
        const next = { ...prev };
        delete next[productId];
        return next;
      });
      if (expandedId === productId) setExpandedId(null);
    } catch (err: any) {
      setError(err?.message || "Failed to delete product. Please try again.");
    } finally {
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  }

  /* ---------------- Create product ---------------- */

  async function handleCreateProduct() {
    setError("");

    if (!newProduct.name.trim()) {
      setError("Enter a product name.");
      return;
    }
    const price = parseFloat(newProduct.price);
    if (!Number.isFinite(price) || price <= 0) {
      setError("Enter a valid price.");
      return;
    }
    if (!usingNewCategory && !newProduct.categoryId) {
      setError("Choose a category, or add a new one.");
      return;
    }
    if (usingNewCategory && !newProduct.newCategoryName.trim()) {
      setError("Enter a name for the new category.");
      return;
    }

    setCreatingProduct(true);
    try {
      let categoryId = newProduct.categoryId;

      if (usingNewCategory) {
        const created = await createCategory(newProduct.newCategoryName);
        setCategories((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
        categoryId = created.id;
      }

      const created = await createProduct({
        categoryId,
        name: newProduct.name,
        description: newProduct.description,
        price,
      });

      setProducts((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
      setNewProduct({ name: "", description: "", price: "", categoryId: "", newCategoryName: "" });
      setUsingNewCategory(false);
      setShowAddForm(false);
    } catch (err: any) {
      setError(err?.message || "Failed to create product. Please try again.");
    } finally {
      setCreatingProduct(false);
    }
  }

  /* ---------------- Categories ---------------- */

  // Adds a category on its own: just a name, no product and no price.
  async function handleCreateCategory() {
    const name = newCategoryName.trim();
    setError("");

    if (name.length < 2) {
      setError("Enter a name for the category.");
      return;
    }
    if (categories.some((c) => c.name.trim().toLowerCase() === name.toLowerCase())) {
      setError(`A category named "${name}" already exists.`);
      return;
    }

    setCreatingCategory(true);
    try {
      const created = await createCategory(name);
      setCategories((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
      setNewCategoryName("");
      setShowAddCategory(false);
    } catch (err: any) {
      setError(err?.message || "Failed to add the category. Please try again.");
    } finally {
      setCreatingCategory(false);
    }
  }

  function cancelAddCategory() {
    setShowAddCategory(false);
    setNewCategoryName("");
    setError("");
  }

  function askDeleteCategory(categoryId: string) {
    setError("");
    setConfirmDeleteCategoryId(categoryId);
  }

  function cancelDeleteCategory() {
    setConfirmDeleteCategoryId(null);
  }

  async function confirmDeleteCategory(categoryId: string) {
    setError("");
    setDeletingCategoryId(categoryId);
    try {
      await deleteCategory(categoryId);
      setCategories((prev) => prev.filter((c) => c.id !== categoryId));
    } catch (err: any) {
      setError(err?.message || "Failed to delete category. Please try again.");
    } finally {
      setDeletingCategoryId(null);
      setConfirmDeleteCategoryId(null);
    }
  }

  function triggerCategoryUpload(categoryId: string) {
    categoryInputRefs.current[categoryId]?.click();
  }

  function handleCategoryFileSelected(category: AdminCategory, file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Please choose an image file.");
      return;
    }
    setError("");
    setPendingCrop({ kind: "category", category, file });
  }

  async function uploadCategoryPhoto(category: AdminCategory, file: File) {
    setError("");
    setCategoryUploadingId(category.id);

    const localPreviewUrl = URL.createObjectURL(file);
    setCategories((prev) =>
      prev.map((c) => (c.id === category.id ? { ...c, imageUrl: localPreviewUrl } : c))
    );

    try {
      const finalUrl = await uploadCategoryImage(category.id, file);
      setCategories((prev) =>
        prev.map((c) => (c.id === category.id ? { ...c, imageUrl: finalUrl } : c))
      );
    } catch {
      setError(`Failed to upload image for ${category.name}. Please try again.`);
      await loadCategories();
    } finally {
      setCategoryUploadingId(null);
    }
  }

  const grouped = products.reduce<Record<string, AdminProduct[]>>((acc, p) => {
    (acc[p.categoryName] ??= []).push(p);
    return acc;
  }, {});

  return (
    <main className="min-h-screen bg-[var(--color-cream)] px-5 py-10 md:px-12">
      <div className="max-w-5xl mx-auto">
        <Link
          href="/superadmin/sales"
          className="inline-flex items-center gap-2 text-sm text-black/40 hover:text-black mb-6"
        >
          <ArrowLeft size={16} />
          Back to sales
        </Link>

        <p className="text-[var(--color-magenta)] text-xs font-bold tracking-[0.2em] uppercase mb-2">
          CAZERTS Super Admin
        </p>
        <h1 className="font-display font-extrabold text-3xl md:text-4xl mb-2">Product Photos</h1>
        <p className="text-black/50 text-sm mb-8">
          Upload photos for products and category covers. Each photo opens in a crop window set to
          the card's shape, so it fits exactly before it goes live on the website. Use Hide to take
          a product off the website without deleting it.
        </p>

        {error && (
          <div className="bg-red-50 text-red-600 text-sm px-4 py-3 rounded-xl mb-6">{error}</div>
        )}

        {/* Add New Product */}
        <div className="mb-12">
          {!showAddForm ? (
            <button
              onClick={() => setShowAddForm(true)}
              className="inline-flex items-center gap-2 bg-[var(--color-magenta)] text-white text-sm font-semibold px-5 py-3 rounded-full hover:opacity-90 transition"
            >
              <Plus size={16} />
              Add New Product
            </button>
          ) : (
            <div className="bg-white rounded-3xl shadow-card p-6">
              <div className="flex items-center justify-between mb-5">
                <h2 className="font-display font-bold text-lg">Add New Product</h2>
                <button
                  onClick={() => {
                    setShowAddForm(false);
                    setError("");
                  }}
                  className="text-black/40 hover:text-black"
                  aria-label="Close"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <input
                  type="text"
                  placeholder="Product name"
                  value={newProduct.name}
                  onChange={(e) => setNewProduct((p) => ({ ...p, name: e.target.value }))}
                  className="px-4 py-3 rounded-xl border border-black/10 focus:outline-none focus:ring-2 focus:ring-[var(--color-magenta)] sm:col-span-2"
                />
                <textarea
                  placeholder="Description"
                  value={newProduct.description}
                  onChange={(e) => setNewProduct((p) => ({ ...p, description: e.target.value }))}
                  rows={2}
                  className="px-4 py-3 rounded-xl border border-black/10 focus:outline-none focus:ring-2 focus:ring-[var(--color-magenta)] sm:col-span-2"
                />
                <input
                  type="number"
                  placeholder="Price (₹)"
                  value={newProduct.price}
                  onChange={(e) => setNewProduct((p) => ({ ...p, price: e.target.value }))}
                  className="px-4 py-3 rounded-xl border border-black/10 focus:outline-none focus:ring-2 focus:ring-[var(--color-magenta)]"
                />

                {!usingNewCategory ? (
                  <select
                    value={newProduct.categoryId}
                    onChange={(e) => setNewProduct((p) => ({ ...p, categoryId: e.target.value }))}
                    className="px-4 py-3 rounded-xl border border-black/10 focus:outline-none focus:ring-2 focus:ring-[var(--color-magenta)] bg-white"
                  >
                    <option value="">Choose category...</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    placeholder="New category name"
                    value={newProduct.newCategoryName}
                    onChange={(e) =>
                      setNewProduct((p) => ({ ...p, newCategoryName: e.target.value }))
                    }
                    className="px-4 py-3 rounded-xl border border-black/10 focus:outline-none focus:ring-2 focus:ring-[var(--color-magenta)]"
                  />
                )}
              </div>

              <button
                onClick={() => setUsingNewCategory((v) => !v)}
                className="text-xs font-semibold text-[var(--color-magenta)] mt-3"
              >
                {usingNewCategory ? "← Choose an existing category instead" : "+ Add a new category instead"}
              </button>

              <p className="text-black/40 text-xs mt-4">
                You can upload a photo for it right after creating — it'll appear on the main
                site immediately, and in Inventory too if it's under Cake Cans.
              </p>

              <button
                onClick={handleCreateProduct}
                disabled={creatingProduct}
                className="w-full mt-5 bg-black text-white font-semibold py-3 rounded-full hover:bg-black/80 transition disabled:opacity-50"
              >
                {creatingProduct ? "Creating..." : "Create Product"}
              </button>
            </div>
          )}
        </div>

        {/* Category cover photos */}
        <div className="mb-12">
          <h2 className="font-display font-bold text-lg mb-4">Category Covers</h2>
          {categoriesLoading ? (
            <p className="text-black/40 text-sm">Loading categories...</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {categories.map((category) => {
                const isConfirmingCategoryDelete = confirmDeleteCategoryId === category.id;
                const isDeletingCategory = deletingCategoryId === category.id;

                return (
                  <div
                    key={category.id}
                    className="bg-white rounded-2xl overflow-hidden shadow-card relative"
                  >
                    <div className="relative aspect-[3/4] bg-black/5">
                      {category.imageUrl ? (
                        <img
                          src={category.imageUrl}
                          alt={category.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-black/20 text-xs text-center px-2">
                          No cover photo
                        </div>
                      )}
                      {categoryUploadingId === category.id && (
                        <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                          <Loader2 size={22} className="text-white animate-spin" />
                        </div>
                      )}

                      {/* Delete trigger, top-left of the cover photo */}
                      <button
                        onClick={() => askDeleteCategory(category.id)}
                        disabled={isDeletingCategory}
                        className="absolute top-2 left-2 bg-white/90 text-red-600 rounded-full p-1.5 hover:bg-white transition disabled:opacity-50"
                        aria-label={`Delete ${category.name}`}
                      >
                        {isDeletingCategory ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <Trash2 size={13} />
                        )}
                      </button>
                    </div>

                    {/* Confirm delete overlay */}
                    {isConfirmingCategoryDelete && (
                      <div className="absolute inset-0 bg-white/95 flex flex-col items-center justify-center text-center p-3 z-10">
                        <p className="font-bold text-xs mb-1">Delete "{category.name}"?</p>
                        <p className="text-black/50 text-[10px] mb-3">
                          Only works if it has no products left in it.
                        </p>
                        <div className="flex gap-1.5">
                          <button
                            onClick={cancelDeleteCategory}
                            disabled={isDeletingCategory}
                            className="px-3 py-1.5 rounded-full text-[10px] font-semibold bg-black/5 hover:bg-black/10 transition disabled:opacity-50"
                          >
                            Cancel
                          </button>
                          <button
                            onClick={() => confirmDeleteCategory(category.id)}
                            disabled={isDeletingCategory}
                            className="px-3 py-1.5 rounded-full text-[10px] font-semibold bg-red-600 text-white hover:bg-red-700 transition disabled:opacity-50"
                          >
                            {isDeletingCategory ? "Deleting..." : "Delete"}
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="p-3">
                      <p className="font-bold text-black text-xs mb-2 truncate">{category.name}</p>
                      <input
                        ref={(el) => {
                          categoryInputRefs.current[category.id] = el;
                        }}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = ""; // lets the same photo be picked again
                          handleCategoryFileSelected(category, f);
                        }}
                      />
                      <button
                        onClick={() => triggerCategoryUpload(category.id)}
                        disabled={categoryUploadingId === category.id}
                        className="w-full inline-flex items-center justify-center gap-1 bg-black text-white text-[11px] font-semibold px-3 py-2 rounded-full hover:bg-black/80 transition disabled:opacity-50"
                      >
                        <ImagePlus size={12} />
                        {category.imageUrl ? "Replace" : "Upload"}
                      </button>
                    </div>
                  </div>
                );
              })}

              {/* Add category card (name only, no price) */}
              <div className="flex min-h-[260px] flex-col overflow-hidden rounded-2xl border-2 border-dashed border-black/15 bg-white/60">
                {!showAddCategory ? (
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddCategory(true);
                      setError("");
                    }}
                    className="flex flex-1 flex-col items-center justify-center gap-3 p-4 text-black/40 transition hover:bg-[var(--color-magenta)]/5 hover:text-[var(--color-magenta)]"
                  >
                    <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--color-magenta)]/10 text-[var(--color-magenta)]">
                      <Plus size={22} />
                    </span>
                    <span className="text-sm font-semibold">Add category</span>
                  </button>
                ) : (
                  <div className="flex flex-1 flex-col justify-center gap-3 p-4">
                    <p className="text-xs font-bold text-black">New category</p>
                    <input
                      type="text"
                      autoFocus
                      value={newCategoryName}
                      onChange={(e) => setNewCategoryName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleCreateCategory();
                        if (e.key === "Escape") cancelAddCategory();
                      }}
                      disabled={creatingCategory}
                      maxLength={40}
                      placeholder="e.g. Brownies"
                      className="w-full rounded-xl border border-black/15 bg-white px-3 py-2.5 text-sm font-semibold outline-none focus:border-[var(--color-magenta)]"
                    />
                    <p className="text-[11px] leading-snug text-black/40">
                      Just a name. Upload its cover photo once it's added.
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={cancelAddCategory}
                        disabled={creatingCategory}
                        className="flex-1 rounded-full bg-black/5 px-3 py-2 text-[11px] font-semibold text-black/60 transition hover:bg-black/10 disabled:opacity-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleCreateCategory}
                        disabled={creatingCategory || newCategoryName.trim().length < 2}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-full bg-[var(--color-magenta)] px-3 py-2 text-[11px] font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
                      >
                        {creatingCategory ? (
                          <Loader2 size={12} className="animate-spin" />
                        ) : (
                          <Check size={12} />
                        )}
                        Add
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {loading ? (
          <p className="text-black/40 text-sm">Loading products...</p>
        ) : (
          Object.entries(grouped).map(([categoryName, items]) => (
            <div key={categoryName} className="mb-10">
              <h2 className="font-display font-bold text-lg mb-4">{categoryName}</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {items.map((product) => {
                  const gallery = galleries[product.id] ?? [];
                  const isExpanded = expandedId === product.id;
                  const isConfirmingDelete = confirmDeleteId === product.id;
                  const isDeleting = deletingId === product.id;
                  const isHiding = hidingId === product.id;

                  return (
                    <div
                      key={product.id}
                      className="bg-white rounded-3xl overflow-hidden shadow-card relative"
                    >
                      <div
                        className={`relative aspect-[4/3] bg-black/5 ${
                          product.hidden ? "opacity-50 grayscale" : ""
                        }`}
                      >
                        {product.imageUrl && !brokenImageIds.has(product.id) ? (
                          <img
                            src={product.imageUrl}
                            alt={product.name}
                            className="w-full h-full object-cover"
                            onError={() =>
                              setBrokenImageIds((prev) => new Set(prev).add(product.id))
                            }
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-black/20 text-sm">
                            No photo yet
                          </div>
                        )}

                        {uploadingId === product.id && (
                          <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                            <Loader2 size={28} className="text-white animate-spin" />
                          </div>
                        )}

                        {justUpdatedId === product.id && (
                          <div className="absolute top-3 right-3 bg-green-500 text-white rounded-full p-1.5">
                            <Check size={14} />
                          </div>
                        )}

                        {/* Delete trigger, top-left of the photo */}
                        <button
                          onClick={() => askDeleteProduct(product.id)}
                          disabled={isDeleting}
                          className="absolute top-3 left-3 bg-white/90 text-red-600 rounded-full p-1.5 hover:bg-white transition disabled:opacity-50"
                          aria-label={`Delete ${product.name}`}
                        >
                          {isDeleting ? (
                            <Loader2 size={14} className="animate-spin" />
                          ) : (
                            <Trash2 size={14} />
                          )}
                        </button>

                        {product.hidden && (
                          <span className="absolute bottom-3 left-3 bg-black text-white text-[10px] font-bold px-2.5 py-1 rounded-full">
                            Hidden on website
                          </span>
                        )}
                      </div>

                      {/* Confirm delete overlay */}
                      {isConfirmingDelete && (
                        <div className="absolute inset-0 bg-white/95 flex flex-col items-center justify-center text-center p-5 z-10">
                          <p className="font-bold text-sm mb-1">Delete "{product.name}"?</p>
                          <p className="text-black/50 text-xs mb-4">
                            This removes the product and its photos. This can't be undone.
                          </p>
                          <div className="flex gap-2">
                            <button
                              onClick={cancelDeleteProduct}
                              disabled={isDeleting}
                              className="px-4 py-2 rounded-full text-xs font-semibold bg-black/5 hover:bg-black/10 transition disabled:opacity-50"
                            >
                              Cancel
                            </button>
                            <button
                              onClick={() => confirmDeleteProduct(product.id)}
                              disabled={isDeleting}
                              className="px-4 py-2 rounded-full text-xs font-semibold bg-red-600 text-white hover:bg-red-700 transition disabled:opacity-50"
                            >
                              {isDeleting ? "Deleting..." : "Delete"}
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="p-4">
                        {editingNameId === product.id ? (
                          <div className="flex items-center gap-1.5 mb-1">
                            <input
                              type="text"
                              value={nameDraft}
                              onChange={(e) => setNameDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") saveName(product.id);
                                if (e.key === "Escape") cancelEditingName();
                              }}
                              autoFocus
                              disabled={savingNameId === product.id}
                              className="flex-1 min-w-0 text-sm font-bold text-black border border-black/20 rounded-lg px-2 py-1 focus:outline-none focus:border-[var(--color-magenta)]"
                            />
                            <button
                              onClick={() => saveName(product.id)}
                              disabled={savingNameId === product.id}
                              className="text-green-600 hover:text-green-700 disabled:opacity-50"
                              aria-label="Save name"
                            >
                              <Check size={16} />
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => startEditingName(product)}
                            className="w-full text-left group/name"
                          >
                            <h3 className="font-bold text-black text-sm mb-1 truncate group-hover/name:underline decoration-dotted">
                              {product.name}
                            </h3>
                          </button>
                        )}
                        <p className="text-black/40 text-xs mb-3">₹{product.price}</p>

                        <input
                          ref={(el) => {
                            fileInputRefs.current[product.id] = el;
                          }}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = ""; // lets the same photo be picked again
                            handleFileSelected(product, f);
                          }}
                        />
                        <button
                          onClick={() => triggerUpload(product.id)}
                          disabled={uploadingId === product.id}
                          className="w-full inline-flex items-center justify-center gap-2 bg-black text-white text-xs font-semibold px-4 py-2.5 rounded-full hover:bg-black/80 transition disabled:opacity-50 mb-2"
                        >
                          <ImagePlus size={14} />
                          {product.imageUrl ? "Replace Main Photo" : "Upload Main Photo"}
                        </button>

                        {/* Hide / show on the main site */}
                        <button
                          onClick={() => toggleHidden(product)}
                          disabled={isHiding}
                          className={`w-full inline-flex items-center justify-center gap-2 text-xs font-semibold px-4 py-2.5 rounded-full transition disabled:opacity-50 mb-2 ${
                            product.hidden
                              ? "bg-[var(--color-magenta)] text-white hover:opacity-90"
                              : "bg-black/5 text-black/70 hover:bg-black/10"
                          }`}
                        >
                          {isHiding ? (
                            <Loader2 size={14} className="animate-spin" />
                          ) : product.hidden ? (
                            <Eye size={14} />
                          ) : (
                            <EyeOff size={14} />
                          )}
                          {product.hidden ? "Show on website" : "Hide from website"}
                        </button>

                        <button
                          onClick={() => toggleGallery(product.id)}
                          className="w-full inline-flex items-center justify-center gap-1.5 text-black/60 text-xs font-semibold px-4 py-2 rounded-full hover:bg-black/5 transition"
                        >
                          {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                          Manage Gallery ({gallery.length}/{MAX_GALLERY_IMAGES})
                        </button>

                        {isExpanded && (
                          <div className="mt-3 pt-3 border-t border-black/5">
                            {galleryLoadingId === product.id ? (
                              <p className="text-black/30 text-xs">Loading gallery...</p>
                            ) : (
                              <>
                                <div className="grid grid-cols-3 gap-2 mb-3">
                                  {gallery.map((img) => (
                                    <div
                                      key={img.id}
                                      className="relative aspect-square rounded-lg overflow-hidden bg-black/5 group"
                                    >
                                      <img
                                        src={img.imageUrl}
                                        alt="Gallery photo"
                                        className="w-full h-full object-cover"
                                      />
                                      <button
                                        onClick={() => handleDeleteGalleryImage(product.id, img.id)}
                                        className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity"
                                        aria-label="Remove photo"
                                      >
                                        <Trash2 size={16} className="text-white" />
                                      </button>
                                    </div>
                                  ))}
                                </div>

                                <input
                                  ref={(el) => {
                                    galleryInputRefs.current[product.id] = el;
                                  }}
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    e.target.value = ""; // lets the same photo be picked again
                                    handleGalleryFileSelected(product, f);
                                  }}
                                />
                                <button
                                  onClick={() => triggerGalleryUpload(product.id)}
                                  disabled={
                                    gallery.length >= MAX_GALLERY_IMAGES ||
                                    galleryUploadingId === product.id
                                  }
                                  className="w-full inline-flex items-center justify-center gap-1.5 bg-black/5 text-black text-xs font-semibold px-4 py-2 rounded-full hover:bg-black/10 transition disabled:opacity-40"
                                >
                                  {galleryUploadingId === product.id ? (
                                    <Loader2 size={13} className="animate-spin" />
                                  ) : (
                                    <ImagePlus size={13} />
                                  )}
                                  Add Gallery Photo
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Crop window: opens after a photo is chosen, set to the card's shape */}
      {pendingCrop && (
        <ImageCropModal
          file={pendingCrop.file}
          title={cropTitle(pendingCrop)}
          cardAspect={cropCard(pendingCrop).aspect}
          cardLabel={cropCard(pendingCrop).label}
          onCancel={() => setPendingCrop(null)}
          onConfirm={handleCropConfirm}
        />
      )}
    </main>
  );
}