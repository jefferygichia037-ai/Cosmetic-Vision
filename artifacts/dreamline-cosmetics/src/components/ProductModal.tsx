import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  Heart,
  ShoppingBag,
  Star,
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  Check,
} from "lucide-react";
import { useCart } from "@/lib/cart";
import { useWishlist } from "@/lib/wishlist";
import { BUSINESS, formatKES, whatsappLink } from "@/lib/business";
import {
  describeProduct,
  categoryLabel,
  consultationWhatsAppMessage,
} from "@/lib/productDetails";
import { ImageLightbox } from "./ImageLightbox";

export type ModalProduct = {
  productId: string;
  name: string;
  price: number;
  pcs: number;
  rating: number;
  reviewCount: number;
  images: string[];
  /** Admin-supplied description from the products API. When present it is
   * used in place of the heuristic "About this product" copy. */
  description?: string;
};

type Props = {
  product: ModalProduct | null;
  onClose: () => void;
};

export function ProductModal({ product, onClose }: Props) {
  const { add } = useCart();
  const wishlist = useWishlist();
  const [imgIndex, setImgIndex] = useState(0);
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  useEffect(() => {
    if (!product) return;
    setImgIndex(0);
    setQty(1);
    setAdded(false);
    setLightboxOpen(false);
  }, [product?.productId, product]);

  useEffect(() => {
    if (!product) return;
    const onKey = (e: KeyboardEvent) => {
      // When the lightbox is open it handles its own keys (capture phase) and
      // stops propagation, so this guard is just a safety net.
      if (lightboxOpen) return;
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") nextImg();
      if (e.key === "ArrowLeft") prevImg();
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product, lightboxOpen]);

  function openLightboxAt(i: number) {
    setImgIndex(i);
    setLightboxOpen(true);
  }

  if (!product) return null;

  const details = describeProduct(product.name);
  const isWishlisted = wishlist.has(product.productId);
  const heroImage = product.images[imgIndex] || product.images[0];

  function nextImg() {
    setImgIndex((i) => (product ? (i + 1) % product.images.length : 0));
  }
  function prevImg() {
    setImgIndex((i) =>
      product ? (i - 1 + product.images.length) % product.images.length : 0,
    );
  }

  function handleAdd() {
    if (!product) return;
    for (let n = 0; n < qty; n++) {
      add({
        productId: product.productId,
        name: product.name,
        price: product.price,
        image: product.images[0],
      });
    }
    setAdded(true);
    setTimeout(() => setAdded(false), 1500);
  }

  return (
    <>
    <AnimatePresence>
      <motion.div
        key="backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        className="fixed inset-0 z-[80] bg-black/70 backdrop-blur-sm flex items-stretch md:items-center justify-center md:p-6"
        onClick={onClose}
        aria-hidden="true"
      >
        <motion.div
          key="panel"
          initial={{ y: 40, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 40, opacity: 0 }}
          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
          onClick={(e) => e.stopPropagation()}
          className="relative bg-background text-foreground w-full md:max-w-5xl md:max-h-[90vh] md:rounded-sm overflow-hidden flex flex-col md:grid md:grid-cols-2 shadow-2xl"
          role="dialog"
          aria-label={product.name}
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="Close product details"
            className="absolute top-3 right-3 z-30 w-10 h-10 flex items-center justify-center bg-white/90 hover:bg-white rounded-full shadow"
          >
            <X className="w-5 h-5 text-black" />
          </button>

          <div className="relative bg-muted/40 flex flex-col">
            <button
              type="button"
              onClick={() => openLightboxAt(imgIndex)}
              aria-label="View image fullscreen"
              className="relative aspect-square md:aspect-auto md:h-full bg-muted/40 overflow-hidden group cursor-zoom-in"
            >
              <img
                key={heroImage}
                src={heroImage}
                alt={product.name}
                className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
              />
            </button>

            {product.images.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={prevImg}
                  aria-label="Previous image"
                  className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/90 hover:bg-white text-black flex items-center justify-center shadow z-10"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={nextImg}
                  aria-label="Next image"
                  className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/90 hover:bg-white text-black flex items-center justify-center shadow z-10"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </>
            )}

            {product.images.length > 1 && (
              <div className="flex gap-2 overflow-x-auto px-4 py-3 bg-background border-t border-border">
                {product.images.map((src, i) => (
                  <button
                    key={`${src}-${i}`}
                    type="button"
                    onClick={() => openLightboxAt(i)}
                    aria-label={`View image ${i + 1} fullscreen`}
                    className={`flex-none w-16 h-16 border ${
                      i === imgIndex
                        ? "border-foreground"
                        : "border-border opacity-70 hover:opacity-100"
                    } bg-muted/40`}
                  >
                    <img
                      src={src}
                      alt=""
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="overflow-y-auto p-6 md:p-10 space-y-6">
            <div>
              <p className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground mb-3">
                {categoryLabel(details.category)} · KSDreamline
              </p>
              <h2 className="font-serif text-2xl md:text-3xl leading-tight">
                {product.name}
              </h2>
              <div className="mt-3 flex items-center gap-2">
                <div className="flex">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star
                      key={s}
                      className={`w-4 h-4 ${
                        s <= Math.round(product.rating)
                          ? "fill-primary text-primary"
                          : "text-border"
                      }`}
                    />
                  ))}
                </div>
                <span className="text-xs text-muted-foreground">
                  {product.rating.toFixed(1)} · {product.reviewCount} reviews
                </span>
              </div>
            </div>

            <div className="flex items-end justify-between border-y border-border py-4">
              <p className="font-serif text-3xl text-primary">
                {formatKES(product.price)}
              </p>
              <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">
                {product.pcs > 0 ? `${product.pcs} in stock` : "Out of stock"}
              </p>
            </div>

            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <span className="text-xs uppercase tracking-[0.2em] text-muted-foreground">
                  Quantity
                </span>
                <div className="inline-flex items-center border border-border">
                  <button
                    type="button"
                    onClick={() => setQty((q) => Math.max(1, q - 1))}
                    className="px-3 py-2 hover:bg-muted/60 disabled:opacity-40"
                    disabled={qty <= 1}
                    aria-label="Decrease quantity"
                  >
                    −
                  </button>
                  <span className="px-4 text-sm font-medium min-w-[2ch] text-center">
                    {qty}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setQty((q) => Math.min(Math.max(1, product.pcs || 99), q + 1))
                    }
                    className="px-3 py-2 hover:bg-muted/60 disabled:opacity-40"
                    disabled={product.pcs > 0 && qty >= product.pcs}
                    aria-label="Increase quantity"
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  type="button"
                  onClick={handleAdd}
                  disabled={product.pcs <= 0}
                  className="flex-1 inline-flex items-center justify-center gap-2 bg-foreground text-background py-3.5 text-xs uppercase tracking-[0.25em] hover:opacity-90 disabled:opacity-40"
                >
                  {added ? (
                    <>
                      <Check className="w-4 h-4" /> Added
                    </>
                  ) : (
                    <>
                      <ShoppingBag className="w-4 h-4" /> Add to bag
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    wishlist.toggle({
                      productId: product.productId,
                      name: product.name,
                      price: product.price,
                      image: product.images[0],
                    })
                  }
                  aria-pressed={isWishlisted}
                  className={`inline-flex items-center justify-center gap-2 border py-3.5 px-5 text-xs uppercase tracking-[0.25em] transition-colors ${
                    isWishlisted
                      ? "border-primary text-primary bg-primary/5"
                      : "border-border text-foreground hover:border-foreground"
                  }`}
                >
                  <Heart
                    className={`w-4 h-4 ${isWishlisted ? "fill-primary" : ""}`}
                  />
                  {isWishlisted ? "Saved" : "Save"}
                </button>
              </div>
            </div>

            <div className="space-y-3 border-t border-border pt-6">
              <p className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
                About this product
              </p>
              {product.description ? (
                <p className="text-sm leading-relaxed text-foreground/80 whitespace-pre-line">
                  {product.description}
                </p>
              ) : (
                <>
                  <p className="text-sm leading-relaxed text-foreground/80">
                    {details.intro}
                  </p>
                  <ul className="space-y-2">
                    {details.benefits.map((b) => (
                      <li
                        key={b}
                        className="flex gap-2 text-sm text-foreground/80"
                      >
                        <Check className="w-4 h-4 text-primary mt-0.5 flex-none" />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground mt-4 mb-2">
                      How to use
                    </p>
                    <p className="text-sm leading-relaxed text-foreground/80">
                      {details.how}
                    </p>
                  </div>
                </>
              )}
            </div>

            <a
              href={whatsappLink(consultationWhatsAppMessage(product.name))}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between gap-4 border border-border bg-muted/30 p-4 hover:bg-muted/50 transition-colors"
            >
              <div className="min-w-0">
                <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">
                  Need help choosing?
                </p>
                <p className="text-sm mt-1 truncate">
                  Free consultation on WhatsApp · {BUSINESS.whatsappDisplay}
                </p>
              </div>
              <MessageCircle className="w-5 h-5 text-[#25D366] flex-none" />
            </a>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
    {lightboxOpen && (
      <ImageLightbox
        images={product.images}
        initialIndex={imgIndex}
        alt={product.name}
        onClose={() => setLightboxOpen(false)}
      />
    )}
    </>
  );
}
