import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Edit3,
  FileSpreadsheet,
  ImagePlus,
  Loader2,
  PackageX,
  Plus,
  RefreshCw,
  Search,
  Star,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { api, type ApiProduct } from "@/lib/api";
import { formatKES } from "@/lib/business";
import { resolveProductImage } from "@/lib/productImage";
import { BulkImageUpload } from "./BulkImageUpload";
import { BulkProductImport } from "./BulkProductImport";

type Props = { token: string | null };

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const LOW_STOCK_THRESHOLD = 5;

type StockState = "out" | "low" | "ok";

function stockState(pcs: number): StockState {
  if (pcs <= 0) return "out";
  if (pcs <= LOW_STOCK_THRESHOLD) return "low";
  return "ok";
}

type StockFilter = "all" | StockState;

async function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

type FormState = {
  name: string;
  price: string;
  pcs: string;
  description: string;
  images: string[]; // ordered list of public URLs (cover = images[0])
};

const EMPTY_FORM: FormState = {
  name: "",
  price: "",
  pcs: "",
  description: "",
  images: [],
};

const MAX_IMAGES = 8;

export function ProductsAdmin({ token }: Props) {
  const [products, setProducts] = useState<ApiProduct[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [stockFilter, setStockFilter] = useState<StockFilter>("all");
  const [editing, setEditing] = useState<
    { mode: "create" } | { mode: "edit"; product: ApiProduct } | null
  >(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const stockCounts = useMemo(() => {
    const counts = { out: 0, low: 0, ok: 0 };
    if (!products) return counts;
    for (const p of products) counts[stockState(p.pcs)] += 1;
    return counts;
  }, [products]);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listProducts();
      setProducts(res.products);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load products");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const filtered = useMemo(() => {
    if (!products) return [];
    const q = query.trim().toLowerCase();
    return products.filter((p) => {
      if (q && !p.name.toLowerCase().includes(q)) return false;
      if (stockFilter !== "all" && stockState(p.pcs) !== stockFilter) {
        return false;
      }
      return true;
    });
  }, [products, query, stockFilter]);

  async function handleDelete(p: ApiProduct) {
    if (
      !window.confirm(
        `Delete "${p.name}"? This removes it from the storefront immediately.`,
      )
    ) {
      return;
    }
    try {
      await api.deleteProduct(p.id, token);
      setProducts((prev) => (prev ? prev.filter((x) => x.id !== p.id) : prev));
    } catch (e) {
      window.alert(e instanceof Error ? e.message : "Delete failed");
    }
  }

  return (
    <div className="border border-border bg-card">
      <div className="px-6 py-5 border-b border-border flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="text-primary uppercase tracking-[0.2em] text-xs font-semibold mb-1 block">
            Catalogue
          </span>
          <h2 className="font-serif text-2xl text-foreground">
            Manage products
          </h2>
          <p className="text-xs text-muted-foreground mt-1">
            Add, edit and remove every product on the storefront. Image uploads
            stay on the API server.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex items-center gap-2 border border-border px-4 py-2 text-xs uppercase tracking-[0.2em] hover:bg-card transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            disabled={!products}
            title={!products ? "Loading current catalogue…" : undefined}
            className="inline-flex items-center gap-2 border border-border px-4 py-2 text-xs uppercase tracking-[0.2em] hover:bg-card transition-colors disabled:opacity-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Import products
          </button>
          <button
            type="button"
            onClick={() => setBulkOpen(true)}
            disabled={!products || products.length === 0}
            className="inline-flex items-center gap-2 border border-border px-4 py-2 text-xs uppercase tracking-[0.2em] hover:bg-card transition-colors disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5" />
            Bulk upload images
          </button>
          <button
            type="button"
            onClick={() => setEditing({ mode: "create" })}
            className="inline-flex items-center gap-2 bg-foreground text-background px-4 py-2 text-xs uppercase tracking-[0.2em] hover:opacity-90 transition-opacity"
          >
            <Plus className="w-3.5 h-3.5" />
            Add product
          </button>
        </div>
      </div>

      <div className="px-6 py-4 border-b border-border space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name…"
              className="w-full pl-9 pr-3 py-2 bg-transparent border border-border text-sm placeholder:text-muted-foreground focus:outline-none focus:border-foreground"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <StockChip
              label="All"
              count={products?.length ?? 0}
              active={stockFilter === "all"}
              onClick={() => setStockFilter("all")}
              tone="neutral"
            />
            <StockChip
              label="Out of stock"
              count={stockCounts.out}
              active={stockFilter === "out"}
              onClick={() =>
                setStockFilter(stockFilter === "out" ? "all" : "out")
              }
              tone="out"
              icon={<PackageX className="w-3 h-3" />}
            />
            <StockChip
              label={`Low (≤ ${LOW_STOCK_THRESHOLD})`}
              count={stockCounts.low}
              active={stockFilter === "low"}
              onClick={() =>
                setStockFilter(stockFilter === "low" ? "all" : "low")
              }
              tone="low"
              icon={<AlertTriangle className="w-3 h-3" />}
            />
            <StockChip
              label="In stock"
              count={stockCounts.ok}
              active={stockFilter === "ok"}
              onClick={() =>
                setStockFilter(stockFilter === "ok" ? "all" : "ok")
              }
              tone="ok"
            />
          </div>
        </div>
        {error && (
          <p className="text-sm text-destructive mt-3">{error}</p>
        )}
      </div>

      {!products && loading ? (
        <div className="px-8 py-16 text-sm text-muted-foreground text-center inline-flex items-center justify-center gap-2 w-full">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading products…
        </div>
      ) : filtered.length === 0 ? (
        <div className="px-8 py-16 text-sm text-muted-foreground text-center">
          No products match your search.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-[0.15em] text-muted-foreground border-b border-border">
                <th className="px-6 py-3 font-normal">Product</th>
                <th className="px-6 py-3 font-normal text-right">Price</th>
                <th className="px-6 py-3 font-normal text-right">Stock</th>
                <th className="px-6 py-3 font-normal text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => (
                <tr
                  key={p.id}
                  className="border-t border-border hover:bg-muted/30"
                >
                  <td className="px-6 py-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-12 h-12 bg-muted/40 flex-none">
                        <img
                          src={resolveProductImage(p.image)}
                          alt=""
                          className="w-full h-full object-contain p-1"
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="text-foreground truncate">{p.name}</p>
                        <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground font-mono">
                          {p.id}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-3 text-right text-foreground tabular-nums">
                    {formatKES(p.price)}
                  </td>
                  <td className="px-6 py-3 text-right">
                    <StockBadge pcs={p.pcs} />
                  </td>
                  <td className="px-6 py-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setEditing({ mode: "edit", product: p })}
                        className="inline-flex items-center gap-1.5 border border-border px-3 py-1.5 text-[11px] uppercase tracking-[0.18em] hover:border-foreground hover:bg-background transition-colors"
                      >
                        <Edit3 className="w-3 h-3" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(p)}
                        className="inline-flex items-center gap-1.5 border border-border px-3 py-1.5 text-[11px] uppercase tracking-[0.18em] text-destructive hover:border-destructive hover:bg-destructive/10 transition-colors"
                      >
                        <Trash2 className="w-3 h-3" /> Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editing && (
        <ProductEditor
          token={token}
          mode={editing.mode}
          initial={editing.mode === "edit" ? editing.product : null}
          onClose={() => setEditing(null)}
          onSaved={(product) => {
            setProducts((prev) => {
              if (!prev) return [product];
              const idx = prev.findIndex((x) => x.id === product.id);
              if (idx === -1) return [product, ...prev];
              const next = [...prev];
              next[idx] = product;
              return next;
            });
            setEditing(null);
          }}
        />
      )}

      {bulkOpen && products && (
        <BulkImageUpload
          token={token}
          products={products}
          onClose={() => setBulkOpen(false)}
          onComplete={(updated) => {
            setProducts((prev) => {
              if (!prev) return prev;
              const map = new Map(prev.map((p) => [p.id, p]));
              for (const u of updated) map.set(u.id, u);
              return prev.map((p) => map.get(p.id) ?? p);
            });
          }}
        />
      )}

      {importOpen && (
        <BulkProductImport
          token={token}
          existingProducts={products ?? []}
          onClose={() => setImportOpen(false)}
          onComplete={(created) => {
            setProducts((prev) => {
              const existing = prev ?? [];
              const knownIds = new Set(existing.map((p) => p.id));
              const fresh = created.filter((c) => !knownIds.has(c.id));
              return [...fresh, ...existing];
            });
          }}
        />
      )}
    </div>
  );
}

function ProductEditor({
  token,
  mode,
  initial,
  onClose,
  onSaved,
}: {
  token: string | null;
  mode: "create" | "edit";
  initial: ApiProduct | null;
  onClose: () => void;
  onSaved: (p: ApiProduct) => void;
}) {
  const [form, setForm] = useState<FormState>(() =>
    initial
      ? {
          name: initial.name,
          price: String(initial.price),
          pcs: String(initial.pcs),
          description: initial.description ?? "",
          images:
            initial.images && initial.images.length > 0
              ? [...initial.images]
              : initial.image
                ? [initial.image]
                : [],
        }
      : EMPTY_FORM,
  );
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function pickImages(files: FileList | null) {
    if (!files || files.length === 0) return;
    const remaining = MAX_IMAGES - form.images.length;
    if (remaining <= 0) {
      setErr(`You can only have ${MAX_IMAGES} images per product.`);
      return;
    }
    const list = Array.from(files).slice(0, remaining);
    setErr(null);
    setUploading(true);
    try {
      const newUrls: string[] = [];
      for (const file of list) {
        if (file.size > MAX_IMAGE_BYTES) {
          throw new Error(`"${file.name}" is larger than 5 MB.`);
        }
        const dataUrl = await fileToDataUrl(file);
        const res = await api.uploadProductImage(dataUrl, token);
        newUrls.push(res.url);
      }
      setForm((f) => ({ ...f, images: [...f.images, ...newUrls] }));
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function removeImageAt(idx: number) {
    setForm((f) => ({ ...f, images: f.images.filter((_, i) => i !== idx) }));
  }

  function moveImage(idx: number, dir: -1 | 1) {
    setForm((f) => {
      const next = [...f.images];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return f;
      const tmp = next[idx]!;
      next[idx] = next[target]!;
      next[target] = tmp;
      return { ...f, images: next };
    });
  }

  function setCover(idx: number) {
    setForm((f) => {
      if (idx === 0 || idx >= f.images.length) return f;
      const next = [...f.images];
      const [picked] = next.splice(idx, 1);
      next.unshift(picked!);
      return { ...f, images: next };
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    const name = form.name.trim();
    const price = Number(form.price);
    const pcs = Number(form.pcs);
    if (!name || name.length < 2) {
      setErr("Product name is required.");
      return;
    }
    if (!Number.isFinite(price) || price < 0) {
      setErr("Price must be a non-negative number.");
      return;
    }
    if (!Number.isFinite(pcs) || pcs < 0) {
      setErr("Stock must be a non-negative number.");
      return;
    }
    if (uploading) {
      setErr("Please wait for image uploads to finish.");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name,
        price,
        pcs,
        description: form.description,
        ...(form.images.length > 0 ? { images: form.images } : {}),
      };
      const res =
        mode === "edit" && initial
          ? await api.updateProduct(initial.id, payload, token)
          : await api.createProduct(payload, token);
      onSaved(res.product);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[90] bg-black/60 backdrop-blur-sm flex items-stretch md:items-center justify-center md:p-6"
      onClick={onClose}
      aria-hidden="true"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="relative bg-background w-full md:max-w-xl md:max-h-[92vh] overflow-y-auto shadow-2xl border border-border"
      >
        <div className="sticky top-0 z-10 bg-background px-6 py-4 border-b border-border flex items-center justify-between">
          <div>
            <p className="text-[10px] uppercase tracking-[0.3em] text-primary">
              {mode === "edit" ? "Edit product" : "New product"}
            </p>
            <h3 className="font-serif text-xl text-foreground">
              {mode === "edit" && initial ? initial.name : "Add a product"}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close editor"
            className="w-9 h-9 inline-flex items-center justify-center hover:bg-muted/40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 py-6 space-y-5">
          <div className="border border-border bg-muted/20 p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[10px] uppercase tracking-[0.25em] text-muted-foreground">
                  Product images
                </p>
                <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                  PNG, JPG or WebP up to 5 MB each. The first image is the
                  cover; reorder or change the cover with the controls below.
                  Up to {MAX_IMAGES} images.
                </p>
              </div>
              <div className="text-[10px] uppercase tracking-[0.25em] text-muted-foreground whitespace-nowrap">
                {form.images.length}/{MAX_IMAGES}
              </div>
            </div>

            {form.images.length > 0 && (
              <ul className="grid grid-cols-3 sm:grid-cols-4 gap-3">
                {form.images.map((url, idx) => (
                  <li
                    key={`${url}-${idx}`}
                    className="relative border border-border bg-background"
                  >
                    <div className="aspect-square w-full overflow-hidden flex items-center justify-center">
                      <img
                        src={resolveProductImage(url)}
                        alt=""
                        className="w-full h-full object-cover"
                      />
                    </div>
                    {idx === 0 && (
                      <span className="absolute top-1 left-1 inline-flex items-center gap-1 bg-foreground text-background text-[9px] uppercase tracking-[0.2em] px-1.5 py-0.5">
                        <Star className="w-2.5 h-2.5 fill-current" />
                        Cover
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => removeImageAt(idx)}
                      aria-label="Remove image"
                      className="absolute top-1 right-1 w-6 h-6 inline-flex items-center justify-center bg-background/90 border border-border text-foreground hover:bg-destructive hover:text-destructive-foreground"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                    <div className="absolute inset-x-0 bottom-0 flex border-t border-border bg-background/95">
                      <button
                        type="button"
                        onClick={() => moveImage(idx, -1)}
                        disabled={idx === 0}
                        aria-label="Move left"
                        title="Move left"
                        className="flex-1 inline-flex items-center justify-center py-1 text-foreground hover:bg-muted disabled:opacity-30 disabled:hover:bg-transparent"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                      </button>
                      {idx !== 0 && (
                        <button
                          type="button"
                          onClick={() => setCover(idx)}
                          aria-label="Set as cover"
                          title="Set as cover"
                          className="flex-1 inline-flex items-center justify-center py-1 text-foreground hover:bg-muted border-l border-border"
                        >
                          <Star className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => moveImage(idx, 1)}
                        disabled={idx === form.images.length - 1}
                        aria-label="Move right"
                        title="Move right"
                        className="flex-1 inline-flex items-center justify-center py-1 text-foreground hover:bg-muted border-l border-border disabled:opacity-30 disabled:hover:bg-transparent"
                      >
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              multiple
              className="hidden"
              onChange={(e) => void pickImages(e.target.files)}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={uploading || form.images.length >= MAX_IMAGES}
              className="inline-flex items-center gap-2 border border-border px-3 py-2 text-[11px] uppercase tracking-[0.2em] hover:border-foreground hover:bg-background disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {uploading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Uploading…
                </>
              ) : (
                <>
                  <ImagePlus className="w-3.5 h-3.5" />
                  {form.images.length === 0 ? "Add images" : "Add more images"}
                </>
              )}
            </button>
          </div>

          <FormField label="Name">
            <input
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              required
              minLength={2}
              className="w-full border border-border bg-background px-4 py-2.5 text-sm focus:outline-none focus:border-foreground"
              placeholder="e.g. Anua Heartleaf Pore Control Cleansing Oil"
            />
          </FormField>

          <div className="grid grid-cols-2 gap-4">
            <FormField label="Price (KES)">
              <input
                type="number"
                inputMode="numeric"
                min={0}
                value={form.price}
                onChange={(e) =>
                  setForm((f) => ({ ...f, price: e.target.value }))
                }
                required
                className="w-full border border-border bg-background px-4 py-2.5 text-sm focus:outline-none focus:border-foreground"
                placeholder="2500"
              />
            </FormField>
            <FormField label="Stock (pcs)">
              <input
                type="number"
                inputMode="numeric"
                min={0}
                value={form.pcs}
                onChange={(e) =>
                  setForm((f) => ({ ...f, pcs: e.target.value }))
                }
                required
                className="w-full border border-border bg-background px-4 py-2.5 text-sm focus:outline-none focus:border-foreground"
                placeholder="10"
              />
            </FormField>
          </div>

          <FormField
            label="Description"
            hint="Shown on the product detail modal. Leave blank to use the auto-generated copy."
          >
            <textarea
              value={form.description}
              onChange={(e) =>
                setForm((f) => ({ ...f, description: e.target.value }))
              }
              rows={5}
              className="w-full border border-border bg-background px-4 py-2.5 text-sm focus:outline-none focus:border-foreground"
              placeholder="What it is, who it's for, key benefits, how to use…"
            />
          </FormField>

          {err && (
            <div className="border border-destructive/40 bg-destructive/10 text-destructive text-xs px-3 py-2">
              {err}
            </div>
          )}
        </div>

        <div className="sticky bottom-0 bg-background px-6 py-4 border-t border-border flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2 text-xs uppercase tracking-[0.2em] text-muted-foreground hover:text-foreground"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 bg-foreground text-background px-5 py-2.5 text-xs uppercase tracking-[0.25em] hover:opacity-90 disabled:opacity-60"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {mode === "edit" ? "Save changes" : "Create product"}
          </button>
        </div>
      </form>
    </div>
  );
}

function FormField({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="block text-[10px] uppercase tracking-[0.2em] text-muted-foreground mb-2">
        {label}
      </span>
      {children}
      {hint && (
        <span className="block text-[11px] text-muted-foreground mt-1.5 leading-relaxed">
          {hint}
        </span>
      )}
    </label>
  );
}

const STOCK_BADGE_STYLES: Record<StockState, string> = {
  out: "bg-destructive/10 text-destructive border-destructive/30",
  low: "bg-amber-500/10 text-amber-600 border-amber-500/40 dark:text-amber-400",
  ok: "bg-emerald-500/10 text-emerald-600 border-emerald-500/30 dark:text-emerald-400",
};

function StockBadge({ pcs }: { pcs: number }) {
  const state = stockState(pcs);
  const cls = STOCK_BADGE_STYLES[state];
  if (state === "out") {
    return (
      <span
        className={`inline-flex items-center gap-1 border px-2 py-0.5 text-[10px] uppercase tracking-[0.18em] tabular-nums ${cls}`}
      >
        <PackageX className="w-3 h-3" /> Out
      </span>
    );
  }
  if (state === "low") {
    return (
      <span
        className={`inline-flex items-center gap-1 border px-2 py-0.5 text-[11px] tabular-nums ${cls}`}
      >
        <AlertTriangle className="w-3 h-3" /> {pcs} left
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1 border px-2 py-0.5 text-[11px] tabular-nums ${cls}`}
    >
      {pcs}
    </span>
  );
}

const CHIP_TONES = {
  neutral: {
    active: "bg-foreground text-background border-foreground",
    idle: "border-border text-muted-foreground hover:border-foreground hover:text-foreground",
  },
  out: {
    active: "bg-destructive text-destructive-foreground border-destructive",
    idle: "border-destructive/40 text-destructive hover:bg-destructive/10",
  },
  low: {
    active: "bg-amber-500 text-white border-amber-500",
    idle: "border-amber-500/40 text-amber-600 hover:bg-amber-500/10 dark:text-amber-400",
  },
  ok: {
    active: "bg-emerald-600 text-white border-emerald-600",
    idle: "border-emerald-500/40 text-emerald-600 hover:bg-emerald-500/10 dark:text-emerald-400",
  },
} as const;

function StockChip({
  label,
  count,
  active,
  onClick,
  tone,
  icon,
}: {
  label: string;
  count: number;
  active: boolean;
  onClick: () => void;
  tone: keyof typeof CHIP_TONES;
  icon?: React.ReactNode;
}) {
  const palette = CHIP_TONES[tone];
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 border px-3 py-1.5 text-[10px] uppercase tracking-[0.18em] transition-colors ${
        active ? palette.active : palette.idle
      }`}
      aria-pressed={active}
    >
      {icon}
      <span>{label}</span>
      <span className="tabular-nums opacity-80">{count}</span>
    </button>
  );
}
