import { useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Heart, ShoppingBag, Trash2 } from "lucide-react";
import { useWishlist } from "@/lib/wishlist";
import { useCart } from "@/lib/cart";
import { formatKES } from "@/lib/business";
import { resolveProductImage } from "@/lib/productImage";

export function WishlistDrawer() {
  const { items, isOpen, close, remove, count, clear } = useWishlist();
  const { add, open: openCart } = useCart();

  useEffect(() => {
    if (isOpen) document.body.style.overflow = "hidden";
    else document.body.style.overflow = "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen]);

  const moveToBag = (productId: string) => {
    const item = items.find((i) => i.productId === productId);
    if (!item) return;
    add({
      productId: item.productId,
      name: item.name,
      price: item.price,
      image: item.image ?? "",
    });
    remove(productId);
  };

  const moveAllToBag = () => {
    for (const item of items) {
      add({
        productId: item.productId,
        name: item.name,
        price: item.price,
        image: item.image ?? "",
      });
    }
    clear();
    close();
    openCart();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            key="wishlist-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={close}
            className="fixed inset-0 z-[60] bg-black/50 backdrop-blur-sm"
          />
          <motion.aside
            key="wishlist-panel"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "tween", duration: 0.35, ease: [0.4, 0, 0.2, 1] }}
            className="fixed right-0 top-0 z-[70] h-full w-full max-w-md bg-background shadow-2xl flex flex-col"
          >
            <div className="flex items-center justify-between px-6 py-5 border-b border-border">
              <div className="flex items-center gap-3">
                <Heart className="w-5 h-5 text-primary fill-primary" />
                <h2 className="text-sm uppercase tracking-[0.25em] text-foreground">
                  Wishlist
                </h2>
                <span className="text-xs text-muted-foreground">
                  ({count} {count === 1 ? "item" : "items"})
                </span>
              </div>
              <button
                type="button"
                onClick={close}
                aria-label="Close wishlist"
                className="p-2 hover:bg-muted transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {items.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center px-6 text-center">
                <Heart className="w-12 h-12 text-muted-foreground mb-4" strokeWidth={1} />
                <p className="text-sm uppercase tracking-[0.2em] text-foreground mb-2">
                  Your wishlist is empty
                </p>
                <p className="text-sm text-muted-foreground mb-6">
                  Tap the heart on a product to save it for later.
                </p>
                <button
                  type="button"
                  onClick={close}
                  className="px-8 py-3 border border-foreground text-xs uppercase tracking-[0.3em] hover:bg-foreground hover:text-background transition-colors"
                >
                  Browse Products
                </button>
              </div>
            ) : (
              <>
                <div className="flex-1 overflow-y-auto px-6 py-4 divide-y divide-border">
                  {items.map((item) => (
                    <div key={item.productId} className="flex gap-4 py-5">
                      <div className="w-20 h-24 flex-shrink-0 bg-muted/60 overflow-hidden">
                        {item.image && (
                          <img
                            src={resolveProductImage(item.image)}
                            alt={item.name}
                            className="w-full h-full object-contain p-2"
                          />
                        )}
                      </div>
                      <div className="flex-1 min-w-0 flex flex-col">
                        <h3 className="text-xs font-medium tracking-[0.15em] uppercase text-foreground leading-snug">
                          {item.name}
                        </h3>
                        <p className="mt-1 text-sm text-primary">
                          {formatKES(item.price)}
                        </p>
                        <div className="mt-auto flex items-center justify-between">
                          <button
                            type="button"
                            onClick={() => moveToBag(item.productId)}
                            className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-[0.2em] text-foreground hover:text-primary transition-colors"
                          >
                            <ShoppingBag className="w-3.5 h-3.5" />
                            Move to bag
                          </button>
                          <button
                            type="button"
                            aria-label="Remove from wishlist"
                            onClick={() => remove(item.productId)}
                            className="text-muted-foreground hover:text-destructive transition-colors p-1"
                          >
                            <Trash2 className="w-4 h-4" strokeWidth={1.5} />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="border-t border-border px-6 py-5 bg-muted/30 space-y-3">
                  <button
                    type="button"
                    onClick={moveAllToBag}
                    className="block w-full text-center px-6 py-4 bg-foreground text-background text-xs uppercase tracking-[0.3em] hover:bg-primary transition-colors"
                  >
                    Move all to bag
                  </button>
                  <button
                    type="button"
                    onClick={close}
                    className="block w-full text-center text-xs uppercase tracking-[0.2em] text-muted-foreground hover:text-foreground transition-colors"
                  >
                    Continue shopping
                  </button>
                </div>
              </>
            )}
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
