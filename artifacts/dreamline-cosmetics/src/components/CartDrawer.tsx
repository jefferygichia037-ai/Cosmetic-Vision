import { useEffect } from "react";
import { Link } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import { X, Plus, Minus, Trash2, ShoppingBag } from "lucide-react";
import { useCart } from "@/lib/cart";
import { formatKES } from "@/lib/business";
import { resolveProductImage } from "@/lib/productImage";

export function CartDrawer() {
  const { items, isOpen, close, remove, setQuantity, subtotal, count } =
    useCart();

  useEffect(() => {
    if (isOpen) document.body.style.overflow = "hidden";
    else document.body.style.overflow = "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen]);

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            key="cart-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={close}
            className="fixed inset-0 z-[60] bg-black/50 backdrop-blur-sm"
          />
          <motion.aside
            key="cart-panel"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "tween", duration: 0.35, ease: [0.4, 0, 0.2, 1] }}
            className="fixed right-0 top-0 z-[70] h-full w-full max-w-md bg-background shadow-2xl flex flex-col"
          >
            <div className="flex items-center justify-between px-6 py-5 border-b border-border">
              <div className="flex items-center gap-3">
                <ShoppingBag className="w-5 h-5 text-foreground" />
                <h2 className="text-sm uppercase tracking-[0.25em] text-foreground">
                  Your Bag
                </h2>
                <span className="text-xs text-muted-foreground">
                  ({count} {count === 1 ? "item" : "items"})
                </span>
              </div>
              <button
                type="button"
                onClick={close}
                aria-label="Close cart"
                className="p-2 hover:bg-muted transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {items.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center px-6 text-center">
                <ShoppingBag className="w-12 h-12 text-muted-foreground mb-4" strokeWidth={1} />
                <p className="text-sm uppercase tracking-[0.2em] text-foreground mb-2">
                  Your bag is empty
                </p>
                <p className="text-sm text-muted-foreground mb-6">
                  Add a few favourites to get started.
                </p>
                <button
                  type="button"
                  onClick={close}
                  className="px-8 py-3 border border-foreground text-xs uppercase tracking-[0.3em] hover:bg-foreground hover:text-background transition-colors"
                >
                  Continue Shopping
                </button>
              </div>
            ) : (
              <>
                <div className="flex-1 overflow-y-auto px-6 py-4 divide-y divide-border">
                  {items.map((item) => (
                    <div
                      key={item.productId}
                      className="flex gap-4 py-5"
                    >
                      <div className="w-20 h-24 flex-shrink-0 bg-muted/60 overflow-hidden">
                        <img
                          src={resolveProductImage(item.image)}
                          alt={item.name}
                          className="w-full h-full object-contain p-2"
                        />
                      </div>
                      <div className="flex-1 min-w-0 flex flex-col">
                        <h3 className="text-xs font-medium tracking-[0.15em] uppercase text-foreground leading-snug">
                          {item.name}
                        </h3>
                        <p className="mt-1 text-sm text-primary">
                          {formatKES(item.price)}
                        </p>
                        <div className="mt-auto flex items-center justify-between">
                          <div className="inline-flex items-center border border-border">
                            <button
                              type="button"
                              aria-label="Decrease quantity"
                              onClick={() =>
                                setQuantity(
                                  item.productId,
                                  Math.max(1, item.quantity - 1),
                                )
                              }
                              className="px-2.5 py-1.5 hover:bg-muted transition-colors"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="px-3 text-xs tabular-nums">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              aria-label="Increase quantity"
                              onClick={() =>
                                setQuantity(item.productId, item.quantity + 1)
                              }
                              className="px-2.5 py-1.5 hover:bg-muted transition-colors"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                          <button
                            type="button"
                            aria-label="Remove from cart"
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

                <div className="border-t border-border px-6 py-5 bg-muted/30 space-y-4">
                  <div className="flex justify-between items-baseline">
                    <span className="text-xs uppercase tracking-[0.2em] text-muted-foreground">
                      Subtotal
                    </span>
                    <span className="text-lg font-medium text-foreground">
                      {formatKES(subtotal)}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Delivery calculated at checkout based on your location.
                  </p>
                  <Link
                    href="/checkout"
                    onClick={close}
                    className="block w-full text-center px-6 py-4 bg-foreground text-background text-xs uppercase tracking-[0.3em] hover:bg-primary transition-colors"
                  >
                    Checkout
                  </Link>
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
