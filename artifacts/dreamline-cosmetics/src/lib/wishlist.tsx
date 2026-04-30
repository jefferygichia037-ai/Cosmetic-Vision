import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type WishlistItem = {
  productId: string;
  name: string;
  price: number;
  image?: string;
};

// Bumped to v2 because productId switched from number to string when the
// products moved from a hardcoded JSON file to the API-managed catalogue.
const STORAGE_KEY = "dreamline-wishlist-v2";

type WishlistState = {
  items: WishlistItem[];
};

type WishlistContextValue = WishlistState & {
  count: number;
  has: (productId: string) => boolean;
  toggle: (item: WishlistItem) => void;
  add: (item: WishlistItem) => void;
  remove: (productId: string) => void;
  clear: () => void;
  isOpen: boolean;
  open: () => void;
  close: () => void;
};

const WishlistContext = createContext<WishlistContextValue | null>(null);

// Old (v1) wishlist data used numeric productIds based on array indexes.
// Convert any leftover entries to the new "p_NNNN" string id format so users
// don't silently lose their saved items. This runs once: after the v1 key is
// migrated and removed, subsequent loads come straight from v2.
const LEGACY_KEY = "dreamline-wishlist-v1";

function legacyIdToString(legacy: unknown): string | null {
  if (typeof legacy === "string") return legacy;
  if (typeof legacy === "number" && Number.isFinite(legacy) && legacy >= 0) {
    return `p_${String(legacy + 1).padStart(4, "0")}`;
  }
  return null;
}

function migrateLegacyWishlist(): WishlistItem[] {
  try {
    const raw = localStorage.getItem(LEGACY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const migrated: WishlistItem[] = [];
    for (const i of parsed) {
      if (!i || typeof i !== "object") continue;
      const idStr = legacyIdToString((i as { productId: unknown }).productId);
      const name = (i as { name?: unknown }).name;
      const price = (i as { price?: unknown }).price;
      if (!idStr || typeof name !== "string" || typeof price !== "number") {
        continue;
      }
      const image = (i as { image?: unknown }).image;
      migrated.push({
        productId: idStr,
        name,
        price,
        ...(typeof image === "string" ? { image } : {}),
      });
    }
    localStorage.removeItem(LEGACY_KEY);
    return migrated;
  } catch {
    return [];
  }
}

function readStored(): WishlistItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const migrated = migrateLegacyWishlist();
      if (migrated.length > 0) {
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
        } catch {
          // ignore — migration is best-effort.
        }
      }
      return migrated;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (i: unknown): i is WishlistItem =>
        Boolean(i) &&
        typeof i === "object" &&
        typeof (i as WishlistItem).productId === "string" &&
        typeof (i as WishlistItem).name === "string" &&
        typeof (i as WishlistItem).price === "number",
    );
  } catch {
    return [];
  }
}

function writeStored(items: WishlistItem[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore
  }
}

export function WishlistProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<WishlistItem[]>(() => readStored());
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    writeStored(items);
  }, [items]);

  const open = useCallback(() => setIsOpen(true), []);
  const close = useCallback(() => setIsOpen(false), []);

  const has = useCallback(
    (productId: string) => items.some((i) => i.productId === productId),
    [items],
  );

  const add = useCallback((item: WishlistItem) => {
    setItems((prev) =>
      prev.some((i) => i.productId === item.productId) ? prev : [item, ...prev],
    );
  }, []);

  const remove = useCallback((productId: string) => {
    setItems((prev) => prev.filter((i) => i.productId !== productId));
  }, []);

  const toggle = useCallback((item: WishlistItem) => {
    setItems((prev) =>
      prev.some((i) => i.productId === item.productId)
        ? prev.filter((i) => i.productId !== item.productId)
        : [item, ...prev],
    );
  }, []);

  const clear = useCallback(() => setItems([]), []);

  const value = useMemo<WishlistContextValue>(
    () => ({
      items,
      count: items.length,
      has,
      add,
      remove,
      toggle,
      clear,
      isOpen,
      open,
      close,
    }),
    [items, has, add, remove, toggle, clear, isOpen, open, close],
  );

  return (
    <WishlistContext.Provider value={value}>
      {children}
    </WishlistContext.Provider>
  );
}

export function useWishlist(): WishlistContextValue {
  const ctx = useContext(WishlistContext);
  if (!ctx) throw new Error("useWishlist must be used within WishlistProvider");
  return ctx;
}
