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
  // Cover image (always equals images[0]). Kept for backward compatibility.
  image: string;
  // Full ordered list of image URLs. Always contains at least one entry.
  images: string[];
  createdAt: number;
  updatedAt: number;
};

const DATA_DIR = path.resolve(process.cwd(), "data");
const PRODUCTS_FILE = path.join(DATA_DIR, "products.json");
export const UPLOADS_DIR = path.join(DATA_DIR, "uploads", "products");
export const UPLOADS_URL_PREFIX = "/api/uploads/products";

// Strict basename: ASCII letters/digits/dot/dash/underscore only. Crucially:
// no slashes, no backslashes, no URL-encoded characters (`%` is excluded),
// and no whitespace.
const UPLOAD_FILENAME_RE = /^[A-Za-z0-9._-]+$/;
const MAX_UPLOAD_FILENAME = 200;

function isSafeUploadFilename(filename: string): boolean {
  if (!filename || filename.length > MAX_UPLOAD_FILENAME) return false;
  if (filename === "." || filename === "..") return false;
  if (!UPLOAD_FILENAME_RE.test(filename)) return false;
  // Belt-and-braces: even though `..` and `/` are excluded by the regex,
  // explicitly reject any literal `..` segment to make the intent obvious.
  if (filename.includes("..")) return false;
  return true;
}

/**
 * Validate any string the API will persist into a product's `images` array.
 *
 * Upload-prefixed URLs MUST point at a strict basename inside the uploads
 * directory — otherwise they could be exploited by `removeUploadedFiles()`
 * to delete arbitrary files outside the uploads folder.
 *
 * Non-upload references (static bundled assets like `/products/foo.png` or
 * external URLs) are accepted as-is because they are never used as deletion
 * targets by `removeUploadedFiles()` (it skips anything that doesn't start
 * with `UPLOADS_URL_PREFIX + "/"`).
 */
export function isValidImageReference(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith(UPLOADS_URL_PREFIX + "/")) {
    const filename = trimmed.slice(UPLOADS_URL_PREFIX.length + 1);
    return isSafeUploadFilename(filename);
  }
  return true;
}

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
  return seed.map((p, i) => {
    const cover = p.imageOverride ?? defaultImageForIndex(i);
    return {
      id: `p_${(i + 1).toString().padStart(4, "0")}`,
      name: p.name,
      price: Number(p.price) || 0,
      pcs: Number(p.pcs) || 0,
      description: undefined,
      image: cover,
      images: [cover],
      createdAt: now,
      updatedAt: now,
    };
  });
}

// Ensure every persisted product has a non-empty `images` array. Older
// records were saved before multi-image support and only have `image`.
function normalizeStored(list: Product[]): Product[] {
  return list.map((p) => {
    const imgs = Array.isArray(p.images) ? p.images.filter(Boolean) : [];
    if (imgs.length === 0 && p.image) {
      return { ...p, images: [p.image] };
    }
    return { ...p, images: imgs, image: imgs[0] ?? p.image };
  });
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
        const normalized = normalizeStored(parsed);
        // Only re-write the file if normalization actually changed something
        // (cheap structural check via JSON length).
        const changed =
          JSON.stringify(parsed) !== JSON.stringify(normalized);
        products = normalized;
        if (changed) persist();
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
  // Either pass `images` (preferred, full ordered list) or `image` (legacy single).
  images?: string[];
  image?: string;
};

const MAX_IMAGES_PER_PRODUCT = 8;

function sanitizeImages(
  imagesRaw: string[] | undefined,
  imageRaw: string | undefined,
): string[] {
  const list: string[] = [];
  if (Array.isArray(imagesRaw)) {
    for (const it of imagesRaw) {
      if (typeof it !== "string") continue;
      const v = it.trim();
      if (!v) continue;
      // Reject path-traversal/encoded payloads in upload URLs to prevent
      // arbitrary-file deletion via removeUploadedFiles().
      if (!isValidImageReference(v)) continue;
      if (!list.includes(v)) list.push(v);
    }
  }
  if (list.length === 0 && imageRaw) {
    const v = imageRaw.trim();
    if (v && isValidImageReference(v)) list.push(v);
  }
  return list.slice(0, MAX_IMAGES_PER_PRODUCT);
}

function removeUploadedFiles(urls: string[]): void {
  // Resolve the uploads root once. We compare every candidate path against
  // this exact prefix so traversal sequences cannot escape it even if a
  // malicious filename ever slipped past the basename check.
  const uploadsRoot = path.resolve(UPLOADS_DIR);
  for (const url of urls) {
    if (typeof url !== "string") continue;
    if (!url.startsWith(UPLOADS_URL_PREFIX + "/")) continue;
    const filename = url.slice(UPLOADS_URL_PREFIX.length + 1);
    // Primary defense: only allow strict basenames.
    if (!isSafeUploadFilename(filename)) continue;
    // Defense in depth: even with a basename, resolve the final path and
    // require it to be strictly inside the uploads directory.
    const resolved = path.resolve(uploadsRoot, filename);
    if (
      resolved !== path.join(uploadsRoot, filename) ||
      !resolved.startsWith(uploadsRoot + path.sep)
    ) {
      continue;
    }
    try {
      if (fs.existsSync(resolved)) fs.unlinkSync(resolved);
    } catch {
      // best-effort
    }
  }
}

export function createProduct(input: ProductInput): Product {
  const list = load();
  const now = Date.now();
  const images = sanitizeImages(input.images, input.image);
  const finalImages =
    images.length > 0 ? images : [defaultImageForIndex(list.length)];
  const product: Product = {
    id: newId(),
    name: input.name.trim(),
    price: Math.max(0, Number(input.price) || 0),
    pcs: Math.max(0, Math.floor(Number(input.pcs) || 0)),
    description: input.description?.trim() || undefined,
    image: finalImages[0]!,
    images: finalImages,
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

  let nextImages = current.images;
  let removedImages: string[] = [];
  if (patch.images !== undefined) {
    const sanitized = sanitizeImages(patch.images, undefined);
    if (sanitized.length > 0) {
      nextImages = sanitized;
      removedImages = current.images.filter((u) => !sanitized.includes(u));
    }
  } else if (patch.image !== undefined) {
    const v = patch.image.trim();
    if (v && isValidImageReference(v)) {
      // Legacy single-image update: replace cover, drop the rest.
      nextImages = [v];
      removedImages = current.images.filter((u) => u !== v);
    }
  }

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
    image: nextImages[0]!,
    images: nextImages,
    updatedAt: Date.now(),
  };
  list[idx] = next;
  persist();
  if (removedImages.length > 0) removeUploadedFiles(removedImages);
  return next;
}

export function deleteProduct(id: string): boolean {
  const list = load();
  const idx = list.findIndex((p) => p.id === id);
  if (idx === -1) return false;
  const removed = list[idx]!;
  list.splice(idx, 1);
  persist();
  removeUploadedFiles(removed.images);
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
