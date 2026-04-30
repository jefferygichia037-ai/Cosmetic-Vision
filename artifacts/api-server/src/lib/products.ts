import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import seedJson from "./seed-products.json";

export type Product = {
  id: string;
  name: string;
  price: number;
  pcs: number;
  description?: string;
  image: string; // public URL e.g. "/products/product_1.png" or "/api/uploads/products/<id>.png"
  createdAt: number;
  updatedAt: number;
};

const DATA_DIR = path.resolve(process.cwd(), "data");
const PRODUCTS_FILE = path.join(DATA_DIR, "products.json");
export const UPLOADS_DIR = path.join(DATA_DIR, "uploads", "products");
export const UPLOADS_URL_PREFIX = "/api/uploads/products";

function ensureDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

type SeedProduct = {
  name: string;
  pcs: number;
  price: number;
  imageOverride?: string;
};

function defaultImageForIndex(i: number): string {
  const TOTAL = 48;
  return `/products/product_${(i % TOTAL) + 1}.png`;
}

function seedFromBundled(): Product[] {
  const now = Date.now();
  const seed = seedJson as SeedProduct[];
  return seed.map((p, i) => ({
    id: `p_${(i + 1).toString().padStart(4, "0")}`,
    name: p.name,
    price: Number(p.price) || 0,
    pcs: Number(p.pcs) || 0,
    description: undefined,
    image: p.imageOverride ?? defaultImageForIndex(i),
    createdAt: now,
    updatedAt: now,
  }));
}

let products: Product[] | null = null;

function load(): Product[] {
  if (products) return products;
  ensureDirs();
  try {
    if (fs.existsSync(PRODUCTS_FILE)) {
      const raw = fs.readFileSync(PRODUCTS_FILE, "utf8");
      const parsed = JSON.parse(raw) as Product[];
      if (Array.isArray(parsed)) {
        products = parsed;
        return products;
      }
    }
  } catch {
    // fall through to seed
  }
  products = seedFromBundled();
  persist();
  return products;
}

function persist(): void {
  ensureDirs();
  fs.writeFileSync(PRODUCTS_FILE, JSON.stringify(products ?? [], null, 2));
}

function newId(): string {
  return `p_${crypto.randomBytes(6).toString("hex")}`;
}

export function listProducts(): Product[] {
  return [...load()];
}

export function getProduct(id: string): Product | undefined {
  return load().find((p) => p.id === id);
}

export type ProductInput = {
  name: string;
  price: number;
  pcs: number;
  description?: string;
  image?: string;
};

export function createProduct(input: ProductInput): Product {
  const list = load();
  const now = Date.now();
  const product: Product = {
    id: newId(),
    name: input.name.trim(),
    price: Math.max(0, Number(input.price) || 0),
    pcs: Math.max(0, Math.floor(Number(input.pcs) || 0)),
    description: input.description?.trim() || undefined,
    image: input.image?.trim() || defaultImageForIndex(list.length),
    createdAt: now,
    updatedAt: now,
  };
  list.push(product);
  persist();
  return product;
}

export function updateProduct(
  id: string,
  patch: Partial<ProductInput>,
): Product | undefined {
  const list = load();
  const idx = list.findIndex((p) => p.id === id);
  if (idx === -1) return undefined;
  const current = list[idx]!;
  const next: Product = {
    ...current,
    ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
    ...(patch.price !== undefined
      ? { price: Math.max(0, Number(patch.price) || 0) }
      : {}),
    ...(patch.pcs !== undefined
      ? { pcs: Math.max(0, Math.floor(Number(patch.pcs) || 0)) }
      : {}),
    ...(patch.description !== undefined
      ? { description: patch.description.trim() || undefined }
      : {}),
    ...(patch.image !== undefined && patch.image.trim()
      ? { image: patch.image.trim() }
      : {}),
    updatedAt: Date.now(),
  };
  list[idx] = next;
  persist();
  return next;
}

export function deleteProduct(id: string): boolean {
  const list = load();
  const idx = list.findIndex((p) => p.id === id);
  if (idx === -1) return false;
  // Best-effort delete of any uploaded image owned by this product
  const removed = list[idx]!;
  if (removed.image.startsWith(UPLOADS_URL_PREFIX + "/")) {
    const filename = removed.image.slice(UPLOADS_URL_PREFIX.length + 1);
    const fp = path.join(UPLOADS_DIR, filename);
    try {
      if (fs.existsSync(fp)) fs.unlinkSync(fp);
    } catch {
      // ignore
    }
  }
  list.splice(idx, 1);
  persist();
  return true;
}

export type SaveImageResult = {
  url: string;
  filename: string;
};

const ALLOWED_MIMES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

export function saveImageFromDataUrl(
  dataUrl: string,
  productId?: string,
): SaveImageResult {
  ensureDirs();
  const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
  if (!match) {
    throw new Error("Image must be a base64 data URL.");
  }
  const mime = match[1]!.toLowerCase();
  const ext = ALLOWED_MIMES[mime];
  if (!ext) {
    throw new Error(`Unsupported image type: ${mime}`);
  }
  const buffer = Buffer.from(match[2]!, "base64");
  if (buffer.length === 0) throw new Error("Image is empty.");
  if (buffer.length > MAX_BYTES) {
    throw new Error("Image exceeds 5 MB.");
  }
  const id = productId || crypto.randomBytes(6).toString("hex");
  const filename = `${id}_${Date.now()}.${ext}`;
  const filepath = path.join(UPLOADS_DIR, filename);
  fs.writeFileSync(filepath, buffer);
  return { url: `${UPLOADS_URL_PREFIX}/${filename}`, filename };
}
