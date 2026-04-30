import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Heart, Plus, Search, Filter, Star, Loader2 } from "lucide-react";
import { useCart } from "@/lib/cart";
import { useWishlist } from "@/lib/wishlist";
import { formatKES } from "@/lib/business";
import { api, type ApiProduct } from "@/lib/api";
import { resolveProductImage } from "@/lib/productImage";
import { ProductModal, type ModalProduct } from "./ProductModal";

function ratingFor(id: string) {
  // Stable pseudo-random rating from id (so it doesn't jiggle between renders).
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  const r = 4 + (h % 10) / 10;
  return Math.min(5, Math.round(r * 10) / 10);
}

function reviewCountFor(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 17 + id.charCodeAt(i)) >>> 0;
  return 12 + (h % 240);
}

function badge(
  p: ApiProduct,
  i: number,
): { label: string; tone: "sale" | "out" | "new" } | null {
  if (p.pcs <= 1) return { label: "LOW STOCK", tone: "out" };
  if (i % 9 === 0) return { label: "ON SALE", tone: "sale" };
  if (i % 11 === 0) return { label: "NEW", tone: "new" };
  return null;
}

const SORT_OPTIONS = [
  { value: "featured", label: "Featured" },
  { value: "price-asc", label: "Price, low to high" },
  { value: "price-desc", label: "Price, high to low" },
  { value: "name", label: "Name A–Z" },
];

export function FeaturedProducts() {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("featured");
  const [visible, setVisible] = useState(24);
  const [justAdded, setJustAdded] = useState<string | null>(null);
  const [modalProduct, setModalProduct] = useState<ModalProduct | null>(null);
  const [products, setProducts] = useState<ApiProduct[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const { add } = useCart();
  const wishlist = useWishlist();

  useEffect(() => {
    let cancelled = false;
    api
      .listProducts()
      .then((res) => {
        if (cancelled) return;
        setProducts(res.products);
        setLoadError(null);
      })
      .catch((e) => {
        if (cancelled) return;
        setLoadError(e instanceof Error ? e.message : "Could not load products");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(() => {
    if (!products) return [];
    const q = query.trim().toLowerCase();
    let list = products.map((p, i) => ({ ...p, _i: i }));
    if (q) {
      list = list.filter((p) => p.name.toLowerCase().includes(q));
    }
    switch (sort) {
      case "price-asc":
        list = [...list].sort((a, b) => a.price - b.price);
        break;
      case "price-desc":
        list = [...list].sort((a, b) => b.price - a.price);
        break;
      case "name":
        list = [...list].sort((a, b) => a.name.localeCompare(b.name));
        break;
      default:
        break;
    }
    return list;
  }, [query, sort, products]);

  const shown = filtered.slice(0, visible);

  const handleAdd = (p: ApiProduct) => {
    add({
      productId: p.id,
      name: p.name,
      price: p.price,
      image: p.image,
    });
    setJustAdded(p.id);
    setTimeout(() => setJustAdded(null), 800);
  };

  const openModal = (p: ApiProduct) => {
    setModalProduct({
      productId: p.id,
      name: p.name,
      price: p.price,
      pcs: p.pcs,
      rating: ratingFor(p.id),
      reviewCount: reviewCountFor(p.id),
      images:
        p.images && p.images.length > 0
          ? p.images.map((u) => resolveProductImage(u))
          : [resolveProductImage(p.image)],
      description: p.description,
    });
  };

  const handleWishlist = (p: ApiProduct) => {
    wishlist.toggle({
      productId: p.id,
      name: p.name,
      price: p.price,
      image: p.image,
    });
  };

  return (
    <section id="shop" className="bg-background">
      <div className="border-y border-border/60 bg-muted/40">
        <div className="max-w-[1400px] mx-auto px-6 md:px-12 py-6 text-center">
          <h2 className="text-xs md:text-sm tracking-[0.4em] uppercase text-foreground/80">
            Products
          </h2>
        </div>
      </div>

      <div className="max-w-[1400px] mx-auto px-6 md:px-12 pt-8">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex items-center gap-4 text-xs uppercase tracking-[0.2em] text-muted-foreground">
            <span className="text-primary font-medium">
              {filtered.length} Products
            </span>
            {wishlist.count > 0 && (
              <span className="text-foreground/70 inline-flex items-center gap-1.5">
                <Heart className="w-3.5 h-3.5 fill-primary text-primary" />
                {wishlist.count} saved
              </span>
            )}
          </div>
          <div className="flex items-center gap-3 w-full md:w-auto">
            <div className="relative flex-1 md:w-72">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setVisible(24);
                }}
                placeholder="Search products"
                className="w-full pl-10 pr-3 py-2.5 bg-transparent border border-border text-sm placeholder:text-muted-foreground focus:outline-none focus:border-foreground transition-colors rounded-none"
              />
            </div>
            <div className="relative">
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value)}
                className="appearance-none pl-4 pr-10 py-2.5 bg-transparent border border-border text-xs uppercase tracking-[0.2em] text-foreground focus:outline-none focus:border-foreground rounded-none cursor-pointer"
              >
                {SORT_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    Sort: {o.label}
                  </option>
                ))}
              </select>
              <Filter className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-[1400px] mx-auto px-6 md:px-12 py-10">
        {loadError ? (
          <div className="py-32 text-center text-destructive text-sm">
            {loadError}
          </div>
        ) : !products ? (
          <div className="py-32 flex justify-center text-muted-foreground">
            <Loader2 className="w-5 h-5 animate-spin" />
          </div>
        ) : shown.length === 0 ? (
          <div className="py-32 text-center text-muted-foreground">
            No products match "{query}".
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-6 gap-y-12">
            {shown.map((p, idx) => {
              const i = p._i;
              const b = badge(p, i);
              const r = ratingFor(p.id);
              const rc = reviewCountFor(p.id);
              const added = justAdded === p.id;
              const saved = wishlist.has(p.id);
              const imgSrc = resolveProductImage(p.image);
              return (
                <motion.div
                  key={p.id}
                  initial={{ opacity: 0, y: 24 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: "-60px" }}
                  transition={{ duration: 0.6, delay: (idx % 8) * 0.04 }}
                  className="group flex flex-col"
                >
                  <div className="relative aspect-[4/5] bg-muted/60 overflow-hidden">
                    {b && (
                      <div
                        className={`absolute top-3 left-3 z-10 w-14 h-14 rounded-full flex items-center justify-center text-[10px] font-medium tracking-wider uppercase text-white text-center leading-tight ${
                          b.tone === "sale"
                            ? "bg-primary"
                            : b.tone === "out"
                              ? "bg-foreground/80"
                              : "bg-accent text-accent-foreground"
                        }`}
                      >
                        {b.label.split(" ").map((w) => (
                          <span key={w} className="block">
                            {w}
                          </span>
                        ))}
                      </div>
                    )}

                    <button
                      type="button"
                      aria-label={saved ? "Remove from wishlist" : "Add to wishlist"}
                      aria-pressed={saved}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleWishlist(p);
                      }}
                      className={`absolute top-3 right-3 z-10 w-9 h-9 flex items-center justify-center transition-colors ${
                        saved ? "text-primary" : "text-foreground/70 hover:text-primary"
                      }`}
                    >
                      <Heart
                        className={`w-5 h-5 transition-all ${saved ? "fill-primary scale-110" : ""}`}
                        strokeWidth={1.5}
                      />
                    </button>

                    <button
                      type="button"
                      aria-label={`View ${p.name}`}
                      onClick={() => openModal(p)}
                      className="absolute inset-0 z-0 cursor-pointer"
                    >
                      <span className="sr-only">View {p.name}</span>
                    </button>

                    <img
                      src={imgSrc}
                      alt={p.name}
                      loading="lazy"
                      className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 group-hover:scale-105 pointer-events-none"
                    />

                    <button
                      type="button"
                      aria-label={`Add ${p.name} to bag`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleAdd(p);
                      }}
                      className={`absolute bottom-3 right-3 z-10 w-10 h-10 rounded-full flex items-center justify-center transition-all duration-300 ${
                        added
                          ? "bg-primary text-primary-foreground opacity-100 translate-y-0"
                          : "bg-foreground text-background opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 hover:bg-primary"
                      }`}
                    >
                      <Plus
                        className={`w-4 h-4 transition-transform duration-300 ${added ? "rotate-45" : ""}`}
                        strokeWidth={2}
                      />
                    </button>
                  </div>

                  <div className="pt-5 text-center">
                    <button
                      type="button"
                      onClick={() => openModal(p)}
                      className="block w-full text-center group/title"
                    >
                      <h3 className="text-[11px] md:text-xs font-medium tracking-[0.18em] uppercase text-foreground leading-snug min-h-[2.5rem] flex items-center justify-center px-2 group-hover/title:text-primary transition-colors">
                        {p.name}
                      </h3>
                    </button>
                    <p className="mt-3 text-sm text-primary font-medium">
                      {formatKES(p.price)}
                    </p>
                    <div className="mt-2 flex items-center justify-center gap-1.5">
                      <div className="flex">
                        {[1, 2, 3, 4, 5].map((s) => (
                          <Star
                            key={s}
                            className={`w-3 h-3 ${
                              s <= Math.round(r)
                                ? "fill-primary text-primary"
                                : "text-border"
                            }`}
                          />
                        ))}
                      </div>
                      <span className="text-[11px] text-muted-foreground">
                        ({rc})
                      </span>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}

        {visible < filtered.length && (
          <div className="mt-16 flex justify-center">
            <button
              type="button"
              onClick={() => setVisible((v) => v + 24)}
              className="px-10 py-4 border border-foreground text-foreground text-xs uppercase tracking-[0.3em] hover:bg-foreground hover:text-background transition-colors rounded-none"
            >
              Load more
            </button>
          </div>
        )}
      </div>

      <ProductModal product={modalProduct} onClose={() => setModalProduct(null)} />
    </section>
  );
}
