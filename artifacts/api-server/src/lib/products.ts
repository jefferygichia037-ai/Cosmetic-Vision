import crypto from "node:crypto";
import { eq, asc } from "drizzle-orm";
import { db, productsTable, type ProductRow } from "@workspace/db";
import {
  uploadProductImage,
  deleteProductImage,
  isSafeUploadFilename,
  UPLOADS_URL_PREFIX,
} from "./product-images";

export { UPLOADS_URL_PREFIX };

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

const MAX_IMAGES_PER_PRODUCT = 8;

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

function defaultImageForIndex(i: number): string {
  const TOTAL = 48;
  return `/products/product_${(i % TOTAL) + 1}.png`;
}

function newId(): string {
  return `p_${crypto.randomBytes(6).toString("hex")}`;
}

function rowToProduct(row: ProductRow): Product {
  const imgs = (row.images ?? []).filter(Boolean);
  const cover = imgs[0] ?? "";
  return {
    id: row.id,
    name: row.name,
    price: row.price,
    pcs: row.pcs,
    description: row.description ?? undefined,
    image: cover,
    images: imgs,
    createdAt: row.createdAt.getTime(),
    updatedAt: row.updatedAt.getTime(),
  };
}

export async function listProducts(): Promise<Product[]> {
  const rows = await db
    .select()
    .from(productsTable)
    .orderBy(asc(productsTable.createdAt));
  return rows.map(rowToProduct);
}

export async function getProduct(id: string): Promise<Product | undefined> {
  const rows = await db
    .select()
    .from(productsTable)
    .where(eq(productsTable.id, id))
    .limit(1);
  const row = rows[0];
  return row ? rowToProduct(row) : undefined;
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

async function isImageReferencedElsewhere(
  url: string,
  excludeProductId: string | null,
): Promise<boolean> {
  // Defensive ref-count: do not delete an upload object that is still referenced
  // by another product row. Two products can share an image URL if an admin
  // manually pasted/reused it (the upload pipeline always generates unique
  // filenames, so this is rare but possible).
  const rows = await db
    .select({ id: productsTable.id, images: productsTable.images })
    .from(productsTable);
  for (const row of rows) {
    if (excludeProductId && row.id === excludeProductId) continue;
    if ((row.images ?? []).includes(url)) return true;
  }
  return false;
}

async function removeUploadedFiles(
  urls: string[],
  excludeProductId: string | null,
): Promise<void> {
  for (const url of urls) {
    if (typeof url !== "string") continue;
    if (!url.startsWith(UPLOADS_URL_PREFIX + "/")) continue;
    const filename = url.slice(UPLOADS_URL_PREFIX.length + 1);
    if (!isSafeUploadFilename(filename)) continue;
    if (await isImageReferencedElsewhere(url, excludeProductId)) continue;
    await deleteProductImage(filename);
  }
}

/**
 * Best-effort cleanup helper for routes: when a DB write fails AFTER images
 * were uploaded, delete those newly-uploaded objects so they do not leak as
 * orphans in object storage. Safe to call with an empty list.
 *
 * Caller is responsible for passing only URLs that were just uploaded in the
 * current request — we still ref-check against the DB defensively.
 */
export async function cleanupOrphanUploads(urls: string[]): Promise<void> {
  if (!urls.length) return;
  await removeUploadedFiles(urls, null);
}

async function countProducts(): Promise<number> {
  const rows = await db.select({ id: productsTable.id }).from(productsTable);
  return rows.length;
}

export async function createProduct(input: ProductInput): Promise<Product> {
  const images = sanitizeImages(input.images, input.image);
  const finalImages =
    images.length > 0 ? images : [defaultImageForIndex(await countProducts())];
  const now = new Date();
  const id = newId();

  const [row] = await db
    .insert(productsTable)
    .values({
      id,
      name: input.name.trim(),
      price: Math.max(0, Math.floor(Number(input.price) || 0)),
      pcs: Math.max(0, Math.floor(Number(input.pcs) || 0)),
      description: input.description?.trim() || null,
      images: finalImages,
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  return rowToProduct(row!);
}

export async function updateProduct(
  id: string,
  patch: Partial<ProductInput>,
): Promise<Product | undefined> {
  const current = await getProduct(id);
  if (!current) return undefined;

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

  const updates: Partial<typeof productsTable.$inferInsert> = {
    updatedAt: new Date(),
    images: nextImages,
  };
  if (patch.name !== undefined) updates.name = patch.name.trim();
  if (patch.price !== undefined) {
    updates.price = Math.max(0, Math.floor(Number(patch.price) || 0));
  }
  if (patch.pcs !== undefined) {
    updates.pcs = Math.max(0, Math.floor(Number(patch.pcs) || 0));
  }
  if (patch.description !== undefined) {
    updates.description = patch.description.trim() || null;
  }

  const [row] = await db
    .update(productsTable)
    .set(updates)
    .where(eq(productsTable.id, id))
    .returning();

  if (removedImages.length > 0) await removeUploadedFiles(removedImages, id);
  return row ? rowToProduct(row) : undefined;
}

export async function deleteProduct(id: string): Promise<boolean> {
  const existing = await getProduct(id);
  if (!existing) return false;
  await db.delete(productsTable).where(eq(productsTable.id, id));
  // Row is gone, so no need to exclude self.
  await removeUploadedFiles(existing.images, null);
  return true;
}

export type SaveImageResult = {
  url: string;
  filename: string;
};

const ALLOWED_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
]);

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

export async function saveImageFromDataUrl(
  dataUrl: string,
): Promise<SaveImageResult> {
  const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
  if (!match) {
    throw new Error("Image must be a base64 data URL.");
  }
  const mime = match[1]!.toLowerCase();
  if (!ALLOWED_MIMES.has(mime)) {
    throw new Error(`Unsupported image type: ${mime}`);
  }
  const buffer = Buffer.from(match[2]!, "base64");
  if (buffer.length === 0) throw new Error("Image is empty.");
  if (buffer.length > MAX_BYTES) {
    throw new Error("Image exceeds 5 MB.");
  }
  return uploadProductImage(buffer, mime);
}
